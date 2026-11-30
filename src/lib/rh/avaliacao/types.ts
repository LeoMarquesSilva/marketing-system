import type { CivilKey } from "@/lib/rh/pdi/civil";
import type { PdiPerson } from "@/lib/rh/pdi/types";

/** Avaliação de competências: tipos compartilhados entre servidor e telas. */

export type ReviewStatus = "rascunho" | "avaliacao" | "calibracao" | "resultados" | "encerrado";
export type ReviewerType = "auto" | "gestor";
export type CriterionAudience = "todos" | "gestores";

export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  rascunho: "Em preparação",
  avaliacao: "Avaliações abertas",
  calibracao: "Calibração",
  resultados: "Resultados e devolutivas",
  encerrado: "Encerrado",
};

export interface ScaleLevel {
  value: number;
  label: string;
  description: string;
}

/** Escala de 4 conceitos usada no Feedz (ciclos 2025 e 2026). */
export const DEFAULT_SCALE: ScaleLevel[] = [
  { value: 1, label: "Não atende", description: "Não demonstra o comportamento ou demonstra em frequência muito baixa." },
  {
    value: 2,
    label: "Atende parcialmente",
    description: "Demonstra o comportamento em pelo menos 50% do tempo, ou seja, às vezes sim e às vezes não. Ainda não é algo constante, mas acontece.",
  },
  { value: 3, label: "Atende plenamente", description: "Demonstra o comportamento de forma constante, sempre age de acordo com o comportamento esperado." },
  { value: 4, label: "Supera", description: "Supera as expectativas no comportamento. Além de agir de forma constante, é referência e inspira os demais." },
];

export interface ReviewSettings {
  /** Como no Feedz: o gestor vê a autoavaliação enquanto avalia. Desligado, só depois de enviar a dele. */
  manager_sees_self: boolean;
  comment_required: boolean;
  ai_enabled: boolean;
  /** Critérios de liderança para quem lidera alguém no ciclo. */
  leadership_criteria: boolean;
}

export const DEFAULT_REVIEW_SETTINGS: ReviewSettings = {
  manager_sees_self: true,
  comment_required: true,
  ai_enabled: true,
  leadership_criteria: true,
};

export interface ReviewCriterion {
  id: string;
  name: string;
  description: string;
  civil_value: CivilKey;
  audience: CriterionAudience;
  sort_order: number;
  is_active: boolean;
}

export interface CycleCriterion {
  id: string;
  name: string;
  description: string;
  civil_value: CivilKey;
  audience: CriterionAudience;
  weight: number;
  sort_order: number;
}

export interface ReviewCycle {
  id: string;
  name: string;
  description: string | null;
  period_start: string;
  period_end: string;
  self_due: string;
  manager_due: string;
  status: ReviewStatus;
  scale: ScaleLevel[];
  settings: ReviewSettings;
  opened_at: string | null;
  calibration_started_at: string | null;
  results_started_at: string | null;
  closed_at: string | null;
  created_at: string;
}

export interface ReviewAnswer {
  criterion_id: string;
  score: number | null;
  comment: string | null;
  ai_assisted: boolean;
  original_score: number | null;
  calibrated_at: string | null;
  calibration_note: string | null;
}

export type StepState = "pendente" | "rascunho" | "enviada";

/** Uma pessoa avaliada no ciclo, vista por quem tem acesso a ela. */
export interface ParticipantSummary {
  id: string;
  cycle_id: string;
  person: PdiPerson;
  manager: PdiPerson | null;
  is_leader: boolean;
  self_state: StepState;
  manager_state: StepState;
  self_submitted_at: string | null;
  manager_submitted_at: string | null;
  final_score: number | null;
  released_at: string | null;
  received_at: string | null;
  committee: { id: string; name: string; status: "aberto" | "encerrado" } | null;
}

export interface MyCycleView {
  cycle: ReviewCycle;
  me: ParticipantSummary | null;
  team: ParticipantSummary[];
  committees: CommitteeSummary[];
}

export interface MyReviewOverview {
  me: PdiPerson | null;
  isHr: boolean;
  active: MyCycleView[];
  /** Resultados já liberados de ciclos anteriores. */
  history: Array<{ cycle: Pick<ReviewCycle, "id" | "name" | "period_end">; participant_id: string; final_score: number | null }>;
}

export interface EvidenceFeedback {
  id: string;
  kind: string;
  from: PdiPerson;
  message: string;
  created_at: string;
  civil_values: string[];
}

export interface EvidenceMeeting {
  id: string;
  starts_at: string;
  status: string;
  category: string | null;
  topics: string[];
  actions: Array<{ title: string; done: boolean }>;
  my_note: string;
}

export interface EvidencePdi {
  id: string;
  title: string;
  status: string;
  progress: number;
  goals: Array<{ title: string; progress: number }>;
}

export interface ReviewEvidence {
  feedbacks: EvidenceFeedback[];
  /** Feedbacks privados que a pessoa recebeu no período (o gestor não lê o texto). */
  private_feedbacks: number;
  meetings: EvidenceMeeting[];
  pdis: EvidencePdi[];
}

export interface ReviewForm {
  cycle: ReviewCycle;
  participant: ParticipantSummary;
  type: ReviewerType;
  criteria: CycleCriterion[];
  answers: ReviewAnswer[];
  /** Autoavaliação, para o gestor (quando a configuração deixa). */
  self_answers: ReviewAnswer[] | null;
  submitted_at: string | null;
  can_edit: boolean;
  evidence: ReviewEvidence | null;
}

export interface CriterionResult {
  criterion: CycleCriterion;
  self: ReviewAnswer | null;
  manager: ReviewAnswer | null;
  previous: number | null;
}

export interface ReviewResult {
  cycle: ReviewCycle;
  participant: ParticipantSummary;
  viewer: "colaborador" | "gestor" | "comite" | "rh";
  criteria: CriterionResult[];
  by_value: Array<{ value: CivilKey; self: number | null; manager: number | null; previous: number | null }>;
  self_average: number | null;
  previous: { cycle_name: string; final_score: number | null } | null;
  devolutiva: { meeting_id: string; starts_at: string; status: string } | null;
  devolutiva_category_id: string | null;
  /** Critérios mais baixos do gestor, para o PDI sugerido. */
  pdi_suggestion: Array<{ name: string; civil_value: CivilKey; score: number; comment: string | null }>;
  existing_pdi: { id: string; title: string } | null;
  calibration_log: Array<{ criterion: string | null; from_score: number | null; to_score: number | null; note: string; by: PdiPerson | null; created_at: string }>;
}

export interface CommitteeSummary {
  id: string;
  cycle_id: string;
  name: string;
  status: "aberto" | "encerrado";
  facilitator: PdiPerson | null;
  members: PdiPerson[];
  participant_ids: string[];
  closed_at: string | null;
}

export interface CommitteeRow {
  participant: ParticipantSummary;
  self_average: number | null;
  manager_average: number | null;
  answers: Array<{ criterion_id: string; self: number | null; manager: number | null; original: number | null; comment: string | null }>;
}

export interface CommitteeDetail {
  committee: CommitteeSummary;
  cycle: ReviewCycle;
  criteria: CycleCriterion[];
  rows: CommitteeRow[];
  can_calibrate: boolean;
  /** Quem vê é de Pessoas e Cultura (pode reabrir o comitê). */
  viewer_is_hr: boolean;
  /** Média do gestor de cada avaliador no comitê contra a do grupo. */
  managers: Array<{ manager: PdiPerson; count: number; average: number | null }>;
  group_average: number | null;
}

export interface CycleStats {
  participants: number;
  self_done: number;
  manager_done: number;
  released: number;
  received: number;
  devolutivas: number;
}

export interface ReviewAnalytics {
  distribution: Array<{ label: string; count: number }>;
  by_value: Array<{ value: CivilKey; average: number | null; previous: number | null }>;
  by_criterion: Array<{ name: string; civil_value: CivilKey; average: number | null; previous: number | null }>;
  by_area: Array<{ area: string; count: number; average: number | null }>;
  by_manager: Array<{ manager: PdiPerson; count: number; average: number | null; self_average: number | null }>;
  company_average: number | null;
  previous_cycle: { id: string; name: string } | null;
}

export interface HrReviewOverview {
  cycles: Array<ReviewCycle & { stats: CycleStats }>;
  selected: {
    cycle: ReviewCycle;
    criteria: CycleCriterion[];
    participants: ParticipantSummary[];
    committees: CommitteeSummary[];
    stats: CycleStats;
    analytics: ReviewAnalytics;
  } | null;
  criteria_library: ReviewCriterion[];
  people: PdiPerson[];
  /** Gestor direto de cada pessoa ativa (para montar o ciclo). */
  managers: Record<string, string | null>;
  /** Quem lidera alguém (recebe os critérios de liderança). */
  leaders: string[];
}
