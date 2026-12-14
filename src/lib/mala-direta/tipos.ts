/**
 * Mala Direta (Operações Legais): petição igual em muitos processos de um grupo cliente (substabelecimento, renúncia…).
 * O jurídico pede (modelo + anexos), o Orquestra tira a foto das pastas do grupo no SIOE, cada advogado responsável
 * diz quais recebem, a controladoria valida e o Orquestra cria a pasta no SharePoint da Controladoria com a base, uma
 * subpasta por processo e a petição de cada um; depois do protocolo, o comprovante entra na subpasta.
 */

/** conferencia: o jurídico marca quem recebe · validacao: a controladoria confere as peças · validado: pasta no SharePoint, protocolo. */
export type StatusLote = "conferencia" | "validacao" | "validado" | "concluido" | "cancelado";
export type Decisao = "pendente" | "recebe" | "nao_recebe";
/** Por onde o protocolo vai: o Jus.br protocola sozinho; no eproc ele só abre o sistema do tribunal; o resto, à mão. */
export type Rota = "jusbr" | "eproc" | "manual";

/** O que o robô do Jus.br viu do processo, só lendo (sondagem): ver a migração 20261203130000. */
export type SituacaoJusbr = "pode" | "eproc" | "stj" | "nao_permite" | "nao_encontrado" | "erro";
export const SITUACOES_JUSBR: readonly SituacaoJusbr[] = ["pode", "eproc", "stj", "nao_permite", "nao_encontrado", "erro"];

export interface SondagemJusbr {
  situacao: SituacaoJusbr;
  /** "TJSP", "TRT2"… */
  tribunal: string | null;
  /** "G1", "G2"… */
  grau: string | null;
  orgao: string | null;
  sigilo: number | null;
  mensagem: string | null;
  sondadoEm: string | null;
}

/** A busca da nossa última renúncia no processo (robô, só leitura): ver a migração 20261214200000. */
export type SituacaoReferencia = "achou" | "nao_achou" | "nao_encontrado" | "erro";

/** Uma saída do escritório no processo: a renúncia ou o substabelecimento sem reserva que assinamos. */
export interface SaidaDoProcesso {
  tipo: "renuncia" | "substabelecimento";
  /** O que a peça cita: "b87ecad" (Justiça do Trabalho) ou o número do documento no PJe. Null: cita a data. */
  id: string | null;
  /** O dia da juntada (AAAA-MM-DD). */
  data: string;
  /** Como o documento aparece no Jus.br. */
  documento: string;
  /** Quem assinou (quando o PDF diz). */
  assinante: string | null;
  /** O texto da peça confirma que a saída é do escritório. */
  confirmada: boolean;
  /** Por que o robô não confirmou. */
  motivo: string | null;
}

export interface ReferenciaDoItem {
  situacao: SituacaoReferencia;
  /** A que vai na peça (null: falta escolher, ou o robô não achou nenhuma). */
  escolhida: SaidaDoProcesso | null;
  saidas: SaidaDoProcesso[];
  mensagem: string | null;
  /** Quem trocou a escolha do robô. */
  escolhidaPor: string | null;
  buscadaEm: string;
}
export type StatusProtocolo = "aguardando" | "fila" | "protocolando" | "rascunho" | "protocolada" | "juntada" | "recusada" | "erro" | "manual";

/**
 * O que o robô do Jus.br faz com o processo. Desde 04/12/2026 a tela só manda "protocolar" (a validação é a ordem de
 * protocolar); "rascunho" (montar e parar) fica no robô para quem precisar.
 */
export type ModoDoProtocolo = "rascunho" | "protocolar";

export interface Anexo {
  path: string;
  nome: string;
  tamanho: number;
}

export interface Modelo {
  id: string;
  nome: string;
  tipo: string;
  arquivoNome: string;
  campos: string[];
  /** A mala com este modelo precisa de anexo (falso: opcional, ex.: Reiteração de Renúncia). */
  anexoObrigatorio: boolean;
  ativo: boolean;
  criadoPor: string | null;
  criadoEm: string;
  atualizadoEm: string;
  /** O que sairia errado em toda peça (nome de parte, DOC1 ou processo escritos à mão no texto). */
  avisos: string[];
}

export interface SharePointDoLote {
  driveId: string;
  pastaId: string;
  pastaNome: string;
  webUrl: string;
  baseId?: string | null;
  anexosId?: string | null;
}

export interface SharePointDoItem {
  pastaId?: string | null;
  webUrl?: string | null;
  pecaId?: string | null;
  comprovanteId?: string | null;
}

export interface Contagem {
  total: number;
  pendente: number;
  recebe: number;
  naoRecebe: number;
  pecas: number;
  pecasComErro: number;
  noSharePoint: number;
  protocoladas: number;
}

export interface Lote {
  id: string;
  numero: number;
  modeloId: string | null;
  modeloNome: string;
  tipo: string;
  grupoCliente: string;
  situacoes: string[];
  observacao: string;
  anexos: Anexo[];
  status: StatusLote;
  solicitanteId: string | null;
  solicitanteNome: string | null;
  criadoEm: string;
  atualizadoEm: string;
  conferenciaConcluidaEm: string | null;
  validadoPor: string | null;
  validadoEm: string | null;
  /** Data escrita na peça (AAAA-MM-DD): o dia em que a controladoria gera as peças. */
  dataPeca: string | null;
  sharepoint: SharePointDoLote | null;
  sharepointErro: string | null;
  canceladoPor: string | null;
  canceladoEm: string | null;
  motivoCancelamento: string | null;
  contagem: Contagem;
}

export interface Item {
  id: string;
  loteId: string;
  ci: string | null;
  cnj: string | null;
  cliente: string | null;
  /** "Quem devemos habilitar": o nome que vai na peça. Começa com o cliente da pasta e o jurídico pode mudar. */
  clientePeca: string | null;
  area: string | null;
  advogadoResponsavel: string | null;
  situacao: string | null;
  acao: string | null;
  faseProcessual: string | null;
  sistemaTribunal: string | null;
  incluidoManual: boolean;
  decisao: Decisao;
  motivo: string | null;
  decididoPor: string | null;
  decididoEm: string | null;
  rota: Rota | null;
  pecaGeradaEm: string | null;
  pecaErro: string | null;
  sharepoint: SharePointDoItem | null;
  sharepointErro: string | null;
  protocoloStatus: StatusProtocolo;
  protocoloNumero: string | null;
  protocoloEm: string | null;
  protocoloPor: string | null;
  protocoloErro: string | null;
  /** O que a controladoria pediu ao robô (null: nada pedido). */
  protocoloModo: ModoDoProtocolo | null;
  /** O id da petição no Jus.br (rascunho ou protocolada pelo robô). */
  peticaoIdJusbr: string | null;
  temRecibo: boolean;
  /** A sondagem do robô no Jus.br (null enquanto ninguém consultou). */
  jusbr: SondagemJusbr | null;
  /** A nossa última renúncia, quando o modelo a cita (null: o robô ainda procura, ou o modelo não usa). */
  referencia: ReferenciaDoItem | null;
}

export interface LoteComItens {
  lote: Lote;
  itens: Item[];
  /** O usuário da sessão é responsável por algum item (pela grafia do nome no SIOE). */
  meusResponsaveis: string[];
  /** Controladoria (chave da Mala Direta). */
  trata: boolean;
  /** Quem pediu a mala direta (responde por qualquer processo durante a conferência). */
  souSolicitante: boolean;
  /** A conversão em PDF pelo SharePoint está configurada (sem ela, as peças não saem). */
  conversor: boolean;
  /** O modelo cita a última renúncia (campo REFERENCIA): a peça de cada processo espera o robô achar a dele. */
  usaReferencia: boolean;
}

export interface Ator {
  userId: string;
  nome: string;
  email: string | null;
  /** Controladoria: chave da Mala Direta em Usuários (ou admin). */
  trata: boolean;
  admin: boolean;
}

export const ROTULO_STATUS_LOTE: Record<StatusLote, string> = {
  conferencia: "Conferência do jurídico",
  validacao: "Validação da controladoria",
  validado: "Validado · protocolo",
  concluido: "Concluído",
  cancelado: "Cancelado",
};

export const ROTULO_DECISAO: Record<Decisao, string> = { pendente: "A responder", recebe: "Recebe", nao_recebe: "Não recebe" };

export const ROTULO_JUSBR: Record<SituacaoJusbr, string> = {
  pode: "Jus.br: peticiona direto",
  eproc: "Jus.br: termina no eproc",
  stj: "Jus.br: termina no STJ",
  nao_permite: "Jus.br: não deixa peticionar",
  nao_encontrado: "Jus.br: não achou o processo",
  erro: "Jus.br: consulta falhou",
};

export const ROTULO_ROTA: Record<Rota, string> = { jusbr: "Jus.br", eproc: "eproc (pelo Jus.br)", manual: "Manual" };

export const ROTULO_PROTOCOLO: Record<StatusProtocolo, string> = {
  aguardando: "Aguardando",
  fila: "Na fila do robô",
  protocolando: "Com o robô",
  rascunho: "Rascunho no Jus.br",
  protocolada: "Protocolada",
  juntada: "Juntada",
  recusada: "Recusada pelo tribunal",
  erro: "Erro",
  manual: "Protocolada à mão",
};

/** Protocolo feito (pelo robô ou à mão): o comprovante já pode ir ao SharePoint. */
export function protocoloFeito(status: StatusProtocolo): boolean {
  return status === "protocolada" || status === "juntada" || status === "manual";
}

export const MOTIVOS_NAO_RECEBE = [
  "Processo encerrado ou arquivado",
  "Não atuamos mais neste processo",
  "O cliente não é parte",
  "Já foi feito",
  "Outro",
] as const;

/**
 * Situações do SIOE que entram na foto do grupo; "Ativo" sempre. "Encerrado - Ex-Cliente" é como o VIOS marca as
 * pastas do cliente que saiu: são as da renúncia.
 */
export const SITUACOES_DO_SIOE = ["Ativo", "Suspenso", "Arquivado Provisoriamente", "Encerrado - Ex-Cliente"] as const;

/** "pastas ativas, suspensas" para o cabeçalho do lote. */
export function rotuloDasSituacoes(situacoes: string[]): string {
  const plural: Record<string, string> = {
    Ativo: "ativas",
    Suspenso: "suspensas",
    "Arquivado Provisoriamente": "arquivadas provisoriamente",
    "Encerrado - Ex-Cliente": "encerradas (ex-cliente)",
  };
  return situacoes.map((s) => plural[s] ?? s.toLowerCase()).join(", ");
}

/** Campos que um modelo pode usar (campo da Mala Direta do Word «N_CNJ» ou o texto {{N_CNJ}}). */
export const CAMPOS_DO_MODELO: { nome: string; descricao: string }[] = [
  { nome: "N_CNJ", descricao: "Número do processo (CNJ)" },
  { nome: "CLIENTE", descricao: "Quem habilitar: o cliente da pasta, que o jurídico pode mudar na conferência" },
  { nome: "GRUPO", descricao: "Grupo cliente" },
  { nome: "CI", descricao: "CI da pasta no VIOS (as do mesmo processo, separadas por vírgula)" },
  { nome: "AREA", descricao: "Área do processo" },
  { nome: "ACAO", descricao: "Tipo de ação" },
  { nome: "ADVOGADO", descricao: "Advogado responsável" },
  { nome: "ANEXOS", descricao: "DOC1, DOC2, DOC3… (um por anexo da petição)" },
  { nome: "REFERENCIA", descricao: "A nossa última renúncia no processo, que o robô acha no Jus.br: “o Id b87ecad” ou “a renúncia juntada em 04/11/2026” (escreva “conforme {{REFERENCIA}}”)" },
  { nome: "DATA", descricao: "Data da peça por extenso (o campo de data do Word também vale)" },
];
export const NOMES_DOS_CAMPOS = new Set(CAMPOS_DO_MODELO.map((c) => c.nome));

/** Tamanho máximo de um arquivo no Jus.br (TAMANHO_MAXIMO_MB do portal, 02/12/2026). */
export const LIMITE_ARQUIVO_MB = 20;

/** Tipos de modelo (o tipo vai para o lote e para a base). */
export const TIPOS_DE_MODELO = [
  { valor: "substabelecimento", rotulo: "Substabelecimento" },
  { valor: "renuncia", rotulo: "Renúncia" },
  { valor: "outro", rotulo: "Outro" },
] as const;

export function rotuloDoTipo(tipo: string): string {
  return TIPOS_DE_MODELO.find((t) => t.valor === tipo)?.rotulo ?? tipo;
}
