import { CelebAcessoNegado } from "@/components/celebracoes/celeb-access-denied";
import { MuralClient } from "@/components/celebracoes/mural-client";
import { getMural } from "@/lib/celebracoes/server";
import type { MuralData } from "@/lib/celebracoes/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { forbidden: true } | { forbidden: false; data: MuralData };

async function loadPageData(): Promise<PageData> {
  try {
    return { forbidden: false, data: await getMural() };
  } catch (error) {
    if (error instanceof RhHttpError && error.status === 403) return { forbidden: true };
    throw error;
  }
}

export default async function CelebracoesPage() {
  const result = await loadPageData();
  if (result.forbidden) return <CelebAcessoNegado />;
  return <MuralClient initial={result.data} />;
}
