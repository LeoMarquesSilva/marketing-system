import { previaDoPedido, respostaDeArquivo } from "@/lib/mala-direta/pecas-server";
import { exigirAtor, lerJson, respostaDeErro } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Prévia do pedido: o modelo com os dados de uma pasta do grupo (PDF/A, ou o .docx com formato "docx"). */
export async function POST(request: Request) {
  try {
    await exigirAtor();
    return respostaDeArquivo(await previaDoPedido(await lerJson(request)));
  } catch (error) {
    return respostaDeErro(error);
  }
}
