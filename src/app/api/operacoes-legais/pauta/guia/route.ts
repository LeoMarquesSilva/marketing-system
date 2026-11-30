import { comAcesso, lerJson } from "@/lib/audiencias/http";
import { AudienciasError, db } from "@/lib/audiencias/server";
import { ehGuiaDaPauta, ehModuloGuia, guiasVistos } from "@/lib/vistagem/guia";

export const dynamic = "force-dynamic";

/**
 * Guia (tour) das abas da Pauta de Audiências (30/11/2026): o mesmo registro de visto da Vistagem (`users.vistagem_guias`),
 * mas com o acesso da Pauta, para quem só tem a Pauta (advogados) também ter o guia só na primeira vez.
 */
export async function GET() {
  return comAcesso(async (ator) => {
    const { data, error } = await db().from("users").select("vistagem_guias").eq("auth_id", ator.authUserId).maybeSingle();
    if (error) throw new Error(error.message);
    return { vistos: guiasVistos(data?.vistagem_guias), gravado: true };
  });
}

/** Marca o guia de uma aba da Pauta como visto (até o fim ou pulando): não abre sozinho de novo. */
export async function POST(request: Request) {
  return comAcesso(async (ator) => {
    const { modulo } = await lerJson(request);
    if (!ehModuloGuia(modulo) || !ehGuiaDaPauta(modulo)) throw new AudienciasError("Aba da Pauta inválida.", 400);
    const { data, error } = await db().from("users").select("vistagem_guias").eq("auth_id", ator.authUserId).maybeSingle();
    if (error) throw new Error(error.message);
    const vistos = { ...guiasVistos(data?.vistagem_guias), [modulo]: new Date().toISOString() };
    const { error: erroGravar } = await db().from("users").update({ vistagem_guias: vistos }).eq("auth_id", ator.authUserId);
    if (erroGravar) throw new Error(erroGravar.message);
    return { gravado: true, vistos };
  });
}
