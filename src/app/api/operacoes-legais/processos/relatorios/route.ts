import { ProcessosError } from "@/lib/processos/errors";
import { comAcesso, lerJson } from "@/lib/processos/http";
import { excluirModeloDeRelatorio, modelosDeRelatorio, salvarModeloDeRelatorio } from "@/lib/processos/relatorios-server";

export const dynamic = "force-dynamic";

/** GET — os modelos prontos (por área), os salvos pela equipe e os grupos de cliente do cadastro. */
export async function GET() {
  return comAcesso(() => modelosDeRelatorio());
}

/** POST { modelo } — salva o modelo (com id de um salvo, atualiza; sem id ou de um pronto, cria). Vale para todos. */
export async function POST(request: Request) {
  return comAcesso(async (ator) => {
    const corpo = await lerJson(request);
    return { modelo: await salvarModeloDeRelatorio(corpo.modelo, ator) };
  });
}

/** DELETE ?id= — exclui um modelo salvo (os prontos não se excluem). */
export async function DELETE(request: Request) {
  return comAcesso(async (ator) => {
    const id = new URL(request.url).searchParams.get("id") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ProcessosError("Modelo inválido.");
    await excluirModeloDeRelatorio(id, ator);
    return { ok: true };
  });
}
