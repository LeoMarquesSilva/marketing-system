import { comAcesso } from "@/lib/processos/http";
import { importarIndicesTrabalhistas, situacaoDosIndicesTrabalhistas } from "@/lib/processos/indices-trabalhistas-server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Situação dos índices trabalhistas no banco: quantos meses, até onde a conta vai e quando foram importados. */
export async function GET() {
  return comAcesso(async () => ({ indices: await situacaoDosIndicesTrabalhistas() }));
}

/** Baixa de novo as séries do Banco Central (IPCA-E, IPCA, SELIC, TR e a taxa legal) e grava os índices. */
export async function POST() {
  return comAcesso(async () => ({ resultado: await importarIndicesTrabalhistas(), indices: await situacaoDosIndicesTrabalhistas() }));
}
