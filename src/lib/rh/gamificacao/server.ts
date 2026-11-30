import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { GAMI_HR_ONLY } from "@/lib/access-control";
import { notifyEmployees } from "@/lib/notifications/server";
import { todayInBrasilia } from "@/lib/rh/pdi/progress";
import type { PdiPerson } from "@/lib/rh/pdi/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";
import { personOf, resolveTeamContext, UNKNOWN_PERSON, type TeamContext } from "@/lib/rh/team-context";
import { CIVIL_KEYS, GAMI_ACTIONS, GAMI_MODELS, type CivilValueKey, type GamiActionKey } from "./catalog";
import {
  areaRanking,
  cycleOf,
  defaultRules,
  drawOne,
  drawPool,
  givingRoom,
  isOutOfContest,
  medals,
  missionProgress,
  missionsOfCycle,
  personTotal,
  prizeCandidates,
  prizeText,
  ranking,
  recentCycles,
  visibleRanking,
  type KudosLight,
} from "./rules";
import type { ActionRule, Award, Cycle, GamiEvent, GamiHrOverview, GamiOverview, GamiSettings, Kudos, Mission, PersonScore } from "./types";

/** Gamificação (docs/feedz/proposta-gamificacao.md): modelos de referência que o RH liga e ajusta. */

type Ctx = TeamContext;
type Db = SupabaseClient;

function failed(context: string, error: unknown): never {
  console.error(`[gamificacao] ${context}:`, error);
  throw new RhHttpError("Falha ao consultar a gamificação.", 500, "QUERY_FAILED");
}

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new RhHttpError(parsed.error.issues[0]?.message ?? "Dados inválidos.", 400, "INVALID_INPUT");
  return parsed.data;
}

function resolveCtx(): Promise<Ctx> {
  return resolveTeamContext("gamificacao", ({ isHr }) => {
    if (GAMI_HR_ONLY && !isHr) throw new RhHttpError("A gamificação ainda está em teste e só abre para Pessoas e Cultura e administradores.", 403, "FORBIDDEN");
  });
}

async function requireHr(): Promise<Ctx> {
  const ctx = await resolveCtx();
  if (!ctx.isHr) throw new RhHttpError("Você não tem acesso à gestão da gamificação.", 403, "FORBIDDEN");
  return ctx;
}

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

// ---------------------------------------------------------------- configurações

const DEFAULT_SETTINGS: GamiSettings = {
  enabled: false,
  cycle: "mensal",
  models: [],
  peer_allowance: 100,
  peer_max_per_person: 50,
  ranking_visibility: "top3",
  prize_mode: "nenhum",
  prize_description: null,
  prize_value: null,
  prize_goal: null,
  prize_top_n: 3,
  prize_min_givers: 3,
  exclude_partners: true,
  excluded_employee_ids: [],
};

async function loadSettings(db: Db): Promise<GamiSettings> {
  const { data, error } = await db.from("gami_settings").select("*").eq("id", true).maybeSingle();
  if (error) failed("configurações", error);
  const row = (data ?? {}) as Partial<GamiSettings> & { prize_value?: number | string | null };
  // Só os campos da configuração (sem id e carimbos), para a tela comparar o que mudou.
  const pick = <K extends keyof GamiSettings>(key: K): GamiSettings[K] => (row[key] ?? DEFAULT_SETTINGS[key]) as GamiSettings[K];
  return {
    enabled: pick("enabled"),
    cycle: pick("cycle"),
    models: pick("models"),
    peer_allowance: pick("peer_allowance"),
    peer_max_per_person: pick("peer_max_per_person"),
    ranking_visibility: pick("ranking_visibility"),
    prize_mode: pick("prize_mode"),
    prize_description: row.prize_description ?? null,
    prize_value: row.prize_value === null || row.prize_value === undefined ? null : Number(row.prize_value),
    prize_goal: row.prize_goal ?? null,
    prize_top_n: pick("prize_top_n"),
    prize_min_givers: pick("prize_min_givers"),
    exclude_partners: pick("exclude_partners"),
    excluded_employee_ids: pick("excluded_employee_ids"),
  };
}

async function loadRules(db: Db): Promise<ActionRule[]> {
  const { data, error } = await db.from("gami_action_rules").select("key, points, cycle_limit, is_active");
  if (error) failed("regras", error);
  return defaultRules((data ?? []) as ActionRule[]);
}

async function loadMissions(db: Db): Promise<Mission[]> {
  const { data, error } = await db.from("gami_missions").select("id, title, description, action_key, target, points, starts_on, ends_on, is_active").order("starts_on", { ascending: false });
  if (error) failed("missões", error);
  return (data ?? []) as Mission[];
}

// ---------------------------------------------------------------- eventos

interface EmployeeRow {
  id: string;
  user_id: string | null;
  position: string | null;
  is_active: boolean;
  is_automation: boolean | null;
}

async function loadEmployees(db: Db): Promise<EmployeeRow[]> {
  const { data, error } = await db.from("hr_employees").select("id, user_id, position, is_active, is_automation");
  if (error) failed("cadastro", error);
  return ((data ?? []) as EmployeeRow[]).filter((row) => !row.is_automation);
}

interface EventData {
  events: GamiEvent[];
  /** Valores CIVIL que cada pessoa recebeu em feedbacks e elogios do mural. */
  valuesReceived: Map<string, CivilValueKey[]>;
}

const asCivil = (value: string): CivilValueKey | null => ((CIVIL_KEYS as readonly string[]).includes(value) ? (value as CivilValueKey) : null);

/** Tudo o que pode valer pontos entre duas datas, de todos os módulos (só o que nasceu no ORQESTRAI). */
async function loadEvents(db: Db, employees: EmployeeRow[], start: string, end: string): Promise<EventData> {
  const from = `${start}T00:00:00-03:00`;
  const to = `${end}T23:59:59-03:00`;
  const byUser = new Map(employees.filter((row) => row.user_id).map((row) => [row.user_id as string, row.id]));
  const events: GamiEvent[] = [];
  const valuesReceived = new Map<string, CivilValueKey[]>();
  const addValue = (employeeId: string, value: CivilValueKey | null) => {
    if (!value) return;
    valuesReceived.set(employeeId, [...(valuesReceived.get(employeeId) ?? []), value]);
  };

  const [feedbacks, praises, comments, posts, meetings, actions, pdiActivity, comms, surveys, reviews, ballots] = await Promise.all([
    fetchAll<{ from_employee_id: string; to_employee_id: string; created_at: string; kind: string; civil_values: string[] | null }>("feedbacks", (a, b) =>
      db.from("hr_feedbacks").select("from_employee_id, to_employee_id, created_at, kind, civil_values").is("deleted_at", null).is("feedz_id", null).neq("kind", "boa_pratica").gte("created_at", from).lte("created_at", to).range(a, b)
    ),
    fetchAll<{ post_id: string; user_id: string; praise: string; created_at: string }>("elogios", (a, b) =>
      db.from("hr_celebration_post_praises").select("post_id, user_id, praise, created_at").gte("created_at", from).lte("created_at", to).range(a, b)
    ),
    fetchAll<{ author_employee_id: string | null; user_id: string | null; created_at: string; source: string | null }>("comentários", (a, b) =>
      db.from("hr_celebration_post_comments").select("author_employee_id, user_id, created_at, source").is("feedz_id", null).gte("created_at", from).lte("created_at", to).range(a, b)
    ),
    fetchAll<{ author_employee_id: string | null; created_at: string }>("conquistas", (a, b) =>
      db.from("hr_celebration_posts").select("author_employee_id, created_at").eq("kind", "post").eq("topic", "conquista").is("deleted_at", null).is("feedz_id", null).gte("created_at", from).lte("created_at", to).range(a, b)
    ),
    fetchAll<{ leader_employee_id: string; member_employee_id: string; starts_at: string }>("1:1", (a, b) =>
      db.from("hr_one_on_one_meetings").select("leader_employee_id, member_employee_id, starts_at").eq("status", "realizada").is("feedz_id", null).gte("starts_at", from).lte("starts_at", to).range(a, b)
    ),
    fetchAll<{ completed_at: string; hr_pdi_plans: { employee_id: string } | null }>("ações do PDI", (a, b) =>
      db.from("hr_pdi_actions").select("completed_at, hr_pdi_plans(employee_id)").is("feedz_id", null).gte("completed_at", from).lte("completed_at", to).range(a, b)
    ),
    fetchAll<{ author_user_id: string | null; created_at: string; kind: string }>("histórico do PDI", (a, b) =>
      db.from("hr_pdi_activity").select("author_user_id, created_at, kind").neq("kind", "criacao").gte("created_at", from).lte("created_at", to).range(a, b)
    ),
    fetchAll<{ employee_id: string; acknowledged_at: string }>("comunicados", (a, b) =>
      db.from("comms_recipients").select("employee_id, acknowledged_at").gte("acknowledged_at", from).lte("acknowledged_at", to).range(a, b)
    ),
    fetchAll<{ respondent_employee_id: string | null; respondent_user_id: string | null; submitted_at: string }>("pesquisas", (a, b) =>
      db.from("team_survey_responses").select("respondent_employee_id, respondent_user_id, submitted_at").gte("submitted_at", from).lte("submitted_at", to).range(a, b)
    ),
    fetchAll<{ employee_id: string; self_submitted_at: string | null; manager_submitted_at: string | null; manager_submitted_by: string | null; hr_review_cycles: { feedz_id: number | null } | null }>("avaliações", (a, b) =>
      db
        .from("hr_review_participants")
        .select("employee_id, self_submitted_at, manager_submitted_at, manager_submitted_by, hr_review_cycles(feedz_id)")
        .or(`and(self_submitted_at.gte.${from},self_submitted_at.lte.${to}),and(manager_submitted_at.gte.${from},manager_submitted_at.lte.${to})`)
        .range(a, b)
    ),
    fetchAll<{ voter_employee_id: string | null; voter_user_id: string | null; submitted_at: string }>("BP Awards", (a, b) =>
      db.from("hr_award_ballots").select("voter_employee_id, voter_user_id, submitted_at").not("submitted_at", "is", null).gte("submitted_at", from).lte("submitted_at", to).range(a, b)
    ),
  ]);

  for (const row of feedbacks) {
    events.push({ employee_id: row.from_employee_id, action: "feedback_enviado", at: row.created_at });
    events.push({ employee_id: row.to_employee_id, action: "feedback_recebido", at: row.created_at });
    for (const value of row.civil_values ?? []) addValue(row.to_employee_id, asCivil(value));
  }

  if (praises.length) {
    const postIds = [...new Set(praises.map((row) => row.post_id))];
    const { data: praisedPosts, error } = await db.from("hr_celebration_posts").select("id, employee_id, people").in("id", postIds);
    if (error) failed("posts elogiados", error);
    const celebrated = new Map(((praisedPosts ?? []) as Array<{ id: string; employee_id: string | null; people: string[] | null }>).map((post) => [post.id, post.employee_id ? [post.employee_id] : (post.people ?? [])]));
    for (const row of praises) {
      const giver = byUser.get(row.user_id);
      if (giver) events.push({ employee_id: giver, action: "elogio_civil", at: row.created_at });
      for (const target of celebrated.get(row.post_id) ?? []) if (target !== giver) addValue(target, asCivil(row.praise));
    }
  }
  for (const row of comments) {
    const author = row.author_employee_id ?? (row.user_id ? byUser.get(row.user_id) : null);
    if (author) events.push({ employee_id: author, action: "comentario_mural", at: row.created_at });
  }
  for (const row of posts) if (row.author_employee_id) events.push({ employee_id: row.author_employee_id, action: "conquista_publicada", at: row.created_at });
  for (const row of meetings) {
    events.push({ employee_id: row.leader_employee_id, action: "one_on_one", at: row.starts_at });
    events.push({ employee_id: row.member_employee_id, action: "one_on_one", at: row.starts_at });
  }
  for (const row of actions) if (row.hr_pdi_plans?.employee_id) events.push({ employee_id: row.hr_pdi_plans.employee_id, action: "pdi_acao_concluida", at: row.completed_at });
  for (const row of pdiActivity) {
    const author = row.author_user_id ? byUser.get(row.author_user_id) : null;
    if (author) events.push({ employee_id: author, action: "pdi_atualizacao", at: row.created_at });
  }
  for (const row of comms) events.push({ employee_id: row.employee_id, action: "comunicado_ciencia", at: row.acknowledged_at });
  for (const row of surveys) {
    const who = row.respondent_employee_id ?? (row.respondent_user_id ? byUser.get(row.respondent_user_id) : null);
    if (who) events.push({ employee_id: who, action: "pesquisa_respondida", at: row.submitted_at });
  }
  for (const row of reviews) {
    if (row.hr_review_cycles?.feedz_id) continue;
    if (row.self_submitted_at && row.self_submitted_at >= from && row.self_submitted_at <= to) events.push({ employee_id: row.employee_id, action: "avaliacao_enviada", at: row.self_submitted_at });
    if (row.manager_submitted_at && row.manager_submitted_by && row.manager_submitted_at >= from && row.manager_submitted_at <= to) {
      events.push({ employee_id: row.manager_submitted_by, action: "avaliacao_enviada", at: row.manager_submitted_at });
    }
  }
  for (const row of ballots) {
    const who = row.voter_employee_id ?? (row.voter_user_id ? byUser.get(row.voter_user_id) : null);
    if (who) events.push({ employee_id: who, action: "bp_awards_voto", at: row.submitted_at });
  }
  return { events, valuesReceived };
}

interface KudosRow extends KudosLight {
  id: string;
  message: string;
}

async function loadKudos(db: Db, start: string, end: string): Promise<KudosRow[]> {
  return fetchAll<KudosRow>("pontos entre colegas", (a, b) =>
    db
      .from("gami_kudos")
      .select("id, from_employee_id, to_employee_id, points, civil_value, message, created_at")
      .is("deleted_at", null)
      .gte("created_at", `${start}T00:00:00-03:00`)
      .lte("created_at", `${end}T23:59:59-03:00`)
      .order("created_at", { ascending: false })
      .range(a, b)
  );
}

function toKudos(ctx: Ctx, row: KudosRow): Kudos {
  return {
    id: row.id,
    from: personOf(ctx, row.from_employee_id) ?? UNKNOWN_PERSON,
    to: personOf(ctx, row.to_employee_id) ?? UNKNOWN_PERSON,
    points: row.points,
    civil_value: row.civil_value,
    message: row.message,
    created_at: row.created_at,
  };
}

// ---------------------------------------------------------------- placar do ciclo

interface Board {
  settings: GamiSettings;
  rules: ActionRule[];
  missions: Mission[];
  cycle: Cycle;
  scores: PersonScore[];
  events: GamiEvent[];
  kudos: KudosRow[];
  employees: EmployeeRow[];
}

/** "Sócio de Área", "Sócio Patrimonial", "Sócia…" (no início do cargo, para não pegar "Associado"). */
function isPartnerPosition(position: string | null): boolean {
  return /^s[óo]ci[oa]s?\b/i.test((position ?? "").trim());
}

async function buildBoard(ctx: Ctx, cycle: Cycle, settingsOverride?: GamiSettings): Promise<Board> {
  const [settings, rules, allMissions, employees] = await Promise.all([settingsOverride ? Promise.resolve(settingsOverride) : loadSettings(ctx.db), loadRules(ctx.db), loadMissions(ctx.db), loadEmployees(ctx.db)]);
  const [{ events, valuesReceived }, kudos] = await Promise.all([loadEvents(ctx.db, employees, cycle.start, cycle.end), loadKudos(ctx.db, cycle.start, cycle.end)]);
  const missions = missionsOfCycle(allMissions, cycle);
  const scores: PersonScore[] = employees
    .filter((row) => row.is_active && ctx.people.has(row.id))
    .map((row) => {
      const total = personTotal({
        events: events.filter((event) => event.employee_id === row.id),
        kudosReceived: kudos.filter((item) => item.to_employee_id === row.id),
        missions,
        rules,
        models: settings.models,
        feedbackValues: valuesReceived.get(row.id) ?? [],
      });
      return {
        person: personOf(ctx, row.id) as PdiPerson,
        ...total,
        eligible: !isOutOfContest({ id: row.id, isPartner: isPartnerPosition(row.position) }, settings),
      };
    });
  return { settings, rules, missions: allMissions, cycle, scores, events, kudos, employees };
}

async function loadAwards(ctx: Ctx, filter: { cycleStart?: string; employeeId?: string }): Promise<Award[]> {
  let query = ctx.db.from("gami_awards").select("id, employee_id, rule, placement, civil_value, points, prize, awarded_at, delivered_at, cycle_start").order("awarded_at", { ascending: false }).limit(200);
  if (filter.cycleStart) query = query.eq("cycle_start", filter.cycleStart);
  if (filter.employeeId) query = query.eq("employee_id", filter.employeeId);
  const { data, error } = await query;
  if (error) failed("prêmios", error);
  return ((data ?? []) as Array<{ id: string; employee_id: string; rule: string; placement: number | null; civil_value: string | null; points: number | null; prize: string | null; awarded_at: string; delivered_at: string | null }>).map((row) => ({
    id: row.id,
    person: personOf(ctx, row.employee_id) ?? UNKNOWN_PERSON,
    rule: row.rule,
    placement: row.placement,
    civil_value: row.civil_value,
    points: row.points,
    prize: row.prize,
    awarded_at: row.awarded_at,
    delivered_at: row.delivered_at,
  }));
}

/** Tela do colaborador: meus pontos, extrato, missões, medalhas e o ranking que a configuração deixa ver. */
export async function getOverview(): Promise<GamiOverview> {
  const ctx = await resolveCtx();
  const settings = await loadSettings(ctx.db);
  const today = todayInBrasilia();
  const cycle = cycleOf(today, settings.cycle);
  const empty: GamiOverview = {
    settings,
    cycle,
    me: null,
    my_position: null,
    rules: [],
    ranking: [],
    ranking_total: 0,
    areas: [],
    missions: [],
    medals: [],
    kudos_received: [],
    kudos_given: [],
    allowance_left: 0,
    people: [],
    awards: [],
    prize_text: prizeText(settings),
    out_of_contest: false,
  };
  if (!settings.enabled) return empty;

  const board = await buildBoard(ctx, cycle, settings);
  const me = ctx.employeeId ? board.scores.find((score) => score.person.id === ctx.employeeId) ?? null : null;
  const rows = ranking(board.scores);
  const myEvents = board.events.filter((event) => event.employee_id === ctx.employeeId);
  const givenInCycle = board.kudos.filter((item) => item.from_employee_id === ctx.employeeId);

  let medalList: GamiOverview["medals"] = [];
  if (settings.models.includes("medalhas") && ctx.employeeId) {
    const year = today.slice(0, 4);
    const [yearData, yearKudos] = await Promise.all([loadEvents(ctx.db, board.employees, `${year}-01-01`, today), loadKudos(ctx.db, `${year}-01-01`, today)]);
    const byValue: Partial<Record<CivilValueKey, number>> = {};
    for (const value of yearData.valuesReceived.get(ctx.employeeId) ?? []) byValue[value] = (byValue[value] ?? 0) + 1;
    for (const item of yearKudos.filter((row) => row.to_employee_id === ctx.employeeId)) byValue[item.civil_value] = (byValue[item.civil_value] ?? 0) + 1;
    medalList = medals(yearData.events.filter((event) => event.employee_id === ctx.employeeId), byValue);
  }

  return {
    ...empty,
    me,
    my_position: rows.find((row) => row.person.id === ctx.employeeId)?.position ?? null,
    rules: settings.models.includes("acoes") ? board.rules.filter((rule) => rule.is_active && rule.points > 0) : [],
    ranking: visibleRanking(rows, settings.ranking_visibility, ctx.employeeId),
    ranking_total: rows.length,
    areas: settings.models.includes("areas") ? areaRanking(board.scores) : [],
    missions: settings.models.includes("missoes") ? missionsOfCycle(board.missions, cycle).map((mission) => missionProgress(mission, myEvents)) : [],
    medals: medalList,
    kudos_received: board.kudos.filter((item) => item.to_employee_id === ctx.employeeId).map((row) => toKudos(ctx, row)),
    kudos_given: givenInCycle.map((row) => toKudos(ctx, row)),
    allowance_left: settings.models.includes("colegas") ? givingRoom({ allowance: settings.peer_allowance, maxPerPerson: settings.peer_max_per_person, givenInCycle, to: "" }).left : 0,
    people: [...ctx.people.values()].filter((person) => person.is_active && person.id !== ctx.employeeId).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    awards: ctx.employeeId ? await loadAwards(ctx, { employeeId: ctx.employeeId }) : [],
    out_of_contest: me ? !me.eligible : false,
  };
}

const kudosSchema = z.object({
  to_employee_id: z.string().uuid("Escolha o colega."),
  points: z.number().int().min(1, "Escolha quantos pontos."),
  civil_value: z.enum(CIVIL_KEYS),
  message: z.string().trim().min(3, "Escreva por que está reconhecendo.").max(1000, "Mensagem longa demais."),
});

export async function giveKudos(input: unknown): Promise<{ id: string }> {
  const data = parse(kudosSchema, input);
  const ctx = await resolveCtx();
  const settings = await loadSettings(ctx.db);
  if (!settings.enabled || !settings.models.includes("colegas")) throw new RhHttpError("O reconhecimento entre colegas está desligado.", 409, "DISABLED");
  if (!ctx.employeeId) throw new RhHttpError("Seu usuário não está ligado a um cadastro de colaborador.", 400, "NO_EMPLOYEE");
  if (data.to_employee_id === ctx.employeeId) throw new RhHttpError("Os pontos são para os colegas.", 400, "INVALID_INPUT");
  if (!ctx.people.get(data.to_employee_id)?.is_active) throw new RhHttpError("Colega não encontrado no cadastro ativo.", 400, "INVALID_INPUT");
  const cycle = cycleOf(todayInBrasilia(), settings.cycle);
  const given = (await loadKudos(ctx.db, cycle.start, cycle.end)).filter((row) => row.from_employee_id === ctx.employeeId);
  const room = givingRoom({ allowance: settings.peer_allowance, maxPerPerson: settings.peer_max_per_person, givenInCycle: given, to: data.to_employee_id });
  if (data.points > room.leftForPerson) {
    throw new RhHttpError(room.left === 0 ? "Sua cota do ciclo acabou." : `Você ainda pode dar até ${room.leftForPerson} pontos para essa pessoa neste ciclo.`, 400, "LIMIT");
  }
  const { data: row, error } = await ctx.db
    .from("gami_kudos")
    .insert({ from_employee_id: ctx.employeeId, to_employee_id: data.to_employee_id, points: data.points, civil_value: data.civil_value, message: data.message })
    .select("id")
    .single();
  if (error) failed("dar pontos", error);
  // Com a trava ligada (teste com o RH), ninguém é avisado.
  if (!GAMI_HR_ONLY) {
    await notifyEmployees(ctx.db, [data.to_employee_id], {
      kind: "gamificacao_pontos",
      title: `${ctx.people.get(ctx.employeeId)?.name ?? "Um colega"} te deu ${data.points} pontos`,
      body: data.message.slice(0, 200),
      link: "/gamificacao",
      actorEmployeeId: ctx.employeeId,
    });
  }
  return { id: row.id as string };
}

// ---------------------------------------------------------------- Gestão (RH)

export async function getHrOverview(cycleStart?: string | null): Promise<GamiHrOverview> {
  const ctx = await requireHr();
  const settings = await loadSettings(ctx.db);
  const today = todayInBrasilia();
  const cycles = recentCycles(today, settings.cycle, 6);
  const cycle = cycles.find((item) => item.start === cycleStart) ?? cycles[0];
  const board = await buildBoard(ctx, cycle, settings);
  const sorted = [...board.scores].sort((a, b) => b.total - a.total || a.person.name.localeCompare(b.person.name, "pt-BR"));
  return {
    settings,
    rules: board.rules,
    missions: board.missions,
    cycle,
    cycles,
    scores: sorted,
    areas: areaRanking(board.scores),
    candidates: prizeCandidates(board.scores, settings),
    eligible_for_draw: settings.prize_mode === "sorteio" ? drawPool(board.scores, settings.prize_min_givers).map((score) => score.person) : [],
    awards: await loadAwards(ctx, { cycleStart: cycle.start }),
    kudos: board.kudos.map((row) => toKudos(ctx, row)),
    people: [...ctx.people.values()].filter((person) => person.is_active).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
  };
}

const settingsSchema = z.object({
  enabled: z.boolean().optional(),
  cycle: z.enum(["mensal", "trimestral"]).optional(),
  models: z.array(z.enum(GAMI_MODELS.map((model) => model.key) as [string, ...string[]])).optional(),
  peer_allowance: z.number().int().min(10).max(10000).optional(),
  peer_max_per_person: z.number().int().min(1).max(10000).optional(),
  ranking_visibility: z.enum(["completo", "top3", "so_rh"]).optional(),
  prize_mode: z.enum(["nenhum", "meta", "top", "sorteio", "destaque_civil"]).optional(),
  prize_description: z.string().trim().max(500).nullable().optional(),
  prize_value: z.number().min(0).max(100000).nullable().optional(),
  prize_goal: z.number().int().min(1).max(10000000).nullable().optional(),
  prize_top_n: z.number().int().min(1).max(20).optional(),
  prize_min_givers: z.number().int().min(1).max(50).optional(),
  exclude_partners: z.boolean().optional(),
  excluded_employee_ids: z.array(z.string().uuid()).max(200).optional(),
});

export async function saveSettings(input: unknown): Promise<GamiSettings> {
  const data = parse(settingsSchema, input);
  const ctx = await requireHr();
  const { error } = await ctx.db.from("gami_settings").upsert({ id: true, ...data, updated_at: new Date().toISOString(), updated_by: ctx.userId }, { onConflict: "id" });
  if (error) failed("salvar configurações", error);
  return loadSettings(ctx.db);
}

const ruleSchema = z.object({
  key: z.enum(GAMI_ACTIONS.map((action) => action.key) as [GamiActionKey, ...GamiActionKey[]]),
  points: z.number().int().min(0).max(100000),
  cycle_limit: z.number().int().min(1).max(1000).nullable(),
  is_active: z.boolean(),
});

export async function saveRules(input: unknown): Promise<ActionRule[]> {
  const rules = parse(z.array(ruleSchema).min(1).max(GAMI_ACTIONS.length), input);
  const ctx = await requireHr();
  const now = new Date().toISOString();
  const { error } = await ctx.db.from("gami_action_rules").upsert(rules.map((rule) => ({ ...rule, updated_at: now, updated_by: ctx.userId })), { onConflict: "key" });
  if (error) failed("salvar ações", error);
  return loadRules(ctx.db);
}

const missionSchema = z
  .object({
    id: z.string().uuid().optional(),
    title: z.string().trim().min(3, "Dê um título à missão.").max(120),
    description: z.string().trim().max(500).nullable(),
    action_key: z.enum(GAMI_ACTIONS.map((action) => action.key) as [GamiActionKey, ...GamiActionKey[]]),
    target: z.number().int().min(1).max(1000),
    points: z.number().int().min(0).max(100000),
    starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    ends_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    is_active: z.boolean(),
  })
  .refine((value) => value.ends_on >= value.starts_on, "O fim vem depois do início.");

export async function saveMission(input: unknown): Promise<{ id: string }> {
  const data = parse(missionSchema, input);
  const ctx = await requireHr();
  const { id, ...payload } = data;
  if (id) {
    const { error } = await ctx.db.from("gami_missions").update(payload).eq("id", id);
    if (error) failed("editar missão", error);
    return { id };
  }
  const { data: row, error } = await ctx.db.from("gami_missions").insert({ ...payload, created_by: ctx.userId }).select("id").single();
  if (error) failed("nova missão", error);
  return { id: row.id as string };
}

export async function deleteMission(id: string): Promise<void> {
  parse(z.string().uuid(), id);
  const ctx = await requireHr();
  const { error } = await ctx.db.from("gami_missions").delete().eq("id", id);
  if (error) failed("apagar missão", error);
}

export async function deleteKudos(id: string): Promise<void> {
  parse(z.string().uuid(), id);
  const ctx = await requireHr();
  const { error } = await ctx.db.from("gami_kudos").update({ deleted_at: new Date().toISOString(), deleted_by: ctx.userId }).eq("id", id).is("deleted_at", null);
  if (error) failed("tirar pontos", error);
}

const awardSchema = z.object({
  cycle_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  winners: z
    .array(
      z.object({
        employee_id: z.string().uuid(),
        rule: z.enum(["meta", "top", "destaque_civil", "manual"]),
        placement: z.number().int().nullable(),
        civil_value: z.enum(CIVIL_KEYS).nullable(),
        points: z.number().int().nullable(),
      })
    )
    .min(1)
    .max(50),
});

async function cycleFor(ctx: Ctx, start: string): Promise<Cycle> {
  const settings = await loadSettings(ctx.db);
  const cycle = cycleOf(start, settings.cycle);
  if (cycle.start !== start) throw new RhHttpError("Ciclo inválido.", 400, "INVALID_INPUT");
  return cycle;
}

/** Registra os vencedores do ciclo (a lista sai das regras do prêmio; o RH confirma). */
export async function registerAwards(input: unknown): Promise<{ count: number }> {
  const data = parse(awardSchema, input);
  const ctx = await requireHr();
  const cycle = await cycleFor(ctx, data.cycle_start);
  const settings = await loadSettings(ctx.db);
  const prize = settings.prize_description ? `${settings.prize_description}${settings.prize_value ? ` (até R$ ${settings.prize_value})` : ""}` : null;
  const { error } = await ctx.db.from("gami_awards").upsert(
    data.winners.map((winner) => ({ cycle_start: cycle.start, cycle_end: cycle.end, ...winner, prize, created_by: ctx.userId })),
    { onConflict: "cycle_start,employee_id,rule", ignoreDuplicates: true }
  );
  if (error) failed("registrar prêmios", error);
  return { count: data.winners.length };
}

/** Sorteio entre quem recebeu pontos de N colegas diferentes no ciclo. */
export async function drawAward(input: unknown): Promise<Award> {
  const { cycle_start } = parse(z.object({ cycle_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }), input);
  const ctx = await requireHr();
  const cycle = await cycleFor(ctx, cycle_start);
  const board = await buildBoard(ctx, cycle);
  const already = new Set((await loadAwards(ctx, { cycleStart: cycle.start })).filter((award) => award.rule === "sorteio").map((award) => award.person.id));
  const pool = drawPool(board.scores, board.settings.prize_min_givers).filter((score) => !already.has(score.person.id));
  const winner = drawOne(pool, pool.length ? randomInt(pool.length) / pool.length : 0);
  if (!winner) throw new RhHttpError("Ninguém pode ser sorteado neste ciclo.", 409, "EMPTY_POOL");
  const prize = board.settings.prize_description ?? null;
  const { data, error } = await ctx.db
    .from("gami_awards")
    .insert({ cycle_start: cycle.start, cycle_end: cycle.end, employee_id: winner.person.id, rule: "sorteio", points: winner.total, prize, notes: `Sorteado entre ${pool.length} pessoas.`, created_by: ctx.userId })
    .select("id, awarded_at")
    .single();
  if (error) failed("sorteio", error);
  return { id: data.id as string, person: winner.person, rule: "sorteio", placement: null, civil_value: null, points: winner.total, prize, awarded_at: data.awarded_at as string, delivered_at: null };
}

export async function updateAward(id: string, input: unknown): Promise<void> {
  parse(z.string().uuid(), id);
  const { delivered } = parse(z.object({ delivered: z.boolean() }), input);
  const ctx = await requireHr();
  const { error } = await ctx.db.from("gami_awards").update({ delivered_at: delivered ? new Date().toISOString() : null }).eq("id", id);
  if (error) failed("entrega do prêmio", error);
}

export async function deleteAward(id: string): Promise<void> {
  parse(z.string().uuid(), id);
  const ctx = await requireHr();
  const { error } = await ctx.db.from("gami_awards").delete().eq("id", id);
  if (error) failed("apagar prêmio", error);
}
