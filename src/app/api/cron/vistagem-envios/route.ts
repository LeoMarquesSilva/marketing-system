import { NextResponse } from "next/server";
import { registrarFalhaDaRotina } from "@/lib/vigia/rotina-com-falha";
import { vigiar } from "@/lib/vigia/vigia-server";
import { autorizadoNosEnvios } from "@/lib/vistagem/envios-auth";
import { acompanharTodasAsEntradas } from "@/lib/processos/entrada-server";
import { atualizarEnvios } from "@/lib/vistagem/juridico-server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Lê na fila do SAMA o andamento das tarefas enviadas ao robô e avisa no WhatsApp os erros novos de qualquer robô.
 * Quem chama é o pg_cron do SAMA (job "orquestra-envios", a cada 3 minutos e só quando a fila mexeu), porque a
 * Vercel Hobby só agenda uma vez por dia. `?ping` só confere a chave, sem ler nada. As pastas e os prazos que a Entrada
 * de clientes mandou ao robô andam na mesma rodada (16/12/2026); uma falha de um lado não segura o outro.
 */
export async function GET(request: Request) {
  if (!autorizadoNosEnvios(request)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  if (new URL(request.url).searchParams.has("ping")) return NextResponse.json({ success: true, ping: true });
  const entradaDeClientes = await acompanharTodasAsEntradas().catch(async (error: unknown) => {
    console.error("[cron/vistagem-envios] entrada de clientes", error instanceof Error ? error.message : String(error));
    await registrarFalhaDaRotina("Entrada de clientes, andamento do robô", error);
    return null;
  });
  try {
    // Os erros saem mesmo se a leitura dos envios falhar.
    const [envios, vigia] = await Promise.allSettled([atualizarEnvios(), vigiar()]);
    if (envios.status === "rejected") throw envios.reason;
    return NextResponse.json({ success: true, ...envios.value, entradaDeClientes, vigia: vigia.status === "fulfilled" ? vigia.value.erros : null, finishedAt: new Date().toISOString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[cron/vistagem-envios]", message);
    await registrarFalhaDaRotina("Vistagem, andamento do robô", error);
    return NextResponse.json({ error: "Não foi possível ler os envios do robô.", entradaDeClientes }, { status: 500 });
  }
}
