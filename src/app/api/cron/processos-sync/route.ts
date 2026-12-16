import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { descartarVencidos } from "@/lib/processos/autos-server";
import { atualizarIndicesSeVelhos } from "@/lib/processos/indices-server";
import { atualizarIndicesTrabalhistasSeVelhos } from "@/lib/processos/indices-trabalhistas-server";
import { sincronizarPessoasComVios } from "@/lib/processos/pessoas-sync-server";
import { aceitarPendentesDosGrupos } from "@/lib/processos/sugestoes-server";
import { sincronizarProcessos } from "@/lib/processos/sync-server";
import { registrarEtapasComFalha, registrarFalhaDaRotina } from "@/lib/vigia/rotina-com-falha";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Traz os processos do VIOS para o cadastro do ORQESTRAI: "Processos Lista" do SharePoint da Controladoria
 * (atualizado ~8h) + processos_completo do SIOE, e em seguida as pessoas (Cadastros > Pessoas, pelo SIOE).
 * Roda às 12h UTC (9h em Brasília), depois dos dois.
 * Na mesma passada, exclui os PDFs de autos com o prazo de guarda vencido, se o descarte estiver ligado
 * (PROCESSOS_AUTOS_DESCARTE=ligado; desligado por padrão, os autos ficam guardados).
 */
export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const autos = await descartarVencidos().catch(async (erro) => {
    console.error("[cron/processos-sync] descarte dos PDFs:", erro instanceof Error ? erro.message : erro);
    await registrarFalhaDaRotina("Controle Processual, descarte dos autos vencidos", erro);
    return null;
  });
  // Índices do TJSP para o cálculo da Rec. Crédito: reimporta uma vez por semana; falha vira só registro.
  const indices = await atualizarIndicesSeVelhos().catch(async (erro) => {
    console.error("[cron/processos-sync] índices do TJSP:", erro instanceof Error ? erro.message : erro);
    await registrarFalhaDaRotina("Controle Processual, índices do TJSP", erro);
    return null;
  });
  // Índices do Banco Central para a atualização trabalhista: mesma regra, uma vez por semana.
  const indicesTrabalhistas = await atualizarIndicesTrabalhistasSeVelhos().catch(async (erro) => {
    console.error("[cron/processos-sync] índices trabalhistas:", erro instanceof Error ? erro.message : erro);
    await registrarFalhaDaRotina("Controle Processual, índices do Banco Central", erro);
    return null;
  });
  try {
    const processos = await sincronizarProcessos({ origem: "sharepoint" });
    // As partes novas nascem só com o nome: a carga de pessoas liga ao VIOS e junta com quem já existe.
    const pessoas = await sincronizarPessoasComVios().catch((erro: unknown) => ({ erro: erro instanceof Error ? erro.message : String(erro) }));
    // Sugestões da IA que ficaram pendentes nos grupos com aceite automático (leitura que estourou o tempo).
    const aceite = await aceitarPendentesDosGrupos(40_000).catch((erro: unknown) => ({ erro: erro instanceof Error ? erro.message : String(erro) }));
    // A carga dos processos e a das pessoas guardam o próprio erro (proc_sync_execucoes).
    await registrarEtapasComFalha("Controle Processual", { aceite });
    return NextResponse.json({ processos, pessoas, autos, indices, indicesTrabalhistas, aceite });
  } catch (erro) {
    console.error("[cron/processos-sync]", erro instanceof Error ? erro.message : erro);
    return NextResponse.json({ error: "Falha ao sincronizar os processos." }, { status: 500 });
  }
}
