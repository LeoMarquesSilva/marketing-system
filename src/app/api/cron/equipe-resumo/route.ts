import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { sendWeeklyTeamDigest } from "@/lib/rh/equipe/digest";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Cron de segunda, 8h10: resumo semanal da equipe para cada gestor (sino e e-mail). */
export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  try {
    return NextResponse.json({ success: true, ...(await sendWeeklyTeamDigest()), finishedAt: new Date().toISOString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro no resumo da equipe.";
    console.error("[cron/equipe-resumo]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
