"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Gauge } from "lucide-react";
import { ActionLink, SignalTile, TONE_TEXT } from "@/components/rh/equipe/equipe-visuals";
import { PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import type { TeamHomeSummary } from "@/lib/rh/equipe/types";
import { cn } from "@/lib/utils";

const SURFACE = "rounded-lg border border-[#dce9eb] bg-white shadow-[0_1px_2px_rgba(4,32,47,0.05)]";
const TEXT_LINK = "inline-flex items-center gap-1 text-[12px] font-semibold text-[#347796] outline-none hover:text-[#285f7a] hover:underline focus-visible:underline";

/** Cartão "Sua equipe" da tela inicial: só aparece para quem lidera alguém (decisão 2 do Painel do gestor). */
export function TeamSummaryCard() {
  const [data, setData] = useState<TeamHomeSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/equipe/inicio", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: TeamHomeSummary | null) => !cancelled && setData(body))
      .catch(() => !cancelled && setData(null));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data?.leads) return null;

  return (
    <section className={cn(SURFACE, "flex flex-col")}>
      <header className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#e8f8f8] text-[#285f7a]">
            <Gauge className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#0d2a38]">Sua equipe</h2>
            <p className="text-[12px] text-[#5a717b]">
              {data.size} {data.size === 1 ? "pessoa" : "pessoas"} ·{" "}
              {data.alerts ? `${data.alerts} ${data.alerts === 1 ? "pendência sua" : "pendências suas"}` : "nada pendente com você"}
            </p>
          </div>
        </div>
        <Link href="/equipe" className={TEXT_LINK}>
          Abrir o painel
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </header>
      {data.items.length > 0 ? (
        <ul className="grid gap-x-6 px-5 pb-3 md:grid-cols-2">
          {data.items.map((item, index) => (
            <li key={`${item.person.id}-${item.key}-${index}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[#eef3f5] py-3 first:border-t-0 sm:flex-nowrap md:[&:nth-child(2)]:border-t-0">
              <PersonPhoto person={item.person} size="md" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-[#0d2a38]">{item.person.name}</span>
                <span className="mt-0.5 flex min-w-0 items-center gap-2">
                  <SignalTile signal={item} />
                  <span className={cn("truncate text-sm", TONE_TEXT[item.tone], item.tone === "alerta" && "font-medium")}>{item.text}</span>
                </span>
              </span>
              {/* No celular o botão desce para baixo do texto (antes sumia e a pendência ficava sem ação). */}
              <ActionLink action={item.action} variant="soft" className="ml-[52px] sm:ml-0" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 pb-5 pt-1 text-sm text-[#5a717b]">Tudo em dia com a equipe.</p>
      )}
    </section>
  );
}
