import { after } from "next/server";
import { alterarPedido, mandarAoRobo } from "@/lib/pastas/pedido-server";
import { comAtor, emSegundoPlano, lerJson } from "@/lib/pastas/server";
import { agir, detalheDaSolicitacao } from "@/lib/pastas/solicitacoes-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Contexto = { params: Promise<{ id: string }> };

/** O pedido inteiro (com a observação e as tarefas), o histórico e o que o usuário pode fazer com ele agora. */
export async function GET(_request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor((ator) => detalheDaSolicitacao(id, ator));
}

/**
 * Uma ação da esteira. Corpo: { acao, link?, inconsistencia?, motivo?, dados?, resposta? }. Editar ou corrigir um pedido
 * novo leva também `agendamentos` (as tarefas do editor); a correção volta para o robô. Check: { acao: "conferir", nota? },
 * { acao: "apontar", tipo, descricao }, { acao: "voltar", motivo }.
 */
export async function PATCH(request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor(async (ator) => {
    const corpo = await lerJson(request);
    if ((corpo.acao === "editar" || corpo.acao === "corrigir") && Array.isArray(corpo.agendamentos)) {
      await alterarPedido(id, corpo, corpo.acao, ator);
      // A correção (e a edição do que o robô ainda não tentou) vai ao robô; o envio automático só manda o que nunca foi.
      after(emSegundoPlano(() => mandarAoRobo(id, { autor: ator.nome, automatico: true })));
      return detalheDaSolicitacao(id, ator);
    }
    return agir(id, corpo, ator);
  });
}
