import { carregarPainelDaFenix, responderNaFenix } from "@/lib/processos/fenix-server";
import { comAcesso, comAcessoBruto, lerJson } from "@/lib/processos/http";

export const dynamic = "force-dynamic";
/** A resposta pode buscar e ler várias vezes nos autos antes de terminar. */
export const maxDuration = 300;

type Contexto = { params: Promise<{ id: string }> };

/** Painel da Fenix IA: conversas de quem está logado (admin vê todas), autos disponíveis e sugestões de pergunta. */
export async function GET(_request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAcesso(async (ator) => ({ fenix: await carregarPainelDaFenix(id, ator) }), { processo: id });
}

/** POST { pergunta, conversaId? } — resposta em streaming (mensagens de UI do AI SDK); sem conversaId, começa outra. */
export async function POST(request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAcessoBruto(async (ator) => responderNaFenix(id, await lerJson(request), ator), { processo: id });
}
