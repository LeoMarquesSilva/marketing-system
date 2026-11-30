import { FeriasAcessoNegado } from "@/components/ferias/acesso-negado";
import { GestaoAvaliacaoClient } from "@/components/rh/avaliacao/gestao-avaliacao-client";
import { getHrOverview } from "@/lib/rh/avaliacao/server";
import type { HrReviewOverview } from "@/lib/rh/avaliacao/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { forbidden: true } | { forbidden: false; data: HrReviewOverview };

async function loadPageData(cycleId: string | null): Promise<PageData> {
  try {
    return { forbidden: false, data: await getHrOverview(cycleId) };
  } catch (error) {
    if (error instanceof RhHttpError && error.status === 403) return { forbidden: true };
    throw error;
  }
}

export default async function GestaoAvaliacaoPage({ searchParams }: { searchParams: Promise<{ ciclo?: string }> }) {
  const { ciclo } = await searchParams;
  const result = await loadPageData(ciclo ?? null);
  if (result.forbidden) return <FeriasAcessoNegado />;
  return <GestaoAvaliacaoClient initial={result.data} />;
}
