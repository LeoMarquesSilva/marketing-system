import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { rodarRotina } from "@/lib/gestao-prazos/prazos-server";
import { conferirOrientacoes } from "@/lib/gestao-prazos/redistribuicoes-server";
import { registrarFalhaDaRotina } from "@/lib/vigia/rotina-com-falha";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Gestão de Prazos: monta FATAIS, D-1, tarefas de 24 horas e revisões às 6h15 e confere de novo às 12h20 (Brasília), depois
 * das leituras do VIOS no SAMA (2h e 12h). Quem está com a tela aberta recebe a mudança pelo tempo real.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  try {
    const rotina = await rodarRotina();
    const orientacoes = rotina.diaUtil ? await conferirOrientacoes(rotina.dia) : null;
    return NextResponse.json({ success: true, ...rotina, orientacoes });
  } catch (error) {
    console.error("[cron/gestao-prazos]", error instanceof Error ? error.message : error);
    await registrarFalhaDaRotina("Gestão de Prazos, lista do dia", error);
    return NextResponse.json({ error: "Não foi possível montar a lista do dia." }, { status: 500 });
  }
}
