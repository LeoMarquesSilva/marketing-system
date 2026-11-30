import { comAtor, lerJson } from "@/lib/pastas/server";
import { agir, detalheDaSolicitacao } from "@/lib/pastas/solicitacoes-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Contexto = { params: Promise<{ id: string }> };

/** O pedido inteiro (com a observação), o histórico e o que o usuário pode fazer com ele agora. */
export async function GET(_request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor((ator) => detalheDaSolicitacao(id, ator));
}

/**
 * Uma ação da esteira. Corpo: { acao, link?, inconsistencia?, motivo?, dados?, resposta? }.
 */
export async function PATCH(request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor(async (ator) => agir(id, await lerJson(request), ator));
}
