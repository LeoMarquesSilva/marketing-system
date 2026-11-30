import "server-only";

import { createOpenAI } from "@ai-sdk/openai";
import { generateObject } from "ai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { REVIEW_HR_ONLY } from "@/lib/access-control";
import { notifyEmployees } from "@/lib/notifications/server";
import { openAIKey } from "@/lib/openai-keys";
import { OPENAI_DEFAULT_MODEL, openAIGenerationOptions } from "@/lib/openai-models";
import { viewerRole } from "@/lib/rh/feedback/rules";
import type { FeedbackKind, FeedbackVisibility } from "@/lib/rh/feedback/types";
import { CIVIL_LABELS, type CivilKey } from "@/lib/rh/pdi/civil";
import { averageProgress, todayInBrasilia } from "@/lib/rh/pdi/progress";
import type { PdiPerson } from "@/lib/rh/pdi/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";
import { personOf, resolveTeamContext, type TeamContext } from "@/lib/rh/team-context";
import {
  averageByValue,
  canGoBack,
  criteriaFor,
  distribution,
  lowestCriteria,
  missingForSubmit,
  nextStatus,
  normalizeScale,
  normalizeSettings,
  simpleAverage,
  stepState,
  weightedAverage,
} from "./rules";
import {
  DEFAULT_REVIEW_SETTINGS,
  DEFAULT_SCALE,
  REVIEW_STATUS_LABELS,
  type CommitteeDetail,
  type CommitteeSummary,
  type CycleCriterion,
  type CycleStats,
  type HrReviewOverview,
  type MyCycleView,
  type MyReviewOverview,
  type ParticipantSummary,
  type ReviewAnalytics,
  type ReviewAnswer,
  type ReviewCriterion,
  type ReviewCycle,
  type ReviewEvidence,
  type ReviewForm,
  type ReviewResult,
  type ReviewStatus,
  type ReviewerType,
} from "./types";

type Ctx = TeamContext;
type Db = SupabaseClient;

function failed(context: string, error: unknown): never {
  console.error(`[avaliacao] ${context}:`, error);
  throw new RhHttpError("Falha ao consultar a avaliação.", 500, "QUERY_FAILED");
}

function resolveCtx(): Promise<Ctx> {
  return resolveTeamContext("avaliacao", ({ isHr }) => {
    if (REVIEW_HR_ONLY && !isHr) {
      throw new RhHttpError("A avaliação ainda está em teste e só abre para Pessoas e Cultura e administradores.", 403, "FORBIDDEN");
    }
  });
}

async function requireHr(): Promise<Ctx> {
  const ctx = await resolveCtx();
  if (!ctx.isHr) throw new RhHttpError("Você não tem acesso à gestão da avaliação.", 403, "FORBIDDEN");
  return ctx;
}

function requireEmployee(ctx: Ctx): string {
  if (!ctx.employeeId) throw new RhHttpError("Seu usuário ainda não está ligado a um cadastro de colaborador. Fale com Pessoas e Cultura.", 400, "NO_EMPLOYEE");
  return ctx.employeeId;
}

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new RhHttpError(parsed.error.issues[0]?.message ?? "Dados inválidos.", 400, "INVALID_INPUT");
  return parsed.data;
}

const firstName = (person: PdiPerson | null) => (person?.name ?? "Alguém").split(" ")[0];
const shortDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}` : iso;
};

// ---------------------------------------------------------------------------
// Leitura base.
// ---------------------------------------------------------------------------

const CYCLE_SELECT =
  "id, name, description, period_start, period_end, self_due, manager_due, status, scale, settings, opened_at, calibration_started_at, results_started_at, closed_at, created_at";

function toCycle(row: Record<string, unknown>): ReviewCycle {
  return {
    id: row.id as string,
    name: row.name as string,
    description: (row.description as string | null) ?? null,
    period_start: row.period_start as string,
    period_end: row.period_end as string,
    self_due: row.self_due as string,
    manager_due: row.manager_due as string,
    status: row.status as ReviewStatus,
    scale: normalizeScale(row.scale),
    settings: normalizeSettings(row.settings),
    opened_at: (row.opened_at as string | null) ?? null,
    calibration_started_at: (row.calibration_started_at as string | null) ?? null,
    results_started_at: (row.results_started_at as string | null) ?? null,
    closed_at: (row.closed_at as string | null) ?? null,
    created_at: row.created_at as string,
  };
}

async function loadCycle(db: Db, id: string): Promise<ReviewCycle> {
  const { data, error } = await db.from("hr_review_cycles").select(CYCLE_SELECT).eq("id", id).maybeSingle();
  if (error) failed("ciclo", error);
  if (!data) throw new RhHttpError("Ciclo não encontrado.", 404, "NOT_FOUND");
  return toCycle(data);
}

async function loadCycleCriteria(db: Db, cycleIds: string[]): Promise<Map<string, CycleCriterion[]>> {
  const map = new Map<string, CycleCriterion[]>();
  if (!cycleIds.length) return map;
  const { data, error } = await db
    .from("hr_review_cycle_criteria")
    .select("id, cycle_id, name, description, civil_value, audience, weight, sort_order")
    .in("cycle_id", cycleIds)
    .order("sort_order");
  if (error) failed("critérios do ciclo", error);
  for (const row of data ?? []) {
    const list = map.get(row.cycle_id as string) ?? [];
    list.push({
      id: row.id as string,
      name: row.name as string,
      description: (row.description as string) ?? "",
      civil_value: row.civil_value as CivilKey,
      audience: row.audience as CycleCriterion["audience"],
      weight: Number(row.weight) || 1,
      sort_order: Number(row.sort_order) || 0,
    });
    map.set(row.cycle_id as string, list);
  }
  return map;
}

interface ParticipantRow {
  id: string;
  cycle_id: string;
  employee_id: string;
  manager_employee_id: string | null;
  is_leader: boolean;
  self_submitted_at: string | null;
  manager_submitted_at: string | null;
  final_score: number | null;
  released_at: string | null;
  received_at: string | null;
}

const PARTICIPANT_SELECT =
  "id, cycle_id, employee_id, manager_employee_id, is_leader, self_submitted_at, manager_submitted_at, final_score, released_at, received_at";

function toParticipantRow(row: Record<string, unknown>): ParticipantRow {
  return {
    id: row.id as string,
    cycle_id: row.cycle_id as string,
    employee_id: row.employee_id as string,
    manager_employee_id: (row.manager_employee_id as string | null) ?? null,
    is_leader: Boolean(row.is_leader),
    self_submitted_at: (row.self_submitted_at as string | null) ?? null,
    manager_submitted_at: (row.manager_submitted_at as string | null) ?? null,
    final_score: row.final_score === null || row.final_score === undefined ? null : Number(row.final_score),
    released_at: (row.released_at as string | null) ?? null,
    received_at: (row.received_at as string | null) ?? null,
  };
}

interface AnswerRow extends ReviewAnswer {
  participant_id: string;
  reviewer_type: ReviewerType;
}

const ANSWER_SELECT = "participant_id, criterion_id, reviewer_type, score, comment, ai_assisted, original_score, calibrated_at, calibration_note";

function toAnswer(row: Record<string, unknown>): AnswerRow {
  return {
    participant_id: row.participant_id as string,
    criterion_id: row.criterion_id as string,
    reviewer_type: row.reviewer_type as ReviewerType,
    score: row.score === null || row.score === undefined ? null : Number(row.score),
    comment: (row.comment as string | null) ?? null,
    ai_assisted: Boolean(row.ai_assisted),
    original_score: row.original_score === null || row.original_score === undefined ? null : Number(row.original_score),
    calibrated_at: (row.calibrated_at as string | null) ?? null,
    calibration_note: (row.calibration_note as string | null) ?? null,
  };
}

async function loadAnswers(db: Db, participantIds: string[]): Promise<AnswerRow[]> {
  if (!participantIds.length) return [];
  const rows: AnswerRow[] = [];
  // Em lotes: um ciclo inteiro passa de mil linhas (48 pessoas × 14 critérios × 2).
  for (let index = 0; index < participantIds.length; index += 40) {
    const slice = participantIds.slice(index, index + 40);
    const { data, error } = await db.from("hr_review_answers").select(ANSWER_SELECT).in("participant_id", slice).limit(5000);
    if (error) failed("respostas", error);
    rows.push(...(data ?? []).map(toAnswer));
  }
  return rows;
}

async function loadCommittees(db: Db, ctx: Ctx, cycleIds: string[]): Promise<CommitteeSummary[]> {
  if (!cycleIds.length) return [];
  const { data, error } = await db
    .from("hr_review_committees")
    .select("id, cycle_id, name, status, facilitator_employee_id, closed_at")
    .in("cycle_id", cycleIds)
    .order("created_at");
  if (error) failed("comitês", error);
  const ids = (data ?? []).map((row) => row.id as string);
  const [members, participants] = ids.length
    ? await Promise.all([
        db.from("hr_review_committee_members").select("committee_id, employee_id").in("committee_id", ids),
        db.from("hr_review_committee_participants").select("committee_id, participant_id").in("committee_id", ids),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (members.error) failed("membros do comitê", members.error);
  if (participants.error) failed("pauta do comitê", participants.error);
  return (data ?? []).map((row) => ({
    id: row.id as string,
    cycle_id: row.cycle_id as string,
    name: row.name as string,
    status: row.status as CommitteeSummary["status"],
    facilitator: personOf(ctx, (row.facilitator_employee_id as string | null) ?? null),
    members: (members.data ?? [])
      .filter((member) => member.committee_id === row.id)
      .map((member) => personOf(ctx, member.employee_id as string))
      .filter((person): person is PdiPerson => Boolean(person)),
    participant_ids: (participants.data ?? []).filter((item) => item.committee_id === row.id).map((item) => item.participant_id as string),
    closed_at: (row.closed_at as string | null) ?? null,
  }));
}

function summarize(
  ctx: Ctx,
  row: ParticipantRow,
  answers: AnswerRow[],
  committees: CommitteeSummary[],
): ParticipantSummary {
  const mine = answers.filter((answer) => answer.participant_id === row.id);
  const committee = committees.find((item) => item.participant_ids.includes(row.id)) ?? null;
  return {
    id: row.id,
    cycle_id: row.cycle_id,
    person: personOf(ctx, row.employee_id) as PdiPerson,
    manager: personOf(ctx, row.manager_employee_id),
    is_leader: row.is_leader,
    self_state: stepState(row.self_submitted_at, mine.filter((answer) => answer.reviewer_type === "auto")),
    manager_state: stepState(row.manager_submitted_at, mine.filter((answer) => answer.reviewer_type === "gestor")),
    self_submitted_at: row.self_submitted_at,
    manager_submitted_at: row.manager_submitted_at,
    final_score: row.final_score,
    released_at: row.released_at,
    received_at: row.received_at,
    committee: committee ? { id: committee.id, name: committee.name, status: committee.status } : null,
  };
}

/** Quem a pessoa é para aquele participante (o papel decide o que ela vê). */
type Access = "self" | "manager" | "committee" | "rh";

async function participantAccess(ctx: Ctx, row: ParticipantRow): Promise<Access[]> {
  const access: Access[] = [];
  if (ctx.employeeId && row.employee_id === ctx.employeeId) access.push("self");
  if (ctx.employeeId && row.manager_employee_id === ctx.employeeId) access.push("manager");
  if (ctx.employeeId) {
    const { data } = await ctx.db
      .from("hr_review_committee_participants")
      .select("committee_id, hr_review_committees!inner(facilitator_employee_id, hr_review_committee_members(employee_id))")
      .eq("participant_id", row.id)
      .maybeSingle();
    const committee = (data as { hr_review_committees?: { facilitator_employee_id: string | null; hr_review_committee_members?: Array<{ employee_id: string }> } } | null)
      ?.hr_review_committees;
    if (committee && (committee.facilitator_employee_id === ctx.employeeId || committee.hr_review_committee_members?.some((member) => member.employee_id === ctx.employeeId))) {
      access.push("committee");
    }
  }
  if (ctx.isHr) access.push("rh");
  return access;
}

async function loadParticipant(ctx: Ctx, id: string): Promise<{ row: ParticipantRow; cycle: ReviewCycle; criteria: CycleCriterion[]; access: Access[] }> {
  parse(uuid, id);
  const { data, error } = await ctx.db.from("hr_review_participants").select(PARTICIPANT_SELECT).eq("id", id).maybeSingle();
  if (error) failed("participante", error);
  if (!data) throw new RhHttpError("Avaliação não encontrada.", 404, "NOT_FOUND");
  const row = toParticipantRow(data);
  const [cycle, criteriaMap, access] = await Promise.all([loadCycle(ctx.db, row.cycle_id), loadCycleCriteria(ctx.db, [row.cycle_id]), participantAccess(ctx, row)]);
  if (!access.length) throw new RhHttpError("Você não tem acesso a esta avaliação.", 403, "FORBIDDEN");
  const criteria = criteriaFor(criteriaMap.get(row.cycle_id) ?? [], row.is_leader, cycle.settings);
  return { row, cycle, criteria, access };
}

// ---------------------------------------------------------------------------
// Minhas avaliações.
// ---------------------------------------------------------------------------

export async function getMyOverview(): Promise<MyReviewOverview> {
  const ctx = await resolveCtx();
  const me = ctx.employeeId;
  if (!me) return { me: null, isHr: ctx.isHr, active: [], history: [] };

  const { data: cycleRows, error } = await ctx.db
    .from("hr_review_cycles")
    .select(CYCLE_SELECT)
    .neq("status", "rascunho")
    .order("period_end", { ascending: false })
    .limit(20);
  if (error) failed("ciclos", error);
  const cycles = (cycleRows ?? []).map(toCycle);
  const activeCycles = cycles.filter((cycle) => cycle.status !== "encerrado");
  const activeIds = activeCycles.map((cycle) => cycle.id);

  const [mineResult, teamResult, committees] = await Promise.all([
    ctx.db.from("hr_review_participants").select(PARTICIPANT_SELECT).eq("employee_id", me),
    activeIds.length
      ? ctx.db.from("hr_review_participants").select(PARTICIPANT_SELECT).eq("manager_employee_id", me).in("cycle_id", activeIds)
      : Promise.resolve({ data: [], error: null }),
    loadCommittees(ctx.db, ctx, activeIds),
  ]);
  if (mineResult.error) failed("minhas avaliações", mineResult.error);
  if (teamResult.error) failed("equipe", teamResult.error);
  const mine = (mineResult.data ?? []).map(toParticipantRow);
  const team = (teamResult.data ?? []).map(toParticipantRow);
  const myCommittees = committees.filter(
    (committee) => committee.facilitator?.id === me || committee.members.some((member) => member.id === me),
  );
  const answers = await loadAnswers(ctx.db, [...mine, ...team].map((row) => row.id));

  const active: MyCycleView[] = activeCycles
    .map((cycle) => {
      const myRow = mine.find((row) => row.cycle_id === cycle.id) ?? null;
      return {
        cycle,
        me: myRow ? summarize(ctx, myRow, answers, committees) : null,
        team: team
          .filter((row) => row.cycle_id === cycle.id)
          .map((row) => summarize(ctx, row, answers, committees))
          .sort((a, b) => a.person.name.localeCompare(b.person.name, "pt-BR")),
        committees: myCommittees.filter((committee) => committee.cycle_id === cycle.id),
      };
    })
    .filter((view) => view.me || view.team.length || view.committees.length);

  const history = mine
    .filter((row) => row.released_at)
    .map((row) => {
      const cycle = cycles.find((item) => item.id === row.cycle_id);
      return cycle ? { cycle: { id: cycle.id, name: cycle.name, period_end: cycle.period_end }, participant_id: row.id, final_score: row.final_score } : null;
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  return { me: personOf(ctx, me), isHr: ctx.isHr, active, history };
}

// ---------------------------------------------------------------------------
// Formulário (autoavaliação e gestor).
// ---------------------------------------------------------------------------

const reviewerType = z.enum(["auto", "gestor"]);

export async function getForm(participantId: string, type: ReviewerType): Promise<ReviewForm> {
  parse(reviewerType, type);
  const ctx = await resolveCtx();
  const { row, cycle, criteria, access } = await loadParticipant(ctx, participantId);
  const owner = type === "auto" ? access.includes("self") : access.includes("manager");
  if (!owner && !access.includes("rh")) throw new RhHttpError("Você não tem acesso a esta etapa.", 403, "FORBIDDEN");

  const [answers, committees] = await Promise.all([loadAnswers(ctx.db, [row.id]), loadCommittees(ctx.db, ctx, [cycle.id])]);
  const submittedAt = type === "auto" ? row.self_submitted_at : row.manager_submitted_at;
  const own = answers.filter((answer) => answer.reviewer_type === type);
  const showSelf = type === "gestor" && (cycle.settings.manager_sees_self || Boolean(row.manager_submitted_at) || !owner);
  const selfAnswers = showSelf ? answers.filter((answer) => answer.reviewer_type === "auto") : null;

  return {
    cycle,
    participant: summarize(ctx, row, answers, committees),
    type,
    criteria,
    answers: own,
    // Autoavaliação só aparece ao gestor depois que a pessoa enviou.
    self_answers: selfAnswers && row.self_submitted_at ? selfAnswers : null,
    submitted_at: submittedAt,
    can_edit: owner && cycle.status === "avaliacao" && !submittedAt,
    evidence: type === "gestor" ? await loadEvidence(ctx, row, cycle) : null,
  };
}

const answersSchema = z.object({
  answers: z
    .array(
      z.object({
        criterion_id: uuid,
        score: z.number().int().min(1).max(9).nullable(),
        comment: z.string().max(8000).nullable(),
        ai_assisted: z.boolean().optional(),
      }),
    )
    .max(60),
});

async function requireEditable(ctx: Ctx, participantId: string, type: ReviewerType) {
  const loaded = await loadParticipant(ctx, participantId);
  const owner = type === "auto" ? loaded.access.includes("self") : loaded.access.includes("manager");
  if (!owner) throw new RhHttpError(type === "auto" ? "Só a própria pessoa responde a autoavaliação." : "Só o gestor do ciclo avalia esta pessoa.", 403, "FORBIDDEN");
  if (loaded.cycle.status !== "avaliacao") throw new RhHttpError("As avaliações deste ciclo não estão abertas.", 409, "CLOSED");
  const submitted = type === "auto" ? loaded.row.self_submitted_at : loaded.row.manager_submitted_at;
  if (submitted) throw new RhHttpError("Esta avaliação já foi enviada.", 409, "SUBMITTED");
  return loaded;
}

export async function saveDraft(participantId: string, type: ReviewerType, input: unknown): Promise<void> {
  parse(reviewerType, type);
  const data = parse(answersSchema, input);
  const ctx = await resolveCtx();
  const me = requireEmployee(ctx);
  const { row, criteria } = await requireEditable(ctx, participantId, type);
  const valid = new Set(criteria.map((criterion) => criterion.id));
  const rows = data.answers
    .filter((answer) => valid.has(answer.criterion_id))
    .map((answer) => ({
      participant_id: row.id,
      criterion_id: answer.criterion_id,
      reviewer_type: type,
      reviewer_employee_id: me,
      score: answer.score,
      comment: answer.comment?.trim() ? answer.comment : null,
      ai_assisted: Boolean(answer.ai_assisted),
      updated_at: new Date().toISOString(),
    }));
  if (!rows.length) return;
  const { error } = await ctx.db.from("hr_review_answers").upsert(rows, { onConflict: "participant_id,criterion_id,reviewer_type" });
  if (error) failed("salvar rascunho", error);
}

export async function submit(participantId: string, type: ReviewerType, input: unknown): Promise<void> {
  await saveDraft(participantId, type, input);
  const ctx = await resolveCtx();
  const me = requireEmployee(ctx);
  const { row, cycle, criteria } = await requireEditable(ctx, participantId, type);
  const answers = (await loadAnswers(ctx.db, [row.id])).filter((answer) => answer.reviewer_type === type);
  const missing = missingForSubmit(criteria, answers, cycle.settings.comment_required);
  if (missing.length) {
    throw new RhHttpError(
      `Falta ${cycle.settings.comment_required ? "nota ou comentário" : "nota"} em ${missing.length === 1 ? missing[0] : `${missing.length} critérios`}.`,
      400,
      "INCOMPLETE",
    );
  }
  const now = new Date().toISOString();
  const patch: Record<string, unknown> =
    type === "auto"
      ? { self_submitted_at: now, updated_at: now }
      : {
          manager_submitted_at: now,
          manager_submitted_by: me,
          final_score: weightedAverage(criteria, new Map(answers.map((answer) => [answer.criterion_id, answer.score]))),
          updated_at: now,
        };
  const { error } = await ctx.db.from("hr_review_participants").update(patch).eq("id", row.id);
  if (error) failed("enviar", error);
  if (type === "auto" && row.manager_employee_id) {
    await notifyEmployees(ctx.db, [row.manager_employee_id], {
      kind: "avaliacao_autoavaliacao",
      title: `${firstName(personOf(ctx, row.employee_id))} enviou a autoavaliação`,
      body: `${cycle.name}: a sua avaliação vai até ${shortDate(cycle.manager_due)}.`,
      link: `/avaliacao/${row.id}?tipo=gestor`,
      actorEmployeeId: me,
    });
  }
}

// ---------------------------------------------------------------------------
// Evidências do período (decisão 6): o que o gestor pode ver, e só isso.
// ---------------------------------------------------------------------------

async function loadEvidence(ctx: Ctx, row: ParticipantRow, cycle: ReviewCycle): Promise<ReviewEvidence> {
  const employee = row.employee_id;
  const viewer = row.manager_employee_id ?? ctx.employeeId;
  const from = `${cycle.period_start}T00:00:00-03:00`;
  const to = `${cycle.period_end}T23:59:59-03:00`;
  const [feedbacks, meetings, plans] = await Promise.all([
    ctx.db
      .from("hr_feedbacks")
      .select("id, kind, visibility, from_employee_id, to_employee_id, message, civil_values, created_at, deleted_at")
      .eq("to_employee_id", employee)
      .is("deleted_at", null)
      .neq("kind", "boa_pratica")
      .gte("created_at", from)
      .lte("created_at", to)
      .order("created_at", { ascending: false })
      .limit(80),
    viewer
      ? ctx.db
          .from("hr_one_on_one_meetings")
          .select("id, starts_at, status, category_id, hr_one_on_one_categories(name)")
          .eq("leader_employee_id", viewer)
          .eq("member_employee_id", employee)
          .neq("status", "cancelada")
          .gte("starts_at", from)
          .lte("starts_at", to)
          .order("starts_at", { ascending: false })
          .limit(30)
      : Promise.resolve({ data: [], error: null }),
    ctx.db.from("hr_pdi_plans").select("id, title, status, due_date, start_date").eq("employee_id", employee).neq("status", "cancelado").order("start_date", { ascending: false }).limit(4),
  ]);
  if (feedbacks.error) failed("evidências: feedback", feedbacks.error);
  if (meetings.error) failed("evidências: 1:1", meetings.error);
  if (plans.error) failed("evidências: PDI", plans.error);

  // Mesma regra do Feedback, do ponto de vista do gestor (sem a leitura ampla do RH).
  const managerView = { employeeId: viewer, team: new Set([employee]), isHr: false, hrReadsContent: false };
  const visible = (feedbacks.data ?? []).filter((item) =>
    viewerRole(
      {
        from_employee_id: item.from_employee_id as string,
        to_employee_id: item.to_employee_id as string,
        visibility: item.visibility as FeedbackVisibility,
        kind: item.kind as FeedbackKind,
        deleted_at: null,
      },
      managerView,
    ),
  );

  const meetingIds = (meetings.data ?? []).map((item) => item.id as string);
  const [topics, actions, notes] = meetingIds.length
    ? await Promise.all([
        ctx.db.from("hr_one_on_one_topics").select("meeting_id, title").in("meeting_id", meetingIds).order("sort_order"),
        ctx.db.from("hr_one_on_one_actions").select("meeting_id, title, done_at").in("meeting_id", meetingIds),
        viewer ? ctx.db.from("hr_one_on_one_notes").select("meeting_id, body").in("meeting_id", meetingIds).eq("author_employee_id", viewer) : Promise.resolve({ data: [], error: null }),
      ])
    : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }];

  const planIds = (plans.data ?? []).map((plan) => plan.id as string);
  const [goals, planActions] = planIds.length
    ? await Promise.all([
        ctx.db.from("hr_pdi_goals").select("id, plan_id, title, sort_order").in("plan_id", planIds).order("sort_order"),
        ctx.db.from("hr_pdi_actions").select("plan_id, goal_id, progress").in("plan_id", planIds),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];

  return {
    feedbacks: visible.map((item) => ({
      id: item.id as string,
      kind: item.kind as string,
      from: personOf(ctx, item.from_employee_id as string) as PdiPerson,
      message: item.message as string,
      created_at: item.created_at as string,
      civil_values: (item.civil_values as string[] | null) ?? [],
    })),
    private_feedbacks: (feedbacks.data ?? []).length - visible.length,
    meetings: (meetings.data ?? []).map((meeting) => ({
      id: meeting.id as string,
      starts_at: meeting.starts_at as string,
      status: meeting.status as string,
      category: ((meeting as { hr_one_on_one_categories?: { name?: string } | null }).hr_one_on_one_categories?.name ?? null) as string | null,
      topics: (topics.data ?? []).filter((topic) => topic.meeting_id === meeting.id).map((topic) => topic.title as string),
      actions: (actions.data ?? [])
        .filter((action) => action.meeting_id === meeting.id)
        .map((action) => ({ title: action.title as string, done: Boolean(action.done_at) })),
      my_note: ((notes.data ?? []).find((note) => note.meeting_id === meeting.id)?.body as string | undefined) ?? "",
    })),
    pdis: (plans.data ?? []).map((plan) => {
      const planGoals = (goals.data ?? []).filter((goal) => goal.plan_id === plan.id);
      const goalProgress = planGoals.map((goal) => ({
        title: goal.title as string,
        progress: averageProgress((planActions.data ?? []).filter((action) => action.goal_id === goal.id).map((action) => Number(action.progress) || 0)),
      }));
      return {
        id: plan.id as string,
        title: plan.title as string,
        status: plan.status as string,
        progress: averageProgress(goalProgress.map((goal) => goal.progress)),
        goals: goalProgress,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// IA (decisão 7): resumo do período e comentário melhor. Nunca nota.
// ---------------------------------------------------------------------------

function openAi() {
  const apiKey = openAIKey("pessoas");
  if (!apiKey) throw new RhHttpError("A IA não está configurada.", 503, "SERVICE_UNAVAILABLE");
  return createOpenAI({ apiKey });
}

export async function summarizePeriod(participantId: string) {
  const ctx = await resolveCtx();
  const { row, cycle, access } = await loadParticipant(ctx, participantId);
  if (!access.includes("manager") && !access.includes("rh")) throw new RhHttpError("Só o gestor do ciclo usa o resumo.", 403, "FORBIDDEN");
  if (!cycle.settings.ai_enabled) throw new RhHttpError("A ajuda da IA está desligada neste ciclo.", 400, "AI_DISABLED");
  const evidence = await loadEvidence(ctx, row, cycle);
  if (!evidence.feedbacks.length && !evidence.meetings.length && !evidence.pdis.length) {
    throw new RhHttpError("Não há feedbacks, 1:1 nem PDI no período para resumir.", 400, "NO_EVIDENCE");
  }
  const person = personOf(ctx, row.employee_id);
  const lines = [
    ...evidence.feedbacks.map((item, index) => `[F${index + 1}] Feedback (${item.kind}) de ${item.from.name} em ${shortDate(item.created_at)}: ${item.message.slice(0, 1200)}`),
    ...evidence.meetings.map(
      (item, index) =>
        `[R${index + 1}] 1:1 em ${shortDate(item.starts_at)}${item.category ? ` (${item.category})` : ""}. Pauta: ${item.topics.join("; ").slice(0, 600) || "–"}. Ações: ${item.actions.map((action) => `${action.title}${action.done ? " (feita)" : ""}`).join("; ").slice(0, 400) || "–"}. Anotação do gestor: ${item.my_note.slice(0, 800) || "–"}`,
    ),
    ...evidence.pdis.map((item, index) => `[P${index + 1}] PDI "${item.title}" (${item.progress}%): ${item.goals.map((goal) => `${goal.title} ${goal.progress}%`).join("; ")}`),
  ];
  try {
    const result = await generateObject({
      model: openAi()(OPENAI_DEFAULT_MODEL),
      schema: z.object({
        destaques: z.array(z.object({ texto: z.string(), valor: z.string(), fontes: z.array(z.string()) })).max(6),
        atencao: z.array(z.object({ texto: z.string(), valor: z.string(), fontes: z.array(z.string()) })).max(6),
      }),
      system: [
        "Você ajuda um gestor de um escritório de advocacia (Bismarchi | Pires) a se preparar para avaliar um liderado nos valores CIVIL.",
        `Valores: ${Object.entries(CIVIL_LABELS).map(([key, label]) => `${key} = ${label}`).join("; ")}.`,
        "Leia só o material fornecido. Liste destaques (o que a pessoa fez bem) e pontos de atenção (o que pode melhorar), cada um curto e concreto.",
        "Em 'valor', use uma das chaves acima. Em 'fontes', cite os códigos ([F1], [R2], [P1]) de onde tirou cada item.",
        "Não invente fatos, não dê nota, não sugira nota e não faça julgamento sobre a pessoa; descreva comportamentos e entregas. Português do Brasil, sem jargão.",
      ].join("\n"),
      prompt: `Liderado: ${person?.full_name ?? "colaborador"}\nPeríodo: ${cycle.period_start} a ${cycle.period_end}\n\n${lines.join("\n")}`,
      ...openAIGenerationOptions(OPENAI_DEFAULT_MODEL, { reasoningEffort: "low", temperature: 0.3 }),
    });
    const clean = (items: Array<{ texto: string; valor: string; fontes: string[] }>) =>
      items.map((item) => ({ text: item.texto.trim(), value: (item.valor in CIVIL_LABELS ? item.valor : null) as CivilKey | null, sources: item.fontes }));
    return { highlights: clean(result.object.destaques), attention: clean(result.object.atencao) };
  } catch (error) {
    if (error instanceof RhHttpError) throw error;
    console.error("[avaliacao] resumo ia:", error);
    throw new RhHttpError("A IA não respondeu agora. Tente de novo em instantes.", 502, "AI_FAILED");
  }
}

const improveSchema = z.object({
  text: z.string().trim().min(10, "Escreva o comentário antes de pedir ajuda.").max(8000),
  criterion: z.string().max(200),
  type: reviewerType,
});

export async function improveComment(input: unknown) {
  const data = parse(improveSchema, input);
  await resolveCtx();
  try {
    const result = await generateObject({
      model: openAi()(OPENAI_DEFAULT_MODEL),
      schema: z.object({
        texto: z.string().describe("O comentário reescrito, em português do Brasil."),
        dica: z.string().describe("Uma frase curta sobre o que mudou ou o que ainda falta (ex.: falta um exemplo concreto)."),
      }),
      system: [
        "Você ajuda a escrever o comentário de uma avaliação de competências em um escritório de advocacia (Bismarchi | Pires).",
        data.type === "auto"
          ? "É a autoavaliação: primeira pessoa, honesta, com exemplos do próprio trabalho."
          : "É o gestor avaliando um liderado: fale do comportamento observado, com exemplo concreto, respeito e o que se espera dali em diante.",
        "Mantenha TODOS os fatos e o sentido; não invente situações, números nem elogios. Não mencione nota nem conceito.",
        "Tom profissional e próximo, frases curtas, sem jargão, sem emojis. Tamanho parecido com o original.",
      ].join("\n"),
      prompt: `Critério: ${data.criterion}\n\nComentário original:\n${data.text}`,
      ...openAIGenerationOptions(OPENAI_DEFAULT_MODEL, { reasoningEffort: "low", temperature: 0.4 }),
    });
    return { text: result.object.texto.trim(), tip: result.object.dica.trim() };
  } catch (error) {
    console.error("[avaliacao] comentário ia:", error);
    throw new RhHttpError("A IA não respondeu agora. Tente de novo em instantes.", 502, "AI_FAILED");
  }
}

// ---------------------------------------------------------------------------
// Resultado, devolutiva (decisão 8) e PDI sugerido (decisão 9).
// ---------------------------------------------------------------------------

async function devolutivaCategory(db: Db): Promise<string | null> {
  const { data } = await db.from("hr_one_on_one_categories").select("id, name").ilike("name", "devolutiva%").eq("is_active", true).limit(1);
  return (data?.[0]?.id as string | undefined) ?? null;
}

export async function getResult(participantId: string): Promise<ReviewResult> {
  const ctx = await resolveCtx();
  const { row, cycle, criteria, access } = await loadParticipant(ctx, participantId);
  const resultsPhase = cycle.status === "resultados" || cycle.status === "encerrado";
  let viewer: ReviewResult["viewer"] | null = null;
  // O próprio resultado é sempre visão de colaborador, mesmo para quem é do RH (não vê a calibração da própria nota).
  if (access.includes("self")) {
    if (!row.released_at) throw new RhHttpError("O seu resultado ainda não foi liberado.", 403, "NOT_RELEASED");
    viewer = "colaborador";
  } else if (access.includes("rh")) viewer = "rh";
  else if (access.includes("committee") && cycle.status !== "avaliacao") viewer = "comite";
  else if (access.includes("manager") && row.manager_submitted_at && (resultsPhase || row.released_at)) viewer = "gestor";
  if (!viewer) throw new RhHttpError("O resultado ainda não foi liberado.", 403, "NOT_RELEASED");

  const [answers, committees, previous, category, pdi, log] = await Promise.all([
    loadAnswers(ctx.db, [row.id]),
    loadCommittees(ctx.db, ctx, [cycle.id]),
    loadPreviousResult(ctx, row, cycle),
    devolutivaCategory(ctx.db),
    ctx.db
      .from("hr_pdi_plans")
      .select("id, title")
      .eq("employee_id", row.employee_id)
      .eq("origin", "avaliacao")
      .eq("origin_label", cycle.name)
      .neq("status", "cancelado")
      .limit(1),
    viewer === "rh" || viewer === "comite"
      ? ctx.db
          .from("hr_review_calibration_log")
          .select("criterion_id, from_score, to_score, note, changed_by_employee, created_at")
          .eq("participant_id", row.id)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);

  const self = new Map(answers.filter((answer) => answer.reviewer_type === "auto").map((answer) => [answer.criterion_id, answer]));
  const manager = new Map(answers.filter((answer) => answer.reviewer_type === "gestor").map((answer) => [answer.criterion_id, answer]));
  const selfScores = new Map([...self].map(([id, answer]) => [id, answer.score]));
  const managerScores = new Map([...manager].map(([id, answer]) => [id, answer.score]));
  const selfByValue = averageByValue(criteria, selfScores);
  const managerByValue = averageByValue(criteria, managerScores);
  const values = [...new Set(criteria.map((criterion) => criterion.civil_value))];

  let devolutiva: ReviewResult["devolutiva"] = null;
  if (category && row.manager_employee_id) {
    const since = row.released_at ?? cycle.results_started_at ?? `${cycle.period_end}T00:00:00-03:00`;
    const { data } = await ctx.db
      .from("hr_one_on_one_meetings")
      .select("id, starts_at, status")
      .eq("leader_employee_id", row.manager_employee_id)
      .eq("member_employee_id", row.employee_id)
      .eq("category_id", category)
      .neq("status", "cancelada")
      .gte("starts_at", since)
      .order("starts_at", { ascending: false })
      .limit(1);
    if (data?.[0]) devolutiva = { meeting_id: data[0].id as string, starts_at: data[0].starts_at as string, status: data[0].status as string };
  }

  const suggestion = lowestCriteria(
    criteria
      .map((criterion) => ({ criterion, score: manager.get(criterion.id)?.score ?? null, comment: manager.get(criterion.id)?.comment ?? null }))
      .filter((item): item is { criterion: CycleCriterion; score: number; comment: string | null } => typeof item.score === "number"),
  ).map((item) => ({ name: item.criterion.name, civil_value: item.criterion.civil_value, score: item.score, comment: item.comment }));

  // Colaborador e gestor não veem quem calibrou nem a nota original.
  const hideCalibration = viewer === "colaborador" || viewer === "gestor";
  const strip = (answer: AnswerRow | undefined) =>
    answer ? { ...answer, original_score: hideCalibration ? null : answer.original_score, calibration_note: hideCalibration ? null : answer.calibration_note } : null;

  return {
    cycle,
    participant: summarize(ctx, row, answers, committees),
    viewer,
    criteria: criteria.map((criterion) => ({
      criterion,
      self: strip(self.get(criterion.id)),
      manager: strip(manager.get(criterion.id)),
      previous: previous?.byName.get(criterion.name.toLowerCase()) ?? null,
    })),
    by_value: values.map((value) => ({
      value,
      self: selfByValue.get(value) ?? null,
      manager: managerByValue.get(value) ?? null,
      previous: previous?.byValue.get(value) ?? null,
    })),
    self_average: weightedAverage(criteria, selfScores),
    previous: previous ? { cycle_name: previous.cycleName, final_score: previous.finalScore } : null,
    devolutiva,
    devolutiva_category_id: category,
    pdi_suggestion: suggestion,
    existing_pdi: pdi.data?.[0] ? { id: pdi.data[0].id as string, title: pdi.data[0].title as string } : null,
    calibration_log: (log.data ?? []).map((entry) => ({
      criterion: criteria.find((criterion) => criterion.id === entry.criterion_id)?.name ?? null,
      from_score: entry.from_score as number | null,
      to_score: entry.to_score as number | null,
      note: entry.note as string,
      by: personOf(ctx, (entry.changed_by_employee as string | null) ?? null),
      created_at: entry.created_at as string,
    })),
  };
}

/** Resultado do ciclo anterior da mesma pessoa (por nome do critério), para a comparação ano a ano. */
async function loadPreviousResult(ctx: Ctx, row: ParticipantRow, cycle: ReviewCycle) {
  const { data } = await ctx.db
    .from("hr_review_participants")
    .select("id, cycle_id, final_score, manager_submitted_at, hr_review_cycles!inner(name, period_end)")
    .eq("employee_id", row.employee_id)
    .neq("cycle_id", cycle.id)
    .not("manager_submitted_at", "is", null)
    .lt("hr_review_cycles.period_end", cycle.period_start);
  const candidates = (data ?? []) as unknown as Array<{ id: string; cycle_id: string; final_score: number | null; hr_review_cycles: { name: string; period_end: string } }>;
  const previous = candidates.sort((a, b) => b.hr_review_cycles.period_end.localeCompare(a.hr_review_cycles.period_end))[0];
  if (!previous) return null;
  const [answers, criteriaMap] = await Promise.all([loadAnswers(ctx.db, [previous.id]), loadCycleCriteria(ctx.db, [previous.cycle_id])]);
  const criteria = criteriaMap.get(previous.cycle_id) ?? [];
  const scores = new Map(answers.filter((answer) => answer.reviewer_type === "gestor").map((answer) => [answer.criterion_id, answer.score]));
  const byName = new Map(criteria.map((criterion) => [criterion.name.toLowerCase(), scores.get(criterion.id) ?? null]));
  return {
    cycleName: previous.hr_review_cycles.name,
    finalScore: previous.final_score === null ? null : Number(previous.final_score),
    byName,
    byValue: averageByValue(criteria, scores),
  };
}

export async function markReceived(participantId: string): Promise<void> {
  const ctx = await resolveCtx();
  const me = requireEmployee(ctx);
  const { row, cycle, access } = await loadParticipant(ctx, participantId);
  if (!access.includes("self")) throw new RhHttpError("Só a própria pessoa confirma o recebimento.", 403, "FORBIDDEN");
  if (!row.released_at) throw new RhHttpError("O resultado ainda não foi liberado.", 409, "NOT_RELEASED");
  if (row.received_at) return;
  const { error } = await ctx.db.from("hr_review_participants").update({ received_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", row.id);
  if (error) failed("confirmar recebimento", error);
  if (row.manager_employee_id) {
    await notifyEmployees(ctx.db, [row.manager_employee_id], {
      kind: "avaliacao_recebida",
      title: `${firstName(personOf(ctx, me))} confirmou que recebeu o resultado`,
      body: cycle.name,
      link: `/avaliacao/${row.id}/resultado`,
      actorEmployeeId: me,
    });
  }
}

// ---------------------------------------------------------------------------
// Comitê de calibração (decisão 10).
// ---------------------------------------------------------------------------

async function loadCommittee(ctx: Ctx, committeeId: string) {
  parse(uuid, committeeId);
  const { data, error } = await ctx.db.from("hr_review_committees").select("cycle_id").eq("id", committeeId).maybeSingle();
  if (error) failed("comitê", error);
  if (!data) throw new RhHttpError("Comitê não encontrado.", 404, "NOT_FOUND");
  const cycle = await loadCycle(ctx.db, data.cycle_id as string);
  const committee = (await loadCommittees(ctx.db, ctx, [cycle.id])).find((item) => item.id === committeeId);
  if (!committee) throw new RhHttpError("Comitê não encontrado.", 404, "NOT_FOUND");
  const me = ctx.employeeId;
  const isFacilitator = Boolean(me && committee.facilitator?.id === me);
  const isMember = Boolean(me && committee.members.some((member) => member.id === me));
  if (!ctx.isHr && !isFacilitator && !isMember) throw new RhHttpError("Você não participa deste comitê.", 403, "FORBIDDEN");
  return { cycle, committee, isFacilitator };
}

export async function getCommittee(committeeId: string): Promise<CommitteeDetail> {
  const ctx = await resolveCtx();
  const { cycle, committee, isFacilitator } = await loadCommittee(ctx, committeeId);
  const [criteriaMap, participantsResult] = await Promise.all([
    loadCycleCriteria(ctx.db, [cycle.id]),
    committee.participant_ids.length
      ? ctx.db.from("hr_review_participants").select(PARTICIPANT_SELECT).in("id", committee.participant_ids)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (participantsResult.error) failed("pauta", participantsResult.error);
  const allCriteria = criteriaMap.get(cycle.id) ?? [];
  const rows = (participantsResult.data ?? []).map(toParticipantRow);
  const answers = await loadAnswers(ctx.db, rows.map((row) => row.id));
  const committees = await loadCommittees(ctx.db, ctx, [cycle.id]);

  const committeeRows = rows
    .map((row) => {
      const criteria = criteriaFor(allCriteria, row.is_leader, cycle.settings);
      const mine = answers.filter((answer) => answer.participant_id === row.id);
      // Rascunho não entra na calibração: só o que foi enviado.
      const self = new Map(row.self_submitted_at ? mine.filter((answer) => answer.reviewer_type === "auto").map((answer) => [answer.criterion_id, answer]) : []);
      const manager = new Map(row.manager_submitted_at ? mine.filter((answer) => answer.reviewer_type === "gestor").map((answer) => [answer.criterion_id, answer]) : []);
      return {
        participant: summarize(ctx, row, answers, committees),
        self_average: weightedAverage(criteria, new Map([...self].map(([id, answer]) => [id, answer.score]))),
        manager_average: weightedAverage(criteria, new Map([...manager].map(([id, answer]) => [id, answer.score]))),
        answers: criteria.map((criterion) => ({
          criterion_id: criterion.id,
          self: self.get(criterion.id)?.score ?? null,
          manager: manager.get(criterion.id)?.score ?? null,
          original: manager.get(criterion.id)?.original_score ?? null,
          comment: manager.get(criterion.id)?.comment ?? null,
        })),
      };
    })
    .sort((a, b) => a.participant.person.name.localeCompare(b.participant.person.name, "pt-BR"));

  const byManager = new Map<string, number[]>();
  for (const row of committeeRows) {
    if (!row.participant.manager || row.manager_average === null) continue;
    const list = byManager.get(row.participant.manager.id) ?? [];
    list.push(row.manager_average);
    byManager.set(row.participant.manager.id, list);
  }

  return {
    committee,
    cycle,
    criteria: allCriteria,
    rows: committeeRows,
    can_calibrate: (isFacilitator || ctx.isHr) && cycle.status === "calibracao" && committee.status === "aberto",
    viewer_is_hr: ctx.isHr,
    managers: [...byManager].map(([id, list]) => ({ manager: personOf(ctx, id) as PdiPerson, count: list.length, average: simpleAverage(list) })),
    group_average: simpleAverage(committeeRows.map((row) => row.manager_average)),
  };
}

const calibrateSchema = z.object({
  participant_id: uuid,
  criterion_id: uuid,
  score: z.number().int().min(1).max(9),
  note: z.string().trim().min(3, "Escreva por que a nota mudou.").max(2000),
});

export async function calibrate(committeeId: string, input: unknown): Promise<void> {
  const data = parse(calibrateSchema, input);
  const ctx = await resolveCtx();
  const me = requireEmployee(ctx);
  const { cycle, committee, isFacilitator } = await loadCommittee(ctx, committeeId);
  if (!isFacilitator && !ctx.isHr) throw new RhHttpError("Só o facilitador ajusta as notas.", 403, "FORBIDDEN");
  if (cycle.status !== "calibracao" || committee.status !== "aberto") throw new RhHttpError("A calibração deste comitê não está aberta.", 409, "CLOSED");
  if (!committee.participant_ids.includes(data.participant_id)) throw new RhHttpError("Esta pessoa não está na pauta do comitê.", 400, "INVALID_INPUT");
  if (!cycle.scale.some((level) => level.value === data.score)) throw new RhHttpError("Nota fora da escala.", 400, "INVALID_INPUT");

  const { data: answer, error } = await ctx.db
    .from("hr_review_answers")
    .select("id, score, original_score")
    .eq("participant_id", data.participant_id)
    .eq("criterion_id", data.criterion_id)
    .eq("reviewer_type", "gestor")
    .maybeSingle();
  if (error) failed("nota do gestor", error);
  if (!answer) throw new RhHttpError("O gestor ainda não deu nota neste critério.", 409, "NO_ANSWER");
  const from = answer.score === null ? null : Number(answer.score);
  if (from === data.score) return;
  const now = new Date().toISOString();
  const { error: updateError } = await ctx.db
    .from("hr_review_answers")
    .update({
      score: data.score,
      original_score: answer.original_score ?? from,
      calibrated_at: now,
      calibrated_by: me,
      calibration_note: data.note,
      updated_at: now,
    })
    .eq("id", answer.id);
  if (updateError) failed("calibrar", updateError);
  await ctx.db.from("hr_review_calibration_log").insert({
    participant_id: data.participant_id,
    criterion_id: data.criterion_id,
    committee_id: committeeId,
    from_score: from,
    to_score: data.score,
    note: data.note,
    changed_by_employee: me,
  });
  await recomputeFinal(ctx, data.participant_id, cycle);
}

async function recomputeFinal(ctx: Ctx, participantId: string, cycle: ReviewCycle) {
  const { data } = await ctx.db.from("hr_review_participants").select("is_leader").eq("id", participantId).maybeSingle();
  const criteria = criteriaFor((await loadCycleCriteria(ctx.db, [cycle.id])).get(cycle.id) ?? [], Boolean(data?.is_leader), cycle.settings);
  const answers = (await loadAnswers(ctx.db, [participantId])).filter((answer) => answer.reviewer_type === "gestor");
  const final = weightedAverage(criteria, new Map(answers.map((answer) => [answer.criterion_id, answer.score])));
  await ctx.db.from("hr_review_participants").update({ final_score: final, updated_at: new Date().toISOString() }).eq("id", participantId);
}

export async function setCommitteeStatus(committeeId: string, status: "aberto" | "encerrado"): Promise<void> {
  const ctx = await resolveCtx();
  const { cycle, isFacilitator } = await loadCommittee(ctx, committeeId);
  if (status === "aberto" && !ctx.isHr) throw new RhHttpError("Só Pessoas e Cultura reabre um comitê.", 403, "FORBIDDEN");
  if (status === "encerrado" && !isFacilitator && !ctx.isHr) throw new RhHttpError("Só o facilitador encerra o comitê.", 403, "FORBIDDEN");
  if (cycle.status !== "calibracao") throw new RhHttpError("O ciclo não está na calibração.", 409, "CLOSED");
  const now = new Date().toISOString();
  const { error } = await ctx.db
    .from("hr_review_committees")
    .update({ status, closed_at: status === "encerrado" ? now : null, updated_at: now })
    .eq("id", committeeId);
  if (error) failed("situação do comitê", error);
}

// ---------------------------------------------------------------------------
// Gestão (RH).
// ---------------------------------------------------------------------------

function computeStats(rows: ParticipantRow[], devolutivas = 0): CycleStats {
  return {
    participants: rows.length,
    self_done: rows.filter((row) => row.self_submitted_at).length,
    manager_done: rows.filter((row) => row.manager_submitted_at).length,
    released: rows.filter((row) => row.released_at).length,
    received: rows.filter((row) => row.received_at).length,
    devolutivas,
  };
}

async function countDevolutivas(db: Db, cycle: ReviewCycle, rows: ParticipantRow[]): Promise<number> {
  const released = rows.filter((row) => row.released_at && row.manager_employee_id);
  if (!released.length) return 0;
  const category = await devolutivaCategory(db);
  if (!category) return 0;
  const since = cycle.results_started_at ?? `${cycle.period_end}T00:00:00-03:00`;
  const { data } = await db
    .from("hr_one_on_one_meetings")
    .select("leader_employee_id, member_employee_id")
    .eq("category_id", category)
    .eq("status", "realizada")
    .gte("starts_at", since);
  const done = new Set((data ?? []).map((item) => `${item.leader_employee_id}:${item.member_employee_id}`));
  return released.filter((row) => done.has(`${row.manager_employee_id}:${row.employee_id}`)).length;
}

async function buildAnalytics(ctx: Ctx, cycle: ReviewCycle, criteria: CycleCriterion[], rows: ParticipantRow[], answers: AnswerRow[], cycles: ReviewCycle[]): Promise<ReviewAnalytics> {
  // Só avaliações enviadas entram nos números (rascunho de gestor não conta).
  const submitted = new Set(rows.filter((row) => row.manager_submitted_at).map((row) => row.id));
  const managerAnswers = answers.filter((answer) => answer.reviewer_type === "gestor" && typeof answer.score === "number" && submitted.has(answer.participant_id));
  const finals = rows.map((row) => row.final_score).filter((score): score is number => score !== null);

  const scoresByCriterion = (list: AnswerRow[], criteriaList: CycleCriterion[]) =>
    criteriaList.map((criterion) => ({ criterion, average: simpleAverage(list.filter((answer) => answer.criterion_id === criterion.id).map((answer) => answer.score)) }));

  const previousCycle = cycles.filter((item) => item.id !== cycle.id && item.period_end < cycle.period_start).sort((a, b) => b.period_end.localeCompare(a.period_end))[0] ?? null;
  let previousByName = new Map<string, number | null>();
  let previousByValue = new Map<CivilKey, number | null>();
  if (previousCycle) {
    const [prevCriteria, prevRows] = await Promise.all([
      loadCycleCriteria(ctx.db, [previousCycle.id]),
      ctx.db.from("hr_review_participants").select("id").eq("cycle_id", previousCycle.id).not("manager_submitted_at", "is", null),
    ]);
    const list = prevCriteria.get(previousCycle.id) ?? [];
    const prevAnswers = (await loadAnswers(ctx.db, (prevRows.data ?? []).map((row) => row.id as string))).filter((answer) => answer.reviewer_type === "gestor");
    const per = scoresByCriterion(prevAnswers, list);
    previousByName = new Map(per.map((item) => [item.criterion.name.toLowerCase(), item.average]));
    previousByValue = averageByValue(list, new Map(per.map((item) => [item.criterion.id, item.average])));
  }

  const perCriterion = scoresByCriterion(managerAnswers, criteria);
  const valueAverages = averageByValue(criteria, new Map(perCriterion.map((item) => [item.criterion.id, item.average])));

  const areas = new Map<string, number[]>();
  const managers = new Map<string, { finals: number[]; selfs: number[] }>();
  for (const row of rows) {
    const person = personOf(ctx, row.employee_id);
    const area = person?.department ?? "Sem área";
    if (row.final_score !== null) {
      const list = areas.get(area) ?? [];
      list.push(row.final_score);
      areas.set(area, list);
    }
    if (row.manager_employee_id) {
      const entry = managers.get(row.manager_employee_id) ?? { finals: [], selfs: [] };
      if (row.final_score !== null) entry.finals.push(row.final_score);
      const criteriaRow = criteriaFor(criteria, row.is_leader, cycle.settings);
      const selfAvg = weightedAverage(
        criteriaRow,
        new Map(answers.filter((answer) => answer.participant_id === row.id && answer.reviewer_type === "auto").map((answer) => [answer.criterion_id, answer.score])),
      );
      if (selfAvg !== null && row.self_submitted_at) entry.selfs.push(selfAvg);
      managers.set(row.manager_employee_id, entry);
    }
  }

  return {
    distribution: distribution(finals, cycle.scale),
    by_value: [...valueAverages].map(([value, average]) => ({ value, average, previous: previousByValue.get(value) ?? null })),
    by_criterion: perCriterion
      .map((item) => ({ name: item.criterion.name, civil_value: item.criterion.civil_value, average: item.average, previous: previousByName.get(item.criterion.name.toLowerCase()) ?? null }))
      .sort((a, b) => (a.average ?? 99) - (b.average ?? 99)),
    by_area: [...areas].map(([area, list]) => ({ area, count: list.length, average: simpleAverage(list) })).sort((a, b) => a.area.localeCompare(b.area, "pt-BR")),
    by_manager: [...managers]
      .map(([id, entry]) => ({ manager: personOf(ctx, id) as PdiPerson, count: entry.finals.length, average: simpleAverage(entry.finals), self_average: simpleAverage(entry.selfs) }))
      .filter((item) => item.count > 0)
      .sort((a, b) => (b.average ?? 0) - (a.average ?? 0)),
    company_average: simpleAverage(finals),
    previous_cycle: previousCycle ? { id: previousCycle.id, name: previousCycle.name } : null,
  };
}

export async function getHrOverview(cycleId?: string | null): Promise<HrReviewOverview> {
  const ctx = await requireHr();
  const [cyclesResult, libraryResult, participantsAll] = await Promise.all([
    ctx.db.from("hr_review_cycles").select(CYCLE_SELECT).order("period_end", { ascending: false }),
    ctx.db.from("hr_review_criteria").select("id, name, description, civil_value, audience, sort_order, is_active").order("sort_order"),
    ctx.db.from("hr_review_participants").select(PARTICIPANT_SELECT),
  ]);
  if (cyclesResult.error) failed("ciclos", cyclesResult.error);
  if (libraryResult.error) failed("biblioteca", libraryResult.error);
  if (participantsAll.error) failed("participantes", participantsAll.error);
  const cycles = (cyclesResult.data ?? []).map(toCycle);
  const allRows = (participantsAll.data ?? []).map(toParticipantRow);

  const selectedCycle =
    (cycleId ? cycles.find((cycle) => cycle.id === cycleId) : null) ?? cycles.find((cycle) => cycle.status !== "encerrado") ?? cycles[0] ?? null;

  let selected: HrReviewOverview["selected"] = null;
  if (selectedCycle) {
    const rows = allRows.filter((row) => row.cycle_id === selectedCycle.id);
    const [criteriaMap, answers, committees, devolutivas] = await Promise.all([
      loadCycleCriteria(ctx.db, [selectedCycle.id]),
      loadAnswers(ctx.db, rows.map((row) => row.id)),
      loadCommittees(ctx.db, ctx, [selectedCycle.id]),
      countDevolutivas(ctx.db, selectedCycle, rows),
    ]);
    const criteria = criteriaMap.get(selectedCycle.id) ?? [];
    selected = {
      cycle: selectedCycle,
      criteria,
      participants: rows.map((row) => summarize(ctx, row, answers, committees)).sort((a, b) => a.person.name.localeCompare(b.person.name, "pt-BR")),
      committees,
      stats: computeStats(rows, devolutivas),
      analytics: await buildAnalytics(ctx, selectedCycle, criteria, rows, answers, cycles),
    };
  }

  const activePeople = [...ctx.people.values()].filter((person) => person.is_active && ctx.links.has(person.id));
  const managers: Record<string, string | null> = {};
  const leaders = new Set<string>();
  for (const link of ctx.links.values()) {
    if (!link.is_active) continue;
    managers[link.id] = link.manager_employee_id;
    if (link.manager_employee_id) leaders.add(link.manager_employee_id);
  }

  return {
    cycles: cycles.map((cycle) => ({ ...cycle, stats: computeStats(allRows.filter((row) => row.cycle_id === cycle.id)) })),
    selected,
    criteria_library: (libraryResult.data ?? []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
      description: (row.description as string) ?? "",
      civil_value: row.civil_value as CivilKey,
      audience: row.audience as ReviewCriterion["audience"],
      sort_order: Number(row.sort_order) || 0,
      is_active: Boolean(row.is_active),
    })),
    people: activePeople.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    managers,
    leaders: [...leaders],
  };
}

const settingsSchema = z.object({
  manager_sees_self: z.boolean(),
  comment_required: z.boolean(),
  ai_enabled: z.boolean(),
  leadership_criteria: z.boolean(),
});

const cycleSchema = z
  .object({
    name: z.string().trim().min(2, "Dê um nome ao ciclo.").max(160),
    description: z.string().max(8000).nullable(),
    period_start: isoDate,
    period_end: isoDate,
    self_due: isoDate,
    manager_due: isoDate,
    settings: settingsSchema,
    criteria_ids: z.array(uuid).min(1, "Escolha ao menos um critério.").max(40),
    participants: z
      .array(z.object({ employee_id: uuid, manager_employee_id: uuid.nullable(), is_leader: z.boolean() }))
      .max(500),
  })
  .refine((value) => value.period_end >= value.period_start, { message: "O fim do período vem depois do início." });

type CycleInput = z.infer<typeof cycleSchema>;

async function writeCriteria(db: Db, cycleId: string, ids: string[]) {
  const { data, error } = await db.from("hr_review_criteria").select("id, name, description, civil_value, audience, sort_order").in("id", ids);
  if (error) failed("critérios", error);
  const order = new Map(ids.map((id, index) => [id, index]));
  const rows = (data ?? [])
    .sort((a, b) => (order.get(a.id as string) ?? 0) - (order.get(b.id as string) ?? 0))
    .map((criterion, index) => ({
      cycle_id: cycleId,
      criterion_id: criterion.id,
      name: criterion.name,
      description: criterion.description,
      civil_value: criterion.civil_value,
      audience: criterion.audience,
      sort_order: index,
    }));
  await db.from("hr_review_cycle_criteria").delete().eq("cycle_id", cycleId);
  if (rows.length) {
    const { error: insertError } = await db.from("hr_review_cycle_criteria").insert(rows);
    if (insertError) failed("gravar critérios", insertError);
  }
}

async function writeParticipants(db: Db, cycleId: string, participants: CycleInput["participants"]) {
  const { data: existing, error } = await db.from("hr_review_participants").select("id, employee_id").eq("cycle_id", cycleId);
  if (error) failed("participantes", error);
  const wanted = new Set(participants.map((item) => item.employee_id));
  const remove = (existing ?? []).filter((row) => !wanted.has(row.employee_id as string)).map((row) => row.id as string);
  if (remove.length) await db.from("hr_review_participants").delete().in("id", remove);
  if (participants.length) {
    const { error: upsertError } = await db.from("hr_review_participants").upsert(
      participants.map((item) => ({ cycle_id: cycleId, ...item, updated_at: new Date().toISOString() })),
      { onConflict: "cycle_id,employee_id" },
    );
    if (upsertError) failed("gravar participantes", upsertError);
  }
}

export async function createCycle(input: unknown): Promise<{ id: string }> {
  const data = parse(cycleSchema, input);
  const ctx = await requireHr();
  const { data: created, error } = await ctx.db
    .from("hr_review_cycles")
    .insert({
      name: data.name.trim(),
      description: data.description?.trim() || null,
      period_start: data.period_start,
      period_end: data.period_end,
      self_due: data.self_due,
      manager_due: data.manager_due,
      scale: DEFAULT_SCALE,
      settings: { ...DEFAULT_REVIEW_SETTINGS, ...data.settings },
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (error) failed("criar ciclo", error);
  await writeCriteria(ctx.db, created.id as string, data.criteria_ids);
  await writeParticipants(ctx.db, created.id as string, data.participants);
  return { id: created.id as string };
}

export async function updateCycle(cycleId: string, input: unknown): Promise<void> {
  const data = parse(cycleSchema, input);
  const ctx = await requireHr();
  const cycle = await loadCycle(ctx.db, cycleId);
  if (cycle.status === "encerrado") throw new RhHttpError("Ciclo encerrado não muda.", 409, "CLOSED");
  const { error } = await ctx.db
    .from("hr_review_cycles")
    .update({
      name: data.name.trim(),
      description: data.description?.trim() || null,
      period_start: data.period_start,
      period_end: data.period_end,
      self_due: data.self_due,
      manager_due: data.manager_due,
      settings: data.settings,
      updated_at: new Date().toISOString(),
    })
    .eq("id", cycleId);
  if (error) failed("atualizar ciclo", error);
  // Critérios só mudam antes de abrir; participantes até a calibração (quem já respondeu não sai).
  if (cycle.status === "rascunho") await writeCriteria(ctx.db, cycleId, data.criteria_ids);
  if (cycle.status === "rascunho" || cycle.status === "avaliacao") {
    if (cycle.status === "avaliacao") {
      const { data: answered } = await ctx.db.from("hr_review_participants").select("employee_id, self_submitted_at, manager_submitted_at").eq("cycle_id", cycleId);
      const keep = (answered ?? []).filter((row) => row.self_submitted_at || row.manager_submitted_at).map((row) => row.employee_id as string);
      const wanted = new Set(data.participants.map((item) => item.employee_id));
      const missing = keep.filter((id) => !wanted.has(id));
      if (missing.length) throw new RhHttpError("Quem já enviou avaliação não pode sair do ciclo.", 409, "HAS_ANSWERS");
    }
    await writeParticipants(ctx.db, cycleId, data.participants);
  }
}

export async function deleteCycle(cycleId: string): Promise<void> {
  const ctx = await requireHr();
  const cycle = await loadCycle(ctx.db, cycleId);
  if (cycle.status !== "rascunho") throw new RhHttpError("Só dá para apagar um ciclo ainda em preparação.", 409, "NOT_DRAFT");
  const { error } = await ctx.db.from("hr_review_cycles").delete().eq("id", cycleId);
  if (error) failed("apagar ciclo", error);
}

export async function changeStage(cycleId: string, to: ReviewStatus): Promise<void> {
  const ctx = await requireHr();
  const cycle = await loadCycle(ctx.db, cycleId);
  if (nextStatus(cycle.status) !== to && !canGoBack(cycle.status, to)) {
    throw new RhHttpError(`O ciclo está em "${REVIEW_STATUS_LABELS[cycle.status]}" e não vai direto para "${REVIEW_STATUS_LABELS[to]}".`, 409, "INVALID_STAGE");
  }
  const { data: rows, error } = await ctx.db.from("hr_review_participants").select(PARTICIPANT_SELECT).eq("cycle_id", cycleId);
  if (error) failed("participantes", error);
  const participants = (rows ?? []).map(toParticipantRow);
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status: to, updated_at: now };

  if (to === "avaliacao" && cycle.status === "rascunho") {
    if (!participants.length) throw new RhHttpError("Inclua as pessoas avaliadas antes de abrir.", 400, "NO_PARTICIPANTS");
    const criteria = (await loadCycleCriteria(ctx.db, [cycleId])).get(cycleId) ?? [];
    if (!criteria.length) throw new RhHttpError("Escolha os critérios antes de abrir.", 400, "NO_CRITERIA");
    patch.opened_at = now;
  }
  if (to === "calibracao") patch.calibration_started_at = now;
  if (to === "resultados") {
    const committees = await loadCommittees(ctx.db, ctx, [cycleId]);
    const open = committees.filter((committee) => committee.status === "aberto");
    if (open.length) throw new RhHttpError(`Encerre ${open.length === 1 ? `o comitê "${open[0].name}"` : `os ${open.length} comitês abertos`} antes de entregar os resultados.`, 409, "OPEN_COMMITTEES");
    patch.results_started_at = now;
  }
  if (to === "encerrado") patch.closed_at = now;

  const { error: updateError } = await ctx.db.from("hr_review_cycles").update(patch).eq("id", cycleId);
  if (updateError) failed("mudar etapa", updateError);

  if (to === "avaliacao" && cycle.status === "rascunho") {
    await notifyEmployees(ctx.db, participants.map((row) => row.employee_id), {
      kind: "avaliacao_aberta",
      title: `${cycle.name}: sua autoavaliação está aberta`,
      body: `Responda até ${shortDate(cycle.self_due)}.`,
      link: "/avaliacao",
      actorEmployeeId: ctx.employeeId,
    });
    const managers = [...new Set(participants.map((row) => row.manager_employee_id).filter((id): id is string => Boolean(id)))];
    await notifyEmployees(ctx.db, managers, {
      kind: "avaliacao_aberta_gestor",
      title: `${cycle.name}: avalie sua equipe`,
      body: `As avaliações dos gestores vão até ${shortDate(cycle.manager_due)}.`,
      link: "/avaliacao",
      actorEmployeeId: ctx.employeeId,
    });
  }
  if (to === "calibracao") {
    const committees = await loadCommittees(ctx.db, ctx, [cycleId]);
    const people = [...new Set(committees.flatMap((committee) => [committee.facilitator?.id, ...committee.members.map((member) => member.id)]).filter((id): id is string => Boolean(id)))];
    await notifyEmployees(ctx.db, people, {
      kind: "avaliacao_calibracao",
      title: `${cycle.name}: a calibração começou`,
      body: "Você participa de um comitê de calibração.",
      link: "/avaliacao",
      actorEmployeeId: ctx.employeeId,
    });
  }
}

const remindSchema = z.object({ target: z.enum(["auto", "gestor"]), participant_ids: z.array(uuid).max(500).nullable() });

export async function remind(cycleId: string, input: unknown): Promise<{ count: number }> {
  const data = parse(remindSchema, input);
  const ctx = await requireHr();
  const cycle = await loadCycle(ctx.db, cycleId);
  if (cycle.status !== "avaliacao") throw new RhHttpError("As avaliações deste ciclo não estão abertas.", 409, "CLOSED");
  const { data: rows, error } = await ctx.db.from("hr_review_participants").select(PARTICIPANT_SELECT).eq("cycle_id", cycleId);
  if (error) failed("participantes", error);
  const pending = (rows ?? [])
    .map(toParticipantRow)
    .filter((row) => (data.participant_ids ? data.participant_ids.includes(row.id) : true))
    .filter((row) => (data.target === "auto" ? !row.self_submitted_at : !row.manager_submitted_at));
  if (data.target === "auto") {
    await notifyEmployees(ctx.db, pending.map((row) => row.employee_id), {
      kind: "avaliacao_lembrete",
      title: `Lembrete: sua autoavaliação de ${cycle.name}`,
      body: `O prazo é ${shortDate(cycle.self_due)}.`,
      link: "/avaliacao",
      actorEmployeeId: ctx.employeeId,
    });
    return { count: pending.length };
  }
  const byManager = new Map<string, number>();
  for (const row of pending) if (row.manager_employee_id) byManager.set(row.manager_employee_id, (byManager.get(row.manager_employee_id) ?? 0) + 1);
  for (const [manager, count] of byManager) {
    await notifyEmployees(ctx.db, [manager], {
      kind: "avaliacao_lembrete_gestor",
      title: `Lembrete: ${count === 1 ? "1 avaliação" : `${count} avaliações`} da sua equipe em ${cycle.name}`,
      body: `O prazo dos gestores é ${shortDate(cycle.manager_due)}.`,
      link: "/avaliacao",
      actorEmployeeId: ctx.employeeId,
    });
  }
  return { count: byManager.size };
}

const releaseSchema = z.object({ participant_ids: z.array(uuid).max(500).nullable() });

export async function release(cycleId: string, input: unknown): Promise<{ count: number }> {
  const data = parse(releaseSchema, input);
  const ctx = await requireHr();
  const cycle = await loadCycle(ctx.db, cycleId);
  if (cycle.status !== "resultados") throw new RhHttpError("Os resultados saem na etapa de resultados, depois da calibração.", 409, "INVALID_STAGE");
  const { data: rows, error } = await ctx.db.from("hr_review_participants").select(PARTICIPANT_SELECT).eq("cycle_id", cycleId);
  if (error) failed("participantes", error);
  const targets = (rows ?? [])
    .map(toParticipantRow)
    .filter((row) => (data.participant_ids ? data.participant_ids.includes(row.id) : true))
    .filter((row) => row.manager_submitted_at && !row.released_at);
  if (!targets.length) return { count: 0 };
  const now = new Date().toISOString();
  const { error: updateError } = await ctx.db
    .from("hr_review_participants")
    .update({ released_at: now, released_by: ctx.userId, updated_at: now })
    .in("id", targets.map((row) => row.id));
  if (updateError) failed("liberar", updateError);
  for (const row of targets) {
    await notifyEmployees(ctx.db, [row.employee_id], {
      kind: "avaliacao_resultado",
      title: `Seu resultado de ${cycle.name} está disponível`,
      body: "Veja as notas e os comentários e combine a devolutiva com seu gestor.",
      link: `/avaliacao/${row.id}/resultado`,
      actorEmployeeId: ctx.employeeId,
    });
    if (row.manager_employee_id) {
      await notifyEmployees(ctx.db, [row.manager_employee_id], {
        kind: "avaliacao_devolutiva",
        title: `Marque a devolutiva com ${firstName(personOf(ctx, row.employee_id))}`,
        body: `${cycle.name}: o resultado foi liberado.`,
        link: `/avaliacao/${row.id}/resultado`,
        actorEmployeeId: ctx.employeeId,
      });
    }
  }
  return { count: targets.length };
}

const committeeSchema = z.object({
  name: z.string().trim().min(2, "Dê um nome ao comitê.").max(120),
  facilitator_employee_id: uuid,
  member_ids: z.array(uuid).max(40),
  participant_ids: z.array(uuid).min(1, "Coloque ao menos uma pessoa na pauta.").max(500),
});

export async function saveCommittee(cycleId: string, committeeId: string | null, input: unknown): Promise<{ id: string }> {
  const data = parse(committeeSchema, input);
  const ctx = await requireHr();
  const cycle = await loadCycle(ctx.db, cycleId);
  if (cycle.status === "resultados" || cycle.status === "encerrado") throw new RhHttpError("Os comitês fecham antes da entrega dos resultados.", 409, "CLOSED");
  const { data: valid } = await ctx.db.from("hr_review_participants").select("id").eq("cycle_id", cycleId).in("id", data.participant_ids);
  if ((valid ?? []).length !== new Set(data.participant_ids).size) throw new RhHttpError("Há pessoas que não estão neste ciclo.", 400, "INVALID_INPUT");

  // Uma pessoa fica em um comitê só: avisa quem já está em outro.
  const { data: taken } = await ctx.db
    .from("hr_review_committee_participants")
    .select("participant_id, committee_id")
    .in("participant_id", data.participant_ids);
  const conflict = (taken ?? []).filter((item) => item.committee_id !== committeeId);
  if (conflict.length) throw new RhHttpError(`${conflict.length === 1 ? "1 pessoa já está" : `${conflict.length} pessoas já estão`} em outro comitê.`, 409, "CONFLICT");

  let id = committeeId;
  const now = new Date().toISOString();
  if (id) {
    const { error } = await ctx.db
      .from("hr_review_committees")
      .update({ name: data.name.trim(), facilitator_employee_id: data.facilitator_employee_id, updated_at: now })
      .eq("id", id)
      .eq("cycle_id", cycleId);
    if (error) failed("atualizar comitê", error);
    await ctx.db.from("hr_review_committee_members").delete().eq("committee_id", id);
    await ctx.db.from("hr_review_committee_participants").delete().eq("committee_id", id);
  } else {
    const { data: created, error } = await ctx.db
      .from("hr_review_committees")
      .insert({ cycle_id: cycleId, name: data.name.trim(), facilitator_employee_id: data.facilitator_employee_id, created_by: ctx.userId })
      .select("id")
      .single();
    if (error) failed("criar comitê", error);
    id = created.id as string;
  }
  const members = [...new Set(data.member_ids)].filter((member) => member !== data.facilitator_employee_id);
  if (members.length) {
    const { error } = await ctx.db.from("hr_review_committee_members").insert(members.map((employee_id) => ({ committee_id: id, employee_id })));
    if (error) failed("membros", error);
  }
  const { error: pautaError } = await ctx.db
    .from("hr_review_committee_participants")
    .insert([...new Set(data.participant_ids)].map((participant_id) => ({ committee_id: id, participant_id })));
  if (pautaError) failed("pauta", pautaError);
  return { id: id as string };
}

export async function deleteCommittee(committeeId: string): Promise<void> {
  const ctx = await requireHr();
  parse(uuid, committeeId);
  const { error } = await ctx.db.from("hr_review_committees").delete().eq("id", committeeId);
  if (error) failed("apagar comitê", error);
}

const criterionSchema = z.object({
  id: uuid.nullable(),
  name: z.string().trim().min(2, "Dê um nome ao critério.").max(160),
  description: z.string().max(4000),
  civil_value: z.enum(["cliente", "inovacao", "valorizacao", "inteligencia", "liberdade", "lideranca"]),
  audience: z.enum(["todos", "gestores"]),
  is_active: z.boolean(),
});

export async function saveCriterion(input: unknown): Promise<{ id: string }> {
  const data = parse(criterionSchema, input);
  const ctx = await requireHr();
  const row = {
    name: data.name.trim(),
    description: data.description.trim(),
    civil_value: data.civil_value,
    audience: data.audience,
    is_active: data.is_active,
    updated_at: new Date().toISOString(),
  };
  if (data.id) {
    const { error } = await ctx.db.from("hr_review_criteria").update(row).eq("id", data.id);
    if (error) failed("critério", error);
    return { id: data.id };
  }
  const { data: last } = await ctx.db.from("hr_review_criteria").select("sort_order").order("sort_order", { ascending: false }).limit(1);
  const { data: created, error } = await ctx.db
    .from("hr_review_criteria")
    .insert({ ...row, sort_order: (Number(last?.[0]?.sort_order) || 0) + 1 })
    .select("id")
    .single();
  if (error) failed("criar critério", error);
  return { id: created.id as string };
}

/** Data de hoje (Brasília), para a tela marcar prazo vencido sem depender do relógio do navegador. */
export function reviewToday(): string {
  return todayInBrasilia();
}

