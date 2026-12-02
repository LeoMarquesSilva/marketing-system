import { prepararEnvio } from "@/lib/mala-direta/lotes-server";
import { comAtor, lerJson } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";

/** URL para o navegador subir um arquivo direto ao armazenamento: { tipo: "anexo" | "comprovante" | "modelo", nome, tamanho }. */
export async function POST(request: Request) {
  return comAtor(async (ator) => prepararEnvio(await lerJson(request), ator));
}
