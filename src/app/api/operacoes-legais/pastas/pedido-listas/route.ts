import { NextResponse } from "next/server";
import { listasDoPedido } from "@/lib/pastas/pedido-server";
import { exigirAtor, respostaDeErro } from "@/lib/pastas/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Áreas, clientes e ações do pedido novo (as listas do VIOS que a capa da abertura usa). O navegador guarda por 30 min. */
export async function GET() {
  try {
    await exigirAtor();
    return NextResponse.json(await listasDoPedido(), { headers: { "Cache-Control": "private, max-age=1800" } });
  } catch (error) {
    return respostaDeErro(error);
  }
}
