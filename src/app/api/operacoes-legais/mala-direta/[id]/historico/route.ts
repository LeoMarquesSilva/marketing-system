import { historico } from "@/lib/mala-direta/lotes-server";
import { comAtor } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor((ator) => historico(id, ator));
}
