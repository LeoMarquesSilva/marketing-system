import { montarPlanilhaDaEntrada } from "@/lib/processos/entrada-excel";
import { detalharEntrada, sugestoesPendentesDosProcessos } from "@/lib/processos/entrada-server";
import { pedidosDeExecucao } from "@/lib/processos/rec-credito-server";
import { comAcessoBruto } from "@/lib/processos/http";
import { carregarParaPlanilha } from "@/lib/processos/processos-server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Os campos da aba Saneamento que podem vir de uma sugestão ainda não aprovada. */
const CAMPOS_DO_SANEAMENTO = [
  "cliente",
  "contrario_principal",
  "acao",
  "uf",
  "cidade",
  "orgao_julgador",
  "tipo_orgao_julgador",
  "objeto",
  "pedido_bloqueio",
  "pedido_bloqueio_detalhe",
  "bens_penhorados",
  "defesas_adotadas",
  "ultima_movimentacao",
  "ultima_movimentacao_data",
  "renuncia_comunicada",
  "renuncia_data",
];

/** GET — o Excel do saneamento da entrada: saneamento (o modelo), resumo, uma aba por área, prazos em curso e pendências. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return comAcessoBruto(async () => {
    const { id } = await params;
    const entrada = await detalharEntrada(id);
    const ids = [...new Set(entrada.itens.map((item) => item.processoId).filter((valor): valor is string => Boolean(valor)))];
    const [carregados, sugeridos, pedidos] = await Promise.all([
      ids.length ? carregarParaPlanilha(ids) : Promise.resolve([]),
      sugestoesPendentesDosProcessos(ids, CAMPOS_DO_SANEAMENTO),
      pedidosDeExecucao(ids),
    ]);
    const processos = new Map(carregados.map((processo) => [processo.id, processo]));
    const planilha = montarPlanilhaDaEntrada(
      entrada.nome,
      entrada.itens.map((item) => ({
        item,
        processo: item.processoId ? processos.get(item.processoId) ?? null : null,
        prazos: item.prazos,
        sugeridos: item.processoId ? sugeridos.get(item.processoId) : undefined,
        pedidos: item.processoId ? pedidos.get(item.processoId) : undefined,
        clienteDaEntrada: entrada.cliente,
      }))
    );
    const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const arquivo = `saneamento-${entrada.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 60) || "cliente"}-${dia}.xlsx`;
    return new Response(new Uint8Array(planilha), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${arquivo}"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
