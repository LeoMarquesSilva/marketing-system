import type { PdiPerson } from "@/lib/rh/pdi/types";

/** Desligamentos e turnover (docs/feedz/proposta-gestao-pessoas.md). */

export type TerminationKind = "pedido_demissao" | "dispensa" | "comum_acordo" | "fim_contrato" | "outro";
/** Agrupamento dos gráficos (o do Feedz: voluntário, involuntário e comum acordo). */
export type TerminationGroup = "voluntario" | "involuntario" | "acordo" | "outro" | "nao_informado";
export type Rehire = "sim" | "nao" | "talvez";
export type TenureBand = "ate_6m" | "6_12m" | "1_2a" | "2_5a" | "5a_mais";
export type PeriodKey = "12m" | "ano" | "ano_anterior" | "tudo";

export const KIND_LABEL: Record<TerminationKind, string> = {
  pedido_demissao: "Pedido de demissão",
  dispensa: "Dispensa",
  comum_acordo: "Comum acordo",
  fim_contrato: "Fim de contrato ou estágio",
  outro: "Outro",
};

export const GROUP_LABEL: Record<TerminationGroup, string> = {
  voluntario: "Voluntário",
  involuntario: "Involuntário",
  acordo: "Comum acordo",
  outro: "Outro",
  nao_informado: "Não informado",
};

export const TENURE_LABEL: Record<TenureBand, string> = {
  ate_6m: "Até 6 meses",
  "6_12m": "6 a 12 meses",
  "1_2a": "1 a 2 anos",
  "2_5a": "2 a 5 anos",
  "5a_mais": "Mais de 5 anos",
};

export const REHIRE_LABEL: Record<Rehire, string> = { sim: "Sim", nao: "Não", talvez: "Talvez" };

export interface TerminationReason {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
}

export type InterviewAnswers = Record<string, number | string | null>;

export interface TerminationRecord {
  id: string;
  person: PdiPerson;
  last_day: string;
  kind: TerminationKind | null;
  group: TerminationGroup;
  reason: { id: string; name: string } | null;
  regrettable: boolean | null;
  rehire: Rehire | null;
  notes: string | null;
  department: string | null;
  position: string | null;
  manager: PdiPerson | null;
  admission_date: string | null;
  tenure_months: number | null;
  tenure_band: TenureBand | null;
  interview: InterviewAnswers | null;
  interview_at: string | null;
  source: "orqestrai" | "feedz";
  /** Ainda não chegou o último dia. */
  upcoming: boolean;
}

export interface TurnoverSummary {
  terminations: number;
  admissions: number;
  /** Taxa do período: desligamentos ÷ média de ativos (início e fim), em %. */
  rate: number | null;
  headcount_start: number;
  headcount_end: number;
  voluntary: number;
  involuntary: number;
  agreement: number;
  other: number;
  not_informed: number;
  regrettable: number;
}

export interface MonthPoint {
  month: string;
  admissions: number;
  voluntary: number;
  involuntary: number;
  other: number;
  rate: number | null;
}

export interface BreakdownRow {
  key: string;
  label: string;
  person?: PdiPerson | null;
  total: number;
  voluntary: number;
}

export interface InterviewScore {
  key: string;
  label: string;
  average: number | null;
  count: number;
}

export interface InterviewSummary {
  count: number;
  scores: InterviewScore[];
  recommend: { count: number; average: number | null; promoters: number; passives: number; detractors: number; nps: number | null };
  stay: Array<{ id: string; person: PdiPerson; text: string; last_day: string }>;
}

export interface TurnoverOverview {
  period: { key: PeriodKey; start: string; end: string; label: string };
  today: string;
  summary: TurnoverSummary;
  months: MonthPoint[];
  by_department: BreakdownRow[];
  by_manager: BreakdownRow[];
  by_tenure: BreakdownRow[];
  by_reason: BreakdownRow[];
  records: TerminationRecord[];
  /** Inativos no VIOS sem registro de desligamento: ficam fora das contas até o RH registrar. */
  unregistered: Array<PdiPerson & { admission_date: string | null }>;
  reasons: TerminationReason[];
  interview: InterviewSummary;
  /** Quem pode receber um registro: ativos e inativos sem registro. */
  people: PdiPerson[];
}

export interface TerminationInput {
  id?: string;
  employee_id: string;
  last_day: string;
  kind: TerminationKind | null;
  reason_id: string | null;
  regrettable: boolean | null;
  rehire: Rehire | null;
  notes: string | null;
}

export interface AccessRow {
  person: PdiPerson;
  email: string | null;
  last_seen_at: string | null;
  days: number | null;
  has_user: boolean;
}

export interface AccessOverview {
  today: string;
  rows: AccessRow[];
  limit_days: number;
}

export interface ManagerTreeNode {
  person: PdiPerson;
  direct: number;
  total: number;
  children: ManagerTreeNode[];
}

export interface ManagerTree {
  roots: ManagerTreeNode[];
  /** Ativos sem gestor direto que também não lideram ninguém. */
  loose: PdiPerson[];
  total: number;
}
