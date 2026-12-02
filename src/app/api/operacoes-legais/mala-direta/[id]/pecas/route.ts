import { gerarPecas } from "@/lib/mala-direta/pecas-server";
import { comAtor, lerJson } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Contexto = { params: Promise<{ id: string }> };

/** Gera um bloco de peças em PDF/A: { itemIds } (até 6) ou { refazer: true } para zerar e escrever a data de hoje. */
export async function POST(request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor(async (ator) => gerarPecas(id, await lerJson(request), ator));
}
