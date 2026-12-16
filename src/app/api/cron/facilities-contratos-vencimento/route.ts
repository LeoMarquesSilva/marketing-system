import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { sendContractExpiryEmails } from "@/lib/facilities/contract-expiry-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Cron diário — e-mail para o Felipe e o Financeiro quando faltam 60 dias para o prazo de aviso de
 * um contrato vigente de Facilities (ou para o fim dele, sem aviso prévio). ?simular=1 só lista quem receberia, sem enviar.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  try {
    const dryRun = new URL(request.url).searchParams.get("simular") === "1";
    const result = await sendContractExpiryEmails({ dryRun });
    return NextResponse.json({ success: true, dryRun, ...result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao enviar os avisos de vencimento.";
    console.error("[cron/facilities-contratos-vencimento]", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
