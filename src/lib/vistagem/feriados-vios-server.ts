import "server-only";

import type { FeriadoDoVios } from "./feriados-vios";
import { sama } from "./sama";

/**
 * Feriados do VIOS copiados pelo robô (vios_feriados no SAMA, relidos a cada catálogo). Sem a tabela ou sem resposta,
 * volta vazio: a trava das datas fica só com os feriados do SIOE e os nacionais, como antes.
 */
let cache: { carregadoEm: number; feriados: FeriadoDoVios[] } | null = null;
const CACHE_MS = 60 * 60 * 1000;

interface LinhaFeriado {
  id: number;
  data_inicio: string;
  data_fim: string | null;
  nome: string | null;
  posterga_processuais: boolean | null;
  jurisdicoes: string[] | null;
  estados: string[] | null;
}

export async function carregarFeriadosVios(): Promise<FeriadoDoVios[]> {
  if (cache && Date.now() - cache.carregadoEm < CACHE_MS) return cache.feriados;
  try {
    const { data, error } = await sama()
      .from("vios_feriados")
      .select("id, data_inicio, data_fim, nome, posterga_processuais, jurisdicoes, estados")
      .limit(5000)
      .returns<LinhaFeriado[]>();
    if (error) throw new Error(error.message);
    const feriados = (data ?? []).map(
      (linha): FeriadoDoVios => ({
        id: Number(linha.id),
        dataInicio: String(linha.data_inicio).slice(0, 10),
        dataFim: String(linha.data_fim ?? linha.data_inicio).slice(0, 10),
        nome: linha.nome,
        postergaProcessuais: linha.posterga_processuais === true,
        jurisdicoes: Array.isArray(linha.jurisdicoes) && linha.jurisdicoes.length ? linha.jurisdicoes : null,
        estados: Array.isArray(linha.estados) && linha.estados.length ? linha.estados : null,
      })
    );
    cache = { carregadoEm: Date.now(), feriados };
    return feriados;
  } catch (erro) {
    console.error("[vistagem] feriados do VIOS", erro instanceof Error ? erro.message : erro);
    return [];
  }
}

export interface FeriadoDoViosParaVer {
  id: number;
  dataInicio: string;
  dataFim: string;
  nome: string | null;
  postergaCompromissos: boolean;
  postergaNaoProcessuais: boolean;
  postergaProcessuais: boolean;
  jurisdicoes: string[] | null;
  estados: string[] | null;
}

/**
 * Para ver em Vistagem › Configurações › Feriados (só leitura): os feriados do VIOS do ano passado em diante, como o
 * robô copiou (Agenda › Feriados), e quando ele leu pela última vez. Mudam no próprio VIOS.
 */
export async function feriadosDoViosParaVer(): Promise<{ feriados: FeriadoDoViosParaVer[]; lidoEm: string | null }> {
  const desde = `${new Date().getUTCFullYear() - 1}-01-01`;
  const { data, error } = await sama()
    .from("vios_feriados")
    .select("id, data_inicio, data_fim, nome, posterga_compromissos, posterga_nao_processuais, posterga_processuais, jurisdicoes, estados, atualizado_em")
    .gte("data_fim", desde)
    .order("data_inicio")
    .limit(2000);
  if (error) throw new Error(`feriados do VIOS: ${error.message}`);
  type Linha = LinhaFeriado & { posterga_compromissos: boolean | null; posterga_nao_processuais: boolean | null; atualizado_em: string | null };
  const linhas = (data ?? []) as Linha[];
  const lidoEm = linhas.reduce<string | null>((ultimo, linha) => (linha.atualizado_em && (!ultimo || linha.atualizado_em > ultimo) ? linha.atualizado_em : ultimo), null);
  return {
    lidoEm,
    feriados: linhas.map((linha) => ({
      id: Number(linha.id),
      dataInicio: String(linha.data_inicio).slice(0, 10),
      dataFim: String(linha.data_fim ?? linha.data_inicio).slice(0, 10),
      nome: linha.nome,
      postergaCompromissos: linha.posterga_compromissos === true,
      postergaNaoProcessuais: linha.posterga_nao_processuais === true,
      postergaProcessuais: linha.posterga_processuais === true,
      jurisdicoes: Array.isArray(linha.jurisdicoes) && linha.jurisdicoes.length ? linha.jurisdicoes : null,
      estados: Array.isArray(linha.estados) && linha.estados.length ? linha.estados : null,
    })),
  };
}
