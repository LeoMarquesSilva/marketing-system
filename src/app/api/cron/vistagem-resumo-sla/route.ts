import { NextResponse } from "next/server";
import { autorizadoPeloN8n } from "@/lib/vistagem/envios-auth";
import { resumoSlaDoJuridico } from "@/lib/vistagem/resumo-sla-server";
import { registrarFalhaDaRotina } from "@/lib/vigia/rotina-com-falha";

export const dynamic = "force-dynamic";

/** Só o n8n chama: o fluxo "SLA PUBLICAÇÕES - ORQUESTRA" lê este texto e posta no grupo do Teams. Não envia nada. */
export async function GET(request: Request) {
  if (!autorizadoPeloN8n(request)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  try {
    return NextResponse.json(await resumoSlaDoJuridico());
  } catch (error) {
    console.error("[cron/vistagem-resumo-sla]", error instanceof Error ? error.message : error);
    await registrarFalhaDaRotina("Resumo do SLA da vistagem no Teams", error);
    return NextResponse.json({ error: "Não foi possível montar o resumo do SLA." }, { status: 500 });
  }
}
