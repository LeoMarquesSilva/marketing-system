import type { Confianca } from "./autos-types";

/**
 * Triagem de rescisão indireta (RI) da carteira trabalhista. O cliente do escritório é a empresa; o reclamante, em
 * regra, ainda é empregado e pede a RI. A leitura dos autos extrai os fatos (pedido, alíneas do art. 483 da CLT,
 * situação declarada, tutela, estabilidade, assédio, audiência, resultado, proposta de acordo) e esta triagem os
 * classifica em cores por regras configuráveis. É triagem, não parecer: nenhuma regra julga a viabilidade da dispensa.
 * Sem banco.
 */

/* --------------------------------------------------------------- opções */

export type Alinea = "a" | "b" | "c" | "d" | "e" | "f" | "g";
export const ALINEAS: { valor: Alinea; rotulo: string }[] = [
  { valor: "a", rotulo: "a) serviços superiores às forças, defesos por lei, contrários aos bons costumes ou alheios ao contrato" },
  { valor: "b", rotulo: "b) tratamento com rigor excessivo" },
  { valor: "c", rotulo: "c) perigo manifesto de mal considerável" },
  { valor: "d", rotulo: "d) descumprimento das obrigações do contrato" },
  { valor: "e", rotulo: "e) ato lesivo da honra e boa fama" },
  { valor: "f", rotulo: "f) ofensas físicas" },
  { valor: "g", rotulo: "g) redução do trabalho por peça ou tarefa que afete o salário" },
];
const LETRAS = ALINEAS.map((item) => item.valor);

/** Enquadramento no §3º do art. 483: só nas alíneas d e g o empregado pode pedir a RI e continuar trabalhando. */
export type Enquadramento = "somente_dg" | "contem_diversa" | "nao_identificado";
export const ENQUADRAMENTOS: { valor: Enquadramento; rotulo: string }[] = [
  { valor: "somente_dg", rotulo: "Somente d/g" },
  { valor: "contem_diversa", rotulo: "Contém alínea diversa de d/g" },
  { valor: "nao_identificado", rotulo: "Não identificado" },
];

export type SituacaoDeclarada = "continua_trabalhando" | "afastou_se" | "nao_informa";
export const SITUACOES_DECLARADAS: { valor: SituacaoDeclarada; rotulo: string }[] = [
  { valor: "continua_trabalhando", rotulo: "Continua trabalhando" },
  { valor: "afastou_se", rotulo: "Afastou-se" },
  { valor: "nao_informa", rotulo: "Não informa" },
];

export type DecisaoTutela = "deferida" | "indeferida" | "pendente";
export const DECISOES_TUTELA: { valor: DecisaoTutela; rotulo: string }[] = [
  { valor: "deferida", rotulo: "Deferida" },
  { valor: "indeferida", rotulo: "Indeferida" },
  { valor: "pendente", rotulo: "Pendente" },
];

export type TipoEstabilidade = "doenca_acidente" | "gestante" | "cipa" | "dirigente_sindical" | "norma_coletiva" | "afastamento_inss";
export const TIPOS_ESTABILIDADE: { valor: TipoEstabilidade; rotulo: string }[] = [
  { valor: "doenca_acidente", rotulo: "Doença ocupacional/acidente" },
  { valor: "gestante", rotulo: "Gestante" },
  { valor: "cipa", rotulo: "CIPA" },
  { valor: "dirigente_sindical", rotulo: "Dirigente sindical" },
  { valor: "norma_coletiva", rotulo: "Norma coletiva" },
  { valor: "afastamento_inss", rotulo: "Afastamento INSS" },
];

/** Alegação de doença, acidente ou gestação, mesmo sem pedido de estabilidade. */
export type AlegacaoSaude = "doenca" | "acidente" | "gestacao";
export const ALEGACOES_SAUDE: { valor: AlegacaoSaude; rotulo: string }[] = [
  { valor: "doenca", rotulo: "Doença" },
  { valor: "acidente", rotulo: "Acidente" },
  { valor: "gestacao", rotulo: "Gestação" },
];

export type FaseRescisao = "aguardando_1a_audiencia" | "instrucao" | "aguardando_sentenca" | "sentenciado" | "recurso" | "execucao";
export const FASES_RESCISAO: { valor: FaseRescisao; rotulo: string }[] = [
  { valor: "aguardando_1a_audiencia", rotulo: "Aguardando 1ª audiência" },
  { valor: "instrucao", rotulo: "Instrução" },
  { valor: "aguardando_sentenca", rotulo: "Aguardando sentença" },
  { valor: "sentenciado", rotulo: "Sentenciado" },
  { valor: "recurso", rotulo: "Recurso" },
  { valor: "execucao", rotulo: "Execução" },
];

export type ResultadoRescisao = "procedente" | "improcedente" | "nao_julgada";
export const RESULTADOS_RESCISAO: { valor: ResultadoRescisao; rotulo: string }[] = [
  { valor: "procedente", rotulo: "Procedente" },
  { valor: "improcedente", rotulo: "Improcedente" },
  { valor: "nao_julgada", rotulo: "Não julgada" },
];

export type NivelDecisao = "sentenca" | "acordao" | "rr";
const NIVEL: Record<NivelDecisao, number> = { sentenca: 1, acordao: 2, rr: 3 };

export type CorTriagem = "vermelho" | "amarelo" | "verde" | "sem_cor";
export const CORES_TRIAGEM: { valor: CorTriagem; rotulo: string; descricao: string }[] = [
  { valor: "vermelho", rotulo: "Vermelho", descricao: "Estabilidade ou garantia de emprego alegada; doença, acidente, gestação ou afastamento INSS; RI julgada procedente ou tutela de RI deferida." },
  { valor: "amarelo", rotulo: "Amarelo", descricao: "Alegação de assédio, dano moral ou discriminação; ou alínea diversa de d/g com o empregado declarando que continua trabalhando." },
  { valor: "verde", rotulo: "Verde", descricao: "RI só com base nas alíneas d/g e demais pedidos apenas patrimoniais." },
  { valor: "sem_cor", rotulo: "Sem cor (revisar)", descricao: "Nenhuma regra se aplica, ou falta dado para aplicar: revisão humana." },
];

export const NAO_LOCALIZADO = "Não localizado";

export const rotuloDe = <T extends string>(lista: readonly { valor: T; rotulo: string }[], valor: T | null | undefined): string | null =>
  valor ? (lista.find((item) => item.valor === valor)?.rotulo ?? valor) : null;

/* ---------------------------------------------------------------- dados */

/** O que a leitura dos autos achou para a triagem. Nulo = não localizado nos autos lidos. */
export interface DadosRescisao {
  /** A. Pedido de RI. */
  pedidoRi: boolean | null;
  /** B. Alíneas do art. 483 invocadas. */
  alineas: Alinea[];
  /** B. A inicial não indica a alínea: classificada pelos fatos narrados. */
  alineasInferidas: boolean;
  /** C. Fatos alegados para a RI (até 300 caracteres). */
  fatosRi: string | null;
  /** E. Situação declarada na inicial (com a data, quando se afastou). */
  situacaoDeclarada: SituacaoDeclarada | null;
  dataAfastamento: string | null;
  /** F. Tutela de urgência para reconhecer a RI e a decisão. */
  tutelaPedida: boolean | null;
  tutelaDecisao: DecisaoTutela | null;
  /** I. Estabilidade ou garantia de emprego alegada e de que tipo. */
  estabilidadeAlegada: boolean | null;
  estabilidadeTipos: TipoEstabilidade[];
  /** Alegação de doença, acidente ou gestação, mesmo sem pedido de estabilidade. */
  alegacoesSaude: AlegacaoSaude[];
  /** J. Assédio, dano moral e discriminação, separados. */
  assedio: boolean | null;
  danoMoral: boolean | null;
  discriminacao: boolean | null;
  /** L. Fase na escala do relatório. */
  fase: FaseRescisao | null;
  /** M. Próxima audiência ou ato designado (pela leitura; a Pauta prevalece). */
  proximoAtoData: string | null;
  proximoAtoDescricao: string | null;
  /** N. Resultado sobre a RI e a decisão de onde saiu. */
  resultadoRi: ResultadoRescisao | null;
  resultadoRiDecisao: NivelDecisao | null;
  /** O. Proposta ou tentativa de acordo registrada em ata (aceita ou não). */
  propostaAcordoAta: boolean | null;
  propostaAcordoValor: number | null;
  dataAjuizamento: string | null;
  afastamentoInssEmCurso: boolean | null;
  afastamentoInssDesde: string | null;
  /** Os pedidos da inicial como a leitura achou (rótulos da lista fechada): G quando a ficha não tem pedidos. */
  pedidosLidos: string[];
}

export type CampoRescisao = keyof DadosRescisao;

/** De onde saiu cada dado: documento, "Num." do PJe (rodapé), página do PDF, trecho e confiança. */
export interface OrigemRescisao {
  documentoId: string | null;
  numPje: string | null;
  pagina: number | null;
  trecho: string | null;
  confianca: Confianca;
}
export type OrigensRescisao = Partial<Record<CampoRescisao, OrigemRescisao>>;

export function rescisaoVazia(): DadosRescisao {
  return {
    pedidoRi: null,
    alineas: [],
    alineasInferidas: false,
    fatosRi: null,
    situacaoDeclarada: null,
    dataAfastamento: null,
    tutelaPedida: null,
    tutelaDecisao: null,
    estabilidadeAlegada: null,
    estabilidadeTipos: [],
    alegacoesSaude: [],
    assedio: null,
    danoMoral: null,
    discriminacao: null,
    fase: null,
    proximoAtoData: null,
    proximoAtoDescricao: null,
    resultadoRi: null,
    resultadoRiDecisao: null,
    propostaAcordoAta: null,
    propostaAcordoValor: null,
    dataAjuizamento: null,
    afastamentoInssEmCurso: null,
    afastamentoInssDesde: null,
    pedidosLidos: [],
  };
}

/** Campos que a pessoa pode corrigir na ficha (e que a releitura não sobrescreve depois). */
export const CAMPOS_RESCISAO = Object.keys(rescisaoVazia()) as CampoRescisao[];

export function ehCampoRescisao(valor: unknown): valor is CampoRescisao {
  return typeof valor === "string" && (CAMPOS_RESCISAO as string[]).includes(valor);
}

/** D: calculado das alíneas (não é a IA que enquadra). */
export function enquadramentoDoParagrafo3(alineas: readonly Alinea[]): Enquadramento {
  if (!alineas.length) return "nao_identificado";
  return alineas.every((alinea) => alinea === "d" || alinea === "g") ? "somente_dg" : "contem_diversa";
}

export function ordenarAlineas(alineas: Iterable<string>): Alinea[] {
  const conjunto = new Set([...alineas].map((item) => item.trim().toLowerCase()));
  return LETRAS.filter((letra) => conjunto.has(letra));
}

/**
 * O "Num." do documento no PJe, como vem no rodapé das páginas dos PDFs do PJe e do Jus.br
 * ("Num. 123456789 - Pág. 2"). Nulo quando a página não traz.
 */
export function numPjeDaPagina(texto: string | null | undefined): string | null {
  const achado = /\bNum\.\s*(\d{5,})\s*-\s*P[áa]g\.?\s*\d+/i.exec(texto ?? "");
  return achado ? achado[1] : null;
}

/* ------------------------------------------------- combinar as leituras */

const PESO: Record<Confianca, number> = { alta: 3, media: 2, baixa: 1 };
const ORDEM_FASE: Record<FaseRescisao, number> = { aguardando_1a_audiencia: 1, instrucao: 2, aguardando_sentenca: 3, sentenciado: 4, recurso: 5, execucao: 6 };

/** Mudança que vira alerta na Carteira: RI julgada e tutela decidida. */
export interface MudancaRescisao {
  campo: "resultadoRi" | "tutelaDecisao";
  de: string | null;
  para: string;
}

/**
 * A triagem gravada + o que uma nova leitura achou (de outro documento, ou do mesmo relido). Um documento novo só
 * traz parte dos autos: nada que ele não traga apaga o que já se sabia. Campos corrigidos à mão (`editados`) não mudam.
 * Regras: verdadeiro prevalece sobre falso; listas somam; a fase só avança; o resultado da RI vale o da decisão mais
 * alta; tutela decidida prevalece sobre pendente; datas e textos completam o que falta; o afastamento em curso e o
 * valor da proposta seguem a leitura mais nova.
 */
export function combinarRescisao(
  atual: { dados: DadosRescisao; origens: OrigensRescisao } | null,
  nova: { dados: DadosRescisao; origens: OrigensRescisao },
  editados: readonly string[] = []
): { dados: DadosRescisao; origens: OrigensRescisao; mudancas: MudancaRescisao[] } {
  if (!atual) return { dados: { ...nova.dados }, origens: { ...nova.origens }, mudancas: [] };
  const dados: DadosRescisao = { ...atual.dados };
  const origens: OrigensRescisao = { ...atual.origens };
  const fixo = new Set(editados);
  const usar = <C extends CampoRescisao>(campo: C, valor: DadosRescisao[C]) => {
    dados[campo] = valor;
    if (nova.origens[campo]) origens[campo] = nova.origens[campo];
  };
  const a = atual.dados;
  const n = nova.dados;
  const pode = (campo: CampoRescisao) => !fixo.has(campo);

  // Sim prevalece sobre não; não completa o que não se sabia.
  for (const campo of ["pedidoRi", "tutelaPedida", "estabilidadeAlegada", "assedio", "danoMoral", "discriminacao", "propostaAcordoAta"] as const) {
    if (!pode(campo) || n[campo] === null) continue;
    if (a[campo] === null || (n[campo] === true && a[campo] === false)) usar(campo, n[campo]);
  }
  // Listas somam.
  if (pode("alineas") && n.alineas.length) {
    const juntas = ordenarAlineas([...a.alineas, ...n.alineas]);
    if (juntas.length !== a.alineas.length) {
      dados.alineas = juntas;
      // Alínea explícita lida agora não "desinfere" a anterior; só marca inferida se alguma parte veio inferida.
      if (pode("alineasInferidas")) dados.alineasInferidas = (a.alineas.length > 0 && a.alineasInferidas) || n.alineasInferidas;
      if (nova.origens.alineas && !a.alineas.length) origens.alineas = nova.origens.alineas;
    }
  }
  for (const campo of ["estabilidadeTipos", "alegacoesSaude", "pedidosLidos"] as const) {
    if (!pode(campo) || !n[campo].length) continue;
    const juntas = [...new Set([...a[campo], ...n[campo]])];
    if (juntas.length !== a[campo].length) {
      (dados[campo] as string[]) = juntas;
      if (!a[campo].length && nova.origens[campo]) origens[campo] = nova.origens[campo];
    }
  }
  // Textos e datas completam.
  for (const campo of ["fatosRi", "dataAfastamento", "dataAjuizamento"] as const) {
    if (pode(campo) && a[campo] === null && n[campo] !== null) usar(campo, n[campo]);
  }
  // Situação: o que a inicial afirma prevalece sobre "não informa".
  if (pode("situacaoDeclarada") && n.situacaoDeclarada && (a.situacaoDeclarada === null || (a.situacaoDeclarada === "nao_informa" && n.situacaoDeclarada !== "nao_informa"))) {
    usar("situacaoDeclarada", n.situacaoDeclarada);
    if (pode("dataAfastamento") && n.dataAfastamento) usar("dataAfastamento", n.dataAfastamento);
  }
  // A fase só avança (reler um documento antigo não volta a fase).
  if (pode("fase") && n.fase && (!a.fase || ORDEM_FASE[n.fase] >= ORDEM_FASE[a.fase])) usar("fase", n.fase);
  // Próximo ato: a designação mais adiante.
  if (pode("proximoAtoData") && n.proximoAtoData && (!a.proximoAtoData || n.proximoAtoData > a.proximoAtoData)) {
    usar("proximoAtoData", n.proximoAtoData);
    if (pode("proximoAtoDescricao")) usar("proximoAtoDescricao", n.proximoAtoDescricao);
  }
  // Tutela: decidida prevalece sobre pendente; uma decisão nova (revogação, recurso) substitui a anterior.
  if (pode("tutelaDecisao") && n.tutelaDecisao && (a.tutelaDecisao === null || n.tutelaDecisao !== "pendente")) usar("tutelaDecisao", n.tutelaDecisao);
  // Resultado da RI: vale a decisão mais alta lida; "não julgada" só completa.
  if (pode("resultadoRi") && n.resultadoRi) {
    const julgadoAgora = n.resultadoRi !== "nao_julgada";
    const nivelNovo = n.resultadoRiDecisao ? NIVEL[n.resultadoRiDecisao] : 0;
    const nivelAtual = a.resultadoRiDecisao ? NIVEL[a.resultadoRiDecisao] : 0;
    if (a.resultadoRi === null || (julgadoAgora && (a.resultadoRi === "nao_julgada" || nivelNovo >= nivelAtual))) {
      usar("resultadoRi", n.resultadoRi);
      if (pode("resultadoRiDecisao")) dados.resultadoRiDecisao = n.resultadoRiDecisao;
    }
  }
  // Seguem a leitura mais nova.
  if (pode("afastamentoInssEmCurso") && n.afastamentoInssEmCurso !== null) {
    usar("afastamentoInssEmCurso", n.afastamentoInssEmCurso);
    if (pode("afastamentoInssDesde")) dados.afastamentoInssDesde = n.afastamentoInssEmCurso ? (n.afastamentoInssDesde ?? a.afastamentoInssDesde) : null;
  }
  if (pode("propostaAcordoValor") && n.propostaAcordoValor !== null) usar("propostaAcordoValor", n.propostaAcordoValor);

  const mudancas: MudancaRescisao[] = [];
  if (dados.resultadoRi && dados.resultadoRi !== a.resultadoRi && dados.resultadoRi !== "nao_julgada") mudancas.push({ campo: "resultadoRi", de: a.resultadoRi, para: dados.resultadoRi });
  if (dados.tutelaDecisao && dados.tutelaDecisao !== a.tutelaDecisao && dados.tutelaDecisao !== "pendente") mudancas.push({ campo: "tutelaDecisao", de: a.tutelaDecisao, para: dados.tutelaDecisao });
  return { dados, origens, mudancas };
}

/** Os dados "Não"/"Não informa" que a inicial lida permite afirmar: o que ela não pede nem alega. */
export function completarPelaInicial(dados: DadosRescisao, origemDaInicial: OrigemRescisao | null): { dados: DadosRescisao; origens: OrigensRescisao } {
  const completo = { ...dados };
  const origens: OrigensRescisao = {};
  if (!origemDaInicial) return { dados: completo, origens };
  const origem: OrigemRescisao = { ...origemDaInicial, trecho: null, confianca: "media" };
  const nao = (campo: "pedidoRi" | "tutelaPedida" | "estabilidadeAlegada" | "assedio" | "danoMoral" | "discriminacao") => {
    if (completo[campo] === null) {
      completo[campo] = false;
      origens[campo] = origem;
    }
  };
  nao("pedidoRi");
  nao("tutelaPedida");
  nao("estabilidadeAlegada");
  nao("assedio");
  nao("danoMoral");
  nao("discriminacao");
  if (completo.pedidoRi && completo.situacaoDeclarada === null) {
    completo.situacaoDeclarada = "nao_informa";
    origens.situacaoDeclarada = origem;
  }
  return { dados: completo, origens };
}

/* ------------------------------------------------------------- triagem */

export interface RegrasTriagem {
  vermelho: {
    /** Tipos de estabilidade alegada que dão vermelho (vazio = qualquer estabilidade alegada). */
    estabilidade: TipoEstabilidade[];
    alegacoesSaude: AlegacaoSaude[];
    afastamentoInss: boolean;
    riProcedente: boolean;
    tutelaDeferida: boolean;
  };
  amarelo: {
    assedioDanoMoralDiscriminacao: boolean;
    alineaDiversaContinuaTrabalhando: boolean;
  };
  verde: {
    /** Pedidos (rótulos da lista fechada) que não são apenas patrimoniais: com qualquer um deles, não é verde. */
    pedidosNaoPatrimoniais: string[];
  };
  /** Alerta de audiência ou ato nos próximos N dias. */
  janelaAudienciaDias: number;
  /** Alerta de mudança (RI julgada, tutela decidida) nos últimos N dias. */
  janelaMudancaDias: number;
  /**
   * Etapa 1 (escopo do relatório): termos do tipo de ação que contam como reclamação trabalhista (a ação entra quando
   * contém um deles; lista vazia = qualquer ação) e cargos fora do escopo (nome exato, sem acento nem caixa).
   */
  acoesNoEscopo: string[];
  cargosForaDoEscopo: string[];
}

export const REGRAS_PADRAO: RegrasTriagem = {
  vermelho: {
    estabilidade: TIPOS_ESTABILIDADE.map((item) => item.valor),
    alegacoesSaude: ["doenca", "acidente", "gestacao"],
    afastamentoInss: true,
    riProcedente: true,
    tutelaDeferida: true,
  },
  amarelo: { assedioDanoMoralDiscriminacao: true, alineaDiversaContinuaTrabalhando: true },
  verde: {
    pedidosNaoPatrimoniais: [
      "Danos morais",
      "Assédio moral",
      "Discriminação",
      "Danos estéticos",
      "Danos materiais e pensão",
      "Doença ocupacional ou acidente de trabalho",
      "Estabilidade e indenização substitutiva",
      "Reintegração",
      "Limbo previdenciário",
    ],
  },
  janelaAudienciaDias: 7,
  janelaMudancaDias: 7,
  acoesNoEscopo: ["Ação trabalhista", "Reclamação trabalhista", "Reclamatória trabalhista"],
  cargosForaDoEscopo: ["Terceiro", "Sindicato", "Policial militar", "Carga e descarga"],
};

const listaDe = <T extends string>(valor: unknown, validos: readonly T[], padrao: T[]): T[] =>
  Array.isArray(valor) ? valor.filter((item): item is T => typeof item === "string" && (validos as readonly string[]).includes(item)) : padrao;
const textos = (valor: unknown, padrao: string[]): string[] =>
  Array.isArray(valor) ? valor.filter((item): item is string => typeof item === "string" && item.trim() !== "").map((item) => item.trim()) : padrao;
const sim = (valor: unknown, padrao: boolean) => (typeof valor === "boolean" ? valor : padrao);
const dias = (valor: unknown, padrao: number) => (typeof valor === "number" && Number.isInteger(valor) && valor >= 0 && valor <= 365 ? valor : padrao);

/** As regras guardadas em proc_configuracoes (chave triagem_rescisao_indireta), completadas pelas padrão. */
export function lerRegrasTriagem(valor: unknown): RegrasTriagem {
  const v = (valor && typeof valor === "object" ? valor : {}) as Record<string, Record<string, unknown> | unknown>;
  const vermelho = (v.vermelho && typeof v.vermelho === "object" ? v.vermelho : {}) as Record<string, unknown>;
  const amarelo = (v.amarelo && typeof v.amarelo === "object" ? v.amarelo : {}) as Record<string, unknown>;
  const verde = (v.verde && typeof v.verde === "object" ? v.verde : {}) as Record<string, unknown>;
  const p = REGRAS_PADRAO;
  return {
    vermelho: {
      estabilidade: listaDe(vermelho.estabilidade, TIPOS_ESTABILIDADE.map((item) => item.valor), p.vermelho.estabilidade),
      alegacoesSaude: listaDe(vermelho.alegacoesSaude, ALEGACOES_SAUDE.map((item) => item.valor), p.vermelho.alegacoesSaude),
      afastamentoInss: sim(vermelho.afastamentoInss, p.vermelho.afastamentoInss),
      riProcedente: sim(vermelho.riProcedente, p.vermelho.riProcedente),
      tutelaDeferida: sim(vermelho.tutelaDeferida, p.vermelho.tutelaDeferida),
    },
    amarelo: {
      assedioDanoMoralDiscriminacao: sim(amarelo.assedioDanoMoralDiscriminacao, p.amarelo.assedioDanoMoralDiscriminacao),
      alineaDiversaContinuaTrabalhando: sim(amarelo.alineaDiversaContinuaTrabalhando, p.amarelo.alineaDiversaContinuaTrabalhando),
    },
    verde: { pedidosNaoPatrimoniais: textos(verde.pedidosNaoPatrimoniais, p.verde.pedidosNaoPatrimoniais) },
    janelaAudienciaDias: dias(v.janelaAudienciaDias, p.janelaAudienciaDias),
    janelaMudancaDias: dias(v.janelaMudancaDias, p.janelaMudancaDias),
    acoesNoEscopo: textos(v.acoesNoEscopo, p.acoesNoEscopo),
    cargosForaDoEscopo: textos(v.cargosForaDoEscopo, p.cargosForaDoEscopo),
  };
}

/** O que a triagem de um processo usa: a leitura (pode faltar) e o que a ficha já tem aprovado. */
export interface EntradaTriagem {
  dados: DadosRescisao | null;
  origens: OrigensRescisao;
  /** Pedidos aprovados na ficha (rótulos da lista fechada). */
  pedidosDaFicha: string[];
  /** Resultado do pedido "Rescisão indireta" aprovado na ficha (última decisão que o julgou). */
  resultadoRiDaFicha: ResultadoRescisao | null;
  /** Afastamento INSS sem data de alta lançado na ficha. */
  afastamentoEmCursoNaFicha: boolean;
}

export interface Triagem {
  /** Nulo: a triagem ainda não tem leitura (autos não lidos depois da triagem existir). */
  cor: CorTriagem | null;
  /** Por que a cor (as regras que bateram). */
  motivos: string[];
  enquadramento: Enquadramento;
  /** N, com a ficha prevalecendo sobre a leitura. */
  resultadoRi: ResultadoRescisao | null;
  /** J: assédio, dano moral ou discriminação (pela leitura ou pelos pedidos). */
  assedioOuDanoMoral: boolean | null;
  /** R: a menor confiança entre os dados que decidiram a cor (sem cor: entre todos os dados lidos). */
  confianca: Confianca | null;
  /** S: revisão humana necessária, com os motivos (vazio = não). */
  revisao: string[];
}

const PEDIDOS_DE_J = ["Danos morais", "Assédio moral", "Discriminação"];
const chave = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

export function resultadoRiDoPedido(resultado: "deferido" | "em_parte" | "indeferido" | "nao_julgado" | null): ResultadoRescisao | null {
  if (resultado === "deferido" || resultado === "em_parte") return "procedente";
  if (resultado === "indeferido") return "improcedente";
  if (resultado === "nao_julgado") return "nao_julgada";
  return null;
}

/**
 * A cor do processo. Ordem: vermelho > amarelo > verde > sem cor. Cada regra pode ser desligada em
 * proc_configuracoes; o que falta nos autos (nulo) não dispara regra nenhuma e manda para revisão.
 */
export function triarRescisao(entrada: EntradaTriagem, regras: RegrasTriagem = REGRAS_PADRAO): Triagem {
  const { dados, origens } = entrada;
  const resultadoRi = entrada.resultadoRiDaFicha && entrada.resultadoRiDaFicha !== "nao_julgada" ? entrada.resultadoRiDaFicha : (dados?.resultadoRi ?? entrada.resultadoRiDaFicha);
  const pedidos = new Set([...entrada.pedidosDaFicha, ...(dados?.pedidosLidos ?? [])].map(chave));
  const temPedido = (rotulo: string) => pedidos.has(chave(rotulo));
  const jPelosPedidos = PEDIDOS_DE_J.some(temPedido);
  const jLido = dados ? [dados.assedio, dados.danoMoral, dados.discriminacao] : [];
  const assedioOuDanoMoral = jLido.some((item) => item === true) || jPelosPedidos ? true : jLido.length && jLido.every((item) => item === false) ? false : null;
  const enquadramento = enquadramentoDoParagrafo3(dados?.alineas ?? []);

  if (!dados && !entrada.pedidosDaFicha.length && !entrada.resultadoRiDaFicha && !entrada.afastamentoEmCursoNaFicha) {
    return { cor: null, motivos: [], enquadramento, resultadoRi, assedioOuDanoMoral, confianca: null, revisao: ["Autos ainda não lidos para a triagem."] };
  }

  const decisivos: CampoRescisao[] = [];
  const vermelho: string[] = [];
  const v = regras.vermelho;
  if (dados?.estabilidadeAlegada) {
    const tipos = dados.estabilidadeTipos;
    const contam = tipos.length ? tipos.filter((tipo) => v.estabilidade.includes(tipo)) : v.estabilidade.length ? ["sem tipo"] : [];
    if (contam.length) {
      vermelho.push(`Estabilidade alegada${tipos.length ? `: ${tipos.map((tipo) => rotuloDe(TIPOS_ESTABILIDADE, tipo)).join(", ")}` : ""}`);
      decisivos.push("estabilidadeAlegada");
    }
  }
  const saude = (dados?.alegacoesSaude ?? []).filter((item) => v.alegacoesSaude.includes(item));
  if (saude.length) {
    vermelho.push(`Alegação de ${saude.map((item) => rotuloDe(ALEGACOES_SAUDE, item)?.toLowerCase()).join(", ")}`);
    decisivos.push("alegacoesSaude");
  }
  if (v.afastamentoInss && (dados?.afastamentoInssEmCurso || entrada.afastamentoEmCursoNaFicha)) {
    vermelho.push("Afastamento INSS em curso");
    if (dados?.afastamentoInssEmCurso) decisivos.push("afastamentoInssEmCurso");
  }
  if (v.riProcedente && resultadoRi === "procedente") {
    vermelho.push("RI julgada procedente");
    if (!entrada.resultadoRiDaFicha) decisivos.push("resultadoRi");
  }
  if (v.tutelaDeferida && dados?.tutelaDecisao === "deferida") {
    vermelho.push("Tutela de RI deferida");
    decisivos.push("tutelaDecisao");
  }

  const amarelo: string[] = [];
  if (regras.amarelo.assedioDanoMoralDiscriminacao && assedioOuDanoMoral) {
    const quais = [dados?.assedio && "assédio", dados?.danoMoral && "dano moral", dados?.discriminacao && "discriminação"].filter(Boolean);
    amarelo.push(`Alegação de ${quais.length ? quais.join(", ") : "assédio, dano moral ou discriminação (pedidos)"}`);
    decisivos.push("assedio", "danoMoral", "discriminacao");
  }
  if (regras.amarelo.alineaDiversaContinuaTrabalhando && enquadramento === "contem_diversa" && dados?.situacaoDeclarada === "continua_trabalhando") {
    amarelo.push("Alínea diversa de d/g e o empregado declara que continua trabalhando");
    decisivos.push("alineas", "situacaoDeclarada");
  }

  const naoPatrimoniais = regras.verde.pedidosNaoPatrimoniais.filter(temPedido);
  const verde = dados?.pedidoRi === true && enquadramento === "somente_dg" && !naoPatrimoniais.length;

  let cor: CorTriagem;
  let motivos: string[];
  if (vermelho.length) [cor, motivos] = ["vermelho", vermelho];
  else if (amarelo.length) [cor, motivos] = ["amarelo", amarelo];
  else if (verde) {
    [cor, motivos] = ["verde", ["RI só com base em d/g; demais pedidos apenas patrimoniais"]];
    decisivos.push("pedidoRi", "alineas");
  } else [cor, motivos] = ["sem_cor", ["Nenhuma regra se aplica"]];

  const revisao: string[] = [];
  if (cor === "sem_cor") {
    if (!dados || dados.pedidoRi === null) revisao.push(`Pedido de RI: ${NAO_LOCALIZADO.toLowerCase()}`);
    else if (dados.pedidoRi === false) revisao.push("Sem pedido de RI");
    else if (enquadramento === "nao_identificado") revisao.push("Alíneas do art. 483: não identificadas");
    if (naoPatrimoniais.length) revisao.push(`Pedido não patrimonial: ${naoPatrimoniais.join(", ")}`);
    if (!revisao.length) revisao.push("Nenhuma regra se aplica");
  }
  if (dados?.alineasInferidas && dados.alineas.length) revisao.push("Alíneas inferidas pelos fatos (a inicial não indica)");
  if (dados?.pedidoRi && dados.situacaoDeclarada === null) revisao.push(`Situação declarada: ${NAO_LOCALIZADO.toLowerCase()}`);
  if (entrada.resultadoRiDaFicha && dados?.resultadoRi && entrada.resultadoRiDaFicha !== dados.resultadoRi && dados.resultadoRi !== "nao_julgada") {
    revisao.push("Resultado da RI na ficha diverge da leitura");
  }
  // Sem dado decisivo (sem cor), vale a menor confiança entre todos os dados lidos.
  const daCor = [...new Set(decisivos)].map((campo) => origens[campo]?.confianca).filter((item): item is Confianca => Boolean(item));
  const confiancas = daCor.length ? daCor : Object.values(origens).map((item) => item?.confianca).filter((item): item is Confianca => Boolean(item));
  const confianca = confiancas.length ? confiancas.reduce((menor, item) => (PESO[item] < PESO[menor] ? item : menor)) : null;
  if (confianca === "baixa") revisao.push("Confiança baixa na extração");
  return { cor, motivos, enquadramento, resultadoRi, assedioOuDanoMoral, confianca, revisao };
}

/* --------------------------------------------------------------- alertas */

export interface EventoRescisao {
  campo: string;
  de: string | null;
  para: string;
  em: string;
}

export interface ProximoAto {
  data: string;
  descricao: string | null;
  origem: "pauta" | "autos";
}

export interface AlertaRescisao {
  tipo: "ri_julgada" | "tutela_decidida" | "audiencia";
  texto: string;
  data: string;
}

const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

function somarDias(iso: string, dias: number): string {
  const dia = new Date(`${iso}T12:00:00Z`);
  dia.setUTCDate(dia.getUTCDate() + dias);
  return dia.toISOString().slice(0, 10);
}

/** M: a audiência da Pauta (a próxima designada) prevalece; sem ela, o ato designado lido nos autos, se ainda não passou. */
export function proximoAtoDoProcesso(pauta: { data: string; descricao: string | null } | null, dados: DadosRescisao | null, hoje: string): ProximoAto | null {
  if (pauta && pauta.data >= hoje) return { data: pauta.data, descricao: pauta.descricao, origem: "pauta" };
  if (dados?.proximoAtoData && dados.proximoAtoData >= hoje) return { data: dados.proximoAtoData, descricao: dados.proximoAtoDescricao, origem: "autos" };
  return null;
}

/** Alertas da Carteira: RI julgada ou tutela decidida nos últimos dias; audiência ou ato nos próximos dias. */
export function alertasDaRescisao(eventos: readonly EventoRescisao[], proximo: ProximoAto | null, hoje: string, regras: RegrasTriagem = REGRAS_PADRAO): AlertaRescisao[] {
  const alertas: AlertaRescisao[] = [];
  const desde = somarDias(hoje, -regras.janelaMudancaDias);
  const recentes = [...eventos].filter((item) => item.em.slice(0, 10) >= desde).sort((a, b) => b.em.localeCompare(a.em));
  const ri = recentes.find((item) => item.campo === "resultadoRi");
  if (ri) alertas.push({ tipo: "ri_julgada", texto: `RI julgada: ${rotuloDe(RESULTADOS_RESCISAO, ri.para as ResultadoRescisao)?.toLowerCase()}`, data: ri.em.slice(0, 10) });
  const tutela = recentes.find((item) => item.campo === "tutelaDecisao");
  if (tutela) alertas.push({ tipo: "tutela_decidida", texto: `Tutela de RI ${rotuloDe(DECISOES_TUTELA, tutela.para as DecisaoTutela)?.toLowerCase()}`, data: tutela.em.slice(0, 10) });
  if (proximo && proximo.data >= hoje && proximo.data <= somarDias(hoje, regras.janelaAudienciaDias)) {
    alertas.push({ tipo: "audiencia", texto: `${proximo.descricao || "Audiência ou ato"} em ${br(proximo.data)}`, data: proximo.data });
  }
  return alertas;
}

/** O que a Carteira e a ficha mostram da triagem de um processo. */
export interface TriagemNaLinha {
  cor: CorTriagem | null;
  motivos: string[];
  revisao: string[];
  alertas: AlertaRescisao[];
  proximoAto: ProximoAto | null;
  pedidoRi: boolean | null;
}

/* ------------------------------------------------------------ relatório */

/** G: os pedidos da lista fechada traduzidos para a lista padronizada do relatório. Nulo = fica fora (acessório). */
const PADRAO_DO_RELATORIO: Record<string, string | null> = {
  "horas extras": "horas extras",
  "intervalo intrajornada": "intervalo",
  "intervalo interjornada": "intervalo",
  "adicional de insalubridade": "insalubridade",
  "adicional de periculosidade": "periculosidade",
  "danos morais": "dano moral",
  "assedio moral": "assédio moral",
  "estabilidade e indenizacao substitutiva": "estabilidade",
  reintegracao: "reintegração",
  "acumulo ou desvio de funcao": "equiparação/acúmulo de função",
  "diferencas salariais": "diferenças salariais",
  "fgts e multa de 40%": "FGTS",
  "multa do art. 467 da clt": "multa 467/477",
  "multa do art. 477 da clt": "multa 467/477",
  "honorarios advocaticios": "honorários",
  "rescisao indireta": null,
  "justica gratuita": null,
  "correcao monetaria e juros": null,
};

/** G e H: a lista padronizada (separada por ";") e quantos pedidos há além da RI. */
export function demaisPedidos(rotulos: readonly string[], alegacoesSaude: readonly AlegacaoSaude[] = []): { lista: string | null; quantidade: number } {
  const itens: string[] = [];
  let quantidade = 0;
  for (const rotulo of new Set(rotulos)) {
    const k = chave(rotulo);
    if (k === "doenca ocupacional ou acidente de trabalho") {
      quantidade += 1;
      const acidente = alegacoesSaude.includes("acidente");
      const doenca = alegacoesSaude.includes("doenca") || !acidente;
      if (doenca) itens.push("doença ocupacional");
      if (acidente) itens.push("acidente de trabalho");
      continue;
    }
    if (k in PADRAO_DO_RELATORIO) {
      const padrao = PADRAO_DO_RELATORIO[k];
      if (padrao === null) continue;
      quantidade += 1;
      itens.push(padrao);
      continue;
    }
    quantidade += 1;
    const outro = /^outro:\s*(.+)$/i.exec(rotulo);
    itens.push(`outros: ${(outro ? outro[1] : rotulo).toLowerCase()}`);
  }
  const unicos = [...new Set(itens)];
  return { lista: unicos.length ? unicos.join("; ") : null, quantidade };
}

/** L pela fase do cadastro quando a leitura não achou: só o que dá para afirmar pelo nome. */
export function faseDoRelatorio(lida: FaseRescisao | null, faseDoCadastro: string | null): string | null {
  if (lida) return rotuloDe(FASES_RESCISAO, lida);
  const fase = chave(faseDoCadastro ?? "");
  if (!fase) return null;
  if (/execu/.test(fase)) return "Execução";
  if (/recurs/.test(fase)) return "Recurso";
  return null;
}

/** Etapa 1: se o processo entra no universo do relatório, e por quê não. */
export function escopoDoProcesso(
  processo: { encerrado: boolean; acao: string | null; dataTermino: string | null; cargo: string | null; dataAdmissao: string | null },
  regras: RegrasTriagem = REGRAS_PADRAO
): { noEscopo: boolean; motivo: string | null } {
  const motivos: string[] = [];
  if (processo.encerrado) motivos.push("Processo não está ativo");
  const acoes = regras.acoesNoEscopo.map(chave);
  if (acoes.length && !acoes.some((termo) => chave(processo.acao ?? "").includes(termo))) motivos.push(processo.acao ? `Tipo de ação: ${processo.acao}` : "Tipo de ação não informado");
  if (processo.dataTermino) motivos.push(`Data de demissão preenchida (${br(processo.dataTermino)})`);
  const cargo = chave(processo.cargo ?? "");
  if (cargo && regras.cargosForaDoEscopo.map(chave).includes(cargo)) motivos.push(`Cargo fora do escopo: ${processo.cargo}`);
  if (!processo.dataAdmissao) motivos.push("Data de admissão vazia");
  return { noEscopo: !motivos.length, motivo: motivos.length ? motivos.join("; ") : null };
}

/** Q: a referência do documento: o "Num." do PJe e a página; sem ele, o documento e a página do PDF. */
export function referenciaDaOrigem(origem: OrigemRescisao | undefined, documento: { nome: string | null; data: string | null } | null): string | null {
  if (!origem) return null;
  const pagina = origem.pagina ? `p. ${origem.pagina}` : null;
  if (origem.numPje) return [`Num. ${origem.numPje}`, pagina].filter(Boolean).join(", ");
  const doc = documento ? [documento.nome, documento.data ? br(documento.data.slice(0, 10)) : null].filter(Boolean).join(" de ") : null;
  return [doc, pagina].filter(Boolean).join(", ") || null;
}
