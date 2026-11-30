import { ProcessosError } from "@/lib/processos/errors";
import { comAcesso, lerJson } from "@/lib/processos/http";
import { carregarPainelDeNegociacao, incluirEmAcordos, retirarDeAcordos } from "@/lib/processos/negociacao-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Painel de acordos trabalhistas: os processos da esteira, os advogados do reclamante, o risco e a negociação. */
export async function GET() {
  return comAcesso(async (ator) => carregarPainelDeNegociacao(ator), "carteira");
}

/** POST { acao: "incluir" | "retirar", processoIds } — o processo entra ou sai da esteira de acordos. */
export async function POST(request: Request) {
  return comAcesso(async (ator) => {
    const corpo = await lerJson(request);
    if (corpo.acao === "incluir") return incluirEmAcordos(corpo, ator);
    if (corpo.acao === "retirar") return retirarDeAcordos(corpo, ator);
    throw new ProcessosError("Ação inválida.", 400);
  }, "carteira");
}
