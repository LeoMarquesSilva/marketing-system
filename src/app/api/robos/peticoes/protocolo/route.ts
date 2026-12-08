import { NextResponse } from "next/server";
import { exigirRobo } from "@/lib/mala-direta/robo-server";
import { gravarProtocolo } from "@/lib/mala-direta/robo-protocolo-server";
import { respostaDeErro } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * O robô do Jus.br conta um passo do protocolo: { robo, id, etapa, peticaoId?, numero?, protocoladoEm?, recibo?,
 * mensagem?, detalhe? } (etapas em robo-protocolo-server). Com o recibo, o Orquestra guarda e põe no SharePoint.
 */
export async function POST(request: Request) {
  try {
    exigirRobo(request);
    const corpo = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    return NextResponse.json(await gravarProtocolo(corpo));
  } catch (erro) {
    return respostaDeErro(erro);
  }
}
