/**
 * Abertura de Pastas (Operações Legais): a esteira "ABERTURA / ENCERRAMENTO PASTA" da Central de Solicitações do
 * Power Apps, trazida para o Orquestra em 30/11/2026. Pedidos de abertura de pasta (com ou sem agendamentos) e de
 * serviço; o cadastro assume, abre no VIOS (ou devolve ao jurídico) e a conferência marca Cumprido.
 *
 * A lista do SharePoint (SOLICITAÇÃO DE AGENDAMENTOS E REAGENDAMENTOS) continua recebendo pedidos do Power Apps e dos
 * fluxos do Power Automate durante a transição: o Orquestra importa o que entra por lá e devolve o andamento.
 */

export type TipoSolicitacao = "abertura" | "abertura_agendamentos" | "servico";

export const TIPOS: readonly TipoSolicitacao[] = ["abertura_agendamentos", "abertura", "servico"];

export const ROTULO_TIPO: Record<TipoSolicitacao, string> = {
  abertura: "Abertura de pasta",
  abertura_agendamentos: "Abertura com agendamentos",
  servico: "Serviço",
};

export const DESCRICAO_TIPO: Record<TipoSolicitacao, string> = {
  abertura: "Só abrir a pasta no VIOS (ex.: agravo ou inicial já protocolados)",
  abertura_agendamentos: "Abrir a pasta e agendar as tarefas do fluxo",
  servico: "Pasta de serviço: proposta/contrato, due diligence, consultivo",
};

/**
 * Etapas: Pendente (na fila do cadastro, com ou sem dono) → Feito, a conferir (o cadastro abriu no VIOS e colou o link;
 * na lista é "Iniciado") → Cumprido. Do Pendente pode voltar ao jurídico ("Jurídico - Corrigir") ou ser cancelado.
 */
export type StatusSolicitacao = "pendente" | "corrigir" | "conferir" | "cumprido" | "cancelado";

export const STATUS: readonly StatusSolicitacao[] = ["pendente", "corrigir", "conferir", "cumprido", "cancelado"];

export const ROTULO_STATUS: Record<StatusSolicitacao, string> = {
  pendente: "Pendente",
  corrigir: "Com o jurídico para corrigir",
  conferir: "Feito, a conferir",
  cumprido: "Cumprido",
  cancelado: "Cancelado",
};

/** Abertas: ainda pedem alguém da esteira. */
export const STATUS_ABERTOS: readonly StatusSolicitacao[] = ["pendente", "corrigir", "conferir"];

/** Motivos da devolução ao jurídico: as opções da coluna "INCONSISTÊNCIA - JURÍDICO" da lista. */
export const INCONSISTENCIAS = [
  "Falta de Informação",
  "Erro de Preenchimento",
  "Agendamento Sem Pasta no Sistema",
  "Já existe pasta aberta no Legal One",
  "Outros",
] as const;

/** Opções de "DEPARTAMENTO" da lista (sem leitura do SharePoint, o formulário usa estas). */
export const DEPARTAMENTOS = [
  "CÍVEL",
  "INSOLVÊNCIA",
  "TRABALHISTA",
  "TRIBUTÁRIO",
  "OPERAÇÕES LEGAIS",
  "DISTRESSED DEALS",
  "CONTRATOS",
  "COMERCIAL",
  "RECUPERAÇÃO DE CRÉDITO",
] as const;

/** Opções de "ÁREA / EQUIPE" da lista. */
export const AREAS = [
  "CÍVEL",
  "INSOLVÊNCIA",
  "TRABALHISTA",
  "TRIBUTÁRIO",
  "CÍVEL | INSOLVÊNCIA",
  "COMERCIAL",
  "CONTRATOS",
  "RECUPERAÇÃO DE CRÉDITO",
  "SPECIAL SITUATIONS",
] as const;

export interface Etapa {
  responsavel: string | null;
  /** AAAA-MM-DD. */
  data: string | null;
}

/** O que quem pede preenche (o formulário do Power Apps). */
export interface DadosDaSolicitacao {
  tipo: TipoSolicitacao;
  processo: string;
  departamento: string | null;
  area: string | null;
  tipoAcao: string | null;
  cliente: string | null;
  demandaRisco: boolean;
  /** "DESCRIÇÃO DO PRAZO" na lista. */
  descricao: string;
  /** "PUBLICAÇÃO / OBSERVAÇÃO / FLUXO DE AGENDAMENTO" na lista. */
  observacao: string;
  enviar: Etapa;
  revisar: Etapa;
  protocolo: Etapa;
}

export interface Solicitacao extends DadosDaSolicitacao {
  id: string;
  status: StatusSolicitacao;
  origem: "orquestra" | "sharepoint";
  solicitante: string | null;
  solicitanteUserId: string | null;
  criadoEm: string;
  atualizadoEm: string;
  /** Quem do cadastro pegou (na lista, "AGENDADO POR"). */
  assumidoPor: string | null;
  assumidoEm: string | null;
  inconsistencia: string | null;
  inconsistenciaMotivo: string | null;
  devolvidoEm: string | null;
  devolvidoPor: string | null;
  corrigidoEm: string | null;
  /** Link da pasta, do serviço ou da tarefa no VIOS (na lista, "LINK DO FLUXO / PASTA / AGENDAMENTO"). */
  linkVios: string | null;
  feitoEm: string | null;
  feitoPor: string | null;
  conferidoEm: string | null;
  conferidoPor: string | null;
  canceladoEm: string | null;
  canceladoPor: string | null;
  canceladoMotivo: string | null;
  /** Número do item na lista do SharePoint (o "ID" que a equipe conhece). */
  sharepointId: string | null;
  /** Status como está escrito na lista (pode ser um dos antigos, ex.: "Revisar"). */
  sharepointStatus: string | null;
  sharepointErro: string | null;
  /** Mudança feita aqui que ainda não foi gravada na lista. */
  sharepointPendente: boolean;
  sharepointAnexos: boolean;
}

export interface EventoDaSolicitacao {
  em: string;
  por: string | null;
  acao: string;
  detalhe: string | null;
}

export type AcaoSolicitacao =
  | "assumir"
  | "soltar"
  | "concluir"
  | "devolver"
  | "conferir"
  | "voltar"
  | "cancelar"
  | "reabrir"
  | "corrigir"
  | "editar";

/** Quem está na tela: `trata` = cadastro/conferência (liberação em Usuários ou admin). */
export interface AtorPastas {
  nome: string;
  userId: string | null;
  trata: boolean;
  admin: boolean;
}

export interface EstadoDaCentral {
  /** Última leitura da lista do SharePoint. */
  lidaEm: string | null;
  erro: string | null;
  /** Gravar o andamento de volta na lista (chave da tela; começa desligada). */
  gravar: boolean;
  pendentes: number;
}

export interface ListasDoFormulario {
  tiposDeAcao: string[];
  clientes: string[];
  departamentos: string[];
  areas: string[];
  pessoas: string[];
  inconsistencias: string[];
  /** As listas vieram da própria lista do SharePoint (false: as do Orquestra, sem o SharePoint). */
  daCentral: boolean;
}
