import { NextResponse } from "next/server";
import { exigirPerfilVistagem, respostaDeErro } from "@/lib/vistagem/http";
import { obterVistagem, salvarVistagem } from "@/lib/vistagem/juridico-server";
import { agendamentosDaTela } from "@/lib/vistagem/entrada-da-tela";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/** A vistagem da publicação; com `escritorio` (e `ci`), a prévia do "Agendar Direto" da controladoria. */
export async function GET(request: Request, context: RouteContext) {
  try {
    const { areas, veRisco } = await exigirPerfilVistagem();
    const { id } = await context.params;
    const busca = new URL(request.url).searchParams;
    const escritorio = busca.get("escritorio")?.trim();
    return NextResponse.json(await obterVistagem(id, areas, escritorio ? { escritorio, ci: busca.get("ci") } : null, veRisco));
  } catch (error) {
    return respostaDeErro(error, "Não foi possível carregar a publicação.");
  }
}

function texto(valor: unknown, limite = 2000): string | null {
  return typeof valor === "string" ? valor.slice(0, limite) : null;
}

/** Grava as tarefas vinculadas pelo jurídico e manda para a conferência. */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { authUserId, areas, veRisco } = await exigirPerfilVistagem();
    const { id } = await context.params;
    const corpo = (await request.json().catch(() => null)) as {
      agendamentos?: unknown;
      observacao?: unknown;
      publicacaoEsocial?: unknown;
      sugestaoUsada?: unknown;
      resolucao?: unknown;
    } | null;
    const resolucao = corpo?.resolucao && typeof corpo.resolucao === "object" ? (corpo.resolucao as Record<string, unknown>) : null;
    const agendamentos = agendamentosDaTela(corpo?.agendamentos);
    const resultado = await salvarVistagem(
      id,
      {
        agendamentos,
        observacao: texto(corpo?.observacao),
        publicacaoEsocial: texto(corpo?.publicacaoEsocial, 60),
        sugestaoUsada: corpo?.sugestaoUsada === true,
        resolucao: resolucao
          ? {
              escritorio: texto(resolucao.escritorio, 80) ?? undefined,
              grupo: texto(resolucao.grupo, 200) ?? undefined,
              ci: texto(resolucao.ci, 20) ?? undefined,
              demandaRisco: typeof resolucao.demandaRisco === "boolean" ? resolucao.demandaRisco : undefined,
            }
          : null,
      },
      authUserId,
      areas,
      veRisco
    );
    return NextResponse.json({ ok: true, central: resultado.central, direto: resultado.direto === true });
  } catch (error) {
    return respostaDeErro(error, "Não foi possível salvar a vistagem.");
  }
}
