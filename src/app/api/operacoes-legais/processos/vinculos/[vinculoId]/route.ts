import { comAcesso, lerJson } from "@/lib/processos/http";
import { alterarVinculo, desvincular } from "@/lib/processos/vinculos-server";

export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ vinculoId: string }> };

// Aberta também a quem tem só a Carteira Trabalhista: o servidor confere que os dois processos do vínculo são dela.
const ABERTA_A_TRABALHISTA = "carteira" as const;

/** PUT { tipo, objeto?, pessoas?, deProcesso? } — muda o tipo, o objeto ou as partes envolvidas. */
export async function PUT(request: Request, { params }: Contexto) {
  const { vinculoId } = await params;
  return comAcesso(async (ator) => ({ vinculos: await alterarVinculo(vinculoId, await lerJson(request), ator) }), ABERTA_A_TRABALHISTA);
}

/** DELETE ?de=<processo da ficha> — desfaz o vínculo; os dois cadastros ficam como estão. */
export async function DELETE(request: Request, { params }: Contexto) {
  const { vinculoId } = await params;
  const de = new URL(request.url).searchParams.get("de");
  return comAcesso(async (ator) => ({ vinculos: await desvincular(vinculoId, de, ator) }), ABERTA_A_TRABALHISTA);
}
