import { lerDesde } from "@/lib/processos/autos-desde";
import { pedirAtualizacoes } from "@/lib/processos/autos-server";
import { ProcessosError } from "@/lib/processos/errors";
import { comAcesso, lerJson } from "@/lib/processos/http";
import { conferirAlvoTrabalhista } from "@/lib/processos/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * POST { ids: string[], desde?: "AAAA-MM-DD" } — pede ao robô a atualização dos autos de vários processos (os da
 * carteira filtrada). Cada um traz só o que entrou desde o último download; com `desde`, só os documentos juntados a
 * partir dessa data (relatório de um período, sem os autos inteiros). A IA lê só o novo.
 */
export async function POST(request: Request) {
  return comAcesso(async (ator) => {
    const corpo = await lerJson(request);
    const ids = Array.isArray(corpo.ids) ? corpo.ids.filter((id): id is string => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)).slice(0, 500) : [];
    let desde: string | null;
    try {
      desde = lerDesde(corpo.desde);
    } catch (erro) {
      throw new ProcessosError((erro as Error).message, 400);
    }
    await conferirAlvoTrabalhista(ator, { processos: ids });
    return { resultado: await pedirAtualizacoes(ids, ator, desde) };
  }, "carteira");
}
