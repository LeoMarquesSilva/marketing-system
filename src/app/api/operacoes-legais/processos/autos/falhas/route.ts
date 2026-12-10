import { analisarFalhas, falhasDoRobo } from "@/lib/processos/falhas-robo-server";
import { comAcesso, lerJson } from "@/lib/processos/http";
import { db, falhou } from "@/lib/processos/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Os processos de uma entrada de cliente (para o agente olhar só as falhas dela). */
async function processosDaEntrada(entradaId: unknown): Promise<string[] | null> {
  if (typeof entradaId !== "string" || !/^[0-9a-f-]{36}$/i.test(entradaId)) return null;
  const { data, error } = await db().from("proc_entrada_itens").select("processo_id").eq("entrada_id", entradaId).not("processo_id", "is", null).is("repetida_de", null);
  if (error) falhou("listar os processos da entrada", error);
  return [...new Set((data ?? []).map((linha) => String(linha.processo_id)))];
}

/** GET ?dias=14&entrada=<id> — as falhas recentes do robô de autos agrupadas pela causa, com a resolução (sem IA). */
export async function GET(request: Request) {
  return comAcesso(async () => {
    const url = new URL(request.url);
    const processoIds = await processosDaEntrada(url.searchParams.get("entrada"));
    return { falhas: await falhasDoRobo({ dias: Number(url.searchParams.get("dias")) || undefined, processoIds }) };
  });
}

/** POST { dias?, entrada? } — o agente: as mesmas falhas, com a análise da IA (diagnóstico, resolução e melhorias). */
export async function POST(request: Request) {
  return comAcesso(async () => {
    const corpo = await lerJson(request);
    const processoIds = await processosDaEntrada(corpo.entrada);
    const falhas = await falhasDoRobo({ dias: Number(corpo.dias) || undefined, processoIds });
    return { falhas, analise: await analisarFalhas(falhas) };
  });
}
