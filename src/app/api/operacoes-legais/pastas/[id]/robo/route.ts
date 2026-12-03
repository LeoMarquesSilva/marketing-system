import { mandarAoRobo } from "@/lib/pastas/pedido-server";
import { comAtor, exigirQueTrata } from "@/lib/pastas/server";
import { detalheDaSolicitacao } from "@/lib/pastas/solicitacoes-server";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

type Contexto = { params: Promise<{ id: string }> };

/** "Mandar ao robô" (o cadastro): na hora, mesmo com o envio automático desligado. Devolve o pedido atualizado. */
export async function POST(_request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor(async (ator) => {
    exigirQueTrata(ator);
    await mandarAoRobo(id, { autor: ator.nome, automatico: false });
    return detalheDaSolicitacao(id, ator);
  });
}
