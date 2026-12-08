import { montarPlanilhaDeProcessos } from "@/lib/processos/export-excel";
import { comAcessoBruto } from "@/lib/processos/http";
import { carregarParaPlanilha } from "@/lib/processos/processos-server";
import { ehTrabalhista } from "@/lib/processos/trabalhista";
import { itensTrabalhistasPorProcesso } from "@/lib/processos/trabalhista-server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** POST { ids?: string[] } — planilha dos processos filtrados na tela (sem ids, todos). */
export async function POST(request: Request) {
  return comAcessoBruto(async () => {
    const corpo = (await request.json().catch(() => ({}))) as { ids?: unknown };
    const ids = Array.isArray(corpo.ids) ? corpo.ids.filter((id): id is string => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)).slice(0, 5000) : null;
    const processos = await carregarParaPlanilha(ids);
    // Pedidos e afastamentos dos trabalhistas: a aba da área e a aba "Pedidos trabalhistas" trazem cada um.
    const itens = await itensTrabalhistasPorProcesso(processos.filter((processo) => ehTrabalhista(processo.valores.area)).map((processo) => processo.id));
    const planilha = montarPlanilhaDeProcessos(processos.map((processo) => ({ ...processo, itens: itens.get(processo.id) })));
    const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    return new Response(new Uint8Array(planilha), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="processos-${dia}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
