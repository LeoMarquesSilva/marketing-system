import {
  ALEGACOES_SAUDE,
  ALINEAS,
  CORES_TRIAGEM,
  DECISOES_TUTELA,
  ENQUADRAMENTOS,
  NAO_LOCALIZADO,
  RESULTADOS_RESCISAO,
  TIPOS_ESTABILIDADE,
  demaisPedidos,
  escopoDoProcesso,
  faseDoRelatorio,
  referenciaDaOrigem,
  rotuloDe,
  type CampoRescisao,
  type CorTriagem,
  type DadosRescisao,
  type OrigensRescisao,
  type ProximoAto,
  type RegrasTriagem,
  type Triagem,
} from "./rescisao-indireta";

/**
 * O "Relatório de rescisão indireta" de uma carteira (qualquer cliente): uma linha por processo, com as colunas A–S
 * lidas nos autos e classificadas, e T–V em branco para o cliente. Sem banco e sem planilha: só as linhas e o resumo.
 */

export interface ProcessoDoRelatorio {
  id: string;
  ci: string | null;
  cnj: string | null;
  grupoCliente: string | null;
  cliente: string | null;
  reclamante: string | null;
  acao: string | null;
  cargo: string | null;
  admissao: string | null;
  termino: string | null;
  encerrado: boolean;
  valorDaCausa: number | null;
  dataDistribuicao: string | null;
  faseDoCadastro: string | null;
  /** Pedidos aprovados na ficha (rótulos da lista fechada). */
  pedidosDaFicha: string[];
  triagem: Triagem;
  dados: DadosRescisao | null;
  origens: OrigensRescisao;
  proximoAto: ProximoAto | null;
}

type Celula = string | number | null;

export interface LinhaDoRelatorio {
  id: string;
  cor: CorTriagem | null;
  noEscopo: boolean;
  pedidoRi: boolean | null;
  alineas: string[];
  revisao: boolean;
  celulas: Record<string, Celula>;
}

export interface ColunaDoRelatorio {
  chave: string;
  rotulo: string;
  largura: number;
  grupo: "identificacao" | "leitura" | "cliente" | "extra";
  real?: boolean;
}

export const COLUNAS_DO_RELATORIO: ColunaDoRelatorio[] = [
  { chave: "ci", rotulo: "CI", largura: 9, grupo: "identificacao" },
  { chave: "cnj", rotulo: "N.º CNJ", largura: 27, grupo: "identificacao" },
  { chave: "grupo", rotulo: "Grupo do cliente", largura: 16, grupo: "identificacao" },
  { chave: "cliente", rotulo: "Cliente", largura: 26, grupo: "identificacao" },
  { chave: "reclamante", rotulo: "Reclamante", largura: 28, grupo: "identificacao" },
  { chave: "cargo", rotulo: "Cargo", largura: 20, grupo: "identificacao" },
  { chave: "admissao", rotulo: "Admissão", largura: 12, grupo: "identificacao" },
  { chave: "acao", rotulo: "Tipo de ação", largura: 20, grupo: "identificacao" },
  { chave: "escopo", rotulo: "No escopo?", largura: 9, grupo: "identificacao" },
  { chave: "motivo", rotulo: "Motivo (fora do escopo)", largura: 30, grupo: "identificacao" },
  { chave: "duplicado", rotulo: "Reclamante com mais de um processo ativo?", largura: 14, grupo: "identificacao" },
  { chave: "A", rotulo: "A. Pedido de rescisão indireta?", largura: 12, grupo: "leitura" },
  { chave: "B", rotulo: "B. Alíneas do art. 483", largura: 14, grupo: "leitura" },
  { chave: "C", rotulo: "C. Fatos alegados para a RI", largura: 44, grupo: "leitura" },
  { chave: "D", rotulo: "D. Enquadramento no §3º", largura: 18, grupo: "leitura" },
  { chave: "E", rotulo: "E. Situação declarada na inicial", largura: 20, grupo: "leitura" },
  { chave: "F", rotulo: "F. Tutela de urgência de RI", largura: 16, grupo: "leitura" },
  { chave: "G", rotulo: "G. Demais pedidos", largura: 40, grupo: "leitura" },
  { chave: "H", rotulo: "H. Pedidos além da RI", largura: 10, grupo: "leitura" },
  { chave: "I", rotulo: "I. Estabilidade ou garantia de emprego", largura: 24, grupo: "leitura" },
  { chave: "J", rotulo: "J. Assédio, dano moral ou discriminação", largura: 20, grupo: "leitura" },
  { chave: "K", rotulo: "K. Valor da causa", largura: 15, grupo: "leitura", real: true },
  { chave: "L", rotulo: "L. Fase processual", largura: 18, grupo: "leitura" },
  { chave: "M", rotulo: "M. Próxima audiência ou ato", largura: 24, grupo: "leitura" },
  { chave: "N", rotulo: "N. Resultado sobre a RI", largura: 14, grupo: "leitura" },
  { chave: "O", rotulo: "O. Proposta de acordo em ata", largura: 18, grupo: "leitura" },
  { chave: "P", rotulo: "P. Triagem automática (não é parecer)", largura: 16, grupo: "leitura" },
  { chave: "Q", rotulo: "Q. Referência dos documentos", largura: 34, grupo: "leitura" },
  { chave: "R", rotulo: "R. Confiança da extração", largura: 11, grupo: "leitura" },
  { chave: "S", rotulo: "S. Revisão humana necessária?", largura: 34, grupo: "leitura" },
  { chave: "T", rotulo: "T. Situação atual do empregado (Trabalhando / Faltas desde DD/MM/AAAA / Afastado INSS / Férias)", largura: 26, grupo: "cliente" },
  { chave: "U", rotulo: "U. Estabilidade vigente conhecida pelo RH (CIPA, gestante, sindical, acidentária, norma coletiva)", largura: 26, grupo: "cliente" },
  { chave: "V", rotulo: "V. Interesse da empresa (Desligar / Manter / Acordo)", largura: 20, grupo: "cliente" },
  { chave: "motivoTriagem", rotulo: "Motivo da triagem", largura: 36, grupo: "extra" },
  { chave: "ajuizamento", rotulo: "Data do ajuizamento", largura: 12, grupo: "extra" },
  { chave: "afastamento", rotulo: "Afastamento INSS em curso", largura: 16, grupo: "extra" },
  { chave: "saude", rotulo: "Alegação de doença, acidente ou gestação", largura: 18, grupo: "extra" },
];

const br = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);
const simNao = (valor: boolean | null | undefined) => (valor === true ? "Sim" : valor === false ? "Não" : NAO_LOCALIZADO);
const ou = (valor: string | null | undefined) => (valor && valor.trim() ? valor : NAO_LOCALIZADO);
const reais = (valor: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valor);
const chaveDoNome = (nome: string) =>
  nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Q: as referências dos dados que entram no relatório, com a letra da coluna. */
const REFERENCIAS: [string, CampoRescisao][] = [
  ["A", "pedidoRi"],
  ["B", "alineas"],
  ["C", "fatosRi"],
  ["E", "situacaoDeclarada"],
  ["F", "tutelaDecisao"],
  ["I", "estabilidadeAlegada"],
  ["J", "assedio"],
  ["J", "danoMoral"],
  ["J", "discriminacao"],
  ["M", "proximoAtoData"],
  ["N", "resultadoRi"],
  ["O", "propostaAcordoAta"],
];

export function linhasDoRelatorio(
  processos: readonly ProcessoDoRelatorio[],
  documentos: ReadonlyMap<string, { nome: string | null; data: string | null }>,
  regras: RegrasTriagem
): LinhaDoRelatorio[] {
  // Reclamante com mais de um processo ativo no relatório (pelo nome, sem acento nem caixa).
  const ativos = new Map<string, number>();
  for (const processo of processos) {
    if (processo.encerrado || !processo.reclamante) continue;
    const chave = chaveDoNome(processo.reclamante);
    ativos.set(chave, (ativos.get(chave) ?? 0) + 1);
  }
  return processos.map((processo) => {
    const { dados, origens, triagem } = processo;
    const escopo = escopoDoProcesso(
      { encerrado: processo.encerrado, acao: processo.acao, dataTermino: processo.termino, cargo: processo.cargo, dataAdmissao: processo.admissao },
      regras
    );
    const pedidos = processo.pedidosDaFicha.length ? processo.pedidosDaFicha : (dados?.pedidosLidos ?? []);
    const demais = demaisPedidos(pedidos, dados?.alegacoesSaude ?? []);
    const alineas = dados?.alineas ?? [];
    const quaisJ = dados ? [dados.assedio && "assédio", dados.danoMoral && "dano moral", dados.discriminacao && "discriminação"].filter(Boolean) : [];
    const referencias: string[] = [];
    for (const [letra, campo] of REFERENCIAS) {
      const origem = origens[campo];
      const documento = origem?.documentoId ? (documentos.get(origem.documentoId) ?? null) : null;
      const texto = referenciaDaOrigem(origem, documento);
      const item = texto ? `${letra}: ${texto}` : null;
      if (item && !referencias.includes(item)) referencias.push(item);
    }
    const situacao = dados?.situacaoDeclarada === "afastou_se" ? `Afastou-se${dados.dataAfastamento ? ` em ${br(dados.dataAfastamento)}` : ""}` : dados?.situacaoDeclarada === "continua_trabalhando" ? "Continua trabalhando" : dados?.situacaoDeclarada === "nao_informa" ? "Não informa" : null;
    const tutela = dados?.tutelaPedida === true ? `Sim${dados.tutelaDecisao ? ` — ${rotuloDe(DECISOES_TUTELA, dados.tutelaDecisao)?.toLowerCase()}` : ""}` : dados?.tutelaPedida === false ? "Não" : null;
    const estabilidade =
      dados?.estabilidadeAlegada === true
        ? `Sim${dados.estabilidadeTipos.length ? `: ${dados.estabilidadeTipos.map((tipo) => rotuloDe(TIPOS_ESTABILIDADE, tipo)).join(", ")}` : ""}`
        : dados?.estabilidadeAlegada === false
          ? "Não"
          : null;
    const j = triagem.assedioOuDanoMoral === true ? `Sim${quaisJ.length ? `: ${quaisJ.join(", ")}` : ""}` : triagem.assedioOuDanoMoral === false ? "Não" : null;
    const proposta = dados?.propostaAcordoAta === true ? `Sim${dados.propostaAcordoValor !== null ? ` — ${reais(dados.propostaAcordoValor)}` : ""}` : dados?.propostaAcordoAta === false ? "Não" : null;
    const proximo = processo.proximoAto ? `${br(processo.proximoAto.data)}${processo.proximoAto.descricao ? ` — ${processo.proximoAto.descricao}` : ""}${processo.proximoAto.origem === "pauta" ? " (Pauta)" : ""}` : null;
    const ajuizamento = processo.dataDistribuicao ?? dados?.dataAjuizamento ?? null;
    const celulas: Record<string, Celula> = {
      ci: processo.ci,
      cnj: processo.cnj,
      grupo: processo.grupoCliente,
      cliente: processo.cliente,
      reclamante: processo.reclamante,
      cargo: processo.cargo,
      admissao: br(processo.admissao),
      acao: processo.acao,
      escopo: escopo.noEscopo ? "Sim" : "Não",
      motivo: escopo.motivo,
      duplicado: !processo.encerrado && processo.reclamante && (ativos.get(chaveDoNome(processo.reclamante)) ?? 0) > 1 ? "Sim" : "Não",
      A: simNao(dados?.pedidoRi),
      B: alineas.length ? `${alineas.join("; ")}${dados?.alineasInferidas ? " (inferida)" : ""}` : NAO_LOCALIZADO,
      C: ou(dados?.fatosRi),
      D: rotuloDe(ENQUADRAMENTOS, triagem.enquadramento),
      E: ou(situacao),
      F: ou(tutela),
      G: ou(demais.lista),
      H: pedidos.length ? demais.quantidade : NAO_LOCALIZADO,
      I: ou(estabilidade),
      J: ou(j),
      K: processo.valorDaCausa ?? NAO_LOCALIZADO,
      L: ou(faseDoRelatorio(dados?.fase ?? null, processo.faseDoCadastro)),
      M: ou(proximo),
      N: ou(rotuloDe(RESULTADOS_RESCISAO, triagem.resultadoRi)),
      O: ou(proposta),
      P: triagem.cor ? (CORES_TRIAGEM.find((item) => item.valor === triagem.cor)?.rotulo ?? null) : "Não lido",
      Q: referencias.length ? referencias.join("\n") : NAO_LOCALIZADO,
      R: triagem.confianca ? { alta: "Alta", media: "Média", baixa: "Baixa" }[triagem.confianca] : NAO_LOCALIZADO,
      S: triagem.revisao.length ? `Sim — ${triagem.revisao.join("; ")}` : "Não",
      T: null,
      U: null,
      V: null,
      motivoTriagem: triagem.motivos.join("; ") || null,
      ajuizamento: ou(br(ajuizamento)),
      afastamento: dados?.afastamentoInssEmCurso === true ? `Sim${dados.afastamentoInssDesde ? `, desde ${br(dados.afastamentoInssDesde)}` : ""}` : simNao(dados?.afastamentoInssEmCurso),
      saude: dados?.alegacoesSaude.length ? dados.alegacoesSaude.map((item) => rotuloDe(ALEGACOES_SAUDE, item)).join(", ") : dados ? "Não" : NAO_LOCALIZADO,
    };
    return { id: processo.id, cor: triagem.cor, noEscopo: escopo.noEscopo, pedidoRi: dados?.pedidoRi ?? null, alineas, revisao: triagem.revisao.length > 0, celulas };
  });
}

export interface ResumoDoRelatorio {
  total: number;
  noEscopo: number;
  comRi: number;
  porAlinea: { alinea: string; rotulo: string; quantidade: number }[];
  porCor: { cor: string; quantidade: number }[];
  revisao: number;
}

/** A aba Resumo: conta só os processos no escopo (o total geral vem junto). */
export function resumoDoRelatorio(linhas: readonly LinhaDoRelatorio[]): ResumoDoRelatorio {
  const escopo = linhas.filter((linha) => linha.noEscopo);
  const comRi = escopo.filter((linha) => linha.pedidoRi === true);
  return {
    total: linhas.length,
    noEscopo: escopo.length,
    comRi: comRi.length,
    porAlinea: ALINEAS.map((item) => ({ alinea: item.valor, rotulo: item.rotulo, quantidade: comRi.filter((linha) => linha.alineas.includes(item.valor)).length })),
    porCor: [
      ...CORES_TRIAGEM.map((item) => ({ cor: item.rotulo, quantidade: escopo.filter((linha) => linha.cor === item.valor).length })),
      { cor: "Não lido", quantidade: escopo.filter((linha) => linha.cor === null).length },
    ],
    revisao: escopo.filter((linha) => linha.revisao).length,
  };
}
