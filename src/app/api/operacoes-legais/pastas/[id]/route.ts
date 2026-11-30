import { after } from "next/server";
import { comAtor, emSegundoPlano, lerJson } from "@/lib/pastas/server";
import { agir, detalheDaSolicitacao, enviarParaCentral } from "@/lib/pastas/solicitacoes-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Contexto = { params: Promise<{ id: string }> };

/** O pedido inteiro (com a observação), o histórico e o que o usuário pode fazer com ele agora. */
export async function GET(_request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor((ator) => detalheDaSolicitacao(id, ator));
}

/**
 * Uma ação da esteira. Corpo: { acao, link?, inconsistencia?, motivo?, dados?, resposta? }. Depois de responder, grava
 * o andamento na Central do SharePoint (se a gravação estiver ligada).
 */
export async function PATCH(request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor(async (ator) => {
    const detalhe = await agir(id, await lerJson(request), ator);
    after(emSegundoPlano(() => enviarParaCentral([id])));
    return detalhe;
  });
}
