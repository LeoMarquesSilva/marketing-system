import { comAcesso } from "@/lib/processos/http";
import { emailCompletoDaConversa } from "@/lib/processos/negociacao-conversa-server";

export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ processoId: string }> };

/** GET ?id=<mensagem> — o e-mail da conversa como no Outlook (HTML, com as imagens da assinatura). */
export async function GET(request: Request, { params }: Contexto) {
  const { processoId } = await params;
  const mensagemId = new URL(request.url).searchParams.get("id") ?? "";
  return comAcesso(async () => ({ email: await emailCompletoDaConversa(processoId, mensagemId) }), { processo: processoId });
}
