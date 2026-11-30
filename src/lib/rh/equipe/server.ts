import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  CELEB_HR_ONLY,
  FEEDBACK_HR_ONLY,
  ONE_ON_ONE_HR_ONLY,
  PDI_ADMIN_ONLY,
  REVIEW_HR_ONLY,
  TEAM_PANEL_HR_ONLY,
} from "@/lib/access-control";
import { daysAgo, viewerRole } from "@/lib/rh/feedback/rules";
import type { FeedbackKind, FeedbackVisibility } from "@/lib/rh/feedback/types";
import { cadenceOf, daysSince } from "@/lib/rh/one-on-one/rules";
import { daysBetween, isActionOverdue, isStale, planDueState, planProgress, todayInBrasilia } from "@/lib/rh/pdi/progress";
import { collectReports, type EmployeeLink } from "@/lib/rh/pdi/team";
import type { PdiPerson, PdiStatus } from "@/lib/rh/pdi/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";
import { computeTeam, personOf, resolveTeamContext, type TeamContext } from "@/lib/rh/team-context";
import type { FeriasAccessMode } from "@/lib/ferias/access";
import {
  addDaysIso,
  attentionList,
  buildSignals,
  isFeedbackOk,
  isOneOnOneOk,
  isPdiOk,
  reviewStage,
  teamStats,
  upcomingDates,
  type ViewerScope,
} from "./rules";
import type {
  LeaderCoverageRow,
  ManagerNote,
  MemberFacts,
  MemberRelation,
  PersonDetail,
  TeamHomeSummary,
  TeamHrOverview,
  TeamMember,
  TeamPanel,
  TeamPanelSettings,
  TimelineItem,
} from "./types";

/**
 * Painel do gestor (docs/feedz/proposta-painel-gestor.md). Só lê os módulos que já existem; as regras
 * de "em dia" são as de cada um (prazo da 1:1 e da cobertura de feedback nas Configurações).
 */

type Ctx = TeamContext;
type Db = SupabaseClient;

const ACCESS_DAYS = 30;
const TIMELINE_MONTHS = 12;

function failed(context: string, error: unknown): never {
  console.error(`[equipe] ${context}:`, error);
  throw new RhHttpError("Falha ao montar o painel da equipe.", 500, "QUERY_FAILED");
}

function resolveCtx(): Promise<Ctx> {
  return resolveTeamContext("equipe", ({ isHr }) => {
    if (TEAM_PANEL_HR_ONLY && !isHr) {
      throw new RhHttpError("O Painel do gestor ainda está em teste e só abre para Pessoas e Cultura e administradores.", 403, "FORBIDDEN");
    }
  });
}

async function requireHr(): Promise<Ctx> {
  const ctx = await resolveCtx();
  if (!ctx.isHr) throw new RhHttpError("Você não tem acesso à gestão do painel.", 403, "FORBIDDEN");
  return ctx;
}

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new RhHttpError(parsed.error.issues[0]?.message ?? "Dados inválidos.", 400, "INVALID_INPUT");
  return parsed.data;
}

const uuid = z.string().uuid("Pessoa inválida.");

/** Busca tudo, de 1.000 em 1.000 (o PostgREST corta em 1.000 linhas). */
async function fetchAll<T>(label: string, build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) failed(label, error);
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

function chunks<T>(items: T[], size = 150): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

function scopeOf(ctx: Ctx, ownerId: string | null): ViewerScope {
  return {
    employeeId: ctx.employeeId,
    ownerId,
    isHr: ctx.isHr,
    canOpenPdi: PDI_ADMIN_ONLY ? ctx.isAdmin : true,
    canOpenOneOnOne: ONE_ON_ONE_HR_ONLY ? ctx.isHr : true,
    canOpenFeedback: FEEDBACK_HR_ONLY ? ctx.isHr : true,
    canOpenReview: REVIEW_HR_ONLY ? ctx.isHr : true,
  };
}

// ---------------------------------------------------------------------------
// Configurações.
// ---------------------------------------------------------------------------

async function loadSettings(db: Db): Promise<TeamPanelSettings & { digest_last_sent_at: string | null }> {
  const [oneOnOne, feedback, panel] = await Promise.all([
    db.from("hr_one_on_one_settings").select("overdue_days").eq("id", true).maybeSingle(),
    db.from("hr_feedback_settings").select("coverage_days").eq("id", true).maybeSingle(),
    db.from("hr_team_panel_settings").select("digest_bell_enabled, digest_email_enabled, digest_last_sent_at").eq("id", true).maybeSingle(),
  ]);
  if (panel.error) failed("configurações", panel.error);
  return {
    one_on_one_days: (oneOnOne.data?.overdue_days as number | undefined) ?? 30,
    feedback_days: (feedback.data?.coverage_days as number | undefined) ?? 30,
    access_days: ACCESS_DAYS,
    digest_bell_enabled: (panel.data?.digest_bell_enabled as boolean | undefined) ?? true,
    digest_email_enabled: (panel.data?.digest_email_enabled as boolean | undefined) ?? true,
    digest_last_sent_at: (panel.data?.digest_last_sent_at as string | null | undefined) ?? null,
  };
}

// ---------------------------------------------------------------------------
// Fatos de cada pessoa (sempre em relação ao gestor direto dela).
// ---------------------------------------------------------------------------

interface ProfileRow {
  id: string;
  user_id: string | null;
  birth_date: string | null;
  admission_date: string | null;
}

interface Dataset {
  facts: Map<string, MemberFacts>;
  profiles: Map<string, ProfileRow>;
  leaves: Map<string, Array<{ start_date: string; end_date: string; kind: string }>>;
}

interface MeetingLight {
  leader_employee_id: string;
  member_employee_id: string;
  category_id: string | null;
  starts_at: string;
  ends_at: string;
  status: "agendada" | "realizada" | "cancelada";
}

export async function loadDataset(
  db: Db,
  ids: string[],
  links: Map<string, EmployeeLink>,
  settings: Pick<TeamPanelSettings, "one_on_one_days">,
  now: Date = new Date()
): Promise<Dataset> {
  const facts = new Map<string, MemberFacts>();
  const profiles = new Map<string, ProfileRow>();
  const leaves = new Map<string, Array<{ start_date: string; end_date: string; kind: string }>>();
  if (!ids.length) return { facts, profiles, leaves };
  const today = todayInBrasilia(now);
  const parts = chunks(ids);
  const inParts = async <T>(label: string, run: (part: string[]) => (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>) =>
    (await Promise.all(parts.map((part) => fetchAll<T>(label, run(part))))).flat();

  const nowIso = now.toISOString();
  const [meetings, openActions, feedbacks, plans, profileRows, leaveRows, cyclesResult, commsResult, devolutiva] = await Promise.all([
    inParts<MeetingLight>("reuniões", (part) => (from, to) =>
      db.from("hr_one_on_one_meetings").select("leader_employee_id, member_employee_id, category_id, starts_at, ends_at, status").in("member_employee_id", part).neq("status", "cancelada").range(from, to)
    ),
    inParts<{ leader_employee_id: string; member_employee_id: string }>("ações da 1:1", (part) => (from, to) =>
      db.from("hr_one_on_one_actions").select("leader_employee_id, member_employee_id").in("member_employee_id", part).is("done_at", null).range(from, to)
    ),
    inParts<{ from_employee_id: string; to_employee_id: string; created_at: string }>("feedbacks", (part) => (from, to) =>
      db.from("hr_feedbacks").select("from_employee_id, to_employee_id, created_at").in("to_employee_id", part).is("deleted_at", null).neq("kind", "boa_pratica").range(from, to)
    ),
    inParts<{ id: string; employee_id: string; title: string; start_date: string; due_date: string; status: PdiStatus }>("PDI", (part) => (from, to) =>
      db.from("hr_pdi_plans").select("id, employee_id, title, start_date, due_date, status").in("employee_id", part).eq("status", "ativo").order("start_date", { ascending: false }).range(from, to)
    ),
    inParts<ProfileRow>("cadastro", (part) => (from, to) => db.from("hr_employees").select("id, user_id, birth_date, admission_date").in("id", part).range(from, to)),
    inParts<{ employee_id: string; start_date: string; end_date: string; kind: string }>("férias", (part) => (from, to) =>
      db
        .from("vacation_leaves")
        .select("employee_id, start_date, end_date, kind")
        .in("employee_id", part)
        .gte("end_date", today)
        .lte("start_date", addDaysIso(today, 30))
        .range(from, to)
    ),
    db
      .from("hr_review_cycles")
      .select("id, name, status, self_due, manager_due")
      .in("status", ["avaliacao", "calibracao", "resultados"])
      .order("period_end", { ascending: false })
      .limit(1),
    db
      .from("comms_announcements")
      .select("id, subject, expires_at")
      .eq("kind", "obrigatorio")
      .eq("status", "publicado")
      .eq("source", "orqestrai")
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`),
    db.from("hr_one_on_one_categories").select("id").ilike("name", "devolutiva%").limit(1),
  ]);
  if (cyclesResult.error) failed("ciclos de avaliação", cyclesResult.error);
  if (commsResult.error) failed("comunicados", commsResult.error);

  for (const row of profileRows) profiles.set(row.id, row);
  for (const row of leaveRows) leaves.set(row.employee_id, [...(leaves.get(row.employee_id) ?? []), row]);

  // PDI: o plano ativo mais recente de cada pessoa e as ações dele.
  const latestPlan = new Map<string, (typeof plans)[number]>();
  for (const plan of plans) if (!latestPlan.has(plan.employee_id)) latestPlan.set(plan.employee_id, plan);
  const planIds = [...latestPlan.values()].map((plan) => plan.id);
  const planActions = planIds.length
    ? (
        await Promise.all(
          chunks(planIds).map((part) =>
            fetchAll<{ plan_id: string; goal_id: string; progress: number; due_date: string | null; last_update_at: string | null }>("ações do PDI", (from, to) =>
              db.from("hr_pdi_actions").select("plan_id, goal_id, progress, due_date, last_update_at").in("plan_id", part).range(from, to)
            )
          )
        )
      ).flat()
    : [];

  // Avaliação: participantes do ciclo aberto.
  const cycle = (cyclesResult.data?.[0] ?? null) as { id: string; name: string; status: "avaliacao" | "calibracao" | "resultados"; self_due: string; manager_due: string } | null;
  const participants = cycle
    ? (
        await Promise.all(
          parts.map((part) =>
            fetchAll<{
              id: string;
              employee_id: string;
              manager_employee_id: string | null;
              self_submitted_at: string | null;
              manager_submitted_at: string | null;
              released_at: string | null;
              received_at: string | null;
            }>("avaliação", (from, to) =>
              db
                .from("hr_review_participants")
                .select("id, employee_id, manager_employee_id, self_submitted_at, manager_submitted_at, released_at, received_at")
                .eq("cycle_id", cycle.id)
                .in("employee_id", part)
                .range(from, to)
            )
          )
        )
      ).flat()
    : [];

  // Comunicados obrigatórios sem ciência.
  const announcements = new Map(((commsResult.data ?? []) as Array<{ id: string; subject: string }>).map((row) => [row.id, row.subject]));
  const pendingComms = announcements.size
    ? (
        await Promise.all(
          parts.map((part) =>
            fetchAll<{ announcement_id: string; employee_id: string }>("ciência dos comunicados", (from, to) =>
              db
                .from("comms_recipients")
                .select("announcement_id, employee_id")
                .in("announcement_id", [...announcements.keys()])
                .in("employee_id", part)
                .is("acknowledged_at", null)
                .range(from, to)
            )
          )
        )
      ).flat()
    : [];

  // Acesso ao ORQESTRAI.
  const userIds = [...new Set(profileRows.map((row) => row.user_id).filter(Boolean) as string[])];
  const users = userIds.length
    ? (
        await Promise.all(
          chunks(userIds).map((part) => fetchAll<{ id: string; last_seen_at: string | null }>("acessos", (from, to) => db.from("users").select("id, last_seen_at").in("id", part).range(from, to)))
        )
      ).flat()
    : [];
  const lastSeen = new Map(users.map((row) => [row.id, row.last_seen_at]));

  const devolutivaCategory = (devolutiva.data?.[0]?.id as string | undefined) ?? null;

  for (const id of ids) {
    const managerId = links.get(id)?.manager_employee_id ?? null;
    const pairMeetings = managerId ? meetings.filter((meeting) => meeting.member_employee_id === id && meeting.leader_employee_id === managerId) : [];
    const done = pairMeetings.filter((meeting) => meeting.status === "realizada").sort((a, b) => b.starts_at.localeCompare(a.starts_at));
    const next = pairMeetings
      .filter((meeting) => meeting.status === "agendada" && new Date(meeting.ends_at).getTime() >= now.getTime())
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
    const lastAt = done[0]?.starts_at ?? null;

    const received = feedbacks.filter((row) => row.to_employee_id === id);
    const latest = (rows: typeof received) => rows.reduce<string | null>((max, row) => (!max || row.created_at > max ? row.created_at : max), null);

    const plan = latestPlan.get(id) ?? null;
    let pdi: MemberFacts["pdi"] = null;
    if (plan) {
      const actions = planActions.filter((action) => action.plan_id === plan.id);
      const lastUpdate = actions.reduce<string | null>((max, action) => (action.last_update_at && (!max || action.last_update_at > max) ? action.last_update_at : max), null);
      const reference = lastUpdate ? lastUpdate.slice(0, 10) : plan.start_date;
      pdi = {
        id: plan.id,
        title: plan.title,
        progress: planProgress(actions),
        overdue_actions: actions.filter((action) => isActionOverdue(action, today)).length,
        due_date: plan.due_date,
        due_state: planDueState(plan, today),
        stale_days: Math.max(0, daysBetween(reference, today)),
        stale: isStale({ status: plan.status, last_update_at: lastUpdate, start_date: plan.start_date }, today),
      };
    }

    const participant = participants.find((row) => row.employee_id === id);
    let review: MemberFacts["review"] = null;
    if (cycle && participant) {
      const evaluator = participant.manager_employee_id;
      const since = participant.released_at;
      const devolutivaAt =
        devolutivaCategory && evaluator && since
          ? meetings
              .filter(
                (meeting) =>
                  meeting.category_id === devolutivaCategory &&
                  meeting.leader_employee_id === evaluator &&
                  meeting.member_employee_id === id &&
                  meeting.starts_at >= since
              )
              .map((meeting) => meeting.starts_at)
              .sort()
              .at(-1) ?? null
          : null;
      review = {
        participant_id: participant.id,
        cycle_name: cycle.name,
        stage: reviewStage(cycle.status, participant, devolutivaAt),
        evaluator_id: evaluator,
        self_due: cycle.self_due,
        manager_due: cycle.manager_due,
        devolutiva_at: devolutivaAt,
      };
    }

    const profile = profiles.get(id);
    const seen = profile?.user_id ? lastSeen.get(profile.user_id) ?? null : null;

    facts.set(id, {
      manager_id: managerId,
      one_on_one: {
        last_at: lastAt,
        days_since: lastAt ? daysSince(lastAt, now) : null,
        next_at: next?.starts_at ?? null,
        cadence: managerId ? cadenceOf(lastAt, next?.starts_at ?? null, settings.one_on_one_days, now) : "sem_reuniao",
        open_actions: managerId ? openActions.filter((row) => row.member_employee_id === id && row.leader_employee_id === managerId).length : 0,
      },
      feedback: {
        days_from_manager: managerId ? daysAgo(latest(received.filter((row) => row.from_employee_id === managerId)), now) : null,
        days_received: daysAgo(latest(received), now),
      },
      pdi,
      review,
      comms_pending: pendingComms
        .filter((row) => row.employee_id === id)
        .map((row) => ({ id: row.announcement_id, subject: announcements.get(row.announcement_id) ?? "Comunicado" })),
      access: { has_user: Boolean(profile?.user_id), days_since_seen: profile?.user_id ? daysAgo(seen, now) : null },
    });
  }
  return { facts, profiles, leaves };
}

function buildMember(
  ctx: Pick<Ctx, "people" | "links">,
  id: string,
  relation: MemberRelation,
  data: Dataset,
  viewer: ViewerScope,
  settings: TeamPanelSettings,
  today: string
): TeamMember {
  const person = personOf(ctx as Ctx, id) as PdiPerson;
  const facts = data.facts.get(id) as MemberFacts;
  const manager = facts.manager_id ? personOf(ctx as Ctx, facts.manager_id) : null;
  const signals = buildSignals(person, facts, manager, viewer, settings);
  const profile = data.profiles.get(id);
  return {
    person,
    relation,
    manager,
    facts,
    signals,
    dates: upcomingDates(
      {
        birth_date: profile?.birth_date ?? null,
        admission_date: profile?.admission_date ?? null,
        leaves: data.leaves.get(id) ?? [],
        pdi_due: facts.pdi?.due_date ?? null,
      },
      today
    ),
    alerts: signals.filter((signal) => signal.tone === "alerta").length,
  };
}

function relationOf(id: string, leaderId: string, links: Map<string, EmployeeLink>, reports: Set<string>): MemberRelation {
  if (links.get(id)?.manager_employee_id === leaderId) return "direto";
  if (reports.has(id)) return "indireto";
  return "area";
}

const RELATION_ORDER: Record<MemberRelation, number> = { direto: 0, indireto: 1, area: 2 };

/** Quem lidera alguém (diretos ativos), para o seletor do RH e a visão por gestor. */
function leadersOf(ctx: Pick<Ctx, "people" | "links">): Array<PdiPerson & { direct: number }> {
  const direct = new Map<string, number>();
  for (const link of ctx.links.values()) {
    if (!link.is_active || !link.manager_employee_id) continue;
    direct.set(link.manager_employee_id, (direct.get(link.manager_employee_id) ?? 0) + 1);
  }
  return [...direct]
    .map(([id, count]) => ({ ...(personOf(ctx as Ctx, id) as PdiPerson), direct: count }))
    .filter((person) => person.is_active)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

async function leaderProfile(db: Db, employeeId: string) {
  const { data, error } = await db.from("hr_employees").select("id, user_id, position, department").eq("id", employeeId).maybeSingle();
  if (error) failed("gestor", error);
  if (!data) throw new RhHttpError("Gestor não encontrado no cadastro.", 404, "NOT_FOUND");
  let accessMode: FeriasAccessMode | null = null;
  let areaScope: string[] | null = null;
  if (data.user_id) {
    const { data: user } = await db.from("users").select("ferias_access_mode, ferias_area_scope").eq("id", data.user_id).maybeSingle();
    accessMode = (user?.ferias_access_mode as FeriasAccessMode | null) ?? null;
    areaScope = (user?.ferias_area_scope as string[] | null) ?? null;
  }
  return {
    employeeId: data.id as string,
    position: (data.position as string | null) ?? null,
    department: (data.department as string | null) ?? null,
    accessMode,
    areaScope,
  };
}

async function buildPanel(ctx: Ctx, leaderId: string | null, now: Date = new Date()): Promise<TeamPanel> {
  const settingsRow = await loadSettings(ctx.db);
  const { digest_last_sent_at: _digest, ...settings } = settingsRow;
  const today = todayInBrasilia(now);
  const viewingSelf = !leaderId || leaderId === ctx.employeeId;
  const leader = viewingSelf ? ctx.employeeId : leaderId;
  const base: TeamPanel = {
    viewer: { isHr: ctx.isHr, isAdmin: ctx.isAdmin, employeeId: ctx.employeeId },
    leader: personOf(ctx, leader),
    viewing_self: viewingSelf,
    leaders: ctx.isHr ? leadersOf(ctx) : [],
    settings,
    stats: { size: 0, direct: 0, one_on_one_ok: 0, feedback_ok: 0, pdi_ok: 0, with_alerts: 0 },
    members: [],
    attention: [],
    upcoming: [],
    today,
  };
  if (!leader) return base;

  const team = viewingSelf ? ctx.team : computeTeam(await leaderProfile(ctx.db, leader), ctx.links);
  const ids = [...team].filter((id) => ctx.people.get(id)?.is_active);
  const data = await loadDataset(ctx.db, ids, ctx.links, settings, now);
  const reports = collectReports(leader, ctx.links.values());
  const viewer = scopeOf(ctx, leader);
  const members = ids
    .map((id) => buildMember(ctx, id, relationOf(id, leader, ctx.links, reports), data, viewer, settings, today))
    .sort(
      (a, b) =>
        RELATION_ORDER[a.relation] - RELATION_ORDER[b.relation] || b.alerts - a.alerts || a.person.name.localeCompare(b.person.name, "pt-BR")
    );
  return {
    ...base,
    stats: teamStats(members, settings.feedback_days),
    members,
    attention: attentionList(members),
    upcoming: members
      .flatMap((member) => member.dates.map((date) => ({ ...date, person: member.person })))
      .sort((a, b) => Number(Boolean(b.ongoing)) - Number(Boolean(a.ongoing)) || a.on.localeCompare(b.on)),
  };
}

/** "Minha equipe": o painel de quem está logado ou, para o RH, de um gestor escolhido. */
export async function getTeamPanel(leaderParam?: string | null): Promise<TeamPanel> {
  const ctx = await resolveCtx();
  if (leaderParam && leaderParam !== ctx.employeeId) {
    parse(uuid, leaderParam);
    if (!ctx.isHr) throw new RhHttpError("Só Pessoas e Cultura vê o painel de outro gestor.", 403, "FORBIDDEN");
    if (!ctx.people.has(leaderParam)) throw new RhHttpError("Gestor não encontrado no cadastro.", 404, "NOT_FOUND");
    return buildPanel(ctx, leaderParam);
  }
  return buildPanel(ctx, null);
}

/** Cartão da tela inicial: só para quem lidera alguém. Com a trava, quem não é do RH recebe "não lidera". */
export async function getHomeSummary(): Promise<TeamHomeSummary> {
  let ctx: Ctx;
  try {
    ctx = await resolveCtx();
  } catch (error) {
    if (error instanceof RhHttpError && error.status === 403) return { leads: false, size: 0, alerts: 0, items: [] };
    throw error;
  }
  if (!ctx.employeeId || ![...ctx.team].some((id) => ctx.people.get(id)?.is_active)) return { leads: false, size: 0, alerts: 0, items: [] };
  const panel = await buildPanel(ctx, null);
  return {
    leads: true,
    size: panel.stats.size,
    alerts: panel.attention.filter((item) => item.tone === "alerta").length,
    items: panel.attention.slice(0, 4),
  };
}

// ---------------------------------------------------------------------------
// Ficha da pessoa: linha do tempo e anotações privadas.
// ---------------------------------------------------------------------------

function assertCanSee(ctx: Ctx, memberId: string) {
  if (memberId === ctx.employeeId) throw new RhHttpError("A ficha é dos liderados; a sua está nos seus módulos.", 400, "INVALID_INPUT");
  if (!ctx.isHr && !ctx.team.has(memberId)) throw new RhHttpError("Esta pessoa não faz parte da sua equipe.", 403, "FORBIDDEN");
  if (!ctx.people.has(memberId)) throw new RhHttpError("Pessoa não encontrada no cadastro.", 404, "NOT_FOUND");
}

const FEEDBACK_TITLES: Record<FeedbackKind, { received: string; sent: string }> = {
  reconhecimento: { received: "Reconhecimento de", sent: "Reconhecimento para" },
  desenvolvimento: { received: "Feedback de desenvolvimento de", sent: "Feedback de desenvolvimento para" },
  sem_tipo: { received: "Feedback de", sent: "Feedback para" },
  boa_pratica: { received: "Boa prática registrada por", sent: "Boa prática registrada para" },
};

const CELEBRATION_TITLES: Record<string, string> = {
  aniversario: "Aniversário no mural",
  empresa: "Tempo de casa no mural",
  boas_vindas: "Boas-vindas no mural",
};

async function loadNotes(db: Db, userId: string, memberId: string): Promise<ManagerNote[]> {
  const { data, error } = await db
    .from("hr_manager_notes")
    .select("id, body, created_at, updated_at")
    .eq("author_user_id", userId)
    .eq("employee_id", memberId)
    .order("created_at", { ascending: false });
  if (error) failed("anotações", error);
  return (data ?? []) as ManagerNote[];
}

export async function getPersonDetail(memberId: string, leaderParam?: string | null): Promise<PersonDetail> {
  parse(uuid, memberId);
  const ctx = await resolveCtx();
  assertCanSee(ctx, memberId);
  const now = new Date();
  const today = todayInBrasilia(now);
  const since = addDaysIso(today, -TIMELINE_MONTHS * 30);
  const sinceIso = `${since}T00:00:00-03:00`;
  const settingsRow = await loadSettings(ctx.db);
  const { digest_last_sent_at: _digest, ...settings } = settingsRow;
  const leader = leaderParam && ctx.isHr && ctx.people.has(leaderParam) ? leaderParam : ctx.employeeId;
  const viewer = scopeOf(ctx, leader);
  const reports = leader ? collectReports(leader, ctx.links.values()) : new Set<string>();
  const relation: MemberRelation = leader ? relationOf(memberId, leader, ctx.links, reports) : "direto";

  const [data, feedbackSettings, feedbacks, meetings, categories, plans, reviewRows, posts, notes] = await Promise.all([
    loadDataset(ctx.db, [memberId], ctx.links, settings, now),
    ctx.db.from("hr_feedback_settings").select("hr_reads_content").eq("id", true).maybeSingle(),
    fetchAll<{ id: string; kind: FeedbackKind; from_employee_id: string; to_employee_id: string; visibility: FeedbackVisibility; created_at: string; deleted_at: string | null }>(
      "feedbacks da pessoa",
      (from, to) =>
        ctx.db
          .from("hr_feedbacks")
          .select("id, kind, from_employee_id, to_employee_id, visibility, created_at, deleted_at")
          .or(`from_employee_id.eq.${memberId},to_employee_id.eq.${memberId}`)
          .is("deleted_at", null)
          .gte("created_at", sinceIso)
          .range(from, to)
    ),
    fetchAll<{ id: string; leader_employee_id: string; member_employee_id: string; category_id: string | null; starts_at: string; status: string }>("1:1 da pessoa", (from, to) =>
      ctx.db
        .from("hr_one_on_one_meetings")
        .select("id, leader_employee_id, member_employee_id, category_id, starts_at, status")
        .or(`leader_employee_id.eq.${memberId},member_employee_id.eq.${memberId}`)
        .neq("status", "cancelada")
        .gte("starts_at", sinceIso)
        .range(from, to)
    ),
    ctx.db.from("hr_one_on_one_categories").select("id, name"),
    ctx.db.from("hr_pdi_plans").select("id, title, start_date, completed_at, status").eq("employee_id", memberId),
    ctx.db
      .from("hr_review_participants")
      .select("id, cycle_id, manager_employee_id, self_submitted_at, manager_submitted_at, released_at, received_at, hr_review_cycles(name)")
      .eq("employee_id", memberId),
    ctx.db
      .from("hr_celebration_posts")
      .select("id, kind, topic, employee_id, author_employee_id, people, celebrated_on, publish_at, created_at")
      .is("deleted_at", null)
      .or(`employee_id.eq.${memberId},people.cs.{${memberId}}`)
      .gte("created_at", sinceIso),
    loadNotes(ctx.db, ctx.userId, memberId),
  ]);
  for (const [label, result] of [
    ["categorias", categories],
    ["planos", plans],
    ["avaliações", reviewRows],
    ["celebrações", posts],
  ] as const) {
    if (result.error) failed(label, result.error);
  }

  const member = buildMember(ctx, memberId, relation, data, viewer, settings, today);
  const timeline: TimelineItem[] = [];
  const nameOf = (id: string | null) => (id ? personOf(ctx, id)?.name ?? "Colaborador removido" : "Colaborador removido");

  // Feedback: só o que quem vê pode abrir; o resto entra só na contagem.
  const feedbackViewer = { employeeId: ctx.employeeId, team: ctx.team, isHr: ctx.isHr, hrReadsContent: Boolean(feedbackSettings.data?.hr_reads_content) };
  let hidden = 0;
  for (const row of feedbacks) {
    if (!viewerRole(row, feedbackViewer)) {
      hidden += 1;
      continue;
    }
    const received = row.to_employee_id === memberId;
    const titles = FEEDBACK_TITLES[row.kind] ?? FEEDBACK_TITLES.sem_tipo;
    timeline.push({
      id: `f-${row.id}`,
      at: row.created_at,
      kind: row.kind === "boa_pratica" ? "boa_pratica" : "feedback",
      title: received ? `${titles.received} ${nameOf(row.from_employee_id)}` : `${titles.sent} ${nameOf(row.to_employee_id)}`,
      detail: row.visibility === "publico" ? "No mural" : row.visibility === "gestor" ? "Com cópia para o gestor" : "Privado",
      href: viewer.canOpenFeedback ? `/feedback?f=${row.id}` : null,
    });
  }

  const categoryName = new Map(((categories.data ?? []) as Array<{ id: string; name: string }>).map((row) => [row.id, row.name]));
  for (const meeting of meetings) {
    const asMember = meeting.member_employee_id === memberId;
    const other = asMember ? meeting.leader_employee_id : meeting.member_employee_id;
    const reachable = viewer.canOpenOneOnOne && (ctx.isHr || ctx.employeeId === meeting.leader_employee_id || ctx.employeeId === meeting.member_employee_id);
    const future = meeting.status === "agendada" && new Date(meeting.starts_at).getTime() > now.getTime();
    const category = meeting.category_id ? categoryName.get(meeting.category_id) ?? null : null;
    timeline.push({
      id: `m-${meeting.id}`,
      at: meeting.starts_at,
      kind: "one_on_one",
      title: `${asMember ? "1:1 com" : "Conduziu a 1:1 com"} ${nameOf(other)}`,
      detail: [future ? "Marcada" : meeting.status === "realizada" ? "Realizada" : "Sem finalizar", category].filter(Boolean).join(" · "),
      href: reachable ? `/1-1/${meeting.leader_employee_id}/${meeting.member_employee_id}` : null,
    });
  }

  const planRows = (plans.data ?? []) as Array<{ id: string; title: string; start_date: string; completed_at: string | null; status: PdiStatus }>;
  const planHref = (id: string) => (viewer.canOpenPdi ? `/pdi/${id}` : null);
  for (const plan of planRows) {
    if (plan.start_date >= since) timeline.push({ id: `p-${plan.id}`, at: `${plan.start_date}T12:00:00-03:00`, kind: "pdi", title: "Começou um PDI", detail: plan.title, href: planHref(plan.id) });
    if (plan.completed_at && plan.completed_at >= sinceIso) {
      timeline.push({ id: `pc-${plan.id}`, at: plan.completed_at, kind: "pdi", title: plan.status === "cancelado" ? "PDI cancelado" : "Concluiu o PDI", detail: plan.title, href: planHref(plan.id) });
    }
  }
  if (planRows.length) {
    const { data: done, error } = await ctx.db
      .from("hr_pdi_actions")
      .select("id, plan_id, title, completed_at")
      .in("plan_id", planRows.map((plan) => plan.id))
      .gte("completed_at", sinceIso);
    if (error) failed("ações concluídas", error);
    for (const action of (done ?? []) as Array<{ id: string; plan_id: string; title: string; completed_at: string }>) {
      timeline.push({ id: `pa-${action.id}`, at: action.completed_at, kind: "pdi", title: "Concluiu uma ação do PDI", detail: action.title, href: planHref(action.plan_id) });
    }
  }

  for (const row of (reviewRows.data ?? []) as unknown as Array<{
    id: string;
    manager_employee_id: string | null;
    self_submitted_at: string | null;
    manager_submitted_at: string | null;
    released_at: string | null;
    received_at: string | null;
    hr_review_cycles: { name: string } | null;
  }>) {
    const cycle = row.hr_review_cycles?.name ?? "Avaliação";
    const result = viewer.canOpenReview && (ctx.isHr || ctx.employeeId === row.manager_employee_id) ? `/avaliacao/${row.id}/resultado` : null;
    const steps: Array<[string | null, string]> = [
      [row.self_submitted_at, "Enviou a autoavaliação"],
      [row.manager_submitted_at, "Avaliação do gestor enviada"],
      [row.released_at, "Resultado liberado"],
      [row.received_at, "Confirmou a devolutiva"],
    ];
    for (const [at, title] of steps) {
      if (at && at >= sinceIso) timeline.push({ id: `r-${row.id}-${title}`, at, kind: "avaliacao", title, detail: cycle, href: result });
    }
  }

  for (const post of (posts.data ?? []) as Array<{ id: string; kind: string; topic: string | null; employee_id: string | null; author_employee_id: string | null; celebrated_on: string | null; publish_at: string | null; created_at: string }>) {
    const own = post.employee_id === memberId && CELEBRATION_TITLES[post.kind];
    timeline.push({
      id: `c-${post.id}`,
      at: post.publish_at ?? post.created_at,
      kind: "celebracao",
      title: own ? (CELEBRATION_TITLES[post.kind] as string) : post.author_employee_id === memberId ? "Publicou no mural" : `Celebrado por ${nameOf(post.author_employee_id)}`,
      detail: post.topic === "conquista" ? "Conquista" : post.topic === "aviso" ? "Aviso" : null,
      href: CELEB_HR_ONLY && !ctx.isHr ? null : "/celebracoes",
    });
  }

  timeline.sort((a, b) => b.at.localeCompare(a.at));
  return { member, timeline: timeline.slice(0, 150), hidden_feedbacks: hidden, notes, since };
}

const noteSchema = z.object({ body: z.string().trim().min(1, "Escreva a anotação.").max(8000, "Anotação longa demais (até 8.000 caracteres).") });

export async function createNote(memberId: string, input: unknown): Promise<ManagerNote> {
  parse(uuid, memberId);
  const { body } = parse(noteSchema, input);
  const ctx = await resolveCtx();
  assertCanSee(ctx, memberId);
  const { data, error } = await ctx.db
    .from("hr_manager_notes")
    .insert({ employee_id: memberId, author_user_id: ctx.userId, author_employee_id: ctx.employeeId, body })
    .select("id, body, created_at, updated_at")
    .single();
  if (error) failed("gravar anotação", error);
  return data as ManagerNote;
}

async function ownNote(ctx: Ctx, id: string) {
  parse(uuid, id);
  const { data, error } = await ctx.db.from("hr_manager_notes").select("id, author_user_id").eq("id", id).maybeSingle();
  if (error) failed("anotação", error);
  if (!data || data.author_user_id !== ctx.userId) throw new RhHttpError("Anotação não encontrada.", 404, "NOT_FOUND");
}

export async function updateNote(id: string, input: unknown): Promise<ManagerNote> {
  const { body } = parse(noteSchema, input);
  const ctx = await resolveCtx();
  await ownNote(ctx, id);
  const { data, error } = await ctx.db
    .from("hr_manager_notes")
    .update({ body, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("author_user_id", ctx.userId)
    .select("id, body, created_at, updated_at")
    .single();
  if (error) failed("editar anotação", error);
  return data as ManagerNote;
}

export async function deleteNote(id: string): Promise<void> {
  const ctx = await resolveCtx();
  await ownNote(ctx, id);
  const { error } = await ctx.db.from("hr_manager_notes").delete().eq("id", id).eq("author_user_id", ctx.userId);
  if (error) failed("apagar anotação", error);
}

// ---------------------------------------------------------------------------
// Gestão (RH): cobertura de cada gestor com a equipe direta.
// ---------------------------------------------------------------------------

export async function getHrOverview(): Promise<TeamHrOverview> {
  const ctx = await requireHr();
  const settingsRow = await loadSettings(ctx.db);
  const { digest_last_sent_at, ...settings } = settingsRow;
  const now = new Date();
  const today = todayInBrasilia(now);
  const active = [...ctx.links.values()].filter((link) => link.is_active && ctx.people.get(link.id)?.is_active);
  const withManager = active.filter((link) => link.manager_employee_id).map((link) => link.id);
  const data = await loadDataset(ctx.db, withManager, ctx.links, settings, now);
  const base = scopeOf(ctx, null);

  const rows: LeaderCoverageRow[] = leadersOf(ctx).map((leader) => {
    // Os sinais saem como se o próprio gestor estivesse vendo (o que é ação dele).
    const viewer: ViewerScope = { ...base, employeeId: leader.id, ownerId: leader.id };
    const members = withManager
      .filter((id) => ctx.links.get(id)?.manager_employee_id === leader.id)
      .map((id) => buildMember(ctx, id, "direto", data, viewer, settings, today));
    const stats = teamStats(members, settings.feedback_days);
    const lastDays = members.map((member) => member.facts.one_on_one.days_since).filter((value): value is number => value !== null);
    const { direct: _direct, ...person } = leader;
    return {
      leader: person,
      direct: members.length,
      one_on_one_ok: stats.one_on_one_ok,
      feedback_ok: stats.feedback_ok,
      pdi_ok: stats.pdi_ok,
      with_alerts: stats.with_alerts,
      last_one_on_one_days: lastDays.length ? Math.min(...lastDays) : null,
    };
  });

  const all = withManager.map((id) => data.facts.get(id) as MemberFacts);
  return {
    settings,
    rows: rows.filter((row) => row.direct > 0),
    totals: {
      direct: all.length,
      one_on_one_ok: all.filter(isOneOnOneOk).length,
      feedback_ok: all.filter((facts) => isFeedbackOk(facts, settings.feedback_days)).length,
      pdi_ok: all.filter(isPdiOk).length,
      with_alerts: rows.reduce((sum, row) => sum + row.with_alerts, 0),
    },
    without_manager: active
      .filter((link) => !link.manager_employee_id)
      .map((link) => personOf(ctx, link.id) as PdiPerson)
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    digest_last_sent_at,
  };
}

const settingsSchema = z
  .object({ digest_bell_enabled: z.boolean().optional(), digest_email_enabled: z.boolean().optional() })
  .refine((value) => Object.keys(value).length > 0, "Nada para salvar.");

export async function saveSettings(input: unknown): Promise<void> {
  const data = parse(settingsSchema, input);
  const ctx = await requireHr();
  const { error } = await ctx.db
    .from("hr_team_panel_settings")
    .upsert({ id: true, ...data, updated_at: new Date().toISOString(), updated_by: ctx.userId }, { onConflict: "id" });
  if (error) failed("salvar configurações", error);
}

/** Para o resumo semanal: os mesmos fatos e regras, sem sessão. */
export const internals = { loadSettings, buildMember, relationOf, leadersOf };
