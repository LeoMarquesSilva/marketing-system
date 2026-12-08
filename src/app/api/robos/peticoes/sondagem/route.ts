import { NextResponse } from "next/server";
import { respostaDeErro } from "@/lib/mala-direta/server";
import { exigirRobo, gravarSondagens } from "@/lib/mala-direta/robo-server";

export const dynamic = "force-dynamic";

/** O robô do Jus.br devolve o que viu de cada processo. Corpo: { robo, resultados: [{ id, situacao, sondagem }], catalogo?, tribunais? }. */
export async function POST(request: Request) {
  try {
    exigirRobo(request);
    const corpo = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    return NextResponse.json(await gravarSondagens(corpo));
  } catch (erro) {
    return respostaDeErro(erro);
  }
}
