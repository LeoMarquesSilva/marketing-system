import { prepararAutos } from "@/lib/processos/fenix-server";
import { comAcesso } from "@/lib/processos/http";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Deixa pesquisáveis os PDFs lidos antes da Fenix existir (extrai o texto do PDF guardado e grava as páginas). */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return comAcesso(async () => ({ preparo: await prepararAutos(id, 240_000) }), { processo: id });
}
