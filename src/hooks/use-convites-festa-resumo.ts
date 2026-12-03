"use client";

import { useEffect, useState } from "react";
import { CONVITES_RESUMO_EVENT, convitesFestaNoMenu, type ConvitesResumo } from "@/lib/festa-convite-menu";

const storageKey = (userId: string) => `orqestrai:convites-festa:${userId}`;

function readCache(userId: string): ConvitesResumo | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey(userId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<ConvitesResumo>;
    return typeof value.sender === "boolean" && typeof value.ready === "number" ? { sender: value.sender, ready: value.ready } : null;
  } catch {
    return null;
  }
}

/** Guarda o resumo na sessão e avisa o menu (a tela de convites chama depois de carregar ou enviar). */
export function publishConvitesResumo(userId: string, resumo: ConvitesResumo) {
  try {
    window.sessionStorage.setItem(storageKey(userId), JSON.stringify(resumo));
  } catch {
    // Sem armazenamento da sessão (aba privada etc.): o aviso abaixo ainda atualiza o menu.
  }
  window.dispatchEvent(new CustomEvent(CONVITES_RESUMO_EVENT, { detail: { userId, ...resumo } }));
}

/**
 * Resumo dos convites da festa da pessoa logada, para o menu. Busca uma vez por sessão (fica guardado na aba)
 * e depois só se atualiza pelo aviso da tela de convites: nada de consulta a cada tela (CPU na Vercel).
 */
export function useConvitesFestaResumo(userId: string | null): ConvitesResumo | null {
  const [state, setState] = useState<{ userId: string; resumo: ConvitesResumo } | null>(null);

  useEffect(() => {
    if (!userId || !convitesFestaNoMenu()) return;
    let cancelled = false;
    const apply = (resumo: ConvitesResumo) => {
      if (!cancelled) setState({ userId, resumo });
    };
    const onEvent = (event: Event) => {
      const detail = (event as CustomEvent<ConvitesResumo & { userId: string }>).detail;
      if (detail?.userId === userId) apply({ sender: detail.sender, ready: detail.ready });
    };
    window.addEventListener(CONVITES_RESUMO_EVENT, onEvent);

    const cached = readCache(userId);
    if (cached) {
      void Promise.resolve().then(() => apply(cached));
    } else {
      fetch("/api/festa-10-anos/convites?resumo=1", { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data: Partial<ConvitesResumo> | null) => {
          if (cancelled || !data || typeof data.sender !== "boolean" || typeof data.ready !== "number") return;
          publishConvitesResumo(userId, { sender: data.sender, ready: data.ready });
        })
        .catch(() => {
          // Item opcional do menu: uma falha aqui não derruba a navegação.
        });
    }

    return () => {
      cancelled = true;
      window.removeEventListener(CONVITES_RESUMO_EVENT, onEvent);
    };
  }, [userId]);

  return state && state.userId === userId ? state.resumo : null;
}
