import { comAcessoBruto, lerJson } from "@/lib/processos/http";
import { gerarRelatorio } from "@/lib/processos/relatorios-server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** POST { modelo } — o Excel do relatório como está na tela (salvo ou não). */
export async function POST(request: Request) {
  return comAcessoBruto(async () => {
    const corpo = await lerJson(request);
    const { arquivo, nome } = await gerarRelatorio(corpo.modelo);
    return new Response(new Uint8Array(arquivo), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${nome}"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
