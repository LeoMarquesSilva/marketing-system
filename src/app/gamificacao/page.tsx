import { EquipeAcessoNegado } from "@/components/rh/equipe/equipe-access-denied";
import { GamificacaoClient } from "@/components/rh/gamificacao/gamificacao-client";
import { getOverview } from "@/lib/rh/gamificacao/server";
import type { GamiOverview } from "@/lib/rh/gamificacao/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { blocked: string } | { blocked: null; data: GamiOverview };

async function loadPageData(): Promise<PageData> {
  try {
    return { blocked: null, data: await getOverview() };
  } catch (error) {
    if (error instanceof RhHttpError && error.status === 403) return { blocked: error.message };
    throw error;
  }
}

export default async function GamificacaoPage() {
  const result = await loadPageData();
  if (result.blocked !== null) return <EquipeAcessoNegado message={result.blocked} />;
  return <GamificacaoClient data={result.data} />;
}
