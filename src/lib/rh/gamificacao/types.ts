import type { PdiPerson } from "@/lib/rh/pdi/types";
import type { CivilValueKey, GamiActionKey, GamiModel, MedalKey } from "./catalog";

export type RankingVisibility = "completo" | "top3" | "so_rh";
export type PrizeMode = "nenhum" | "meta" | "top" | "sorteio" | "destaque_civil";
export type CycleKind = "mensal" | "trimestral";

export interface GamiSettings {
  enabled: boolean;
  cycle: CycleKind;
  models: GamiModel[];
  peer_allowance: number;
  peer_max_per_person: number;
  ranking_visibility: RankingVisibility;
  prize_mode: PrizeMode;
  prize_description: string | null;
  prize_value: number | null;
  prize_goal: number | null;
  prize_top_n: number;
  prize_min_givers: number;
  exclude_partners: boolean;
  excluded_employee_ids: string[];
}

export interface ActionRule {
  key: GamiActionKey;
  points: number;
  cycle_limit: number | null;
  is_active: boolean;
}

export interface Mission {
  id: string;
  title: string;
  description: string | null;
  action_key: GamiActionKey;
  target: number;
  points: number;
  starts_on: string;
  ends_on: string;
  is_active: boolean;
}

export interface Cycle {
  start: string;
  end: string;
  label: string;
}

/** Um acontecimento que pode valer pontos. */
export interface GamiEvent {
  employee_id: string;
  action: GamiActionKey;
  at: string;
}

export interface Kudos {
  id: string;
  from: PdiPerson;
  to: PdiPerson;
  points: number;
  civil_value: CivilValueKey;
  message: string;
  created_at: string;
}

export interface ScoreLine {
  key: GamiActionKey;
  count: number;
  counted: number;
  points: number;
}

export interface MissionProgress {
  mission: Mission;
  count: number;
  done: boolean;
}

export interface PersonScore {
  person: PdiPerson;
  total: number;
  actions: ScoreLine[];
  kudos_points: number;
  kudos_givers: number;
  missions_points: number;
  eligible: boolean;
  /** Reconhecimentos recebidos por valor CIVIL (pontos de colegas + feedbacks com o valor). */
  by_value: Partial<Record<CivilValueKey, number>>;
}

export interface RankingRow {
  position: number;
  person: PdiPerson;
  total: number;
}

export interface AreaRow {
  area: string;
  people: number;
  average: number;
}

export interface Medal {
  key: MedalKey;
  title: string;
  description: string;
  earned: boolean;
  progress: number;
  threshold: number;
}

export interface PrizeCandidate {
  person: PdiPerson;
  rule: "meta" | "top" | "sorteio" | "destaque_civil";
  placement: number | null;
  civil_value: CivilValueKey | null;
  points: number;
}

export interface Award {
  id: string;
  person: PdiPerson;
  rule: string;
  placement: number | null;
  civil_value: string | null;
  points: number | null;
  prize: string | null;
  awarded_at: string;
  delivered_at: string | null;
}

export interface GamiOverview {
  settings: GamiSettings;
  cycle: Cycle;
  me: PersonScore | null;
  my_position: number | null;
  /** Ações ligadas no modelo "Pontos por ação" (para o "Como ganhar pontos"). */
  rules: ActionRule[];
  ranking: RankingRow[];
  ranking_total: number;
  areas: AreaRow[];
  missions: MissionProgress[];
  medals: Medal[];
  kudos_received: Kudos[];
  kudos_given: Kudos[];
  allowance_left: number;
  people: PdiPerson[];
  awards: Award[];
  prize_text: string | null;
  /** Fora da disputa (sócio ou quem posta por função): faz e dá pontos, não concorre. */
  out_of_contest: boolean;
}

export interface GamiHrOverview {
  settings: GamiSettings;
  rules: ActionRule[];
  missions: Mission[];
  cycle: Cycle;
  cycles: Cycle[];
  scores: PersonScore[];
  areas: AreaRow[];
  candidates: PrizeCandidate[];
  eligible_for_draw: PdiPerson[];
  awards: Award[];
  kudos: Kudos[];
  people: PdiPerson[];
}
