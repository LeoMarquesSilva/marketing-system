import { incluirOrientacao } from "@/lib/gestao-prazos/redistribuicoes-server";
import { comAtor, corpoDe } from "@/lib/gestao-prazos/server";

export const dynamic = "force-dynamic";

/** Inclui uma tarefa pela CI: { ci, quadro }. */
export async function POST(request: Request) {
  return comAtor(async (ator) => incluirOrientacao(await corpoDe(request), ator));
}
