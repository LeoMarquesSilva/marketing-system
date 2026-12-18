import { comAcesso, lerJson } from "@/lib/processos/http";
import { corrigirRescisao, triagemDoProcesso } from "@/lib/processos/rescisao-indireta-server";

export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };

/** A triagem de rescisão indireta do processo: os dados lidos (com a origem), a cor, os motivos e os alertas. */
export async function GET(_request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAcesso(async () => ({ triagem: await triagemDoProcesso(id) }), { processo: id });
}

/** PATCH { campo, valor } — corrige um dado da triagem (a releitura dos autos não o muda depois). */
export async function PATCH(request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAcesso(async (ator) => {
    const corpo = await lerJson(request);
    await corrigirRescisao(id, corpo.campo, corpo.valor, ator);
    return { triagem: await triagemDoProcesso(id) };
  }, { processo: id });
}
