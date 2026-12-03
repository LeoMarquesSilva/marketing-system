import { comAtor, lerJson } from "@/lib/mala-direta/server";
import { enviarPecasAoSharePoint } from "@/lib/mala-direta/sharepoint-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Contexto = { params: Promise<{ id: string }> };

/** Um bloco de processos (até 8) para o SharePoint: a subpasta com o CNJ e a peça dentro. { itemIds }. */
export async function POST(request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor(async (ator) => enviarPecasAoSharePoint(id, await lerJson(request), ator));
}
