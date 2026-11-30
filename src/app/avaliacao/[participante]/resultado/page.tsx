import { ReviewResultClient } from "@/components/rh/avaliacao/review-result-client";
import { getResult } from "@/lib/rh/avaliacao/server";
import type { ReviewResult } from "@/lib/rh/avaliacao/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { forbidden: string } | { forbidden: null; result: ReviewResult };

async function loadPageData(id: string): Promise<PageData> {
  try {
    return { forbidden: null, result: await getResult(id) };
  } catch (error) {
    if (error instanceof RhHttpError && (error.status === 403 || error.status === 404)) return { forbidden: error.message };
    throw error;
  }
}

export default async function AvaliacaoResultadoPage({ params }: { params: Promise<{ participante: string }> }) {
  const { participante } = await params;
  const page = await loadPageData(participante);
  if (page.forbidden !== null) {
    return <div className="rounded-2xl border border-[#e1ebee] bg-white px-6 py-10 text-center text-sm text-muted-foreground">{page.forbidden}</div>;
  }
  return <ReviewResultClient result={page.result} />;
}
