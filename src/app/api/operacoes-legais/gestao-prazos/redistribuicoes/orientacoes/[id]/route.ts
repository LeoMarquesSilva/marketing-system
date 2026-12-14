import { preencherOrientacao } from "@/lib/gestao-prazos/redistribuicoes-server";
import { comAtor, corpoDe, idDaRota } from "@/lib/gestao-prazos/server";

export const dynamic = "force-dynamic";

/** Preenche um campo: { campo: "status" | "observacao", valor }, ou { campo: "removida" }. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return comAtor(async (ator) => preencherOrientacao(await idDaRota(params), await corpoDe(request), ator));
}
