import { mudarRedistribuicao } from "@/lib/gestao-prazos/redistribuicoes-server";
import { comAtor, corpoDe, idDaRota } from "@/lib/gestao-prazos/server";

export const dynamic = "force-dynamic";

/** { acao: "ok" } já está no VIOS · { acao: "desfazer" } · { acao: "tentar" } manda ao robô de novo. Só quem acompanha. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return comAtor(async (ator) => mudarRedistribuicao(await idDaRota(params), (await corpoDe(request)).acao, ator));
}
