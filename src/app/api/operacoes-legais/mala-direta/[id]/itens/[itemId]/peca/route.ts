import { pecaDoItem, respostaDeArquivo } from "@/lib/mala-direta/pecas-server";
import { exigirAtor, respostaDeErro } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Contexto = { params: Promise<{ id: string; itemId: string }> };

/** A peça do processo (a gerada ou uma prévia na hora). `?formato=docx` devolve o .docx preenchido. */
export async function GET(request: Request, { params }: Contexto) {
  const { id, itemId } = await params;
  try {
    const ator = await exigirAtor();
    const formato = new URL(request.url).searchParams.get("formato") ?? "pdf";
    return respostaDeArquivo(await pecaDoItem(id, itemId, formato, ator));
  } catch (error) {
    return respostaDeErro(error);
  }
}
