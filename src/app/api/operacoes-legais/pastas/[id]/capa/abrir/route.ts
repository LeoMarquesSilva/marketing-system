import { aberturaDoPedido, abrirPelaCapa } from "@/lib/pastas/pedido-server";
import { comAtor } from "@/lib/pastas/server";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

type Contexto = { params: Promise<{ id: string }> };

/** Os pedidos de abertura deste pedido ao robô, a chave da abertura de verdade e a pasta aberta. */
export async function GET(_request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor((ator) => aberturaDoPedido(id, ator));
}

/** "Abrir a pasta no VIOS" (o cadastro, com a capa completa): manda ao robô a abertura e, atrás dela, as tarefas. */
export async function POST(_request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor((ator) => abrirPelaCapa(id, ator));
}
