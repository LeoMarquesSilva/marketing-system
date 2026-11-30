"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Megaphone, ShieldCheck } from "lucide-react";
import { COMMS_READ_EVENT, commsCall } from "@/lib/comunicados/client";
import { isPendingAck } from "@/lib/comunicados/rules";
import type { FeedItem, MuralResponse } from "@/lib/comunicados/types";
import { cn } from "@/lib/utils";
import { AnnouncementDialog, type FeedPatch } from "./announcement-dialog";
import { FOCUS, INK, MUTED, TagChip, UnreadDot, whenLabel } from "./comms-visuals";

const SURFACE = "rounded-lg border border-[#dce9eb] bg-white shadow-[0_1px_2px_rgba(4,32,47,0.05)]";
/** "Ver todos" com área de toque de verdade e anel de foco (era só o texto, com 16 px de altura). */
const TEXT_LINK =
  "inline-flex h-10 shrink-0 items-center gap-1 rounded-lg px-2.5 text-sm font-semibold text-[#347796] outline-none hover:bg-[#eef5f7] hover:text-[#285f7a] focus-visible:ring-2 focus-visible:ring-[#47cdd0]";

function Thumb({ item }: { item: FeedItem }) {
  if (item.image_url) {
    return (
      <span className="relative block aspect-[4/5] w-16 shrink-0 overflow-hidden rounded-lg bg-[#eef3f5] ring-1 ring-[#e1ebee] sm:w-20">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.image_url} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
      </span>
    );
  }
  const Icon = item.kind === "obrigatorio" ? ShieldCheck : Megaphone;
  return (
    <span className="grid aspect-[4/5] w-16 shrink-0 place-items-center rounded-lg bg-[linear-gradient(135deg,#f2f9fa,#e3f1f3)] text-[#1d7086] ring-1 ring-[#e1ebee] sm:w-20">
      <Icon className="size-6" aria-hidden />
    </span>
  );
}

/**
 * Mural de comunicados da tela inicial: os mais recentes ainda no ar (a leitura obrigatória
 * pendente vem primeiro). Some quando não há nada novo.
 */
export function ComunicadosMural({ className }: { className?: string }) {
  const [data, setData] = useState<MuralResponse | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    commsCall<MuralResponse>("/api/comunicados/mural")
      .then((result) => !cancelled && setData(result))
      .catch(() => !cancelled && setData({ items: [], unread: 0 }));
    return () => {
      cancelled = true;
    };
  }, []);

  const patch = useCallback((id: string, change: FeedPatch) => {
    setData((current) => {
      if (!current) return current;
      const items = current.items.map((item) => (item.id === id ? { ...item, ...change } : item));
      return { items, unread: items.filter((item) => !item.seen).length };
    });
  }, []);

  useEffect(() => {
    const onRead = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; acknowledged_at: string }>).detail;
      if (detail?.id) patch(detail.id, { acknowledged_at: detail.acknowledged_at, seen: true });
    };
    window.addEventListener(COMMS_READ_EVENT, onRead);
    return () => window.removeEventListener(COMMS_READ_EVENT, onRead);
  }, [patch]);

  if (!data || !data.items.length) return null;

  return (
    <section className={cn(SURFACE, "flex flex-col", className)} aria-labelledby="mural-comunicados">
      <header className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#e8f8f8] text-[#285f7a]">
            <Megaphone className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 id="mural-comunicados" className="text-base font-semibold text-[#0d2a38]">
              Comunicados
            </h2>
            <p className="text-xs text-[#5a717b]">{data.unread ? (data.unread === 1 ? "1 ainda não lido" : `${data.unread} ainda não lidos`) : "O que o escritório avisou"}</p>
          </div>
        </div>
        <Link href="/comunicados" className={TEXT_LINK}>
          Ver todos
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </header>
      <ul className="grid gap-2 px-3 pb-3 sm:grid-cols-2">
        {data.items.map((item) => {
          const pending = isPendingAck(item);
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setOpen(item.id)}
                className={cn(
                  "flex h-full w-full items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-[#f4f9fa]",
                  FOCUS,
                  pending && "bg-amber-50/70 ring-1 ring-amber-200 hover:bg-amber-50",
                )}
              >
                <Thumb item={item} />
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="flex items-start gap-2">
                    <span className={cn("line-clamp-2 flex-1 text-sm font-semibold leading-snug", INK)}>{item.subject}</span>
                    {!item.seen && <UnreadDot className="mt-1" />}
                  </span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {pending ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                        <ShieldCheck className="size-3.5" aria-hidden />
                        Confirme a leitura
                      </span>
                    ) : (
                      <TagChip tag={item.tag} className="max-w-[11rem]" />
                    )}
                    <span className={cn("text-xs", MUTED)}>{whenLabel(item.published_at)}</span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {open && <AnnouncementDialog key={open} id={open} onClose={() => setOpen(null)} onChange={patch} />}
    </section>
  );
}
