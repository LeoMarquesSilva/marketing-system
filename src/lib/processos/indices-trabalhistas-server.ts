import "server-only";

import { TabelaTrabalhista, type IndiceTrabalhista } from "./calculo-trabalhista";
import { SERIES_SGS, janelasDeConsulta, lerSerieSgs, montarIndicesTrabalhistas, urlDaSerie, type PontoSgs, type SerieSgs, type SeriesDoBanco } from "./indices-bcb";
import { db, falhou } from "./server";

const TABELA = "proc_indices_trabalhistas";
/** Desde quando os índices são buscados (ajuizamentos e contratos mais antigos que isso ficam sem cálculo). */
const DESDE = "2000-01-01";
/** A taxa legal começa em agosto de 2024 e usa a SELIC diária e o IPCA-15 do mês anterior. */
const DESDE_TAXA_LEGAL = "2024-07-01";

const numero = (valor: unknown) => (valor === null || valor === undefined ? null : Number(valor));

/** Índices trabalhistas gravados no banco, prontos para o cálculo. */
export async function carregarTabelaTrabalhista(): Promise<TabelaTrabalhista> {
  const indices: IndiceTrabalhista[] = [];
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await db().from(TABELA).select("mes, ipca_e, ipca, selic, tr, taxa_legal").order("mes").range(inicio, inicio + 999);
    if (error) falhou("carregar os índices trabalhistas", error);
    for (const linha of data ?? []) {
      indices.push({ mes: String(linha.mes), ipcaE: numero(linha.ipca_e), ipca: numero(linha.ipca), selic: numero(linha.selic), tr: numero(linha.tr), taxaLegal: numero(linha.taxa_legal) });
    }
    if (!data || data.length < 1000) break;
  }
  return new TabelaTrabalhista(indices);
}

export interface SituacaoIndicesTrabalhistas {
  meses: number;
  /** Último mês com IPCA e taxa legal: até onde a conta vai. */
  indicesAte: string | null;
  importadoEm: string | null;
}

export async function situacaoDosIndicesTrabalhistas(): Promise<SituacaoIndicesTrabalhistas> {
  const [tabela, importadoEm] = await Promise.all([carregarTabelaTrabalhista(), ultimaImportacao()]);
  return { meses: tabela.meses, indicesAte: tabela.indicesAte, importadoEm };
}

async function ultimaImportacao(): Promise<string | null> {
  const { data, error } = await db().from(TABELA).select("importado_em").order("importado_em", { ascending: false }).limit(1).maybeSingle();
  if (error) falhou("ler a última importação dos índices trabalhistas", error);
  return (data?.importado_em as string | undefined) ?? null;
}

async function baixarSerie(serie: SerieSgs, de: string, ate: string): Promise<PontoSgs[]> {
  const codigo = SERIES_SGS[serie];
  const pontos: PontoSgs[] = [];
  for (const [inicio, fim] of janelasDeConsulta(de, ate)) pontos.push(...(await baixarJanela(codigo, inicio, fim)));
  return pontos;
}

/** Uma janela da série. O SGS às vezes devolve uma página de erro no lugar do JSON: tenta de novo até 3 vezes. */
async function baixarJanela(codigo: number, inicio: string, fim: string): Promise<PontoSgs[]> {
  for (let tentativa = 1; ; tentativa += 1) {
    const resposta = await fetch(urlDaSerie(codigo, inicio, fim), { signal: AbortSignal.timeout(60_000), headers: { accept: "application/json" } });
    // Janela sem nenhum ponto: o SGS responde 404 ("Value(s) not found").
    if (resposta.status === 404) return [];
    const json = resposta.ok && /json/i.test(resposta.headers.get("content-type") ?? "") ? await resposta.json().catch(() => null) : null;
    if (json !== null) return lerSerieSgs(json, codigo);
    if (tentativa >= 3) throw new Error(`O Banco Central respondeu ${resposta.status} ao baixar a série ${codigo} (${inicio} a ${fim}).`);
    await new Promise((pronto) => setTimeout(pronto, 1500 * tentativa));
  }
}

export interface ResultadoIndicesTrabalhistas {
  meses: number;
  primeiro: string | null;
  ultimo: string | null;
  indicesAte: string | null;
}

/**
 * Baixa as séries do Banco Central (SGS) e grava os índices mensais (o que já existe é atualizado). A SELIC diária e o
 * IPCA-15, só para a taxa legal, vêm a partir de julho de 2024 (o mês anterior ao primeiro da taxa legal).
 */
export async function importarIndicesTrabalhistas(): Promise<ResultadoIndicesTrabalhistas> {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const series = {} as SeriesDoBanco;
  for (const serie of Object.keys(SERIES_SGS) as SerieSgs[]) {
    series[serie] = await baixarSerie(serie, serie === "selicDiaria" || serie === "ipca15" ? DESDE_TAXA_LEGAL : DESDE, hoje);
  }
  const indices = montarIndicesTrabalhistas(series, `${hoje.slice(0, 7)}-01`);
  if (indices.length < 100) throw new Error(`O Banco Central trouxe só ${indices.length} meses de índices trabalhistas. Nada foi gravado.`);

  const agora = new Date().toISOString();
  const linhas = indices.map((indice) => ({ mes: indice.mes, ipca_e: indice.ipcaE, ipca: indice.ipca, selic: indice.selic, tr: indice.tr, taxa_legal: indice.taxaLegal, importado_em: agora }));
  for (let inicio = 0; inicio < linhas.length; inicio += 500) {
    const { error } = await db().from(TABELA).upsert(linhas.slice(inicio, inicio + 500), { onConflict: "mes" });
    if (error) falhou("gravar os índices trabalhistas", error);
  }
  emCache = null;
  return { meses: indices.length, primeiro: indices[0]?.mes ?? null, ultimo: indices.at(-1)?.mes ?? null, indicesAte: new TabelaTrabalhista(indices).indicesAte };
}

/** Rotina diária: reimporta quando a última importação tem mais de uma semana (os índices saem uma vez por mês). */
export async function atualizarIndicesTrabalhistasSeVelhos(): Promise<ResultadoIndicesTrabalhistas | null> {
  const importadoEm = await ultimaImportacao();
  if (importadoEm && Date.now() - new Date(importadoEm).getTime() < 7 * 24 * 60 * 60 * 1000) return null;
  return importarIndicesTrabalhistas();
}

let emCache: { quando: number; tabela: TabelaTrabalhista | null; indicesAte: string | null } | null = null;

/** A tabela trabalhista guardada por 10 minutos (a ficha calcula o valor atualizado a cada abertura). */
export async function tabelaTrabalhistaEmCache(): Promise<{ tabela: TabelaTrabalhista | null; indicesAte: string | null }> {
  if (emCache && Date.now() - emCache.quando < 10 * 60_000) return emCache;
  const tabela = await carregarTabelaTrabalhista();
  emCache = { quando: Date.now(), tabela: tabela.vazia ? null : tabela, indicesAte: tabela.indicesAte };
  return emCache;
}
