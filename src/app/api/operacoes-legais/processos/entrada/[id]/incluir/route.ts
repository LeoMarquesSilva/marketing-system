import { incluirNaEntrada } from "@/lib/processos/entrada-server";
import { ProcessosError } from "@/lib/processos/errors";
import { comAcesso } from "@/lib/processos/http";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const LIMITE = 20 * 1024 * 1024;

/** POST multipart { arquivo, aba? }: inclui outra lista do mesmo cliente na entrada (processos novos, outra remessa). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return comAcesso(async (ator) => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ProcessosError("Entrada inválida.", 400);
    const form = await request.formData();
    const arquivo = form.get("arquivo");
    if (!(arquivo instanceof File)) throw new ProcessosError("Envie a planilha com a lista de processos do cliente.", 400);
    if (!/\.(xlsx|xlsm|xls|csv)$/i.test(arquivo.name)) throw new ProcessosError("A lista precisa ser uma planilha (xlsx, xls ou csv).", 400);
    if (arquivo.size > LIMITE) throw new ProcessosError("Arquivo grande demais (limite de 20 MB).", 413);
    const aba = form.get("aba");
    const incluida = await incluirNaEntrada(id, new Uint8Array(await arquivo.arrayBuffer()), { aba: typeof aba === "string" && aba.trim() ? aba.trim() : null, arquivoNome: arquivo.name.slice(0, 200) }, ator);
    return { incluida };
  });
}
