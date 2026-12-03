import "server-only";

import { gruposDaLista } from "./areas";
import { db } from "./server";

/**
 * Grupos de cliente em saneamento da carteira inteira, em proc_configuracoes (chave "saneamento"):
 * - grupos_todas_areas: a sincronização diária traz esses grupos com todas as áreas;
 * - grupos_aceite_ia: as sugestões da IA desses grupos entram no cadastro sem conferência.
 * As variáveis PROCESSOS_GRUPOS_TODAS_AREAS e PROCESSOS_GRUPOS_ACEITE_IA somam à configuração do banco.
 */
export interface ConfiguracaoDoSaneamento {
  gruposTodasAreas: string[];
  gruposAceiteIa: string[];
}

const lista = (valor: unknown): string[] => (Array.isArray(valor) ? valor.filter((item): item is string => typeof item === "string" && item.trim() !== "").map((item) => item.trim()) : []);
const juntar = (...listas: string[][]) => [...new Set(listas.flat())];

export async function configuracaoDoSaneamento(env: Record<string, string | undefined> = process.env): Promise<ConfiguracaoDoSaneamento> {
  let valor: Record<string, unknown> = {};
  try {
    const { data, error } = await db().from("proc_configuracoes").select("valor").eq("chave", "saneamento").maybeSingle();
    if (error) throw new Error(error.message);
    valor = (data?.valor as Record<string, unknown> | null) ?? {};
  } catch (erro) {
    console.error("[processos] configuração do saneamento:", erro instanceof Error ? erro.message : erro);
  }
  return {
    gruposTodasAreas: juntar(lista(valor.grupos_todas_areas), gruposDaLista(env.PROCESSOS_GRUPOS_TODAS_AREAS)),
    gruposAceiteIa: juntar(lista(valor.grupos_aceite_ia), gruposDaLista(env.PROCESSOS_GRUPOS_ACEITE_IA)),
  };
}
