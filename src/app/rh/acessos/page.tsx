import { EquipeAcessoNegado } from "@/components/rh/equipe/equipe-access-denied";
import { AcessosClient } from "@/components/rh/desligamentos/acessos-client";
import { getAccessOverview } from "@/lib/rh/desligamentos/server";
import type { AccessOverview } from "@/lib/rh/desligamentos/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { blocked: string } | { blocked: null; data: AccessOverview };

async function loadPageData(): Promise<PageData> {
  try {
    return { blocked: null, data: await getAccessOverview() };
  } catch (error) {
    if (error instanceof RhHttpError && error.status === 403) return { blocked: "A lista de acessos é de Pessoas e Cultura." };
    throw error;
  }
}

export default async function AcessosPage() {
  const result = await loadPageData();
  if (result.blocked !== null) return <EquipeAcessoNegado message={result.blocked} />;
  return <AcessosClient data={result.data} />;
}
