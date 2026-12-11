import { NextResponse } from "next/server";
import { exigirAcessoVistagem, respostaDeErro } from "@/lib/vistagem/http";
import { listarPastasAbertas } from "@/lib/vistagem/pastas-abertas-server";

export const dynamic = "force-dynamic";

/** Aba "Pastas abertas" da Triagem Manual: as pastas que o robô abriu a partir das publicações sem pasta. */
export async function GET() {
  try {
    await exigirAcessoVistagem();
    return NextResponse.json({ pastas: await listarPastasAbertas() });
  } catch (error) {
    return respostaDeErro(error, "Não foi possível carregar as pastas abertas.");
  }
}
