import { linkPastaVios } from "@/lib/vistagem/vios-links";
import {
  AREAS,
  DEPARTAMENTOS,
  INCONSISTENCIAS,
  TIPOS,
  type AcaoSolicitacao,
  type AtorPastas,
  type DadosDaSolicitacao,
  type Etapa,
  type Solicitacao,
  type StatusSolicitacao,
  type TipoSolicitacao,
} from "./tipos";

/* ------------------------------------------------------------------ nomes */

/** Nome sem acento, caixa e espaços repetidos: "Natália  Borges" e "NATALIA BORGES" são a mesma pessoa. */
export function chavePessoa(nome: string | null | undefined): string {
  return String(nome ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Parte do e-mail antes do @: a mesma pessoa aparece com @bismarchipires.com.br e @bpplaw.com.br. */
export function usuarioDoEmail(email: string | null | undefined): string {
  return email ? email.trim().toLowerCase().split("@")[0] ?? "" : "";
}

export function ehDoSolicitante(s: Pick<Solicitacao, "solicitante" | "solicitanteUserId">, ator: Pick<AtorPastas, "nome" | "userId">): boolean {
  if (s.solicitanteUserId && ator.userId && s.solicitanteUserId === ator.userId) return true;
  return Boolean(s.solicitante) && chavePessoa(s.solicitante) === chavePessoa(ator.nome);
}

/* ------------------------------------------------------------------ esteira */

/**
 * O que o ator pode fazer com o pedido agora. O cadastro (`trata`) assume, conclui (com o link do VIOS), devolve ao
 * jurídico, confere e reabre; quem pediu edita enquanto ninguém assumiu, corrige o que voltou e cancela o próprio pedido.
 */
export function acoesPermitidas(
  s: Pick<Solicitacao, "status" | "assumidoPor" | "solicitante" | "solicitanteUserId">,
  ator: AtorPastas
): AcaoSolicitacao[] {
  const minha = ehDoSolicitante(s, ator);
  const acoes: AcaoSolicitacao[] = [];
  switch (s.status) {
    case "pendente":
      if (ator.trata) {
        acoes.push(s.assumidoPor && chavePessoa(s.assumidoPor) === chavePessoa(ator.nome) ? "soltar" : "assumir");
        acoes.push("concluir", "devolver");
      }
      if (ator.trata || (minha && !s.assumidoPor)) acoes.push("editar");
      if (ator.trata || minha) acoes.push("cancelar");
      break;
    case "corrigir":
      if (ator.trata || minha) acoes.push("corrigir", "cancelar");
      break;
    case "conferir":
      if (ator.trata) acoes.push("conferir", "voltar");
      break;
    case "cumprido":
    case "cancelado":
      if (ator.trata) acoes.push("reabrir");
      break;
  }
  return acoes;
}

/** Status de onde cada ação parte (a gravação confere, para duas pessoas não mexerem no mesmo pedido ao mesmo tempo). */
export const STATUS_DA_ACAO: Record<AcaoSolicitacao, readonly StatusSolicitacao[]> = {
  assumir: ["pendente"],
  soltar: ["pendente"],
  concluir: ["pendente"],
  devolver: ["pendente"],
  editar: ["pendente"],
  conferir: ["conferir"],
  voltar: ["conferir"],
  cancelar: ["pendente", "corrigir"],
  corrigir: ["corrigir"],
  reabrir: ["cumprido", "cancelado"],
};

/* ------------------------------------------------------------------ formulário */

const DIA = /^\d{4}-\d{2}-\d{2}$/;
/** Colunas de texto de uma linha da lista do SharePoint aceitam até 255 caracteres. */
const LIMITE_LINHA = 255;
const LIMITE_OBSERVACAO = 60_000;

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.replace(/\r\n/g, "\n").trim() : "";
}

function opcional(valor: unknown): string | null {
  return texto(valor) || null;
}

function dia(valor: unknown): string | null {
  const t = texto(valor);
  if (!DIA.test(t)) return null;
  const d = new Date(`${t}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== t ? null : t;
}

function etapa(valor: unknown): Etapa {
  const v = (valor && typeof valor === "object" ? valor : {}) as Record<string, unknown>;
  return { responsavel: opcional(v.responsavel), data: dia(v.data) };
}

export type ErrosDoFormulario = Partial<Record<"tipo" | "processo" | "departamento" | "area" | "tipoAcao" | "cliente" | "descricao" | "observacao" | "enviar" | "enviarData", string>>;

/** Lê e confere o formulário (os mesmos obrigatórios do Power Apps). */
export function lerFormulario(corpo: unknown): { dados: DadosDaSolicitacao; erros: ErrosDoFormulario } {
  const c = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const tipo = TIPOS.includes(c.tipo as TipoSolicitacao) ? (c.tipo as TipoSolicitacao) : null;
  const dados: DadosDaSolicitacao = {
    tipo: tipo ?? "abertura_agendamentos",
    processo: texto(c.processo),
    departamento: opcional(c.departamento),
    area: opcional(c.area),
    tipoAcao: opcional(c.tipoAcao),
    cliente: opcional(c.cliente),
    demandaRisco: c.demandaRisco === true,
    descricao: texto(c.descricao),
    observacao: texto(c.observacao),
    enviar: etapa(c.enviar),
    revisar: etapa(c.revisar),
    protocolo: etapa(c.protocolo),
  };
  const erros: ErrosDoFormulario = {};
  if (!tipo) erros.tipo = "Escolha o tipo de solicitação.";
  if (!dados.processo) erros.processo = "Informe o processo (número, CI ou nome do serviço).";
  else if (dados.processo.length > LIMITE_LINHA) erros.processo = `Até ${LIMITE_LINHA} caracteres.`;
  if (!dados.departamento) erros.departamento = "Escolha o departamento.";
  if (!dados.area) erros.area = "Escolha a área / equipe.";
  if (!dados.tipoAcao) erros.tipoAcao = "Escolha o tipo de ação.";
  if (!dados.cliente) erros.cliente = "Informe o cliente.";
  if (!dados.descricao) erros.descricao = "Descreva o prazo ou o serviço.";
  else if (dados.descricao.length > LIMITE_LINHA) erros.descricao = `Até ${LIMITE_LINHA} caracteres.`;
  if (!dados.observacao) erros.observacao = "Escreva a publicação, a observação ou o fluxo de agendamento.";
  else if (dados.observacao.length > LIMITE_OBSERVACAO) erros.observacao = "Texto longo demais.";
  if (!dados.enviar.responsavel) erros.enviar = "Escolha o responsável principal.";
  if (!dados.enviar.data) erros.enviarData = "Escolha a data do Enviar.";
  return { dados, erros };
}

/**
 * Texto que o Power Apps punha na observação ao escolher o tipo de ação (Due Diligence e Proposta/Contrato). Só entra
 * com a observação vazia ou ainda com outro modelo: nunca por cima do que a pessoa escreveu.
 */
export const TEXTO_MODELO: Record<string, string> = {
  "Due Diligence Prospect": [
    "Sócio Gestor: ",
    "Indicação: ",
    "Empresas do Grupo e CNPJ:",
    " ",
    "AGENDAMENTOS",
    "Enviar:",
    "Cível: Gabriela Consul",
    "Trabalhista: Renato Vallim",
    "Tributário: Francisco Zanin",
    "Insolvência: Lígia Lopes",
    "Rec. Cred.: Ariany Bispo",
    " ",
    "PROTOCOLO:",
    "Vincular todos os responsáveis acima em um único agendamento + Área Distressed Deals (Emanueli Lourenço).",
  ].join("\n"),
  "Proposta / Contrato Honorários": [
    "Fluxo de Minuta / Contrato",
    "• Gestor Responsável:",
    " ",
    "• Sócio Gestor do contrato:",
    " ",
    "• Descrição do Serviço: ",
    "Proposta de Honorários",
    "Proposta + Contrato de Honorários",
    "Contrato de Honorários",
    " ",
    "• Revisar Proposta/Contrato de Honorários",
    "Resp.: Data:",
    " ",
    "• Inclusão no fluxo de Faturamento",
    "Resp.: Data:",
    " ",
    "• Cadastro do Cliente",
    "Resp.: Data:",
  ].join("\n"),
};

export function observacaoComModelo(observacaoAtual: string, tipoAcao: string | null): string {
  const atual = observacaoAtual.trim();
  const ehModelo = !atual || Object.values(TEXTO_MODELO).some((modelo) => modelo.trim() === atual);
  if (!ehModelo) return observacaoAtual;
  return (tipoAcao && TEXTO_MODELO[tipoAcao]) || (atual ? "" : observacaoAtual);
}

/* ------------------------------------------------------------------ VIOS */

/**
 * Link do VIOS a partir do que o cadastro colou: o endereço da pasta, do serviço ou da tarefa, ou só o CI da pasta
 * (no Serviço, a tela de atendimento). Fora do VIOS, null.
 */
export function linkDoVios(digitado: string, tipo: TipoSolicitacao): string | null {
  const t = digitado.trim();
  if (/^\d{3,9}$/.test(t)) return linkPastaVios(t, tipo === "servico" ? "Atendimento" : "Processo");
  const comProtocolo = /^https?:\/\//i.test(t) ? t : /^bp\.vios\.com\.br/i.test(t) ? `https://${t}` : null;
  if (!comProtocolo) return null;
  try {
    const url = new URL(comProtocolo);
    return url.hostname.toLowerCase().endsWith("vios.com.br") ? url.toString() : null;
  } catch {
    return null;
  }
}

/** CI da pasta (processos_id) ou da tarefa (pxe_id) no link do VIOS, inclusive com o "/" codificado (%2F). */
export function ciDoLink(link: string | null | undefined): { tipo: "pasta" | "tarefa"; ci: string } | null {
  if (!link) return null;
  const decodificado = (() => {
    try {
      return decodeURIComponent(link);
    } catch {
      return link;
    }
  })();
  const pasta = /processos_id=(\d+)/i.exec(decodificado);
  if (pasta) return { tipo: "pasta", ci: pasta[1]! };
  const tarefa = /pxe_id=(\d+)/i.exec(decodificado);
  return tarefa ? { tipo: "tarefa", ci: tarefa[1]! } : null;
}

/* ------------------------------------------------------------------ lista do SharePoint */

/** Nomes internos das colunas da lista "SOLICITAÇÃO DE AGENDAMENTOS E REAGENDAMENTOS" (como o Graph devolve). */
export const CAMPO = {
  processo: "PROCESSO",
  descricao: "DESCRI_x00c7__x00c3_ODOPRAZO",
  observacao: "MOTIVO_x0020__x002f__x0020_OBSER",
  status: "Status",
  tipo: "Tipo_x0020_de_x0020_Agendamento_",
  departamento: "DEPARTAMENTO",
  area: "_x00c1_REA_x0020__x002f__x0020_E",
  tipoAcao: "TIPO_x0020_DE_x0020_A_x00c7__x00",
  cliente: "CLIENTE",
  risco: "DEMANDADERISCO",
  enviar: "ENVIARLookupId",
  dataEnviar: "DATA_x002d_ENVIAR",
  revisar: "REVISARLookupId",
  dataRevisar: "DATA_x002d_REVISAR",
  protocolo: "PROTOCOLOLookupId",
  dataProtocolo: "DATA_x002d_PROTOCOLO",
  agendadoPor: "AGENDADOPOR_x003a_LookupId",
  link: "LINKDOFLUXO_x002f_PASTA_x002f_AG0",
  inconsistencia: "INCONSIST_x00ca_NCIA_x002d_JUR_x",
  inconsistenciaMotivo: "INCONSIST_x00ca_NCIA_x002d_JUR_x0",
  revisaoObservacao: "REVIS_x00c3_O_x0020__x002d__x002",
  dataAtual: "DATAATUAL",
  autor: "AuthorLookupId",
  editor: "EditorLookupId",
  criado: "Created",
  modificado: "Modified",
  anexos: "Attachments",
} as const;

export const TIPO_NA_CENTRAL: Record<TipoSolicitacao, string> = {
  abertura: "Abertura de Pasta",
  abertura_agendamentos: "Abertura de Pasta Com Agendamentos",
  servico: "Serviço",
};

export function tipoDaCentral(valor: unknown): TipoSolicitacao | null {
  const t = chavePessoa(typeof valor === "string" ? valor : "");
  return (Object.entries(TIPO_NA_CENTRAL) as [TipoSolicitacao, string][]).find(([, rotulo]) => chavePessoa(rotulo) === t)?.[0] ?? null;
}

export const STATUS_NA_CENTRAL: Record<StatusSolicitacao, string> = {
  pendente: "Pendente",
  corrigir: "Jurídico - Corrigir",
  conferir: "Iniciado",
  cumprido: "Cumprido",
  cancelado: "Cancelado",
};

/** Os status da lista, inclusive os antigos do fluxo de agendamento, nas etapas daqui. */
const STATUS_DA_LISTA: Record<string, StatusSolicitacao> = {
  pendente: "pendente",
  iniciado: "conferir",
  cumprido: "cumprido",
  cancelado: "cancelado",
  "juridico - corrigir": "corrigir",
  revisar: "conferir",
  revisado: "cumprido",
  "aguardando abertura de pasta": "pendente",
  "pasta aberta realizar agendamentos": "pendente",
  "aguardando aprovacao": "pendente",
  reprovado: "cancelado",
};

export function statusDaCentral(valor: unknown): StatusSolicitacao {
  return STATUS_DA_LISTA[chavePessoa(typeof valor === "string" ? valor : "")] ?? "pendente";
}

/** A lista grava as datas à meia-noite de Brasília ("2026-11-30T03:00:00Z" = 30/11). */
export function diaDaCentral(valor: unknown): string | null {
  if (typeof valor !== "string" || !valor) return null;
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function diaParaCentral(dia: string): string {
  return `${dia}T03:00:00Z`;
}

/** Um item da lista como o Graph devolve (`fields`). */
export type CamposDaCentral = Record<string, unknown> & { id?: string };

/** O que um item da lista vira aqui. `pessoa` traduz o LookupId do site no nome. */
export interface DaCentral extends DadosDaSolicitacao {
  sharepointId: string;
  status: StatusSolicitacao;
  sharepointStatus: string | null;
  solicitante: string | null;
  solicitanteEmail: string | null;
  assumidoPor: string | null;
  linkVios: string | null;
  inconsistencia: string | null;
  inconsistenciaMotivo: string | null;
  criadoEm: string;
  modificadoEm: string;
  anexos: boolean;
  /** Quem mexeu por último na lista (para o histórico). */
  editor: string | null;
}

type Pessoa = { nome: string; email: string | null } | null;

function textoDaCentral(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.replace(/\r\n/g, "\n").trim() : null;
}

/**
 * O pedido que a Vistagem do Orquestra grava na lista sai como "Aplicação do SharePoint"; quem pediu de verdade está na
 * primeira linha do texto ("SOLICITADO/ENVIADO POR: Giovanna Pereira").
 */
export function solicitanteDoTexto(observacao: string | null): string | null {
  const achado = /SOLICITADO\/ENVIADO POR:[ \t]*([^\n]+)/i.exec(observacao ?? "");
  return achado?.[1]?.trim() || null;
}

const AUTOR_APLICACAO = /^aplica[cç][aã]o do sharepoint$/i;

/** Item da lista nos campos daqui; sem o tipo de abertura/serviço, null (é agendamento comum). */
export function daCentral(campos: CamposDaCentral, pessoa: (lookupId: unknown) => Pessoa): DaCentral | null {
  const tipo = tipoDaCentral(campos[CAMPO.tipo]);
  const id = campos.id ?? (campos as { ID?: unknown }).ID;
  if (!tipo || id === undefined || id === null) return null;
  const nome = (lookupId: unknown) => pessoa(lookupId)?.nome ?? null;
  const sharepointStatus = textoDaCentral(campos[CAMPO.status]);
  const observacao = textoDaCentral(campos[CAMPO.observacao]) ?? "";
  const autorDaLista = pessoa(campos[CAMPO.autor]);
  const doTexto = autorDaLista && AUTOR_APLICACAO.test(autorDaLista.nome) ? solicitanteDoTexto(observacao) : null;
  const autor = doTexto ? { nome: doTexto, email: null } : autorDaLista;
  return {
    sharepointId: String(id),
    tipo,
    status: statusDaCentral(sharepointStatus),
    sharepointStatus,
    processo: textoDaCentral(campos[CAMPO.processo]) ?? "",
    descricao: textoDaCentral(campos[CAMPO.descricao]) ?? "",
    observacao,
    departamento: textoDaCentral(campos[CAMPO.departamento]),
    area: textoDaCentral(campos[CAMPO.area]),
    tipoAcao: textoDaCentral(campos[CAMPO.tipoAcao]),
    cliente: textoDaCentral(campos[CAMPO.cliente]),
    demandaRisco: campos[CAMPO.risco] === true,
    enviar: { responsavel: nome(campos[CAMPO.enviar]), data: diaDaCentral(campos[CAMPO.dataEnviar]) },
    revisar: { responsavel: nome(campos[CAMPO.revisar]), data: diaDaCentral(campos[CAMPO.dataRevisar]) },
    protocolo: { responsavel: nome(campos[CAMPO.protocolo]), data: diaDaCentral(campos[CAMPO.dataProtocolo]) },
    solicitante: autor?.nome ?? null,
    solicitanteEmail: autor?.email ?? null,
    assumidoPor: nome(campos[CAMPO.agendadoPor]),
    linkVios: textoDaCentral(campos[CAMPO.link]),
    inconsistencia: textoDaCentral(campos[CAMPO.inconsistencia]),
    inconsistenciaMotivo: textoDaCentral(campos[CAMPO.inconsistenciaMotivo]),
    criadoEm: String(campos[CAMPO.criado] ?? ""),
    modificadoEm: String(campos[CAMPO.modificado] ?? ""),
    anexos: campos[CAMPO.anexos] === true,
    editor: nome(campos[CAMPO.editor]),
  };
}

const AREAS_DA_LISTA = new Set<string>(AREAS);
const DEPARTAMENTOS_DA_LISTA = new Set<string>(DEPARTAMENTOS);
const INCONSISTENCIAS_DA_LISTA = new Set<string>(INCONSISTENCIAS);

/**
 * Campos para gravar na lista (criar o item ou devolver o andamento). `lookupId` acha a pessoa no site pelo nome; quem
 * não é achado fica fora (a lista não exige pelo Graph). O status só vai quando mudou de etapa: um "Revisado" antigo
 * continua "Revisado" se aqui ele é Cumprido. `tiposDeAcao`: as opções da coluna (ela não aceita texto livre).
 */
export function paraCentral(
  s: Pick<
    Solicitacao,
    | keyof DadosDaSolicitacao
    | "status"
    | "sharepointStatus"
    | "sharepointId"
    | "assumidoPor"
    | "linkVios"
    | "inconsistencia"
    | "inconsistenciaMotivo"
    | "canceladoMotivo"
    | "canceladoPor"
  >,
  contexto: { lookupId: (nome: string | null) => string | null; tiposDeAcao: ReadonlySet<string> | null; agora: string }
): Record<string, unknown> {
  const campos: Record<string, unknown> = {
    [CAMPO.processo]: s.processo,
    [CAMPO.descricao]: s.descricao,
    [CAMPO.observacao]: s.observacao,
    [CAMPO.tipo]: TIPO_NA_CENTRAL[s.tipo],
    [CAMPO.risco]: s.demandaRisco,
  };
  if (!s.sharepointStatus || statusDaCentral(s.sharepointStatus) !== s.status) campos[CAMPO.status] = STATUS_NA_CENTRAL[s.status];
  if (s.departamento && DEPARTAMENTOS_DA_LISTA.has(s.departamento)) campos[CAMPO.departamento] = s.departamento;
  if (s.area && AREAS_DA_LISTA.has(s.area)) campos[CAMPO.area] = s.area;
  if (s.tipoAcao && (!contexto.tiposDeAcao || contexto.tiposDeAcao.has(s.tipoAcao))) campos[CAMPO.tipoAcao] = s.tipoAcao;
  if (s.cliente) campos[CAMPO.cliente] = s.cliente;
  const pessoas: [string, string | null][] = [
    [CAMPO.enviar, s.enviar.responsavel],
    [CAMPO.revisar, s.revisar.responsavel],
    [CAMPO.protocolo, s.protocolo.responsavel],
    [CAMPO.agendadoPor, s.assumidoPor],
  ];
  for (const [campo, nome] of pessoas) {
    const id = nome ? contexto.lookupId(nome) : null;
    if (id) campos[campo] = id;
  }
  const datas: [string, string | null][] = [
    [CAMPO.dataEnviar, s.enviar.data],
    [CAMPO.dataRevisar, s.revisar.data],
    [CAMPO.dataProtocolo, s.protocolo.data],
  ];
  for (const [campo, dia] of datas) if (dia) campos[campo] = diaParaCentral(dia);
  if (s.linkVios) campos[CAMPO.link] = s.linkVios;
  if (s.inconsistencia && INCONSISTENCIAS_DA_LISTA.has(s.inconsistencia)) campos[CAMPO.inconsistencia] = s.inconsistencia;
  if (s.inconsistenciaMotivo) campos[CAMPO.inconsistenciaMotivo] = s.inconsistenciaMotivo;
  if (s.status === "cancelado" && s.canceladoMotivo) {
    campos[CAMPO.revisaoObservacao] = `Cancelado no ORQESTRAI${s.canceladoPor ? ` por ${s.canceladoPor}` : ""}: ${s.canceladoMotivo}`;
  }
  if (!s.sharepointId) campos[CAMPO.dataAtual] = contexto.agora;
  return campos;
}
