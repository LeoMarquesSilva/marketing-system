import { historico, preencher } from "@/lib/gestao-prazos/prazos-server";
import { comAtor, corpoDe, idDaRota } from "@/lib/gestao-prazos/server";

export const dynamic = "force-dynamic";

/** Quem mudou o quê neste prazo. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return comAtor(async () => historico(await idDaRota(params)));
}

/** Preenche um campo: { campo, valor }. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return comAtor(async (ator) => preencher(await idDaRota(params), await corpoDe(request), ator));
}
