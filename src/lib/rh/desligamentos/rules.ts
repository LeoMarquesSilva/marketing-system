/** Regras puras de desligamentos e turnover (testadas em rules.test.ts). */

import { INTERVIEW_QUESTIONS } from "./interview";
import type {
  InterviewAnswers,
  InterviewSummary,
  MonthPoint,
  PeriodKey,
  TenureBand,
  TerminationGroup,
  TerminationKind,
} from "./types";

export function groupOf(kind: TerminationKind | null): TerminationGroup {
  if (kind === "pedido_demissao") return "voluntario";
  if (kind === "dispensa" || kind === "fim_contrato") return "involuntario";
  if (kind === "comum_acordo") return "acordo";
  if (kind === "outro") return "outro";
  return "nao_informado";
}

function parts(iso: string): [number, number, number] {
  return [Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), Number(iso.slice(8, 10))];
}

/** Meses completos entre a admissão e o último dia. */
export function tenureMonths(admission: string | null, lastDay: string): number | null {
  if (!admission || admission > lastDay) return null;
  const [y1, m1, d1] = parts(admission);
  const [y2, m2, d2] = parts(lastDay);
  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
}

export function tenureBand(months: number | null): TenureBand | null {
  if (months === null) return null;
  if (months < 6) return "ate_6m";
  if (months < 12) return "6_12m";
  if (months < 24) return "1_2a";
  if (months < 60) return "2_5a";
  return "5a_mais";
}

export function addDays(iso: string, amount: number): string {
  const [y, m, d] = parts(iso);
  return new Date(Date.UTC(y, m - 1, d + amount)).toISOString().slice(0, 10);
}

export function periodRange(key: PeriodKey, today: string, firstDate: string | null): { start: string; end: string; label: string } {
  const year = Number(today.slice(0, 4));
  if (key === "ano") return { start: `${year}-01-01`, end: today, label: `${year} até hoje` };
  if (key === "ano_anterior") return { start: `${year - 1}-01-01`, end: `${year - 1}-12-31`, label: String(year - 1) };
  if (key === "tudo") return { start: firstDate && firstDate < today ? firstDate : addDays(today, -364), end: today, label: "Todo o histórico" };
  return { start: addDays(today, -364), end: today, label: "Últimos 12 meses" };
}

export interface HeadcountRow {
  admission_date: string | null;
  is_active: boolean;
  /** Último dia do desligamento registrado (null = sem registro). */
  last_day: string | null;
}

/**
 * Quem estava na casa no dia: admitido até o dia e ainda sem sair. Sem registro de desligamento,
 * vale a situação do VIOS (ativo conta, inativo fica de fora porque não sabemos quando saiu).
 */
export function headcountAt(rows: HeadcountRow[], day: string): number {
  return rows.filter((row) => {
    if (!row.admission_date || row.admission_date > day) return false;
    if (row.last_day) return row.last_day >= day;
    return row.is_active;
  }).length;
}

/** Fórmula do Feedz: desligamentos ÷ média de ativos (início e fim), em %, com uma casa. */
export function turnoverRate(terminations: number, start: number, end: number): number | null {
  const average = (start + end) / 2;
  if (average <= 0) return null;
  return Math.round((terminations / average) * 1000) / 10;
}

export function monthsBetween(start: string, end: string): string[] {
  const result: string[] = [];
  let [year, month] = parts(start);
  const [endYear, endMonth] = parts(end);
  while (year < endYear || (year === endYear && month <= endMonth)) {
    result.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return result;
}

function monthEnd(month: string): string {
  const [year, value] = [Number(month.slice(0, 4)), Number(month.slice(5, 7))];
  return new Date(Date.UTC(year, value, 0)).toISOString().slice(0, 10);
}

export function monthlySeries(
  months: string[],
  rows: HeadcountRow[],
  terminations: Array<{ last_day: string; group: TerminationGroup }>,
  today: string
): MonthPoint[] {
  return months.map((month) => {
    const first = `${month}-01`;
    const last = monthEnd(month) > today ? today : monthEnd(month);
    const inMonth = terminations.filter((item) => item.last_day.slice(0, 7) === month && item.last_day <= today);
    const admissions = rows.filter((row) => row.admission_date && row.admission_date.slice(0, 7) === month && row.admission_date <= today).length;
    return {
      month,
      admissions,
      voluntary: inMonth.filter((item) => item.group === "voluntario").length,
      involuntary: inMonth.filter((item) => item.group === "involuntario").length,
      other: inMonth.filter((item) => item.group !== "voluntario" && item.group !== "involuntario").length,
      rate: turnoverRate(inMonth.length, headcountAt(rows, addDays(first, -1)), headcountAt(rows, last)),
    };
  });
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10;
}

/** Médias da entrevista (escala 1–5) e o "recomendaria" de 0 a 10, no formato do eNPS. */
export function summarizeInterviews<T extends { interview: InterviewAnswers | null }>(records: T[]): Omit<InterviewSummary, "stay"> {
  const answered = records.filter((record) => record.interview && Object.keys(record.interview).length > 0);
  const scores = INTERVIEW_QUESTIONS.filter((question) => question.kind === "escala").map((question) => {
    const values = answered.map((record) => record.interview?.[question.key]).filter((value): value is number => typeof value === "number");
    return { key: question.key, label: question.label, average: average(values), count: values.length };
  });
  const recommend = answered.map((record) => record.interview?.recomendaria).filter((value): value is number => typeof value === "number");
  const promoters = recommend.filter((value) => value >= 9).length;
  const detractors = recommend.filter((value) => value <= 6).length;
  return {
    count: answered.length,
    scores,
    recommend: {
      count: recommend.length,
      average: average(recommend),
      promoters,
      passives: recommend.length - promoters - detractors,
      detractors,
      nps: recommend.length ? Math.round(((promoters - detractors) / recommend.length) * 100) : null,
    },
  };
}

export interface TreeNode<P> {
  person: P;
  direct: number;
  total: number;
  children: TreeNode<P>[];
}

/** Árvore "quem responde a quem" pelo gestor direto (só ativos). */
export function buildManagerTree<P extends { id: string; name: string }>(
  people: P[],
  managerOf: (id: string) => string | null
): { roots: TreeNode<P>[]; loose: P[]; total: number } {
  const byId = new Map(people.map((person) => [person.id, person]));
  const children = new Map<string, P[]>();
  for (const person of people) {
    const manager = managerOf(person.id);
    if (!manager || !byId.has(manager) || manager === person.id) continue;
    children.set(manager, [...(children.get(manager) ?? []), person]);
  }
  const sortPeople = (list: P[]) => [...list].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const build = (person: P, seen: Set<string>): TreeNode<P> => {
    seen.add(person.id);
    const kids = sortPeople(children.get(person.id) ?? []).filter((child) => !seen.has(child.id)).map((child) => build(child, seen));
    return { person, direct: kids.length, total: kids.reduce((sum, kid) => sum + 1 + kid.total, 0), children: kids };
  };
  const seen = new Set<string>();
  const tops = people.filter((person) => {
    const manager = managerOf(person.id);
    return !manager || !byId.has(manager) || manager === person.id;
  });
  const roots = sortPeople(tops)
    .filter((person) => (children.get(person.id) ?? []).length > 0)
    .map((person) => build(person, seen))
    .sort((a, b) => b.total - a.total || a.person.name.localeCompare(b.person.name, "pt-BR"));
  // Ciclo no cadastro (A gestor de B e B de A): entra como raiz para ninguém sumir.
  for (const person of sortPeople(people)) {
    if (!seen.has(person.id) && (children.get(person.id) ?? []).length > 0 && !tops.includes(person)) roots.push(build(person, seen));
  }
  const loose = sortPeople(tops.filter((person) => !seen.has(person.id)));
  return { roots, loose, total: people.length };
}
