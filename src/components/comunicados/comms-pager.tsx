"use client";

import { useState, type RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { FOCUS, MUTED } from "./comms-visuals";

/**
 * Página atual de uma lista filtrada. Volta para a primeira quando os filtros mudam (`resetKey`)
 * e se ajusta sozinha quando a lista encolhe (comunicado apagado ou arquivado na última página).
 * Sem efeito: a troca de filtro é detectada no próprio render.
 */
export function usePagination<T>(items: T[], size: number, resetKey: string) {
  const [state, setState] = useState({ key: resetKey, page: 1 });
  // Filtro mudou: grava a página 1 (sem isso, voltar ao filtro anterior reabria a página antiga).
  if (state.key !== resetKey) setState({ key: resetKey, page: 1 });
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(state.key === resetKey ? state.page : 1, pageCount);
  return {
    page,
    pageCount,
    total: items.length,
    size,
    items: items.slice((page - 1) * size, page * size),
    setPage: (next: number) => setState({ key: resetKey, page: next }),
  };
}

/** Números das páginas com reticências: 1 … 4 5 6 … 12. */
function pageList(page: number, count: number): Array<number | "gap"> {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index + 1);
  const around = [page - 1, page, page + 1].filter((value) => value > 1 && value < count);
  const list: Array<number | "gap"> = [1];
  if (around[0] > 2) list.push("gap");
  list.push(...around);
  if (around[around.length - 1] < count - 1) list.push("gap");
  list.push(count);
  return list;
}

const STEP = cn(
  "inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-xl px-3 text-sm font-semibold text-[#1d5670] sm:h-9 sm:min-w-9",
  "hover:bg-[#eef6f8] disabled:pointer-events-none disabled:text-[#a9bcc3]",
  FOCUS,
);

/**
 * Rodapé de paginação das listas de comunicados: "1–20 de 81" + Anterior, números e Próxima.
 * No celular os números viram "2 de 5". Ao trocar de página, volta para o topo da lista.
 */
export function Pager({
  page,
  pageCount,
  total,
  size,
  noun,
  onChange,
  scrollTo,
}: {
  page: number;
  pageCount: number;
  total: number;
  size: number;
  /** Plural do que está sendo listado, para o "de 81 comunicados". */
  noun: string;
  onChange: (page: number) => void;
  scrollTo?: RefObject<HTMLElement | null>;
}) {
  if (pageCount <= 1) return null;
  const first = (page - 1) * size + 1;
  const last = Math.min(page * size, total);

  const go = (next: number) => {
    onChange(next);
    const target = scrollTo?.current;
    // Salto direto para o topo da lista (troca de página não pede animação).
    if (target && target.getBoundingClientRect().top < 0) target.scrollIntoView({ block: "start" });
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-1">
      <p className={cn("text-sm tabular-nums", MUTED)} aria-live="polite">
        {first}–{last} de {total} {noun}
      </p>
      <nav aria-label="Páginas" className="flex items-center gap-1">
        <button type="button" onClick={() => go(page - 1)} disabled={page === 1} className={STEP} aria-label="Página anterior">
          <ChevronLeft className="size-4" aria-hidden />
          <span className="hidden sm:inline">Anterior</span>
        </button>
        <span className={cn("px-2 text-sm tabular-nums sm:hidden", MUTED)}>
          {page} de {pageCount}
        </span>
        <span className="hidden items-center gap-1 sm:flex">
          {pageList(page, pageCount).map((item, index) =>
            item === "gap" ? (
              <span key={`gap-${index}`} className={cn("px-1 text-sm", MUTED)} aria-hidden>
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => go(item)}
                aria-current={item === page ? "page" : undefined}
                aria-label={`Página ${item}`}
                className={cn(STEP, "tabular-nums", item === page && "bg-[#0f5f70] text-white hover:bg-[#0f5f70]")}
              >
                {item}
              </button>
            ),
          )}
        </span>
        <button type="button" onClick={() => go(page + 1)} disabled={page === pageCount} className={STEP} aria-label="Próxima página">
          <span className="hidden sm:inline">Próxima</span>
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </nav>
    </div>
  );
}
