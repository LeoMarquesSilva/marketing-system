import { montarPlanilhaDaEntrada } from "@/lib/processos/entrada-excel";
import { detalharEntrada } from "@/lib/processos/entrada-server";
import { comAcessoBruto } from "@/lib/processos/http";
import { carregarParaPlanilha } from "@/lib/processos/processos-server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** GET — o Excel da entrada: resumo, uma aba por área, prazos em curso e pendências. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return comAcessoBruto(async () => {
    const { id } = await params;
    const entrada = await detalharEntrada(id);
    const ids = [...new Set(entrada.itens.map((item) => item.processoId).filter((valor): valor is string => Boolean(valor)))];
    const processos = new Map((ids.length ? await carregarParaPlanilha(ids) : []).map((processo) => [processo.id, processo]));
    const planilha = montarPlanilhaDaEntrada(
      entrada.nome,
      entrada.itens.map((item) => ({ item, processo: item.processoId ? processos.get(item.processoId) ?? null : null, prazos: item.prazos }))
    );
    const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const arquivo = `entrada-${entrada.nome.normalize("NFD").replace(/[^\w-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 60) || "cliente"}-${dia}.xlsx`;
    return new Response(new Uint8Array(planilha), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${arquivo}"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
