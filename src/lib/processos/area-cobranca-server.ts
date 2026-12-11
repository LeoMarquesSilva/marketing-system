import "server-only";

import { openAIKeyDoSaneamento } from "@/lib/openai-keys";
import { escolherAreaDeCobranca } from "./area-cobranca";
import { db, falhou } from "./server";

/** A área que paga a IA do saneamento deste processo (ver `escolherAreaDeCobranca`); null quando não tem. */
export async function areaDeCobranca(processoId: string): Promise<string | null> {
  const [processo, linhas] = await Promise.all([
    db().from("proc_processos").select("area").eq("id", processoId).maybeSingle(),
    db().from("proc_entrada_itens").select("area, area_confirmada_em, repetida_de").eq("processo_id", processoId),
  ]);
  if (processo.error) falhou("ler a área do processo", processo.error);
  if (linhas.error) falhou("ler a área da entrada", linhas.error);
  return escolherAreaDeCobranca(
    (processo.data?.area as string | null) ?? null,
    (linhas.data ?? []).map((linha) => ({
      area: (linha.area as string | null) ?? null,
      areaConfirmadaEm: (linha.area_confirmada_em as string | null) ?? null,
      repetidaDe: (linha.repetida_de as string | null) ?? null,
    }))
  );
}

/** A área que paga e a chave da OpenAI dela (sem área: a de reserva). */
export async function chaveDoSaneamento(processoId: string): Promise<{ area: string | null; apiKey: string | null }> {
  const area = await areaDeCobranca(processoId);
  return { area, apiKey: openAIKeyDoSaneamento(area) };
}

/** Os processos, entre os pedidos, que não têm área para cobrar. */
export async function processosSemArea(processoIds: string[]): Promise<Set<string>> {
  const semArea = new Set<string>();
  for (const id of processoIds) if (!(await areaDeCobranca(id))) semArea.add(id);
  return semArea;
}
