import { linkDoComprovante } from "@/lib/mala-direta/protocolo-server";
import { comAtor } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string; itemId: string }> };

/** Link (10 min) do comprovante do protocolo. */
export async function GET(_request: Request, { params }: Contexto) {
  const { id, itemId } = await params;
  return comAtor((ator) => linkDoComprovante(id, itemId, ator));
}
