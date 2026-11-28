import { comAcesso, lerJson } from "@/lib/processos/http";
import { ProcessosError } from "@/lib/processos/errors";
import { assinaturaDoEnvio, caixaQueEnvia, configuracaoDosAcordos, salvarConfiguracaoDosAcordos } from "@/lib/processos/negociacao-server";

export const dynamic = "force-dynamic";

/** A caixa que envia os e-mails de acordo e a cópia padrão. */
export async function GET() {
  return comAcesso(async () => ({ configuracao: await configuracaoDosAcordos() }), "carteira");
}

/** PUT { remetente, cc } — remetente vazio: sai da caixa de quem está logado. */
export async function PUT(request: Request) {
  return comAcesso(async (ator) => ({ configuracao: await salvarConfiguracaoDosAcordos(await lerJson(request), ator) }), "carteira");
}

/** POST { acao: "buscar_assinatura", caixa? } — busca de novo a assinatura no Outlook da caixa (padrão: a que envia). */
export async function POST(request: Request) {
  return comAcesso(async (ator) => {
    const corpo = await lerJson(request);
    if (corpo.acao !== "buscar_assinatura") throw new ProcessosError("Ação inválida.", 400);
    const configuracao = await configuracaoDosAcordos();
    const caixa = typeof corpo.caixa === "string" && corpo.caixa.trim() ? corpo.caixa.trim().toLowerCase() : caixaQueEnvia(configuracao, ator);
    if (!caixa) throw new ProcessosError("Informe a caixa que envia.", 400);
    return { caixa, assinatura: await assinaturaDoEnvio(caixa, configuracao, { forcar: true }) };
  }, "carteira");
}
