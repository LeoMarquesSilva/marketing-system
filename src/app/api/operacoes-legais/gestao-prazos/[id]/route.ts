import { historico, preencher } from "@/lib/gestao-prazos/prazos-server";
import { GestaoPrazosError, comAtor } from "@/lib/gestao-prazos/server";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function idDaRota(params: Promise<{ id: string }>): Promise<string> {
  const { id } = await params;
  if (!UUID.test(id)) throw new GestaoPrazosError("Prazo inválido.");
  return id;
}

/** Quem mudou o quê neste prazo. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return comAtor(async () => historico(await idDaRota(params)));
}

/** Preenche um campo: { campo, valor }. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return comAtor(async (ator) => {
    const corpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!corpo || typeof corpo !== "object") throw new GestaoPrazosError("Corpo da requisição inválido.");
    return preencher(await idDaRota(params), corpo, ator);
  });
}
