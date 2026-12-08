import { ROTULO_DO_PERFIL } from "./areas";
import { colunasDoCadastro, celulasDoProcesso, type ProcessoDaPlanilha, type ValorDaCelula } from "./planilha";
import { processoEncerrado, type LinhaCarteira } from "./rec-credito";
import { COLUNAS_DA_CARTEIRA } from "./rec-credito-colunas";
import { colunasDoModelo, entraNoRelatorio, separarEmAbas, type ModeloDeRelatorio } from "./relatorios";

/**
 * O conteúdo do relatório montado (abas, colunas, linhas e o resumo), sem o Excel: o servidor só desenha a planilha.
 * Sem servidor, para dar para testar.
 */

export type FormatoDaSaida = "moeda" | "percentual" | "fracao";

export interface ColunaDaSaida {
  chave: string;
  rotulo: string;
  novo: boolean;
  largura: number;
  formato?: FormatoDaSaida;
}

export type CelulaDaSaida = string | number | null;

export interface AbaDaSaida {
  nome: string;
  titulo: string;
  linhas: CelulaDaSaida[][];
}

export interface DadosDoRelatorio {
  titulo: string;
  legenda: string;
  colunas: ColunaDaSaida[];
  abas: AbaDaSaida[];
  /** A aba Resumo: processos e soma dos valores em reais de cada aba. */
  resumo: { cabecalho: string[]; moeda: number[]; linhas: CelulaDaSaida[][] };
  total: number;
}

export const ABA_DO_RESUMO = "Resumo";

/** Colunas de texto longo: mais largas no Excel. */
const LARGAS = new Set([
  "sintese",
  "ultimo_andamento_texto",
  "executado_enderecos",
  "executado_contatos",
  "representantes",
  "corresponsaveis",
  "parte_ativa",
  "parte_passiva",
  "objeto",
  "decisoes_relevantes",
  "parecer_risco",
  "proximos_passos",
  "laudo_conclusao",
  "prescricao_detalhe",
  "observacoes_trabalhista",
  "tese",
  "obrigacao_discutida",
  "_pedidos_detalhe",
  "_afastamentos",
  "_faltando",
]);

const LIMITE_DE_SOMAS = 6;

function resumir(abas: AbaDaSaida[], colunas: ColunaDaSaida[]): DadosDoRelatorio["resumo"] {
  const somadas = colunas.map((coluna, indice) => ({ coluna, indice })).filter(({ coluna }) => coluna.formato === "moeda").slice(0, LIMITE_DE_SOMAS);
  const soma = (linhas: CelulaDaSaida[][], indice: number) => Math.round(linhas.reduce((total, linha) => total + (typeof linha[indice] === "number" ? (linha[indice] as number) : 0), 0) * 100) / 100;
  const linha = (rotulo: string, linhas: CelulaDaSaida[][]): CelulaDaSaida[] => [rotulo, linhas.length, ...somadas.map(({ indice }) => soma(linhas, indice))];
  const todas = abas.flatMap((aba) => aba.linhas);
  return {
    cabecalho: ["Aba", "Processos", ...somadas.map(({ coluna }) => coluna.rotulo)],
    moeda: somadas.map((_, i) => i + 2),
    linhas: [...abas.map((aba) => linha(aba.titulo, aba.linhas)), ...(abas.length > 1 ? [linha("Total", todas)] : [])],
  };
}

const plural = (n: number) => `${n} processo${n === 1 ? "" : "s"}`;

function descreverFiltros(modelo: ModeloDeRelatorio): string {
  const partes = [modelo.situacao === "ativos" ? "só ativos" : modelo.situacao === "encerrados" ? "só encerrados" : "ativos e encerrados"];
  if (modelo.grupos.length) partes.push(modelo.grupos.length <= 3 ? modelo.grupos.join(", ") : `${modelo.grupos.length} grupos`);
  return partes.join(" · ");
}

/** O relatório do cadastro: os processos das áreas e grupos escolhidos, com as colunas na ordem do modelo. */
export function relatorioDoCadastro(modelo: ModeloDeRelatorio, processos: ProcessoDaPlanilha[], geradoEm: string): DadosDoRelatorio {
  const porChave = new Map(colunasDoCadastro().map((coluna) => [coluna.chave, coluna]));
  const escolhidas = colunasDoModelo(modelo).map((coluna) => porChave.get(coluna.chave)!).filter(Boolean);
  const colunas: ColunaDaSaida[] = escolhidas.map((coluna) => ({
    chave: coluna.chave,
    rotulo: coluna.rotulo,
    novo: coluna.origem === "novo",
    largura: LARGAS.has(coluna.chave) ? 48 : coluna.formato ? 16 : 22,
    formato: coluna.formato,
  }));
  const chave = (processo: ProcessoDaPlanilha) => {
    const valores = processo.valores;
    const situacao = typeof valores.situacao === "string" ? valores.situacao : null;
    const encerramento = typeof valores.data_encerramento === "string" ? valores.data_encerramento : null;
    return {
      grupo: typeof valores.grupo_cliente === "string" ? valores.grupo_cliente : null,
      area: typeof valores.area === "string" ? valores.area : null,
      encerrado: processoEncerrado({ situacao, dataEncerramento: encerramento }),
    };
  };
  const filtrados = processos.filter((processo) => entraNoRelatorio(modelo, chave(processo)));
  const abas = separarEmAbas(filtrados, modelo.abas, chave, modelo.nome, [ABA_DO_RESUMO]).map((aba) => ({
    nome: aba.nome,
    titulo: aba.titulo,
    linhas: aba.itens.map((processo) => celulasDoProcesso(escolhidas, processo).map((valor: ValorDaCelula) => (valor === "" ? null : valor))),
  }));
  return {
    titulo: `${modelo.nome} — Bismarchi | Pires`,
    legenda: `${plural(filtrados.length)} · ${descreverFiltros(modelo)} · ${modelo.areas.length ? modelo.areas.map((area) => ROTULO_DO_PERFIL[area]).join(", ") : "todas as áreas"} · gerado em ${geradoEm}`,
    colunas,
    abas,
    resumo: resumir(abas, colunas),
    total: filtrados.length,
  };
}

/** O relatório da carteira de Rec. Crédito: as linhas da carteira (com o cálculo do TJSP) nas colunas do modelo. */
export function relatorioDaCarteira(modelo: ModeloDeRelatorio, linhas: LinhaCarteira[], geradoEm: string, indicesAte: string | null): DadosDoRelatorio {
  const porChave = new Map(COLUNAS_DA_CARTEIRA.map((coluna) => [coluna.chave, coluna]));
  const escolhidas = colunasDoModelo(modelo).map((coluna) => porChave.get(coluna.chave)!).filter(Boolean);
  const colunas: ColunaDaSaida[] = escolhidas.map((coluna) => ({
    chave: coluna.chave,
    rotulo: coluna.rotulo,
    novo: false,
    largura: coluna.largura,
    formato: coluna.formato === "real" ? "moeda" : coluna.formato === "percentual" ? "fracao" : undefined,
  }));
  const chave = (linha: LinhaCarteira) => ({ grupo: linha.grupoCliente, area: null, encerrado: linha.encerrado });
  const filtradas = linhas.filter((linha) => entraNoRelatorio({ ...modelo, areas: [] }, chave(linha)));
  const abas = separarEmAbas(filtradas, modelo.abas === "area" ? "unica" : modelo.abas, chave, modelo.nome, [ABA_DO_RESUMO]).map((aba) => ({
    nome: aba.nome,
    titulo: aba.titulo,
    linhas: aba.itens.map((linha) => escolhidas.map((coluna) => {
      const valor = coluna.valor(linha);
      return valor === "" ? null : valor;
    })),
  }));
  const indices = indicesAte ? `índices do TJSP até ${indicesAte.slice(5, 7)}/${indicesAte.slice(0, 4)}` : "sem índices do TJSP";
  return {
    titulo: `${modelo.nome} — Bismarchi | Pires`,
    legenda: `${plural(filtradas.length)} · ${descreverFiltros(modelo)} · Carteira Rec. Crédito, ${indices} · gerado em ${geradoEm}`,
    colunas,
    abas,
    resumo: resumir(abas, colunas),
    total: filtradas.length,
  };
}
