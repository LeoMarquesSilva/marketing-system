import { after } from "next/server";
import { acompanharRobo, criarPedido, enviarPendentesAoRobo, mandarAoRobo } from "@/lib/pastas/pedido-server";
import { comAtor, emSegundoPlano, lerJson } from "@/lib/pastas/server";
import { listarSolicitacoes, sincronizarComCentral } from "@/lib/pastas/solicitacoes-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Pedidos de cadastro: a controladoria vê todos os abertos e os encerrados dos últimos 30 dias; quem pede, só os seus.
 * Depois de responder, lê a Central do SharePoint (no máximo a cada 3 minutos) e o andamento no robô. `?robo=1` (o
 * "Atualizar" do Check): traz o andamento do robô antes de responder, para entrar o que ele acabou de gravar.
 */
export async function GET(request: Request) {
  return comAtor(async (ator) => {
    if (ator.trata && new URL(request.url).searchParams.get("robo") === "1") {
      await acompanharRobo().catch((erro: unknown) => console.error("[pastas] andamento no robô:", erro instanceof Error ? erro.message : erro));
      after(emSegundoPlano(() => sincronizarComCentral()));
      after(emSegundoPlano(() => enviarPendentesAoRobo()));
      return listarSolicitacoes(ator);
    }
    after(emSegundoPlano(() => sincronizarComCentral()));
    after(emSegundoPlano(() => acompanharRobo()));
    after(emSegundoPlano(() => enviarPendentesAoRobo()));
    return listarSolicitacoes(ator);
  });
}

/**
 * Pedido novo: { dados: { processo, escritorio, cliente, tipoAcao, demandaRisco, dataReferencia, observacao },
 * agendamentos: [...] } (as tarefas do editor da Vistagem). Depois de responder, manda ao robô se a chave estiver ligada.
 */
export async function POST(request: Request) {
  return comAtor(async (ator) => {
    const criado = await criarPedido(await lerJson(request), ator);
    after(emSegundoPlano(() => mandarAoRobo(criado.id, { autor: ator.nome, automatico: true })));
    return criado;
  });
}
