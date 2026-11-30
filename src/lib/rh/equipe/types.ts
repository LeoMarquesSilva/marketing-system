import type { OneOnOneCadence } from "@/lib/rh/one-on-one/types";
import type { PdiDueState, PdiPerson } from "@/lib/rh/pdi/types";

/** Painel do gestor (docs/feedz/proposta-painel-gestor.md). */

export type SignalKey = "one_on_one" | "feedback" | "pdi" | "avaliacao" | "comunicados" | "acesso";
/** alerta = precisa de ação do gestor; atencao = vale olhar; ok = em dia; neutro = informação. */
export type SignalTone = "alerta" | "atencao" | "ok" | "neutro";
export type MemberRelation = "direto" | "indireto" | "area";

export type TeamActionKind =
  | "marcar_1_1"
  | "abrir_1_1"
  | "dar_feedback"
  | "abrir_pdi"
  | "criar_pdi"
  | "avaliar"
  | "devolutiva"
  | "ver_avaliacao";

export interface TeamAction {
  kind: TeamActionKind;
  label: string;
  /** null quando quem vê não tem acesso à tela de destino. */
  href: string | null;
}

export interface MemberSignal {
  key: SignalKey;
  tone: SignalTone;
  label: string;
  action: TeamAction | null;
}

export type ReviewStage =
  | "autoavaliacao"
  | "avaliar"
  | "avaliado"
  | "calibracao"
  | "aguardando_resultado"
  | "devolutiva"
  | "confirmar"
  | "concluida";

/** Fatos de uma pessoa, sempre em relação ao gestor direto dela (não a quem está vendo). */
export interface MemberFacts {
  manager_id: string | null;
  one_on_one: {
    last_at: string | null;
    days_since: number | null;
    next_at: string | null;
    cadence: OneOnOneCadence;
    open_actions: number;
  };
  feedback: {
    /** Dias desde o último feedback do gestor direto para a pessoa (sem Boas práticas). */
    days_from_manager: number | null;
    /** Dias desde o último feedback que a pessoa recebeu de qualquer um. */
    days_received: number | null;
  };
  pdi: {
    id: string;
    title: string;
    progress: number;
    overdue_actions: number;
    due_date: string;
    due_state: PdiDueState;
    stale_days: number | null;
    stale: boolean;
  } | null;
  review: {
    participant_id: string;
    cycle_name: string;
    stage: ReviewStage;
    evaluator_id: string | null;
    self_due: string;
    manager_due: string;
    devolutiva_at: string | null;
  } | null;
  comms_pending: Array<{ id: string; subject: string }>;
  access: { has_user: boolean; days_since_seen: number | null };
}

export type UpcomingKind = "aniversario" | "tempo_de_casa" | "boas_vindas" | "ferias" | "recesso" | "fim_pdi";

export interface UpcomingDate {
  kind: UpcomingKind;
  /** Dia (YYYY-MM-DD). Para férias em andamento, o último dia. */
  on: string;
  label: string;
  ongoing?: boolean;
}

export interface TeamMember {
  person: PdiPerson;
  relation: MemberRelation;
  manager: PdiPerson | null;
  facts: MemberFacts;
  signals: MemberSignal[];
  dates: UpcomingDate[];
  /** Quantos sinais pedem ação (alerta). */
  alerts: number;
}

export interface AttentionItem {
  person: PdiPerson;
  key: SignalKey;
  tone: Extract<SignalTone, "alerta" | "atencao">;
  text: string;
  action: TeamAction | null;
}

export interface TeamStats {
  size: number;
  direct: number;
  one_on_one_ok: number;
  feedback_ok: number;
  pdi_ok: number;
  with_alerts: number;
}

export interface TeamPanelSettings {
  one_on_one_days: number;
  feedback_days: number;
  access_days: number;
  digest_bell_enabled: boolean;
  digest_email_enabled: boolean;
}

export interface TeamPanel {
  viewer: { isHr: boolean; isAdmin: boolean; employeeId: string | null };
  /** De quem é o painel (o próprio usuário ou o gestor escolhido pelo RH). */
  leader: PdiPerson | null;
  viewing_self: boolean;
  /** Para o seletor do RH: quem lidera alguém. */
  leaders: Array<PdiPerson & { direct: number }>;
  settings: TeamPanelSettings;
  stats: TeamStats;
  members: TeamMember[];
  attention: AttentionItem[];
  upcoming: Array<UpcomingDate & { person: PdiPerson }>;
  today: string;
}

export type TimelineKind = "feedback" | "boa_pratica" | "one_on_one" | "pdi" | "avaliacao" | "celebracao";

export interface TimelineItem {
  id: string;
  at: string;
  kind: TimelineKind;
  title: string;
  detail: string | null;
  href: string | null;
}

export interface ManagerNote {
  id: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface PersonDetail {
  member: TeamMember;
  timeline: TimelineItem[];
  /** Feedbacks privados que quem vê não pode abrir (só a contagem). */
  hidden_feedbacks: number;
  notes: ManagerNote[];
  since: string;
}

export interface LeaderCoverageRow {
  leader: PdiPerson;
  direct: number;
  one_on_one_ok: number;
  feedback_ok: number;
  pdi_ok: number;
  with_alerts: number;
  last_one_on_one_days: number | null;
}

export interface TeamHrOverview {
  settings: TeamPanelSettings;
  rows: LeaderCoverageRow[];
  totals: Omit<LeaderCoverageRow, "leader" | "last_one_on_one_days">;
  without_manager: PdiPerson[];
  digest_last_sent_at: string | null;
}

export interface TeamHomeSummary {
  leads: boolean;
  size: number;
  alerts: number;
  items: AttentionItem[];
}
