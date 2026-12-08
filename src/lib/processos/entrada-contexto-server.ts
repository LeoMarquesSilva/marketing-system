import "server-only";

import { clienteDaLinha, type PoloCliente } from "./entrada";
import { db } from "./server";

/** O que a entrada de cliente sabe do processo e a leitura dos autos usa: quem é o cliente, o polo e a área. */
export interface ContextoDaEntrada {
  cliente: string | null;
  polo: PoloCliente | null;
  area: string | null;
  /** Autor e réu como vieram na lista do cliente. */
  autor: string | null;
  reu: string | null;
}

const texto = (valor: unknown) => (typeof valor === "string" && valor.trim() ? valor.trim() : null);

/**
 * A linha de entrada mais recente do processo (sem as repetidas). Nulo se o processo não veio por uma entrada.
 * Uma falha aqui não pode parar a leitura dos autos: quem chama trata o erro como "sem entrada".
 */
export async function contextoDaEntrada(processoId: string, clienteDoProcesso: string | null = null): Promise<ContextoDaEntrada | null> {
  const { data, error } = await db()
    .from("proc_entrada_itens")
    .select("polo_cliente, area, dados_originais, entrada:proc_entradas(cliente, palavras_cliente)")
    .eq("processo_id", processoId)
    .is("repetida_de", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const entrada = (Array.isArray(data.entrada) ? data.entrada[0] : data.entrada) as { cliente?: string | null; palavras_cliente?: string[] | null } | null;
  const originais = (data.dados_originais ?? {}) as Record<string, unknown>;
  const polo = data.polo_cliente === "ativo" || data.polo_cliente === "passivo" ? (data.polo_cliente as PoloCliente) : null;
  const autor = texto(originais.autor);
  const reu = texto(originais.reu);
  return {
    cliente: clienteDaLinha({ cliente: entrada?.cliente, clienteDoProcesso, palavras: entrada?.palavras_cliente, polo, autor, reu }),
    polo,
    area: texto(data.area),
    autor,
    reu,
  };
}
