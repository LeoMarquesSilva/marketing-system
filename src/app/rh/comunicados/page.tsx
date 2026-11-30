import { CommsAcessoNegado } from "@/components/comunicados/comms-access-denied";
import { GestaoComunicadosClient } from "@/components/comunicados/gestao-comunicados-client";
import { getManageOverview } from "@/lib/comunicados/server";
import type { ManageOverview } from "@/lib/comunicados/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { forbidden: true } | { forbidden: false; data: ManageOverview };

async function loadPageData(): Promise<PageData> {
  try {
    return { forbidden: false, data: await getManageOverview() };
  } catch (error) {
    if (error instanceof RhHttpError && error.status === 403) return { forbidden: true };
    throw error;
  }
}

export default async function GestaoComunicadosPage() {
  const result = await loadPageData();
  if (result.forbidden) return <CommsAcessoNegado gestao />;
  return <GestaoComunicadosClient initial={result.data} />;
}
