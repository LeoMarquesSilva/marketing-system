import { EquipeAcessoNegado } from "@/components/rh/equipe/equipe-access-denied";
import { GestaoGamificacaoClient } from "@/components/rh/gamificacao/gestao-gamificacao-client";
import { getHrOverview } from "@/lib/rh/gamificacao/server";
import type { GamiHrOverview } from "@/lib/rh/gamificacao/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { blocked: string } | { blocked: null; data: GamiHrOverview };

async function loadPageData(cycleStart: string | undefined): Promise<PageData> {
  try {
    return { blocked: null, data: await getHrOverview(cycleStart ?? null) };
  } catch (error) {
    if (error instanceof RhHttpError && error.status === 403) return { blocked: "A gestão da gamificação é de Pessoas e Cultura." };
    throw error;
  }
}

export default async function GestaoGamificacaoPage({ searchParams }: { searchParams: Promise<{ ciclo?: string }> }) {
  const { ciclo } = await searchParams;
  const result = await loadPageData(ciclo);
  if (result.blocked !== null) return <EquipeAcessoNegado message={result.blocked} />;
  return <GestaoGamificacaoClient key={result.data.cycle.start} data={result.data} />;
}
