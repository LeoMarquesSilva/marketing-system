/** Chamadas do Planner para o revisor de arte. */
import { supabase } from "@/utils/supabase/client";
import { ART_REVIEW_COLUMNS, openErrors, toArtReview, type ArtReview, type ArtReviewRow } from "./art-review";

/** Avisa o Planner (selo, aviso do menu) que uma revisão mudou. */
export const ART_REVIEW_EVENT = "planner:revisao-arte";

async function send(method: "POST" | "PATCH", body: Record<string, unknown>): Promise<ArtReview | null> {
  const res = await fetch("/api/planner/revisao", {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { review?: ArtReview | null; error?: string };
  if (!res.ok) throw new Error(data.error ?? "Não foi possível falar com o revisor.");
  window.dispatchEvent(new Event(ART_REVIEW_EVENT));
  return data.review ?? null;
}

export function reviewArtNow(requestId: string, force = false): Promise<ArtReview | null> {
  return send("POST", { action: "revisar", requestId, force });
}

export function requestAdjustment(requestId: string, issueIds: string[]): Promise<ArtReview | null> {
  return send("POST", { action: "ajuste", requestId, issueIds });
}

export function setIssueState(requestId: string, issueId: string, estado: "aberto" | "ignorado"): Promise<ArtReview | null> {
  return send("PATCH", { requestId, issueId, estado });
}

/** Ao ir para revisão, subir arte nova ou entrar no banco: revisa sem esperar (o servidor não repete a mesma arte). */
export function reviewArtInBackground(requestId: string): void {
  if (typeof window === "undefined") return;
  try {
    void fetch("/api/planner/revisao", {
      method: "POST",
      credentials: "include",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revisar", requestId }),
    })
      .then(() => window.dispatchEvent(new Event(ART_REVIEW_EVENT)))
      .catch(() => undefined);
  } catch {
    // Sem rede: o banco revisa depois.
  }
}

/** Revisões das tarefas (leitura direta, sem passar pela Vercel). */
export async function fetchArtReviews(requestIds: string[]): Promise<Record<string, ArtReview>> {
  const result: Record<string, ArtReview> = {};
  for (let start = 0; start < requestIds.length; start += 200) {
    const { data } = await supabase.from("content_art_reviews").select(ART_REVIEW_COLUMNS).in("request_id", requestIds.slice(start, start + 200));
    for (const row of (data ?? []) as ArtReviewRow[]) result[row.request_id] = toArtReview(row);
  }
  return result;
}

/** Quantas artes têm erro a resolver (aviso do menu Planner). */
export async function countArtsWithErrors(): Promise<number> {
  const { data } = await supabase.from("content_art_reviews").select(ART_REVIEW_COLUMNS).eq("status", "com_erros").limit(200);
  return ((data ?? []) as ArtReviewRow[]).map(toArtReview).filter((review) => openErrors(review).length > 0).length;
}
