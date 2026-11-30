"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ArtReview } from "@/lib/content-bank/art-review";
import { ART_REVIEW_EVENT, fetchArtReviews } from "@/lib/content-bank/art-review-client";

interface ArtReviewsValue {
  reviews: Record<string, ArtReview>;
  reload: () => void;
}

const ArtReviewsContext = createContext<ArtReviewsValue>({ reviews: {}, reload: () => undefined });

/** Revisões de arte dos cards visíveis no Planner (selo no card, sino e painel do detalhe). */
export function ArtReviewsProvider({ requestIds, children }: { requestIds: string[]; children: React.ReactNode }) {
  const [reviews, setReviews] = useState<Record<string, ArtReview>>({});
  const [tick, setTick] = useState(0);
  const key = useMemo(() => [...requestIds].sort().join(","), [requestIds]);
  const reload = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    if (!key) return;
    let active = true;
    fetchArtReviews(key.split(","))
      .then((data) => {
        if (active) setReviews(data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [key, tick]);

  // Revisão terminou em outra parte da tela (ou do sistema): atualiza.
  useEffect(() => {
    window.addEventListener(ART_REVIEW_EVENT, reload);
    return () => window.removeEventListener(ART_REVIEW_EVENT, reload);
  }, [reload]);

  // Enquanto alguma arte está sendo revisada, confere de novo a cada 8 s.
  const reviewing = Object.values(reviews).some((review) => review.status === "revisando");
  useEffect(() => {
    if (!reviewing) return;
    const timer = window.setInterval(reload, 8000);
    return () => window.clearInterval(timer);
  }, [reviewing, reload]);

  const value = useMemo(() => ({ reviews, reload }), [reviews, reload]);
  return <ArtReviewsContext.Provider value={value}>{children}</ArtReviewsContext.Provider>;
}

export function useArtReviews(): ArtReviewsValue {
  return useContext(ArtReviewsContext);
}

export function useArtReview(requestId: string): ArtReview | null {
  return useContext(ArtReviewsContext).reviews[requestId] ?? null;
}
