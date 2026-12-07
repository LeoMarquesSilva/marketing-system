import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { loadPeopleDirectory } from "@/lib/rh/people-directory";
import { daysAgo } from "@/lib/rh/feedback/rules";
import { todayInBrasilia } from "@/lib/rh/pdi/progress";
import type { PdiPerson } from "@/lib/rh/pdi/types";
import { RhHttpError, requireHrManager } from "@/lib/rh/qualifications/server";
import { createRhServiceClient, toPerson, UNKNOWN_PERSON } from "@/lib/rh/team-context";
import { sanitizeInterview } from "./interview";
import {
  buildManagerTree,
  groupOf,
  headcountAt,
  monthlySeries,
  monthsBetween,
  periodRange,
  summarizeInterviews,
  tenureBand,
  tenureMonths,
  turnoverRate,
  type HeadcountRow,
} from "./rules";
import {
  GROUP_LABEL,
  TENURE_LABEL,
  type AccessOverview,
  type BreakdownRow,
  type InterviewAnswers,
  type ManagerTree,
  type PeriodKey,
  type Rehire,
  type TenureBand,
  type TerminationKind,
  type TerminationReason,
  type TerminationRecord,
  type TurnoverOverview,
} from "./types";

/**
 * Desligamentos e turnover (docs/feedz/proposta-gestao-pessoas.md). Só RH e admin (decisão 4).
 * A situação ativo/inativo continua vindo do VIOS; aqui ficam o último dia, o tipo, o motivo e a entrevista.
 */

type Db = SupabaseClient;

const ACCESS_LIMIT_DAYS = 30;

function failed(context: string, error: unknown): never {
  console.error(`[desligamentos] ${context}:`, error);
  throw new RhHttpError("Falha ao consultar os desligamentos.", 500, "QUERY_FAILED");
}

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new RhHttpError(parsed.error.issues[0]?.message ?? "Dados inválidos.", 400, "INVALID_INPUT");
  return parsed.data;
}

async function context() {
  const manager = await requireHrManager();
  return { db: createRhServiceClient(), userId: manager.profileId };
}

interface EmployeeRow {
  id: string;
  user_id: string | null;
  email: string | null;
  department: string | null;
  position: string | null;
  admission_date: string | null;
  is_active: boolean;
  is_automation: boolean | null;
  manager_employee_id: string | null;
}

async function loadEmployees(db: Db): Promise<EmployeeRow[]> {
  const { data, error } = await db
    .from("hr_employees")
    .select("id, user_id, email, department, position, admission_date, is_active, is_automation, manager_employee_id");
  if (error) failed("cadastro", error);
  return ((data ?? []) as EmployeeRow[]).filter((row) => !row.is_automation);
}

async function loadPeople(db: Db): Promise<Map<string, PdiPerson>> {
  const directory = await loadPeopleDirectory(db, "desligamentos");
  return new Map(directory.map((person) => [person.id, toPerson(person)]));
}

async function loadReasons(db: Db): Promise<TerminationReason[]> {
  const { data, error } = await db.from("hr_termination_reasons").select("id, name, sort_order, is_active").order("sort_order").order("name");
  if (error) failed("motivos", error);
  return (data ?? []) as TerminationReason[];
}

interface TerminationRow {
  id: string;
  employee_id: string;
  last_day: string;
  kind: TerminationKind | null;
  reason_id: string | null;
  regrettable: boolean | null;
  rehire: Rehire | null;
  notes: string | null;
  department: string | null;
  position: string | null;
  manager_employee_id: string | null;
  admission_date: string | null;
  interview: InterviewAnswers | null;
  interview_at: string | null;
  source: "orqestrai" | "feedz";
}

const TERMINATION_SELECT =
  "id, employee_id, last_day, kind, reason_id, regrettable, rehire, notes, department, position, manager_employee_id, admission_date, interview, interview_at, source";

async function loadTerminations(db: Db): Promise<TerminationRow[]> {
  const { data, error } = await db.from("hr_terminations").select(TERMINATION_SELECT).order("last_day", { ascending: false }).limit(2000);
  if (error) failed("desligamentos", error);
  return (data ?? []) as TerminationRow[];
}

function personOrUnknown(people: Map<string, PdiPerson>, id: string | null): PdiPerson {
  return (id && people.get(id)) || { ...UNKNOWN_PERSON, id: id ?? "" };
}

function toRecord(row: TerminationRow, people: Map<string, PdiPerson>, reasons: Map<string, string>, today: string): TerminationRecord {
  const months = tenureMonths(row.admission_date, row.last_day);
  return {
    id: row.id,
    person: personOrUnknown(people, row.employee_id),
    last_day: row.last_day,
    kind: row.kind,
    group: groupOf(row.kind),
    reason: row.reason_id && reasons.has(row.reason_id) ? { id: row.reason_id, name: reasons.get(row.reason_id) as string } : null,
    regrettable: row.regrettable,
    rehire: row.rehire,
    notes: row.notes,
    department: row.department,
    position: row.position,
    manager: row.manager_employee_id ? personOrUnknown(people, row.manager_employee_id) : null,
    admission_date: row.admission_date,
    tenure_months: months,
    tenure_band: tenureBand(months),
    interview: row.interview,
    interview_at: row.interview_at,
    source: row.source,
    upcoming: row.last_day > today,
  };
}

function breakdown(records: TerminationRecord[], keyOf: (record: TerminationRecord) => { key: string; label: string; person?: PdiPerson | null } | null): BreakdownRow[] {
  const map = new Map<string, BreakdownRow>();
  for (const record of records) {
    const item = keyOf(record) ?? { key: "nao_informado", label: "Não informado" };
    const row = map.get(item.key) ?? { key: item.key, label: item.label, person: item.person ?? null, total: 0, voluntary: 0 };
    row.total += 1;
    if (record.group === "voluntario") row.voluntary += 1;
    map.set(item.key, row);
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "pt-BR"));
}

const PERIODS: PeriodKey[] = ["12m", "ano", "ano_anterior", "tudo"];

export async function getTurnoverOverview(periodParam?: string | null): Promise<TurnoverOverview> {
  const { db } = await context();
  const today = todayInBrasilia();
  const key: PeriodKey = PERIODS.includes(periodParam as PeriodKey) ? (periodParam as PeriodKey) : "12m";
  const [employees, people, reasons, rows] = await Promise.all([loadEmployees(db), loadPeople(db), loadReasons(db), loadTerminations(db)]);

  // Um registro por pessoa vale para a conta (o mais recente; recontratação cria outro).
  const latestByEmployee = new Map<string, TerminationRow>();
  for (const row of rows) if (!latestByEmployee.has(row.employee_id)) latestByEmployee.set(row.employee_id, row);
  const headcountRows: HeadcountRow[] = employees.map((employee) => ({
    admission_date: employee.admission_date,
    is_active: employee.is_active,
    last_day: latestByEmployee.get(employee.id)?.last_day ?? null,
  }));

  const firstDate = employees.reduce<string | null>((min, row) => (row.admission_date && (!min || row.admission_date < min) ? row.admission_date : min), null);
  const range = periodRange(key, today, rows.at(-1)?.last_day ?? firstDate);
  const reasonNames = new Map(reasons.map((reason) => [reason.id, reason.name]));
  const all = rows.map((row) => toRecord(row, people, reasonNames, today));
  const inPeriod = all.filter((record) => record.last_day >= range.start && record.last_day <= range.end);
  const done = inPeriod.filter((record) => !record.upcoming);

  const startCount = headcountAt(headcountRows, range.start);
  const endCount = headcountAt(headcountRows, range.end);
  const admissions = employees.filter((row) => row.admission_date && row.admission_date >= range.start && row.admission_date <= range.end).length;
  const count = (group: string) => done.filter((record) => record.group === group).length;

  const registered = new Set(rows.map((row) => row.employee_id));
  const unregistered = employees
    .filter((row) => !row.is_active && !registered.has(row.id))
    .map((row) => ({ ...personOrUnknown(people, row.id), admission_date: row.admission_date }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  const interview = summarizeInterviews(done);
  const stay = done
    .filter((record) => typeof record.interview?.teria_ficado === "string")
    .map((record) => ({ id: record.id, person: record.person, text: record.interview?.teria_ficado as string, last_day: record.last_day }));

  const tenureOrder: TenureBand[] = ["ate_6m", "6_12m", "1_2a", "2_5a", "5a_mais"];
  const byTenure = breakdown(done, (record) => (record.tenure_band ? { key: record.tenure_band, label: TENURE_LABEL[record.tenure_band] } : null)).sort(
    (a, b) => tenureOrder.indexOf(a.key as TenureBand) - tenureOrder.indexOf(b.key as TenureBand)
  );

  return {
    period: { key, ...range },
    today,
    summary: {
      terminations: done.length,
      admissions,
      rate: turnoverRate(done.length, startCount, endCount),
      headcount_start: startCount,
      headcount_end: endCount,
      voluntary: count("voluntario"),
      involuntary: count("involuntario"),
      agreement: count("acordo"),
      other: count("outro"),
      not_informed: count("nao_informado"),
      regrettable: done.filter((record) => record.regrettable).length,
    },
    months: monthlySeries(monthsBetween(range.start, range.end), headcountRows, done, today),
    by_department: breakdown(done, (record) => (record.department ? { key: record.department, label: record.department } : null)),
    by_manager: breakdown(done, (record) => (record.manager ? { key: record.manager.id, label: record.manager.name, person: record.manager } : null)),
    by_tenure: byTenure,
    by_reason: breakdown(done, (record) => (record.reason ? { key: record.reason.id, label: record.reason.name } : null)),
    records: inPeriod.concat(all.filter((record) => record.upcoming && !inPeriod.includes(record))),
    unregistered,
    reasons,
    interview: { ...interview, stay },
    people: employees
      .filter((row) => row.is_active || !registered.has(row.id))
      .map((row) => personOrUnknown(people, row.id))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
  };
}

// ---------------------------------------------------------------------------
// Registro, entrevista e motivos.
// ---------------------------------------------------------------------------

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe o último dia.");

const terminationSchema = z.object({
  id: z.string().uuid().optional(),
  employee_id: z.string().uuid("Escolha a pessoa."),
  last_day: isoDate,
  kind: z.enum(["pedido_demissao", "dispensa", "comum_acordo", "fim_contrato", "outro"]).nullable(),
  reason_id: z.string().uuid().nullable(),
  regrettable: z.boolean().nullable(),
  rehire: z.enum(["sim", "nao", "talvez"]).nullable(),
  notes: z.string().trim().max(4000, "Observação longa demais.").nullable(),
});

export async function saveTermination(input: unknown): Promise<{ id: string }> {
  const data = parse(terminationSchema, input);
  const { db, userId } = await context();
  const { data: employee, error } = await db
    .from("hr_employees")
    .select("id, department, position, admission_date, manager_employee_id, is_automation")
    .eq("id", data.employee_id)
    .maybeSingle();
  if (error) failed("colaborador", error);
  if (!employee || employee.is_automation) throw new RhHttpError("Colaborador não encontrado.", 404, "NOT_FOUND");
  if (employee.admission_date && data.last_day < (employee.admission_date as string)) {
    throw new RhHttpError("O último dia é antes da admissão.", 400, "INVALID_INPUT");
  }
  const now = new Date().toISOString();
  // "Lamentada?" só existe no pedido de demissão.
  const payload = {
    employee_id: data.employee_id,
    last_day: data.last_day,
    kind: data.kind,
    reason_id: data.reason_id,
    regrettable: data.kind === "pedido_demissao" ? data.regrettable : null,
    rehire: data.rehire,
    notes: data.notes || null,
    updated_by: userId,
    updated_at: now,
  };
  let id = data.id;
  if (id) {
    const { error: updateError } = await db.from("hr_terminations").update(payload).eq("id", id);
    if (updateError) failed("editar desligamento", updateError);
  } else {
    const { data: created, error: insertError } = await db
      .from("hr_terminations")
      .insert({
        ...payload,
        // Retrato do dia da saída.
        department: employee.department,
        position: employee.position,
        manager_employee_id: employee.manager_employee_id,
        admission_date: employee.admission_date,
        created_by: userId,
      })
      .select("id")
      .single();
    if (insertError) failed("registrar desligamento", insertError);
    id = created.id as string;
  }
  // A data de desligamento do cadastro acompanha o registro (a situação ativo/inativo vem do VIOS).
  const { error: dateError } = await db.from("hr_employees").update({ termination_date: data.last_day, updated_at: now }).eq("id", data.employee_id);
  if (dateError) console.error("[desligamentos] data no cadastro:", dateError);
  // O aviso "agora está inativo no VIOS" traz o botão Registrar desligamento: registrado, o aviso sai da lista.
  const { error: noticeError } = await db
    .from("hr_onboarding_notifications")
    .update({ resolved_at: now, resolved_by: userId })
    .eq("employee_id", data.employee_id)
    .eq("event_type", "status_changed")
    .eq("new_is_active", false)
    .is("resolved_at", null);
  if (noticeError) console.error("[desligamentos] aviso do VIOS:", noticeError);
  return { id: id as string };
}

export async function deleteTermination(id: string): Promise<void> {
  parse(z.string().uuid(), id);
  const { db } = await context();
  const { data: row, error } = await db.from("hr_terminations").select("employee_id, last_day").eq("id", id).maybeSingle();
  if (error) failed("desligamento", error);
  if (!row) throw new RhHttpError("Registro não encontrado.", 404, "NOT_FOUND");
  const { error: deleteError } = await db.from("hr_terminations").delete().eq("id", id);
  if (deleteError) failed("apagar desligamento", deleteError);
  await db.from("hr_employees").update({ termination_date: null }).eq("id", row.employee_id).eq("termination_date", row.last_day);
}

export async function saveInterview(id: string, input: unknown): Promise<{ interview: InterviewAnswers | null; interview_at: string | null }> {
  parse(z.string().uuid(), id);
  const answers = sanitizeInterview(parse(z.record(z.string(), z.unknown()), input));
  const { db, userId } = await context();
  const at = answers ? new Date().toISOString() : null;
  const { error } = await db
    .from("hr_terminations")
    .update({ interview: answers, interview_at: at, interview_by: answers ? userId : null, updated_at: new Date().toISOString(), updated_by: userId })
    .eq("id", id);
  if (error) failed("entrevista", error);
  return { interview: answers, interview_at: at };
}

const reasonSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Nome curto demais.").max(80, "Nome longo demais."),
  is_active: z.boolean().default(true),
});

export async function saveReason(input: unknown): Promise<TerminationReason> {
  const data = parse(reasonSchema, input);
  const { db } = await context();
  if (data.id) {
    const { data: row, error } = await db.from("hr_termination_reasons").update({ name: data.name, is_active: data.is_active }).eq("id", data.id).select("id, name, sort_order, is_active").single();
    if (error) failed("editar motivo", error);
    return row as TerminationReason;
  }
  const { data: last } = await db.from("hr_termination_reasons").select("sort_order").lt("sort_order", 999).order("sort_order", { ascending: false }).limit(1);
  const { data: row, error } = await db
    .from("hr_termination_reasons")
    .insert({ name: data.name, sort_order: ((last?.[0]?.sort_order as number | undefined) ?? 0) + 10 })
    .select("id, name, sort_order, is_active")
    .single();
  if (error) {
    if ((error as { code?: string }).code === "23505") throw new RhHttpError("Já existe um motivo com esse nome.", 409, "DUPLICATE");
    failed("novo motivo", error);
  }
  return row as TerminationReason;
}

// ---------------------------------------------------------------------------
// Quem não acessa e organograma por gestor direto.
// ---------------------------------------------------------------------------

export async function getAccessOverview(): Promise<AccessOverview> {
  const { db } = await context();
  const [employees, people] = await Promise.all([loadEmployees(db), loadPeople(db)]);
  const active = employees.filter((row) => row.is_active);
  const userIds = active.map((row) => row.user_id).filter(Boolean) as string[];
  const { data: users, error } = userIds.length
    ? await db.from("users").select("id, email, last_seen_at").in("id", userIds)
    : { data: [], error: null };
  if (error) failed("acessos", error);
  const byUser = new Map(((users ?? []) as Array<{ id: string; email: string | null; last_seen_at: string | null }>).map((row) => [row.id, row]));
  const now = new Date();
  const rows = active
    .map((row) => {
      const user = row.user_id ? byUser.get(row.user_id) : undefined;
      return {
        person: personOrUnknown(people, row.id),
        email: user?.email ?? row.email ?? null,
        last_seen_at: user?.last_seen_at ?? null,
        days: user?.last_seen_at ? daysAgo(user.last_seen_at, now) : null,
        has_user: Boolean(user),
      };
    })
    .sort((a, b) => {
      const rank = (row: typeof a) => (!row.has_user ? 3 : row.days === null ? 2 : 1);
      return rank(b) - rank(a) || (b.days ?? 0) - (a.days ?? 0) || a.person.name.localeCompare(b.person.name, "pt-BR");
    });
  return { today: todayInBrasilia(now), rows, limit_days: ACCESS_LIMIT_DAYS };
}

export async function getManagerTree(): Promise<ManagerTree> {
  const { db } = await context();
  const [employees, people] = await Promise.all([loadEmployees(db), loadPeople(db)]);
  const active = employees.filter((row) => row.is_active && people.has(row.id));
  const managerOf = new Map(active.map((row) => [row.id, row.manager_employee_id]));
  const tree = buildManagerTree(
    active.map((row) => people.get(row.id) as PdiPerson),
    (id) => managerOf.get(id) ?? null
  );
  return tree;
}

/** Rótulo do agrupamento, para a exportação. */
export const groupLabel = (group: keyof typeof GROUP_LABEL) => GROUP_LABEL[group];
