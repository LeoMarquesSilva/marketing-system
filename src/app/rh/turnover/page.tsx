import { EquipeAcessoNegado } from "@/components/rh/equipe/equipe-access-denied";
import { TurnoverClient } from "@/components/rh/desligamentos/turnover-client";
import { getTurnoverOverview } from "@/lib/rh/desligamentos/server";
import type { TurnoverOverview } from "@/lib/rh/desligamentos/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { blocked: string } | { blocked: null; data: TurnoverOverview };

async function loadPageData(periodo: string | undefined): Promise<PageData> {
  try {
    return { blocked: null, data: await getTurnoverOverview(periodo ?? null) };
  } catch (error) {
    if (error instanceof RhHttpError && error.status === 403) return { blocked: "Turnover e desligamentos são de Pessoas e Cultura." };
    throw error;
  }
}

export default async function TurnoverPage({ searchParams }: { searchParams: Promise<{ periodo?: string; registrar?: string }> }) {
  const { periodo, registrar } = await searchParams;
  const result = await loadPageData(periodo);
  if (result.blocked !== null) return <EquipeAcessoNegado message={result.blocked} />;
  return <TurnoverClient data={result.data} initialRegister={registrar ?? null} />;
}
