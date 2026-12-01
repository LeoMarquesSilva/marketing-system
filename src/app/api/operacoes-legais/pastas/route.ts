import { after } from "next/server";
import { acompanharRobo, criarPedido, enviarPendentesAoRobo, mandarAoRobo } from "@/lib/pastas/pedido-server";
import { comAtor, emSegundoPlano, lerJson } from "@/lib/pastas/server";
import { listarSolicitacoes, sincronizarComCentral } from "@/lib/pastas/solicitacoes-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Pedidos de abertura de pasta: o cadastro vê todos os abertos e os encerrados dos últimos 30 dias; quem pede, só os
 * seus. Depois de responder, lê a Central do SharePoint (no máximo a cada 3 minutos) e o andamento no robô.
 */
export async function GET() {
  return comAtor(async (ator) => {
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
