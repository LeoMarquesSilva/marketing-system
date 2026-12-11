import { excluirConversa, mensagensDaConversa } from "@/lib/processos/fenix-server";
import { comAcesso } from "@/lib/processos/http";

export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string; conversa: string }> };

/** Mensagens de uma conversa com a Fenix (de quem está logado; admin lê as de todos). */
export async function GET(_request: Request, { params }: Contexto) {
  const { id, conversa } = await params;
  return comAcesso(async (ator) => ({ mensagens: await mensagensDaConversa(id, conversa, ator) }), { processo: id });
}

/** Exclui a conversa (só quem a começou). */
export async function DELETE(_request: Request, { params }: Contexto) {
  const { id, conversa } = await params;
  return comAcesso(async (ator) => {
    await excluirConversa(id, conversa, ator);
    return { ok: true };
  }, { processo: id });
}
