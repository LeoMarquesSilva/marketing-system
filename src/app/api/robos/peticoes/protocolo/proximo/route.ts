import { NextResponse } from "next/server";
import { exigirRobo } from "@/lib/mala-direta/robo-server";
import { proximoProtocolo } from "@/lib/mala-direta/robo-protocolo-server";
import { respostaDeErro } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";

/**
 * O robô do Jus.br pede o próximo processo que a controladoria mandou protocolar (ou montar o rascunho), já reservado
 * para ele, com os links da peça e dos anexos. Corpo: { robo } → { item } (null: fila vazia).
 */
export async function POST(request: Request) {
  try {
    exigirRobo(request);
    const corpo = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    return NextResponse.json(await proximoProtocolo(corpo));
  } catch (erro) {
    return respostaDeErro(erro);
  }
}
