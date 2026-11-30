import { MinhasAvaliacoesClient } from "@/components/rh/avaliacao/minhas-avaliacoes-client";
import { getMyOverview, reviewToday } from "@/lib/rh/avaliacao/server";
import type { MyReviewOverview } from "@/lib/rh/avaliacao/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { forbidden: string } | { forbidden: null; data: MyReviewOverview };

async function loadPageData(): Promise<PageData> {
  try {
    return { forbidden: null, data: await getMyOverview() };
  } catch (error) {
    if (error instanceof RhHttpError && error.status === 403) return { forbidden: error.message };
    throw error;
  }
}

export default async function MinhasAvaliacoesPage() {
  const page = await loadPageData();
  if (page.forbidden !== null) {
    return <div className="rounded-2xl border border-[#e1ebee] bg-white px-6 py-10 text-center text-sm text-muted-foreground">{page.forbidden}</div>;
  }
  return <MinhasAvaliacoesClient data={page.data} today={reviewToday()} />;
}
