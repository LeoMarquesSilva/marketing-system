import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { processScheduledEmailCampaigns, isEmailMarketingConfigured } from "@/lib/email-marketing-server";
import { settleScheduledBroadcasts } from "@/lib/email-marketing-broadcast";
import { processScheduledMailboxCampaigns } from "@/lib/email-marketing-mailbox";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Tempo para o envio pela caixa do remetente em cada rodada (o resto fica para o Resend e a resposta). */
const MAILBOX_BUDGET_MS = 230_000;

/**
 * Cron (a cada 5 minutos) — campanhas agendadas e em andamento:
 * - caixa do remetente (Microsoft 365): começa na hora marcada e continua em levas, sem precisar da tela aberta;
 * - lotes (legado) e broadcasts do Resend, quando o Resend está configurado.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const mailbox = await processScheduledMailboxCampaigns(MAILBOX_BUDGET_MS);
    if (!isEmailMarketingConfigured()) {
      return NextResponse.json({ success: true, mailbox, skipped: "RESEND_API_KEY não configurada.", finishedAt: new Date().toISOString() });
    }
    const result = await processScheduledEmailCampaigns();
    const broadcastsSettled = await settleScheduledBroadcasts();
    return NextResponse.json({ success: true, mailbox, ...result, broadcastsSettled, finishedAt: new Date().toISOString() });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao processar campanhas de e-mail.";
    console.error("[cron/email-campaigns]", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
