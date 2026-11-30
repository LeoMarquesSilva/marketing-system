import "server-only";

import type { Valores } from "./campos";
import { memoriaTrabalhista, type MemoriaTrabalhista } from "./calculo-trabalhista";
import { ProcessosError } from "./errors";
import { tabelaTrabalhistaEmCache } from "./indices-trabalhistas-server";
import { db } from "./server";
import { calcularRiscoDoProcesso, type ResultadoDoAdicional } from "./trabalhista";

const GRAU: Record<number, string> = { 10: "grau mínimo (10%)", 20: "grau médio (20%)", 40: "grau máximo (40%)", 30: "periculosidade (30%)" };

function descreverAdicional(resultado: ResultadoDoAdicional): string {
  const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  const base = resultado.base === "salario_minimo" ? "salário-mínimo do mês" : "salário contratual";
  return `Adicional de ${GRAU[resultado.percentual] ?? `${resultado.percentual}%`} sobre o ${base}, de ${br(resultado.inicio)} a ${br(resultado.fim)}`;
}

/**
 * O valor da causa e o risco do adicional (pelo cálculo da ficha, com os afastamentos) atualizados pela regra
 * trabalhista até hoje. Nulo quando falta a distribuição ou os índices; a falha de leitura não derruba a ficha.
 */
export async function atualizacaoTrabalhistaDoProcesso(processoId: string, valores: Valores, hoje: string): Promise<MemoriaTrabalhista | null> {
  try {
    const [indices, afastamentos] = await Promise.all([tabelaTrabalhistaEmCache(), db().from("proc_trab_afastamentos").select("inicio, fim").eq("processo_id", processoId)]);
    if (!indices.tabela) return null;
    const avisos: string[] = [];
    let risco: { meses: ResultadoDoAdicional["meses"]; reflexosPercentual: number; descricao: string } | null = null;
    if (afastamentos.error) {
      avisos.push("Não foi possível ler os afastamentos: o risco do adicional não foi atualizado.");
    } else {
      try {
        const { resultado, parametros } = calcularRiscoDoProcesso(
          valores,
          (afastamentos.data ?? []).map((item) => ({ inicio: String(item.inicio), fim: (item.fim as string | null) ?? null }))
        );
        if (resultado) risco = { meses: resultado.meses, reflexosPercentual: resultado.reflexosPercentual, descricao: descreverAdicional(resultado) };
        else if (parametros.faltando.length) avisos.push(`Risco do adicional sem cálculo: falta ${parametros.faltando.join(", ")}.`);
      } catch (erro) {
        if (!(erro instanceof ProcessosError)) throw erro;
        avisos.push(`Risco do adicional sem cálculo: ${erro.message}`);
      }
    }
    return memoriaTrabalhista(indices.tabela, { valorDaCausa: valores.valor_acao, ajuizamento: valores.data_distribuicao, risco, hoje, indicesAte: indices.indicesAte, avisos });
  } catch (erro) {
    console.error("[processos] atualização trabalhista", erro instanceof Error ? erro.message : erro);
    return null;
  }
}
