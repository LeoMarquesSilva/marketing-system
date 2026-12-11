import { after, NextResponse } from "next/server";
import { respostaDeErro } from "@/lib/processos/http";
import { lerEntradasDoProcesso } from "@/lib/processos/entrada-leitura-server";
import { lerDocumento } from "@/lib/processos/leitura-server";
import { atualizarPedidoDoRobo, exigirRobo } from "@/lib/processos/robo-server";
import { aceitarPendentesDosGrupos } from "@/lib/processos/sugestoes-server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * O robô informa o andamento do pedido: espera por pessoa, erro, repasse ao robô do tribunal, pedido de upload e conclusão.
 * Ao concluir, a leitura do PDF pela IA começa depois da resposta (o robô não espera por ela).
 */
export async function POST(request: Request, { params }: { params: Promise<{ pedidoId: string }> }) {
  try {
    exigirRobo(request);
    const { pedidoId } = await params;
    const resposta = await atualizarPedidoDoRobo(pedidoId, await request.json().catch(() => null));
    if ("documentos" in resposta) {
      // Processo grande chega em partes: lê uma depois da outra.
      const ids = resposta.documentos.map((documento) => documento.id);
      after(async () => {
        for (const documentoId of ids) {
          try {
            await lerDocumento(documentoId, { automatica: true });
          } catch (erro) {
            console.error("[robos/autos] leitura depois do download:", erro instanceof Error ? erro.message : erro);
          }
        }
        // Processo de entrada de cliente: a leitura da entrada (prazos em curso, renúncia, defesas) vem em seguida.
        try {
          await lerEntradasDoProcesso(resposta.pedido.processoId);
        } catch (erro) {
          console.error("[robos/autos] leitura da entrada:", erro instanceof Error ? erro.message : erro);
        }
        // O que ficou pendente de leituras anteriores nos grupos com aceite automático (sem passar do tempo da rota).
        await aceitarPendentesDosGrupos(20_000).catch((erro) => console.error("[robos/autos] aceite automático:", erro instanceof Error ? erro.message : erro));
      });
    }
    return NextResponse.json(resposta);
  } catch (erro) {
    return respostaDeErro(erro);
  }
}
