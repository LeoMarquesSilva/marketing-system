import { comAcesso, lerJson } from "@/lib/processos/http";
import { vincular, vinculosDoProcesso } from "@/lib/processos/vinculos-server";

export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };

/** O principal deste processo, os vinculados e os números de "Outros números" que dá para ligar. */
export async function GET(_request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAcesso(async () => ({ vinculos: await vinculosDoProcesso(id) }), { processo: id });
}

/**
 * POST { numero | processoId, papel: "principal" | "vinculado", tipo, objeto?, pessoas? } — liga este processo a
 * outro. `papel` é o que o OUTRO processo é.
 */
export async function POST(request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAcesso(async (ator) => ({ vinculos: await vincular(id, await lerJson(request), ator) }), { processo: id });
}
