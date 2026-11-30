import { CelebAcessoNegado } from "@/components/celebracoes/celeb-access-denied";
import { GestaoCelebracoesClient } from "@/components/celebracoes/gestao-celebracoes-client";
import { getManage } from "@/lib/celebracoes/server";
import type { ManageData } from "@/lib/celebracoes/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { forbidden: true } | { forbidden: false; data: ManageData };

async function loadPageData(): Promise<PageData> {
  try {
    return { forbidden: false, data: await getManage() };
  } catch (error) {
    if (error instanceof RhHttpError && error.status === 403) return { forbidden: true };
    throw error;
  }
}

export default async function GestaoCelebracoesPage() {
  const result = await loadPageData();
  if (result.forbidden) return <CelebAcessoNegado gestao />;
  return <GestaoCelebracoesClient initial={result.data} />;
}
