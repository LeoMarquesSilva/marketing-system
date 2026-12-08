import { NextResponse } from "next/server";
import { TRIBUNAIS_CONHECIDOS } from "@/lib/vistagem/dias-dos-tribunais";
import { feriadosParaVer } from "@/lib/vistagem/feriados";
import { feriadosDoViosParaVer } from "@/lib/vistagem/feriados-vios-server";
import { exigirAdminVistagem, respostaDeErro } from "@/lib/vistagem/http";

export const dynamic = "force-dynamic";

/**
 * Vistagem › Configurações › Feriados (só admin): os feriados que só se consultam aqui. São os da planilha da
 * Controladoria no SIOE, os nacionais dos anos sem a planilha e os do VIOS. Os dias por tribunal, que se editam na
 * tela, vêm com as outras regras (GET /configuracoes). Se o SIOE ou o VIOS falhar, aquele bloco volta vazio com o
 * erro, e o resto aparece.
 */
export async function GET() {
  try {
    await exigirAdminVistagem();
    const [controladoria, vios] = await Promise.allSettled([feriadosParaVer(), feriadosDoViosParaVer()]);
    const motivo = (resultado: PromiseRejectedResult) => (resultado.reason instanceof Error ? resultado.reason.message : String(resultado.reason));
    return NextResponse.json(
      {
        tribunais: TRIBUNAIS_CONHECIDOS,
        controladoria: controladoria.status === "fulfilled" ? controladoria.value : null,
        controladoriaErro: controladoria.status === "rejected" ? motivo(controladoria) : null,
        vios: vios.status === "fulfilled" ? vios.value : null,
        viosErro: vios.status === "rejected" ? motivo(vios) : null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return respostaDeErro(error, "Não foi possível carregar os feriados.");
  }
}
