import type { IndiceTrabalhista } from "./calculo-trabalhista";

/**
 * Índices da atualização trabalhista a partir das séries do Banco Central (SGS), sem banco: as séries entram como
 * parâmetro e saem os índices mensais (% ao mês) que o cálculo usa.
 *
 * - IPCA-E (SGS 10764): correção na fase pré-judicial.
 * - TR do primeiro dia do mês (SGS 7811): juros da fase pré-judicial (TRD do art. 39, caput, da Lei 8.177/91).
 * - SELIC acumulada no mês (SGS 4390): do ajuizamento até 29/08/2024.
 * - IPCA (SGS 433): correção a partir de 30/08/2024 (CC, art. 389, parágrafo único).
 * - Taxa legal (CC, art. 406): pela fórmula da Res. CMN 5.171/2024, com a SELIC diária (SGS 1178, % a.a.) e o
 *   IPCA-15 (SGS 7478) do mês anterior ao de referência. O Banco Central não tem série SGS da taxa legal.
 */

export const SERIES_SGS = {
  ipcaE: 10764,
  tr: 7811,
  selic: 4390,
  ipca: 433,
  selicDiaria: 1178,
  ipca15: 7478,
} as const;

export type SerieSgs = keyof typeof SERIES_SGS;

/** A taxa legal começa em agosto de 2024: a de agosto vale para 30 e 31/08/2024 (Res. CMN 5.171, art. 8º, parágrafo único). */
export const PRIMEIRO_MES_TAXA_LEGAL = "2024-08-01";

export interface PontoSgs {
  /** AAAA-MM-DD. */
  data: string;
  valor: number;
}

/** Endereço da série no SGS entre duas datas (AAAA-MM-DD). */
export function urlDaSerie(codigo: number, de: string, ate: string): string {
  const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  return `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados?formato=json&dataInicial=${br(de)}&dataFinal=${br(ate)}`;
}

/**
 * Janelas de até 10 anos (o SGS recusa consultas mais longas nas séries diárias), de `de` até `ate`.
 */
export function janelasDeConsulta(de: string, ate: string): [string, string][] {
  const janelas: [string, string][] = [];
  for (let inicio = de; inicio <= ate; ) {
    const ano = Number(inicio.slice(0, 4)) + 10;
    const limite = `${ano}${inicio.slice(4, 10)}`;
    const fim = new Date(Date.UTC(ano, Number(inicio.slice(5, 7)) - 1, Number(inicio.slice(8, 10)) - 1)).toISOString().slice(0, 10);
    janelas.push([inicio, fim < ate ? fim : ate]);
    inicio = limite;
  }
  return janelas;
}

/** Lê a resposta JSON do SGS ([{ data: "dd/mm/aaaa", valor: "0.42" }]). Formato estranho é erro: não grava lixo. */
export function lerSerieSgs(json: unknown, codigo: number): PontoSgs[] {
  if (!Array.isArray(json)) throw new Error(`O Banco Central não devolveu a série ${codigo} no formato esperado.`);
  return json.map((item) => {
    const data = typeof item?.data === "string" ? /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(item.data) : null;
    const valor = typeof item?.valor === "string" || typeof item?.valor === "number" ? Number(item.valor) : NaN;
    if (!data || !Number.isFinite(valor)) throw new Error(`A série ${codigo} do Banco Central veio com um ponto inválido.`);
    return { data: `${data[3]}-${data[2]}-${data[1]}`, valor };
  });
}

const arredondar = (valor: number, casas: number) => Math.round(valor * 10 ** casas) / 10 ** casas;
const mesDe = (data: string) => `${data.slice(0, 7)}-01`;

function mesSeguinte(mes: string): string {
  const ano = Number(mes.slice(0, 4));
  const numero = Number(mes.slice(5, 7));
  return numero === 12 ? `${ano + 1}-01-01` : `${ano}-${String(numero + 1).padStart(2, "0")}-01`;
}

/**
 * Fator SELIC de cada mês (Res. CMN 5.171, arts. 3º e 4º): produto dos fatores diários (1 + taxa anual)^(1/252),
 * cada um com 8 casas, e o produto também com 8 casas.
 */
export function fatoresSelicPorMes(diarios: PontoSgs[]): Map<string, number> {
  const fatores = new Map<string, number>();
  for (const ponto of [...diarios].sort((a, b) => a.data.localeCompare(b.data))) {
    const mes = mesDe(ponto.data);
    const dia = arredondar((1 + ponto.valor / 100) ** (1 / 252), 8);
    fatores.set(mes, (fatores.get(mes) ?? 1) * dia);
  }
  for (const [mes, fator] of fatores) fatores.set(mes, arredondar(fator, 8));
  return fatores;
}

/** Taxa legal do mês, em % (Res. CMN 5.171, art. 2º): Fator SELIC ÷ Fator IPCA-15 − 1, nunca negativa, com 6 casas. */
export function taxaLegal(fatorSelic: number, ipca15: number): number {
  const fatorIpca = arredondar(1 + ipca15 / 100, 4);
  return arredondar(Math.max(fatorSelic / fatorIpca - 1, 0) * 100, 6);
}

export type SeriesDoBanco = Record<SerieSgs, PontoSgs[]>;

/**
 * Junta as séries num índice por mês. A taxa legal do mês "m" usa a SELIC e o IPCA-15 do mês anterior e só sai
 * quando aquele mês já fechou (antes de `mesAtual`, AAAA-MM-01).
 */
export function montarIndicesTrabalhistas(series: SeriesDoBanco, mesAtual: string): IndiceTrabalhista[] {
  const porMes = new Map<string, IndiceTrabalhista>();
  const de = (mes: string) => {
    let indice = porMes.get(mes);
    if (!indice) {
      indice = { mes, ipcaE: null, ipca: null, selic: null, tr: null, taxaLegal: null };
      porMes.set(mes, indice);
    }
    return indice;
  };
  for (const ponto of series.ipcaE) de(mesDe(ponto.data)).ipcaE = ponto.valor;
  for (const ponto of series.ipca) de(mesDe(ponto.data)).ipca = ponto.valor;
  // A SELIC do mês corrente sai parcial (acumulada até ontem): só entram os meses fechados.
  for (const ponto of series.selic) if (mesDe(ponto.data) < mesAtual) de(mesDe(ponto.data)).selic = ponto.valor;
  // TR: a série 7811 tem um ponto por mês (a TR que começa no dia 1º).
  for (const ponto of series.tr) if (ponto.data.endsWith("-01")) de(mesDe(ponto.data)).tr = ponto.valor;

  const fatores = fatoresSelicPorMes(series.selicDiaria);
  const ipca15 = new Map(series.ipca15.map((ponto) => [mesDe(ponto.data), ponto.valor]));
  for (const [anterior, fator] of fatores) {
    const mes = mesSeguinte(anterior);
    const variacao = ipca15.get(anterior);
    if (mes < PRIMEIRO_MES_TAXA_LEGAL || anterior >= mesAtual || variacao === undefined) continue;
    de(mes).taxaLegal = taxaLegal(fator, variacao);
  }
  return [...porMes.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}
