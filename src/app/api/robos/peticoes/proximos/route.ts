import { NextResponse } from "next/server";
import { respostaDeErro } from "@/lib/mala-direta/server";
import { exigirRobo, proximasSondagens } from "@/lib/mala-direta/robo-server";

export const dynamic = "force-dynamic";

/** O robô do Jus.br pede processos da Mala Direta para consultar (só leitura). Corpo: { robo: "nome" }. */
export async function POST(request: Request) {
  try {
    exigirRobo(request);
    const corpo = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    return NextResponse.json(await proximasSondagens(corpo));
  } catch (erro) {
    return respostaDeErro(erro);
  }
}
