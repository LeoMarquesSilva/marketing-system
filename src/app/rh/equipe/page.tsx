import { EquipeAcessoNegado } from "@/components/rh/equipe/equipe-access-denied";
import { GestaoEquipeClient } from "@/components/rh/equipe/gestao-equipe-client";
import { getHrOverview } from "@/lib/rh/equipe/server";
import type { TeamHrOverview } from "@/lib/rh/equipe/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { blocked: string } | { blocked: null; data: TeamHrOverview };

async function loadPageData(): Promise<PageData> {
  try {
    return { blocked: null, data: await getHrOverview() };
  } catch (error) {
    if (error instanceof RhHttpError && error.status === 403) return { blocked: "A gestão do Painel do gestor é de Pessoas e Cultura." };
    throw error;
  }
}

export default async function GestaoEquipePage() {
  const result = await loadPageData();
  if (result.blocked !== null) return <EquipeAcessoNegado message={result.blocked} />;
  return <GestaoEquipeClient data={result.data} />;
}
