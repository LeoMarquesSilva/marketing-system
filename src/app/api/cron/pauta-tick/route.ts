import { NextResponse } from "next/server";
import { avisarLembretes } from "@/lib/audiencias/avisos-server";
import { rodarRotina } from "@/lib/audiencias/rotina-server";
import { cobrarAvisosDoTeams, ROTINA as ROTINA_DO_TEAMS } from "@/lib/notifications/avisos-teams-server";
import { verificarRobos } from "@/lib/robos/saude-server";
import { registrarEtapasComFalha, registrarFalhaDaRotina } from "@/lib/vigia/rotina-com-falha";
import { vigiar } from "@/lib/vigia/vigia-server";
import { lembrarDevolucoes } from "@/lib/vistagem/devolucao-aviso-server";
import { autorizadoNosEnvios } from "@/lib/vistagem/envios-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Rotina da Pauta de Audiências: conferência com o VIOS (quando há leitura nova do PJe), DJEN, convites do Outlook,
 * respostas e avisos do horário (7h–9h pauta do dia, 17h–19h pauta do próximo dia útil, alertas das 7h às 19h).
 * Quem chama: a Vercel (plano Hobby) uma vez por dia, às 8h, e o pg_cron do SAMA (job "orquestra-pauta") nos horários
 * dos avisos, 7h e 17h dos dias úteis, com a mesma chave derivada da rota dos envios. `?ping` só confere a chave.
 * `?lembretes` só manda os lembretes de 30 minutos antes (job "orquestra-pauta-lembretes", de 5 em 5 minutos): uma
 * consulta curta, sem DJEN, VIOS nem Outlook. Desde 04/12/2026 essa mesma rodada confere se os robôs do Easypanel
 * estão no ar e avisa no WhatsApp de Operações Legais quem caiu ou voltou; `?robos` faz só essa conferência. Desde
 * 15/12/2026 ela também avisa os erros novos de qualquer robô e faz a rodada do vigia que faltar no dia. Desde
 * 17/12/2026 ela lembra quem vistou da vistagem devolvida que segue sem refazer 2 horas úteis depois e chama o n8n de
 * novo quando sobra aviso na fila do Teams.
 */
export async function GET(request: Request) {
  if (!autorizadoNosEnvios(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const parametros = new URL(request.url).searchParams;
  if (parametros.has("ping")) return NextResponse.json({ success: true, ping: true });
  try {
    if (parametros.has("robos")) return NextResponse.json({ success: true, robos: await verificarRobos() });
    if (parametros.has("lembretes")) {
      // Correm juntos e um não derruba o outro: falha na conferência dos robôs não segura os lembretes.
      const [lembretes, robos, vigia, devolucoes, teams] = await Promise.allSettled([
        avisarLembretes(),
        verificarRobos(),
        vigiar({ rodadasDoDia: true }),
        lembrarDevolucoes(),
        cobrarAvisosDoTeams(),
      ]);
      if (robos.status === "rejected") {
        console.error("[cron/pauta-tick] robôs:", robos.reason instanceof Error ? robos.reason.message : robos.reason);
        await registrarFalhaDaRotina("Conferência dos robôs no ar", robos.reason);
      }
      if (devolucoes.status === "rejected") {
        console.error("[cron/pauta-tick] vistagens devolvidas:", devolucoes.reason instanceof Error ? devolucoes.reason.message : devolucoes.reason);
        await registrarFalhaDaRotina("Lembrete das vistagens devolvidas", devolucoes.reason);
      }
      if (teams.status === "rejected") {
        console.error("[cron/pauta-tick] avisos do Teams:", teams.reason instanceof Error ? teams.reason.message : teams.reason);
        await registrarFalhaDaRotina(ROTINA_DO_TEAMS, teams.reason);
      }
      if (lembretes.status === "rejected") throw lembretes.reason;
      return NextResponse.json({
        success: true,
        lembretes: lembretes.value,
        robos: robos.status === "fulfilled" ? robos.value : null,
        vigia: vigia.status === "fulfilled" ? vigia.value : null,
        devolucoes: devolucoes.status === "fulfilled" ? devolucoes.value : null,
        teams: teams.status === "fulfilled" ? teams.value : null,
      });
    }
    const rotina = await rodarRotina();
    await registrarEtapasComFalha("Pauta de Audiências", rotina);
    return NextResponse.json({ success: true, ...rotina, finishedAt: new Date().toISOString() });
  } catch (error) {
    console.error("[cron/pauta-tick]", error instanceof Error ? error.message : error);
    await registrarFalhaDaRotina("Pauta de Audiências", error);
    return NextResponse.json({ error: "Não foi possível rodar a rotina da pauta." }, { status: 500 });
  }
}
