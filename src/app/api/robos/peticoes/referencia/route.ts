import { NextResponse } from "next/server";
import { gravarReferencias } from "@/lib/mala-direta/referencia-server";
import { exigirRobo } from "@/lib/mala-direta/robo-server";
import { respostaDeErro } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";

/** O robô devolve a última renúncia de cada processo. Corpo: { robo, resultados: [{ id, situacao, saidas, mensagem? }] }. */
export async function POST(request: Request) {
  try {
    exigirRobo(request);
    const corpo = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    return NextResponse.json(await gravarReferencias(corpo));
  } catch (erro) {
    return respostaDeErro(erro);
  }
}
