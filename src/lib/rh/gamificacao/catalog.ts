/**
 * Catálogo da gamificação (docs/feedz/proposta-gamificacao.md): ações que o ORQESTRAI sabe contar,
 * modelos de referência que o RH liga e ajusta, e as medalhas. Os números de referência são só o
 * ponto de partida: o RH muda tudo nas Configurações.
 */

export type GamiModel = "colegas" | "acoes" | "missoes" | "medalhas" | "areas";

export type GamiActionKey =
  | "feedback_enviado"
  | "feedback_recebido"
  | "elogio_civil"
  | "comentario_mural"
  | "conquista_publicada"
  | "one_on_one"
  | "pdi_acao_concluida"
  | "pdi_atualizacao"
  | "comunicado_ciencia"
  | "pesquisa_respondida"
  | "avaliacao_enviada"
  | "bp_awards_voto";

export interface GamiActionDef {
  key: GamiActionKey;
  label: string;
  module: string;
  /** Pontos e limite por ciclo do modelo "Pontos por ação". */
  reference: { points: number; limit: number | null };
}

export const GAMI_ACTIONS: GamiActionDef[] = [
  { key: "feedback_enviado", label: "Dar feedback de reconhecimento ou desenvolvimento", module: "Feedback", reference: { points: 50, limit: 10 } },
  { key: "feedback_recebido", label: "Receber feedback", module: "Feedback", reference: { points: 20, limit: 10 } },
  { key: "elogio_civil", label: "Dar um elogio CIVIL no mural", module: "Celebrações", reference: { points: 20, limit: 10 } },
  { key: "comentario_mural", label: "Comentar no mural", module: "Celebrações", reference: { points: 5, limit: 10 } },
  { key: "conquista_publicada", label: "Publicar uma conquista no mural", module: "Celebrações", reference: { points: 50, limit: 4 } },
  { key: "one_on_one", label: "Fazer uma 1:1 (líder ou liderado)", module: "Reuniões 1:1", reference: { points: 50, limit: 4 } },
  { key: "pdi_acao_concluida", label: "Concluir uma ação do PDI", module: "PDI", reference: { points: 100, limit: 5 } },
  { key: "pdi_atualizacao", label: "Atualizar o progresso do PDI", module: "PDI", reference: { points: 20, limit: 4 } },
  { key: "comunicado_ciencia", label: "Confirmar a leitura de um comunicado", module: "Comunicados", reference: { points: 10, limit: 10 } },
  { key: "pesquisa_respondida", label: "Responder uma pesquisa com a equipe", module: "Pesquisas", reference: { points: 50, limit: 3 } },
  { key: "avaliacao_enviada", label: "Enviar a avaliação de competências (própria ou de liderado)", module: "Avaliação", reference: { points: 100, limit: null } },
  { key: "bp_awards_voto", label: "Votar no BP Awards", module: "BP Awards", reference: { points: 100, limit: 1 } },
];

export const ACTION_LABEL = Object.fromEntries(GAMI_ACTIONS.map((action) => [action.key, action.label])) as Record<GamiActionKey, string>;

export interface GamiModelDef {
  key: GamiModel;
  title: string;
  reference: string;
  description: string;
}

export const GAMI_MODELS: GamiModelDef[] = [
  {
    key: "colegas",
    title: "Reconhecimento entre colegas",
    reference: "Bonusly, HeyTaco",
    description: "Cada pessoa recebe uma cota de pontos no ciclo para dar aos colegas, com um valor CIVIL e uma mensagem. Quem recebe acumula.",
  },
  {
    key: "acoes",
    title: "Pontos por ação",
    reference: "Feedz, com limites",
    description: "Ações do ORQESTRAI valem pontos, com limite por ciclo para não premiar volume. Cada ação liga e desliga.",
  },
  {
    key: "missoes",
    title: "Missões do mês",
    reference: "Duolingo, Workvivo",
    description: "Desafios do RH (dar 3 reconhecimentos, concluir uma ação do PDI…) que valem pontos ao completar.",
  },
  {
    key: "medalhas",
    title: "Medalhas",
    reference: "Kudos, Workvivo",
    description: "Conquistas por marco, como o primeiro feedback ou 5 elogios num valor CIVIL. Não valem pontos, ficam no perfil.",
  },
  {
    key: "areas",
    title: "Disputa por área",
    reference: "BP Awards (hubs)",
    description: "Média de pontos por pessoa em cada área. Ninguém é exposto, a área sobe junta.",
  },
];

/** Modelos de missão para o RH adicionar com um clique. */
export const MISSION_TEMPLATES: Array<{ title: string; description: string; action_key: GamiActionKey; target: number; points: number }> = [
  { title: "Reconheça 3 colegas", description: "Dê 3 feedbacks de reconhecimento no mês.", action_key: "feedback_enviado", target: 3, points: 150 },
  { title: "Avance no seu PDI", description: "Conclua uma ação do seu PDI.", action_key: "pdi_acao_concluida", target: 1, points: 100 },
  { title: "Faça a sua 1:1", description: "Participe de uma 1:1 realizada no mês.", action_key: "one_on_one", target: 1, points: 80 },
  { title: "Fique por dentro", description: "Confirme a leitura de todos os comunicados obrigatórios do mês (3).", action_key: "comunicado_ciencia", target: 3, points: 50 },
  { title: "Celebre a equipe", description: "Dê 5 elogios CIVIL no mural.", action_key: "elogio_civil", target: 5, points: 80 },
];

export type MedalKey = "primeiro_feedback" | "reconhecedor" | "valor_civil" | "pdi_em_movimento" | "presenca_1_1" | "voz_da_equipe";

export interface MedalDef {
  key: MedalKey;
  title: string;
  description: string;
  /** Ação contada no ano e quantas vezes. "valor_civil" conta reconhecimentos recebidos num mesmo valor. */
  action: GamiActionKey | "reconhecimento_por_valor";
  threshold: number;
}

export const MEDALS: MedalDef[] = [
  { key: "primeiro_feedback", title: "Primeiro reconhecimento", description: "Deu o primeiro feedback do ano.", action: "feedback_enviado", threshold: 1 },
  { key: "reconhecedor", title: "Reconhecedor", description: "Deu 10 feedbacks no ano.", action: "feedback_enviado", threshold: 10 },
  { key: "valor_civil", title: "Referência CIVIL", description: "Recebeu 5 reconhecimentos num mesmo valor CIVIL no ano.", action: "reconhecimento_por_valor", threshold: 5 },
  { key: "pdi_em_movimento", title: "PDI em movimento", description: "Concluiu 5 ações do PDI no ano.", action: "pdi_acao_concluida", threshold: 5 },
  { key: "presenca_1_1", title: "Presença nas 1:1", description: "Fez 6 reuniões 1:1 no ano.", action: "one_on_one", threshold: 6 },
  { key: "voz_da_equipe", title: "Voz da equipe", description: "Respondeu 3 pesquisas no ano.", action: "pesquisa_respondida", threshold: 3 },
];

export const CIVIL_KEYS = ["cliente", "inovacao", "valorizacao", "inteligencia", "liberdade"] as const;
export type CivilValueKey = (typeof CIVIL_KEYS)[number];
