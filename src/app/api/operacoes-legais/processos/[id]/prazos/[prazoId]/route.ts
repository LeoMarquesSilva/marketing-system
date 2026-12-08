import { ProcessosError } from "@/lib/processos/errors";
import { comAcesso, lerJson } from "@/lib/processos/http";
import { alterarPrazo, decidirPrazo, listarPrazos, processoDoPrazo, type DecisaoDoPrazo } from "@/lib/processos/prazos-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DECISOES: DecisaoDoPrazo[] = ["aceitar", "recusar", "cumprido", "perdido", "cancelar"];

/** PATCH { decisao?, ...ajustes }: com decisão, aceita (com os ajustes), recusa ou encerra; sem ela, só ajusta e recalcula. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; prazoId: string }> }) {
  const { id, prazoId } = await params;
  return comAcesso(async (ator) => {
    if ((await processoDoPrazo(prazoId)) !== id) throw new ProcessosError("Prazo de outro processo.", 400);
    const { decisao, ...ajustes } = await lerJson(request);
    if (decisao !== undefined && !DECISOES.includes(decisao as DecisaoDoPrazo)) throw new ProcessosError("Decisão inválida.", 400);
    const prazo = decisao ? await decidirPrazo(prazoId, decisao as DecisaoDoPrazo, ajustes, ator) : await alterarPrazo(prazoId, ajustes, ator);
    return { prazo, prazos: await listarPrazos(id) };
  }, { processo: id });
}
