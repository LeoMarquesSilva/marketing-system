import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { rodarRotina } from "@/lib/gestao-prazos/prazos-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Gestão de Prazos: monta FATAIS e D-1 às 6h15 e confere de novo às 12h20 (Brasília), depois das leituras do VIOS no SAMA
 * (2h e 12h). Quem está com a tela aberta recebe a mudança pelo tempo real.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  try {
    return NextResponse.json({ success: true, ...(await rodarRotina()) });
  } catch (error) {
    console.error("[cron/gestao-prazos]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Não foi possível montar a lista do dia." }, { status: 500 });
  }
}
