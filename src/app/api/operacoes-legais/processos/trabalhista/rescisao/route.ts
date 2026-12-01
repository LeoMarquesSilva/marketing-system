import { comAcesso, comAcessoBruto, lerJson } from "@/lib/processos/http";
import { regrasDaTriagem, salvarRegrasDaTriagem } from "@/lib/processos/rescisao-indireta-server";
import { carregarRelatorioDeRescisao, montarPlanilhaDoRelatorioDeRescisao } from "@/lib/processos/rescisao-relatorio-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** As regras da triagem de rescisão indireta (proc_configuracoes, completadas pelas padrão). */
export async function GET() {
  return comAcesso(async () => ({ regras: await regrasDaTriagem() }), "carteira");
}

/** PUT { regras } — grava as regras da triagem (o que faltar volta ao padrão). */
export async function PUT(request: Request) {
  return comAcesso(async (ator) => {
    const corpo = await lerJson(request);
    return { regras: await salvarRegrasDaTriagem(corpo.regras, ator) };
  }, "carteira");
}

/** POST { ids?: string[], grupo?: string } — o Relatório de rescisão indireta (.xlsx) da carteira filtrada. */
export async function POST(request: Request) {
  return comAcessoBruto(async () => {
    const corpo = await lerJson(request);
    const ids = Array.isArray(corpo.ids) ? corpo.ids.filter((id): id is string => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)).slice(0, 5000) : null;
    const grupo = typeof corpo.grupo === "string" ? corpo.grupo.slice(0, 200) : null;
    const planilha = montarPlanilhaDoRelatorioDeRescisao(await carregarRelatorioDeRescisao({ ids, grupo }));
    const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const sufixo = grupo ? `-${grupo.normalize("NFD").replace(/[^\w-]+/g, "-").replace(/-+/g, "-").toLowerCase()}` : "";
    return new Response(new Uint8Array(planilha), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="relatorio-rescisao-indireta${sufixo}-${dia}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  }, "carteira");
}
