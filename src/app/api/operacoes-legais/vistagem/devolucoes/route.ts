import { NextResponse } from "next/server";
import { devolucoesParaRefazer } from "@/lib/vistagem/devolucao-aviso-server";
import { exigirPerfilVistagem, respostaDeErro } from "@/lib/vistagem/http";

export const dynamic = "force-dynamic";

/** Vistagens devolvidas que esperam por quem está logado (sino do ORQESTRAI). */
export async function GET() {
  try {
    const { authUserId } = await exigirPerfilVistagem();
    return NextResponse.json({ devolucoes: await devolucoesParaRefazer(authUserId) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return respostaDeErro(error, "Não foi possível carregar as vistagens devolvidas.");
  }
}
