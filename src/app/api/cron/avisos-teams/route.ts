import { NextResponse } from "next/server";
import { lerResultados } from "@/lib/notifications/avisos-teams";
import { registrarEnviosDoTeams, retirarAvisosDoTeams, ROTINA } from "@/lib/notifications/avisos-teams-server";
import { registrarFalhaDaRotina } from "@/lib/vigia/rotina-com-falha";
import { autorizadoPeloN8n } from "@/lib/vistagem/envios-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Só o n8n chama (fluxo "AVISOS NO TEAMS - ORQUESTRA"): `{ acao: "retirar" }` devolve o que mandar no chat privado e
 * `{ acao: "resultado", envios: [{ id, ok, erro }] }` registra o que saiu. Sem ação conhecida, não faz nada.
 */
export async function POST(request: Request) {
  if (!autorizadoPeloN8n(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const corpo = (await request.json().catch(() => null)) as { acao?: unknown; envios?: unknown } | null;
  try {
    if (corpo?.acao === "retirar") return NextResponse.json({ avisos: await retirarAvisosDoTeams() });
    if (corpo?.acao === "resultado") return NextResponse.json(await registrarEnviosDoTeams(lerResultados(corpo.envios)));
    return NextResponse.json({ error: "Ação desconhecida." }, { status: 400 });
  } catch (error) {
    console.error("[cron/avisos-teams]", error instanceof Error ? error.message : error);
    await registrarFalhaDaRotina(ROTINA, error);
    return NextResponse.json({ error: "Não foi possível ler a fila do Teams." }, { status: 500 });
  }
}
