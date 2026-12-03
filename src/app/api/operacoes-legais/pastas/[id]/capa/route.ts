import { capaDoPedido, editarCapaDoPedido } from "@/lib/pastas/pedido-server";
import { comAtor, lerJson } from "@/lib/pastas/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Contexto = { params: Promise<{ id: string }> };

/** A capa do pedido para a abertura no VIOS (DJEN, e-SAJ, pastas do grupo e o que o cadastro completou). `?fresco=1` busca de novo. */
export async function GET(request: Request, { params }: Contexto) {
  const { id } = await params;
  const fresco = new URL(request.url).searchParams.get("fresco") === "1";
  return comAtor((ator) => capaDoPedido(id, fresco, ator));
}

/** O cadastro completa um campo da capa: { chave, valor } ou { chave, desfazer: true }. */
export async function PATCH(request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor(async (ator) => ({ ajustes: await editarCapaDoPedido(id, await lerJson(request), ator) }));
}
