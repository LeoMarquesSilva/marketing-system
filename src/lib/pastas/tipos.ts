import type { TarefaNoVios } from "@/lib/vistagem/fila-vios";

/**
 * Central de Solicitações (Operações Legais): a esteira "ABERTURA / ENCERRAMENTO PASTA" da Central de Solicitações do
 * Power Apps, trazida para o Orquestra em 30/11/2026 (com este nome desde 02/12/2026). O jurídico solicita o cadastro
 * (abertura de pasta, com ou sem tarefas) e o pedido vai sozinho ao robô; o que o robô não faz fica nas Pendências da
 * controladoria, e o que ele fez passa pelo Check, como na Vistagem.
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
 * Etapas, como a esteira da Vistagem: o pedido do jurídico vai sozinho ao robô ("Com o robô": abre a pasta e lança as
 * tarefas) e chega ao Check ("A checar"). O que o robô não consegue (capa incompleta, erro, envio desligado) e os
 * pedidos da Central do SharePoint ficam nas Pendências da controladoria, que completa e manda ao robô ou abre no VIOS e
 * cola o link. No Check: "Check OK" (Cumprido) ou "Encontrei erro" ("Em revisão", até corrigir no VIOS ou devolver às
 * Pendências). Da Pendência pode voltar ao jurídico ("Jurídico - Corrigir") ou ser cancelado.
 */
export type StatusSolicitacao = "pendente" | "robo" | "corrigir" | "conferir" | "revisar" | "cumprido" | "cancelado";

export const STATUS: readonly StatusSolicitacao[] = ["pendente", "robo", "corrigir", "conferir", "revisar", "cumprido", "cancelado"];

export const ROTULO_STATUS: Record<StatusSolicitacao, string> = {
  pendente: "Pendência da controladoria",
  robo: "Com o robô",
  corrigir: "Com o jurídico para corrigir",
  conferir: "A checar",
  revisar: "Em revisão no Check",
  cumprido: "Cumprido",
  cancelado: "Cancelado",
};

/** Abertas: ainda pedem alguém da esteira (ou o robô). */
export const STATUS_ABERTOS: readonly StatusSolicitacao[] = ["pendente", "robo", "corrigir", "conferir", "revisar"];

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

/**
 * O pedido novo (01/12/2026): o processo pelo CNJ, a área da Vistagem e as tarefas no editor dela. Sem tarefas, só abre
 * a pasta. Descrição, departamento e tipo saem daqui (`descricaoDasTarefas`).
 */
export interface DadosDoPedido {
  /** CNJ como digitado (20 dígitos). */
  processo: string;
  /** Área como a Vistagem escreve (ESCRITORIOS). */
  escritorio: string;
  cliente: string | null;
  tipoAcao: string | null;
  demandaRisco: boolean;
  /** Data da intimação/publicação, se o jurídico quiser contar os prazos dela. */
  dataReferencia: string | null;
  observacao: string;
}

/** Uma tarefa do pedido como a Vistagem valida (o robô lança na pasta). */
export interface TarefaDoPedido {
  etiqueta: "PRAZO" | "PROVIDENCIA" | "COMPROMISSO";
  tarefa: string;
  tarefaId: string;
  data: string;
  dataFatal: string | null;
  diasPrazo: number | null;
  contagemPrazo: "uteis" | "corridos" | null;
  origemPrazo: string | null;
  hora: string | null;
  horaFim: string | null;
  dataLimite: string | null;
  responsavel: string;
  responsavelId: string;
  revisor: string | null;
  revisorId: string | null;
  observacao: string | null;
  fluxoDatas: { caminho: string[]; data?: string; responsaveis?: string[] }[];
}

/** Situação do pedido no robô (coluna `robo`). */
export interface RoboDoPedido {
  /**
   * fila: abertura e/ou tarefas na fila do SAMA; capa: falta completar a capa (fica com o cadastro); desligado: a
   * abertura de verdade está desligada nas Configurações da Vistagem; erro: o robô falhou (fica com o cadastro);
   * feito: o robô terminou.
   */
  situacao: "fila" | "capa" | "desligado" | "erro" | "feito";
  enviadoEm?: string | null;
  simulado?: boolean;
  /** A pasta já existia no VIOS (SIOE): só as tarefas foram ao robô. */
  pastaJaExistia?: boolean;
  aberturaId?: string | null;
  tarefasIds?: string[];
  faltando?: string[];
  erro?: string | null;
  /** O que o robô criou: a tarefa, o CI no VIOS e a data (ou o erro). */
  tarefas?: TarefaCriada[];
  /**
   * Como as tarefas ficaram no VIOS (resultado.tarefas_vios do robô), pela chave da tarefa no pedido (`<id>:<n>`): o
   * Check compara com o pedido, como o da Vistagem.
   */
  tarefasVios?: Record<string, TarefaNoVios[]>;
  /** O que a abertura da pasta deixou: as tarefas da pasta nova (ATUALIZAÇÃO DE CADASTRO) e os avisos do robô. */
  abertura?: { tarefas: TarefaCriada[]; avisos: string[] } | null;
}

/** Uma tarefa que o robô criou no VIOS (ou tentou: o erro). */
export interface TarefaCriada {
  /** `<id do pedido>:<posição>` (a da fila); sem ela nos pedidos de antes de 02/12/2026 e nas tarefas da pasta nova. */
  chave?: string;
  tarefa: string;
  ci: string | null;
  data: string | null;
  erro?: string | null;
}

/** Tipos do "Encontrei erro" do Check: o que estava errado no que o robô fez (ou no pedido). */
export const ERROS_DO_CHECK = [
  { valor: "capa", rotulo: "Capa da pasta", descricao: "Cliente, ação, vara, comarca ou outro campo da pasta errado." },
  { valor: "cadastro", rotulo: "Cadastro incompleto", descricao: "Faltou a ATUALIZAÇÃO DE CADASTRO, as partes ou o monitoramento." },
  { valor: "data", rotulo: "Data / horário", descricao: "Data ou horário de uma tarefa diferente do pedido." },
  { valor: "responsavel", rotulo: "Responsável", descricao: "Pessoa na tarefa diferente da pedida." },
  { valor: "tarefa", rotulo: "Tarefa errada ou faltando", descricao: "Tarefa ou fluxo no VIOS diferente do pedido." },
  { valor: "pedido", rotulo: "Erro do pedido", descricao: "O jurídico pediu errado (processo, área ou tarefa)." },
  { valor: "outro", rotulo: "Outro", descricao: "Outro erro: descreva abaixo." },
] as const;

export type TipoDeErroDoCheck = (typeof ERROS_DO_CHECK)[number]["valor"];

/** O erro apontado no Check (o pedido fica "Em revisão" até o novo check). */
export interface ErroDoCheck {
  tipo: TipoDeErroDoCheck;
  descricao: string;
  por: string | null;
  em: string;
}

export interface Solicitacao extends DadosDaSolicitacao {
  id: string;
  status: StatusSolicitacao;
  origem: "orquestra" | "sharepoint" | "vistagem";
  /** Pedido novo (com o editor da Vistagem): a área, a data de referência, as tarefas, a pasta e o robô. */
  escritorio: string | null;
  dataReferencia: string | null;
  tarefas: TarefaDoPedido[] | null;
  pastaCi: string | null;
  robo: RoboDoPedido | null;
  publicacaoId: string | null;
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
  /** O erro apontado no Check (Em revisão; depois do check fica no pedido, para o histórico). */
  checkErro: ErroDoCheck | null;
  /** Observação do "Check OK". */
  checkNota: string | null;
  /** Número do item na lista do SharePoint (o "ID" que a equipe conhece). */
  sharepointId: string | null;
  /** Status como está escrito na lista (pode ser um dos antigos, ex.: "Revisar"). */
  sharepointStatus: string | null;
  sharepointErro: string | null;
  sharepointAnexos: boolean;
}

export interface EventoDaSolicitacao {
  em: string;
  por: string | null;
  acao: string;
  detalhe: string | null;
}

/**
 * Ações da esteira. Sem "assumir" desde 02/12/2026: a Pendência é da controladoria, não de uma pessoa. `tirar`: tira do
 * robô para seguir à mão; `conferir`: o "Check OK" (na revisão, "Corrigido: dar check"); `apontar`: o "Encontrei
 * erro" do Check; `voltar`: devolve do Check para as Pendências.
 */
export type AcaoSolicitacao =
  | "tirar"
  | "concluir"
  | "devolver"
  | "conferir"
  | "apontar"
  | "voltar"
  | "cancelar"
  | "reabrir"
  | "corrigir"
  | "editar";

/** Quem está na tela: `trata` = controladoria (Pendências e Check; liberação em Usuários ou admin). */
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
}

/** Listas do pedido novo: as do VIOS (como a capa da abertura usa) e as áreas da Vistagem. */
export interface ListasDoPedido {
  escritorios: string[];
  clientes: { nome: string; grupo: string | null }[];
  acoes: string[];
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
