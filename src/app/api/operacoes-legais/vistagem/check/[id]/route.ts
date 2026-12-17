import { after, NextResponse } from "next/server";
import { avisarDevolucao } from "@/lib/vistagem/devolucao-aviso-server";
import { exigirAcessoVistagem, respostaDeErro } from "@/lib/vistagem/http";
import { apontarErroAgendamento, checarPublicacao, devolverPeloCheck } from "@/lib/vistagem/juridico-server";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor : "";
}

/**
 * acao=ok (check com nota opcional), acao=erro (tipo, subtipo e descrição da inconsistência; com checar=true, registra
 * e já dá o check, para o erro que já foi corrigido no VIOS: pedido de 02/12/2026) ou acao=devolver (a publicação em
 * revisão volta para a Vistagem e o robô cancela no VIOS o que tinha agendado).
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const authUserId = await exigirAcessoVistagem();
    const { id } = await context.params;
    const corpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (corpo?.acao === "ok") await checarPublicacao(id, texto(corpo.nota) || null, authUserId);
    else if (corpo?.acao === "erro") {
      await apontarErroAgendamento(id, { tipo: texto(corpo.tipo), subtipo: texto(corpo.subtipo), descricao: texto(corpo.descricao) }, authUserId);
      if (corpo.checar === true) await checarPublicacao(id, null, authUserId);
    } else if (corpo?.acao === "devolver") {
      const devolvida = await devolverPeloCheck(id, authUserId);
      // Depois da resposta: quem devolve não espera a notificação de quem vistou.
      after(() => avisarDevolucao(id));
      return NextResponse.json({ ok: true, ...devolvida });
    } else return NextResponse.json({ error: "Informe acao: ok, erro ou devolver." }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return respostaDeErro(error, "Não foi possível registrar o check.");
  }
}
