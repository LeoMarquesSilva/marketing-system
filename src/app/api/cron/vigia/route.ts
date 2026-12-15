import { NextResponse } from "next/server";
import { rodarConferencia } from "@/lib/vigia/conferencia-server";
import { rodarParados } from "@/lib/vigia/parados-server";
import { vigiar } from "@/lib/vigia/vigia-server";
import { autorizadoNosEnvios } from "@/lib/vistagem/envios-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Vigia dos robôs (pedido de 15/12/2026), tudo no grupo OPERAÇÕES LEGAIS - GERAL:
 * - sem parâmetro (Vercel, todo dia às 8h): confere no VIOS o que foi agendado nos últimos 45 dias, abre chamado no
 *   Responsum com as inconsistências novas e avisa; aproveita e avisa os erros de robô que faltarem;
 * - `?rotina=parados` (dias úteis, depois das 12h): tudo que está parado há mais de 1 dia;
 * - `?rotina=erros`: só os erros novos. No dia a dia eles saem pela rodada de 5 minutos (`/api/cron/pauta-tick`) e
 *   pela dos envios (`/api/cron/vistagem-envios`), que também refazem a rodada do dia que faltar.
 * `&simular` mostra o resultado sem gravar, sem abrir chamado e sem mandar mensagem; `&refazer` roda de novo no mesmo
 * dia; `?ping` só confere a chave.
 */
export async function GET(request: Request) {
  if (!autorizadoNosEnvios(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const parametros = new URL(request.url).searchParams;
  if (parametros.has("ping")) return NextResponse.json({ success: true, ping: true });
  const opcoes = { simular: parametros.has("simular"), refazer: parametros.has("refazer") };
  const rotina = parametros.get("rotina") ?? "conferencia";
  try {
    if (rotina === "parados") return NextResponse.json({ success: true, parados: await rodarParados(opcoes) });
    if (rotina === "erros") return NextResponse.json({ success: true, ...(await vigiar()) });
    if (rotina !== "conferencia") return NextResponse.json({ error: "Rotina desconhecida." }, { status: 400 });
    const erros = opcoes.simular ? null : (await vigiar()).erros;
    return NextResponse.json({ success: true, conferencia: await rodarConferencia(opcoes), erros });
  } catch (error) {
    console.error("[cron/vigia]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Não foi possível rodar o vigia dos robôs." }, { status: 500 });
  }
}
