/** Regras puras da gamificação (testadas em rules.test.ts). */

import { CIVIL_KEYS, GAMI_ACTIONS, MEDALS, type CivilValueKey, type GamiActionKey } from "./catalog";
import type {
  ActionRule,
  AreaRow,
  Cycle,
  CycleKind,
  GamiEvent,
  GamiSettings,
  Medal,
  Mission,
  MissionProgress,
  PersonScore,
  PrizeCandidate,
  RankingRow,
  ScoreLine,
} from "./types";

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function lastDay(year: number, month: number): string {
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** Ciclo que contém o dia (mensal ou trimestral). */
export function cycleOf(day: string, kind: CycleKind): Cycle {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  if (kind === "trimestral") {
    const first = Math.floor((month - 1) / 3) * 3 + 1;
    return {
      start: `${year}-${String(first).padStart(2, "0")}-01`,
      end: lastDay(year, first + 2),
      label: `${Math.floor((month - 1) / 3) + 1}º trimestre de ${year}`,
    };
  }
  return { start: `${year}-${String(month).padStart(2, "0")}-01`, end: lastDay(year, month), label: `${MONTHS[month - 1]} de ${year}` };
}

/** Ciclos anteriores (o atual primeiro). */
export function recentCycles(day: string, kind: CycleKind, count: number): Cycle[] {
  const result: Cycle[] = [];
  let cursor = day;
  for (let index = 0; index < count; index++) {
    const cycle = cycleOf(cursor, kind);
    result.push(cycle);
    const previous = new Date(`${cycle.start}T12:00:00Z`);
    previous.setUTCDate(previous.getUTCDate() - 1);
    cursor = previous.toISOString().slice(0, 10);
  }
  return result;
}

export function inCycle(at: string, cycle: Pick<Cycle, "start" | "end">): boolean {
  const day = at.slice(0, 10);
  return day >= cycle.start && day <= cycle.end;
}

/** Pontos das ações com o limite por ciclo (só as ações ligadas). */
export function scoreActions(events: GamiEvent[], rules: ActionRule[]): ScoreLine[] {
  const counts = new Map<GamiActionKey, number>();
  for (const event of events) counts.set(event.action, (counts.get(event.action) ?? 0) + 1);
  return rules
    .filter((rule) => rule.is_active && rule.points > 0)
    .map((rule) => {
      const count = counts.get(rule.key) ?? 0;
      const counted = rule.cycle_limit ? Math.min(count, rule.cycle_limit) : count;
      return { key: rule.key, count, counted, points: counted * rule.points };
    })
    .filter((line) => line.count > 0);
}

export function missionProgress(mission: Mission, events: GamiEvent[]): MissionProgress {
  const count = events.filter((event) => event.action === mission.action_key && event.at.slice(0, 10) >= mission.starts_on && event.at.slice(0, 10) <= mission.ends_on).length;
  return { mission, count, done: count >= mission.target };
}

/** Missões que valem no ciclo: ativas e com o período encostando no ciclo. */
export function missionsOfCycle(missions: Mission[], cycle: Pick<Cycle, "start" | "end">): Mission[] {
  return missions.filter((mission) => mission.is_active && mission.starts_on <= cycle.end && mission.ends_on >= cycle.start);
}

export interface KudosLight {
  from_employee_id: string;
  to_employee_id: string;
  points: number;
  civil_value: CivilValueKey;
  created_at: string;
}

export interface Contestant {
  id: string;
  isPartner: boolean;
}

export function isOutOfContest(contestant: Contestant, settings: Pick<GamiSettings, "exclude_partners" | "excluded_employee_ids">): boolean {
  return (settings.exclude_partners && contestant.isPartner) || settings.excluded_employee_ids.includes(contestant.id);
}

/** Pontos de uma pessoa no ciclo, pelos modelos ligados. */
export function personTotal(input: {
  events: GamiEvent[];
  kudosReceived: KudosLight[];
  missions: Mission[];
  rules: ActionRule[];
  models: GamiSettings["models"];
  feedbackValues?: CivilValueKey[];
}): Pick<PersonScore, "total" | "actions" | "kudos_points" | "kudos_givers" | "missions_points" | "by_value"> {
  const actions = input.models.includes("acoes") ? scoreActions(input.events, input.rules) : [];
  const kudos = input.models.includes("colegas") ? input.kudosReceived : [];
  const missionsPoints = input.models.includes("missoes")
    ? input.missions.map((mission) => missionProgress(mission, input.events)).filter((progress) => progress.done).reduce((sum, progress) => sum + progress.mission.points, 0)
    : 0;
  const kudosPoints = kudos.reduce((sum, item) => sum + item.points, 0);
  const byValue: Partial<Record<CivilValueKey, number>> = {};
  for (const item of kudos) byValue[item.civil_value] = (byValue[item.civil_value] ?? 0) + 1;
  for (const value of input.feedbackValues ?? []) byValue[value] = (byValue[value] ?? 0) + 1;
  return {
    total: actions.reduce((sum, line) => sum + line.points, 0) + kudosPoints + missionsPoints,
    actions,
    kudos_points: kudosPoints,
    kudos_givers: new Set(kudos.map((item) => item.from_employee_id)).size,
    missions_points: missionsPoints,
    by_value: byValue,
  };
}

/** Ranking de quem concorre (empate divide a posição). */
export function ranking(scores: Array<Pick<PersonScore, "person" | "total" | "eligible">>): RankingRow[] {
  const sorted = scores
    .filter((score) => score.eligible)
    .sort((a, b) => b.total - a.total || a.person.name.localeCompare(b.person.name, "pt-BR"));
  let position = 0;
  let last: number | null = null;
  return sorted.map((score, index) => {
    if (score.total !== last) {
      position = index + 1;
      last = score.total;
    }
    return { position, person: score.person, total: score.total };
  });
}

/** O que o colaborador vê do ranking, conforme a configuração. */
export function visibleRanking(rows: RankingRow[], visibility: GamiSettings["ranking_visibility"], myId: string | null): RankingRow[] {
  if (visibility === "completo") return rows;
  if (visibility === "so_rh") return rows.filter((row) => row.person.id === myId);
  const top = rows.filter((row) => row.position <= 3 && row.total > 0);
  const mine = rows.find((row) => row.person.id === myId);
  return mine && !top.some((row) => row.person.id === mine.person.id) ? [...top, mine] : top;
}

export function areaRanking(scores: Array<Pick<PersonScore, "person" | "total" | "eligible">>): AreaRow[] {
  const groups = new Map<string, number[]>();
  for (const score of scores) {
    if (!score.eligible) continue;
    const area = score.person.department ?? "Sem área";
    groups.set(area, [...(groups.get(area) ?? []), score.total]);
  }
  return [...groups]
    .map(([area, totals]) => ({ area, people: totals.length, average: Math.round(totals.reduce((sum, value) => sum + value, 0) / totals.length) }))
    .sort((a, b) => b.average - a.average || a.area.localeCompare(b.area, "pt-BR"));
}

/** Quem leva o prêmio do ciclo pela regra escolhida (o sorteio só lista quem pode ser sorteado). */
export function prizeCandidates(scores: PersonScore[], settings: GamiSettings): PrizeCandidate[] {
  const eligible = scores.filter((score) => score.eligible);
  if (settings.prize_mode === "meta" && settings.prize_goal) {
    return eligible
      .filter((score) => score.total >= (settings.prize_goal as number))
      .sort((a, b) => b.total - a.total)
      .map((score) => ({ person: score.person, rule: "meta", placement: null, civil_value: null, points: score.total }));
  }
  if (settings.prize_mode === "top") {
    return ranking(eligible)
      .filter((row) => row.position <= settings.prize_top_n && row.total > 0)
      .map((row) => ({ person: row.person, rule: "top", placement: row.position, civil_value: null, points: row.total }));
  }
  if (settings.prize_mode === "destaque_civil") {
    const result: PrizeCandidate[] = [];
    for (const value of CIVIL_KEYS) {
      const best = Math.max(0, ...eligible.map((score) => score.by_value[value] ?? 0));
      if (!best) continue;
      for (const score of eligible.filter((item) => (item.by_value[value] ?? 0) === best)) {
        result.push({ person: score.person, rule: "destaque_civil", placement: null, civil_value: value, points: best });
      }
    }
    return result;
  }
  return [];
}

/** Quem pode entrar no sorteio: recebeu pontos de pelo menos N colegas diferentes no ciclo. */
export function drawPool(scores: PersonScore[], minGivers: number): PersonScore[] {
  return scores.filter((score) => score.eligible && score.kudos_givers >= minGivers);
}

/** Sorteio com um número de 0 a 1 (vem de crypto no servidor). */
export function drawOne<T>(pool: T[], random: number): T | null {
  if (!pool.length) return null;
  return pool[Math.min(pool.length - 1, Math.floor(random * pool.length))];
}

/** Medalhas pelo ano: conta as ações (e os reconhecimentos por valor) desde 1º de janeiro. */
export function medals(yearEvents: GamiEvent[], recognitionsByValue: Partial<Record<CivilValueKey, number>>): Medal[] {
  return MEDALS.map((medal) => {
    const progress =
      medal.action === "reconhecimento_por_valor"
        ? Math.max(0, ...Object.values(recognitionsByValue).map((value) => value ?? 0))
        : yearEvents.filter((event) => event.action === medal.action).length;
    return { key: medal.key, title: medal.title, description: medal.description, earned: progress >= medal.threshold, progress: Math.min(progress, medal.threshold), threshold: medal.threshold };
  });
}

/** Regras padrão: ação desligada, com os números de referência prontos para ligar. */
export function defaultRules(saved: Array<Partial<ActionRule> & { key: string }>): ActionRule[] {
  const byKey = new Map(saved.map((rule) => [rule.key, rule]));
  return GAMI_ACTIONS.map((action) => {
    const rule = byKey.get(action.key);
    return {
      key: action.key,
      points: rule?.points ?? action.reference.points,
      cycle_limit: rule ? (rule.cycle_limit ?? null) : action.reference.limit,
      is_active: rule?.is_active ?? false,
    };
  });
}

/** Quanto ainda dá para dar a alguém: cota do ciclo e teto por pessoa. */
export function givingRoom(input: { allowance: number; maxPerPerson: number; givenInCycle: KudosLight[]; to: string }): { left: number; leftForPerson: number } {
  const spent = input.givenInCycle.reduce((sum, item) => sum + item.points, 0);
  const toPerson = input.givenInCycle.filter((item) => item.to_employee_id === input.to).reduce((sum, item) => sum + item.points, 0);
  const left = Math.max(0, input.allowance - spent);
  return { left, leftForPerson: Math.max(0, Math.min(left, input.maxPerPerson - toPerson)) };
}

/** Frase do prêmio para o colaborador e para a Gestão. */
export function prizeText(settings: GamiSettings): string | null {
  const value = settings.prize_value ? ` (até R$ ${settings.prize_value.toLocaleString("pt-BR", { minimumFractionDigits: 0 })})` : "";
  const what = settings.prize_description ? `${settings.prize_description}${value}` : null;
  switch (settings.prize_mode) {
    case "meta":
      return `Quem passar de ${settings.prize_goal ?? "—"} pontos no ciclo ganha${what ? `: ${what}` : ""}.`;
    case "top":
      return `Os ${settings.prize_top_n} primeiros do ranking ganham${what ? `: ${what}` : ""}.`;
    case "sorteio":
      return `Sorteio entre quem recebeu pontos de ${settings.prize_min_givers} ou mais colegas diferentes${what ? `: ${what}` : ""}.`;
    case "destaque_civil":
      return `Um destaque por valor CIVIL: quem mais foi reconhecido em cada valor${what ? `: ${what}` : ""}.`;
    default:
      return null;
  }
}
