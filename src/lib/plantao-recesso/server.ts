import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { canSeeHome, isAdminRole } from "@/lib/access-control";
import { todayInBrasilia } from "@/lib/inicio/dates";
import { awardPhotoUrl } from "@/lib/rh/bp-awards/format";
import type { OrgPlacement } from "@/lib/rh/org-chart";
import { loadPeopleDirectory, type DirectoryPerson } from "@/lib/rh/people-directory";
import { RhHttpError } from "@/lib/rh/qualifications/server";
import { createRhServiceClient } from "@/lib/rh/team-context";
import { createClient as createSsrClient } from "@/utils/supabase/server";
import { DUTY_TEAMS, MAX_NOTE, MAX_SHIFTS, canEditTeam, shiftsProblem, teamLeaders, type DutyOrgRow } from "./rules";
import type { DutyCandidate, DutyPerson, DutyShift, DutyShiftInput, DutyTeam, RecessDuty } from "./types";

const LOG = "plantao-recesso";

interface PeriodRow {
  id: string;
  start_date: string;
  end_date: string;
  answer_until: string;
  off_dates: string[];
}

interface AnswerRow {
  team_key: string;
  no_duty: boolean;
  shifts: DutyShiftInput[];
}

export interface DutyViewer {
  isAdmin: boolean;
  /** Ficha de quem está logado; null para quem não está no cadastro de Pessoas e Cultura. */
  employeeId: string | null;
}

/** O recesso em andamento ou o próximo que já abriu para os gestores. */
async function currentPeriod(db: SupabaseClient, today: string): Promise<PeriodRow | null> {
  const { data, error } = await db
    .from("recess_duty_periods")
    .select("id, start_date, end_date, answer_until, off_dates")
    .gte("end_date", today)
    .order("start_date")
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as PeriodRow | null;
}

/** Posições de quem está ativo no organograma (quem saiu não informa nem é cobrado). */
async function loadOrgRows(db: SupabaseClient, activeIds: Set<string>): Promise<DutyOrgRow[]> {
  const { data, error } = await db.from("org_chart_members").select("employee_id, role, placement, division_key, team_key, tier");
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((row) => activeIds.has(row.employee_id as string))
    .map((row) => ({
      employeeId: row.employee_id as string,
      role: (row.role as string | null) ?? "",
      placement: row.placement as OrgPlacement,
      divisionKey: (row.division_key as string | null) ?? null,
      teamKey: (row.team_key as string | null) ?? null,
      tier: Number(row.tier ?? 0),
    }));
}

const activeIdsOf = (directory: DirectoryPerson[]) => new Set(directory.filter((person) => person.is_active).map((person) => person.id));

/** O quadro do plantão como aparece na tela inicial; null quando não há recesso aberto. */
export async function getRecessDuty(db: SupabaseClient, viewer: DutyViewer, today: string): Promise<RecessDuty | null> {
  const period = await currentPeriod(db, today);
  if (!period) return null;

  const [directory, answersResult] = await Promise.all([
    loadPeopleDirectory(db, LOG),
    db.from("recess_duty_answers").select("team_key, no_duty, shifts").eq("period_id", period.id),
  ]);
  if (answersResult.error) throw new Error(answersResult.error.message);
  const org = await loadOrgRows(db, activeIdsOf(directory));

  const people = new Map(directory.map((person) => [person.id, person]));
  const answers = new Map(((answersResult.data ?? []) as AnswerRow[]).map((row) => [row.team_key, row]));
  const personOf = (id: string): DutyPerson => {
    const person = people.get(id);
    return { id, name: person?.short_name ?? "Colaborador removido", avatarUrl: awardPhotoUrl(person?.avatar_url ?? null, 96) };
  };

  const teams = DUTY_TEAMS.map((team): DutyTeam => {
    const answer = answers.get(team.key);
    const shifts = (answer?.shifts ?? [])
      .map((shift): DutyShift => ({ person: personOf(shift.employeeId), start: shift.start, end: shift.end, note: shift.note ?? null }))
      .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
    return {
      key: team.key,
      label: team.label,
      division: team.division,
      status: !answer ? "pendente" : answer.no_duty ? "sem-plantao" : "informado",
      shifts,
      canEdit: viewer.isAdmin || canEditTeam(team, viewer.employeeId, org),
      asked: Boolean(viewer.employeeId) && teamLeaders(team.key, org).has(viewer.employeeId as string),
    };
  });

  const teamsOf = new Map<string, string[]>();
  for (const row of org) {
    if (row.placement !== "team" || !row.teamKey) continue;
    teamsOf.set(row.employeeId, [...(teamsOf.get(row.employeeId) ?? []), row.teamKey]);
  }
  const candidates: DutyCandidate[] = teams.some((team) => team.canEdit)
    ? directory
        .filter((person) => person.is_active)
        .map((person) => ({ id: person.id, name: person.short_name, teams: teamsOf.get(person.id) ?? [] }))
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    : [];

  return {
    periodId: period.id,
    start: period.start_date,
    end: period.end_date,
    answerUntil: period.answer_until,
    offDates: period.off_dates,
    teams,
    candidates,
  };
}

const inputSchema = z.object({
  periodId: z.string().uuid("Recesso inválido."),
  teamKey: z.string().min(1, "Equipe inválida."),
  noDuty: z.boolean(),
  shifts: z
    .array(
      z.object({
        employeeId: z.string(),
        start: z.string(),
        end: z.string(),
        note: z
          .string()
          .trim()
          .max(MAX_NOTE, `A observação tem até ${MAX_NOTE} caracteres.`)
          .nullable()
          .transform((note) => note || null),
      })
    )
    .max(MAX_SHIFTS, `O limite é de ${MAX_SHIFTS} linhas por equipe.`),
}, "Dados inválidos.");

/** Grava o plantão de uma equipe (substitui o anterior) e devolve o quadro atualizado. */
export async function saveTeamDuty(input: unknown): Promise<RecessDuty> {
  const ssr = await createSsrClient();
  const {
    data: { user },
  } = await ssr.auth.getUser();
  if (!user) throw new RhHttpError("Não autenticado.", 401, "UNAUTHENTICATED");

  const db = createRhServiceClient();
  const { data: profile, error: profileError } = await db
    .from("users")
    .select("id, role, permissions, is_active")
    .eq("auth_id", user.id)
    .maybeSingle();
  if (profileError) throw new Error(profileError.message);
  if (!profile || profile.is_active === false || !canSeeHome(profile)) {
    throw new RhHttpError("Você não tem acesso ao plantão.", 403, "FORBIDDEN");
  }

  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw new RhHttpError(parsed.error.issues[0]?.message ?? "Dados inválidos.", 400, "INVALID_INPUT");
  const { periodId, teamKey, noDuty } = parsed.data;
  const shifts = noDuty ? [] : parsed.data.shifts;
  const team = DUTY_TEAMS.find((item) => item.key === teamKey);
  if (!team) throw new RhHttpError("Equipe não encontrada.", 404, "NOT_FOUND");

  const today = todayInBrasilia();
  const period = await currentPeriod(db, today);
  if (!period || period.id !== periodId) throw new RhHttpError("Este recesso já terminou.", 409, "PERIOD_CLOSED");

  const { data: employee, error: employeeError } = await db
    .from("hr_employees")
    .select("id")
    .eq("user_id", profile.id)
    .eq("is_active", true)
    .maybeSingle();
  if (employeeError) throw new Error(employeeError.message);
  const viewer: DutyViewer = { isAdmin: isAdminRole(profile), employeeId: (employee?.id as string | undefined) ?? null };

  const activeIds = activeIdsOf(await loadPeopleDirectory(db, LOG));
  if (!viewer.isAdmin && !canEditTeam(team, viewer.employeeId, await loadOrgRows(db, activeIds))) {
    throw new RhHttpError("Só quem lidera a equipe informa o plantão dela.", 403, "FORBIDDEN");
  }

  if (!noDuty) {
    const problem = shiftsProblem(shifts, period.start_date, period.end_date, period.off_dates);
    if (problem) throw new RhHttpError(problem, 400, "INVALID_INPUT");
    if (shifts.some((shift) => !activeIds.has(shift.employeeId))) {
      throw new RhHttpError("Uma das pessoas escolhidas não está mais ativa no cadastro.", 400, "INVALID_INPUT");
    }
  }

  const { error } = await db.from("recess_duty_answers").upsert(
    {
      period_id: period.id,
      team_key: team.key,
      no_duty: noDuty,
      shifts,
      answered_by: profile.id,
      answered_at: new Date().toISOString(),
    },
    { onConflict: "period_id,team_key" }
  );
  if (error) throw new Error(error.message);

  const duty = await getRecessDuty(db, viewer, today);
  if (!duty) throw new RhHttpError("Este recesso já terminou.", 409, "PERIOD_CLOSED");
  return duty;
}
