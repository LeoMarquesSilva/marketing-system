export interface DutyPerson {
  id: string;
  name: string;
  avatarUrl: string | null;
}

/** Uma pessoa respondendo pela equipe num intervalo de dias (YYYY-MM-DD, inclusive). */
export interface DutyShift {
  person: DutyPerson;
  start: string;
  end: string;
  note: string | null;
}

export type DutyStatus = "pendente" | "informado" | "sem-plantao";

export interface DutyTeam {
  key: string;
  label: string;
  division: string;
  status: DutyStatus;
  shifts: DutyShift[];
  /** Quem está logado pode informar ou corrigir o plantão desta equipe. */
  canEdit: boolean;
  /** Quem está logado é um dos que devem informar (gestor ou coordenador da equipe). */
  asked: boolean;
}

/** Pessoa que pode ser escolhida para o plantão; `teams` são as equipes dela no organograma. */
export interface DutyCandidate {
  id: string;
  name: string;
  teams: string[];
}

export interface RecessDuty {
  periodId: string;
  start: string;
  end: string;
  answerUntil: string;
  /** Dias do período em que ninguém trabalha, nem quem está no plantão (Natal e Ano-Novo). */
  offDates: string[];
  teams: DutyTeam[];
  /** Só vem para quem pode informar alguma equipe. */
  candidates: DutyCandidate[];
}

/** Como o plantão é gravado e enviado pela tela. */
export interface DutyShiftInput {
  employeeId: string;
  start: string;
  end: string;
  note: string | null;
}
