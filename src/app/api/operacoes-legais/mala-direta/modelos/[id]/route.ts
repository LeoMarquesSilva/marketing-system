import { alterarModelo, linkDoModelo } from "@/lib/mala-direta/modelos-server";
import { comAtor, lerJson } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };

/** Link (10 min) para baixar o .docx do modelo. */
export async function GET(_request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor(() => linkDoModelo(id));
}

/** { nome?, tipo?, ativo?, path?, arquivoNome? }. */
export async function PATCH(request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor(async (ator) => alterarModelo(id, await lerJson(request), ator));
}
