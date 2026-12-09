import { NextResponse } from "next/server";
import { exigirRobo } from "@/lib/mala-direta/robo-server";
import { proximoProtocolo } from "@/lib/mala-direta/robo-protocolo-server";
import { respostaDeErro } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";

/**
 * O robô pede o próximo processo que a controladoria mandou protocolar (ou montar o rascunho), já reservado para ele,
 * com os links da peça e dos anexos. Corpo: { robo, sistema? } → { item } (null: fila vazia). sistema "eproc:TJSP" é
 * o robô do eproc; sem ele, o do Jus.br.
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
