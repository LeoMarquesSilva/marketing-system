import { CommitteeClient } from "@/components/rh/avaliacao/committee-client";
import { getCommittee } from "@/lib/rh/avaliacao/server";
import type { CommitteeDetail } from "@/lib/rh/avaliacao/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { forbidden: string } | { forbidden: null; detail: CommitteeDetail };

async function loadPageData(id: string): Promise<PageData> {
  try {
    return { forbidden: null, detail: await getCommittee(id) };
  } catch (error) {
    if (error instanceof RhHttpError && (error.status === 403 || error.status === 404)) return { forbidden: error.message };
    throw error;
  }
}

export default async function ComitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await loadPageData(id);
  if (page.forbidden !== null) {
    return <div className="rounded-2xl border border-[#e1ebee] bg-white px-6 py-10 text-center text-sm text-muted-foreground">{page.forbidden}</div>;
  }
  return <CommitteeClient detail={page.detail} />;
}
