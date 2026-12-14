import { NextResponse } from "next/server";
import { proximasReferencias } from "@/lib/mala-direta/referencia-server";
import { exigirRobo } from "@/lib/mala-direta/robo-server";
import { respostaDeErro } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";

/** O robô pede processos da Mala Direta para achar a nossa última renúncia no Jus.br (só leitura). Corpo: { robo }. */
export async function POST(request: Request) {
  try {
    exigirRobo(request);
    const corpo = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    return NextResponse.json(await proximasReferencias(corpo));
  } catch (erro) {
    return respostaDeErro(erro);
  }
}
