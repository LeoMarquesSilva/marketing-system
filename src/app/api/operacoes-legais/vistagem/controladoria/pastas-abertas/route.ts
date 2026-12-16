import { NextResponse } from "next/server";
import { listarAberturasDaEntrada } from "@/lib/processos/entrada-robo-server";
import { exigirAcessoVistagem, respostaDeErro } from "@/lib/vistagem/http";
import { listarPastasAbertas } from "@/lib/vistagem/pastas-abertas-server";

export const dynamic = "force-dynamic";

/**
 * Conferência › Abertura de pasta: as pastas que o robô abriu a partir das publicações sem pasta e as que a Entrada de
 * clientes (módulo Processos) mandou a ele. Sem resposta da Entrada, a lista sai só com as da publicação.
 */
export async function GET() {
  try {
    await exigirAcessoVistagem();
    const [pastas, entradas] = await Promise.all([
      listarPastasAbertas(),
      listarAberturasDaEntrada().catch((error: unknown) => {
        console.error("[vistagem] aberturas da Entrada de clientes", error instanceof Error ? error.message : String(error));
        return null;
      }),
    ]);
    return NextResponse.json({ pastas, entradas: entradas ?? [], entradasIndisponiveis: entradas === null });
  } catch (error) {
    return respostaDeErro(error, "Não foi possível carregar as pastas abertas.");
  }
}
