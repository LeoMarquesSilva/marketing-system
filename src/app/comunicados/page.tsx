import { CommsAcessoNegado } from "@/components/comunicados/comms-access-denied";
import { ComunicadosClient } from "@/components/comunicados/comunicados-client";
import { getFeed } from "@/lib/comunicados/server";
import type { FeedResponse } from "@/lib/comunicados/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { forbidden: true } | { forbidden: false; data: FeedResponse };

async function loadPageData(): Promise<PageData> {
  try {
    return { forbidden: false, data: await getFeed() };
  } catch (error) {
    if (error instanceof RhHttpError && error.status === 403) return { forbidden: true };
    throw error;
  }
}

export default async function ComunicadosPage() {
  const result = await loadPageData();
  if (result.forbidden) return <CommsAcessoNegado />;
  return <ComunicadosClient initial={result.data} />;
}
