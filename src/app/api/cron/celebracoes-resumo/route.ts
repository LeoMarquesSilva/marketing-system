import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { sendWeeklyDigest } from "@/lib/celebracoes/digest";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Cron de segunda, 8h: resumo semanal das celebrações para cada gestor direto. */
export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  try {
    return NextResponse.json({ success: true, ...(await sendWeeklyDigest()), finishedAt: new Date().toISOString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro no resumo das celebrações.";
    console.error("[cron/celebracoes-resumo]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
