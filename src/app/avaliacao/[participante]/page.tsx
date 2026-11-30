import { ReviewFormClient } from "@/components/rh/avaliacao/review-form-client";
import { getForm } from "@/lib/rh/avaliacao/server";
import type { ReviewForm } from "@/lib/rh/avaliacao/types";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type PageData = { forbidden: string } | { forbidden: null; form: ReviewForm };

async function loadPageData(id: string, tipo: "auto" | "gestor"): Promise<PageData> {
  try {
    return { forbidden: null, form: await getForm(id, tipo) };
  } catch (error) {
    if (error instanceof RhHttpError && (error.status === 403 || error.status === 404)) return { forbidden: error.message };
    throw error;
  }
}

export default async function AvaliacaoFormPage({ params, searchParams }: { params: Promise<{ participante: string }>; searchParams: Promise<{ tipo?: string }> }) {
  const { participante } = await params;
  const { tipo } = await searchParams;
  const page = await loadPageData(participante, tipo === "gestor" ? "gestor" : "auto");
  if (page.forbidden !== null) {
    return <div className="rounded-2xl border border-[#e1ebee] bg-white px-6 py-10 text-center text-sm text-muted-foreground">{page.forbidden}</div>;
  }
  return <ReviewFormClient key={`${page.form.participant.id}-${page.form.type}`} form={page.form} />;
}
