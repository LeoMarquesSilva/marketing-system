import { NextResponse } from "next/server";
import { validadeDoDataJud } from "@/lib/vistagem/capa-abertura-server";
import { dataJudDoPedido } from "@/lib/pastas/pedido-server";
import { exigirAtor, respostaDeErro } from "@/lib/pastas/server";

export const dynamic = "force-dynamic";
// O DataJud leva de 15 s a mais de 1 min: fica numa rota à parte, como na Triagem Manual.
export const maxDuration = 90;

type Contexto = { params: Promise<{ id: string }> };

/** O processo do pedido no DataJud (sistema, ajuizamento e assuntos), guardado no navegador pela validade da resposta. */
export async function GET(request: Request, { params }: Contexto) {
  try {
    const ator = await exigirAtor();
    const { id } = await params;
    const fresco = new URL(request.url).searchParams.get("fresco") === "1" || request.headers.get("x-fresco") === "1";
    const datajud = await dataJudDoPedido(id, fresco, ator);
    const validade = validadeDoDataJud(datajud);
    return NextResponse.json({ datajud }, { headers: { "Cache-Control": validade ? `private, max-age=${validade}` : "no-store" } });
  } catch (error) {
    return respostaDeErro(error);
  }
}
