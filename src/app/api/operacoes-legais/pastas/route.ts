import { after } from "next/server";
import { comAtor, emSegundoPlano, lerJson } from "@/lib/pastas/server";
import { criarSolicitacao, enviarParaCentral, listarSolicitacoes, sincronizarComCentral } from "@/lib/pastas/solicitacoes-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Pedidos de abertura de pasta: o cadastro vê todos os abertos e os encerrados dos últimos 30 dias; quem pede, só os
 * seus. Depois de responder, lê a Central do SharePoint (no máximo a cada 3 minutos) para trazer o que entrou por lá.
 */
export async function GET() {
  return comAtor(async (ator) => {
    after(emSegundoPlano(() => sincronizarComCentral()));
    return listarSolicitacoes(ator);
  });
}

/** Pedido novo (o formulário do Power Apps). Depois de responder, grava na Central, se a gravação estiver ligada. */
export async function POST(request: Request) {
  return comAtor(async (ator) => {
    const criado = await criarSolicitacao(await lerJson(request), ator);
    after(emSegundoPlano(() => enviarParaCentral([criado.id])));
    return criado;
  });
}
