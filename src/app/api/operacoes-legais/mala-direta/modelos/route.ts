import { criarModelo, listarModelos } from "@/lib/mala-direta/modelos-server";
import { comAtor, lerJson } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";

/** Os modelos: o jurídico vê os ativos; a controladoria, todos. */
export async function GET() {
  return comAtor((ator) => listarModelos(ator));
}

/** Modelo novo: { nome, tipo, path, arquivoNome } (o .docx já subiu pelo /arquivos). */
export async function POST(request: Request) {
  return comAtor(async (ator) => criarModelo(await lerJson(request), ator));
}
