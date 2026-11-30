"use client";

import { createElement, useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import {
  AlertCircle,
  Brain,
  FileText,
  Layers,
  Loader2,
  MapPin,
  MessageSquareText,
  ScanText,
  Sparkles,
  Star,
  Video,
  Wallet,
  type LucideIcon,
} from "lucide-react";

interface FeatureSpend {
  feature: string;
  label: string;
  calls: number;
  tokens: number;
  cost: number;
}

interface SpendPayload {
  since: string;
  firstLoggedAt: string | null;
  total: number;
  features: FeatureSpend[];
  days: { day: string; cost: number }[];
}

/** Câmbio usado nos custos do escritório (sem IOF), só para dar ordem de grandeza. */
const USD_BRL = 5.87;

const FEATURE_ICONS: Record<string, LucideIcon> = {
  textos_publicacao: MessageSquareText,
  revisor_arte: ScanText,
  gerador_relevancia: Star,
  gerador_area: MapPin,
  gerador_carrossel: Layers,
  gerador_refazer: Sparkles,
  gerador_aprendizado: Brain,
  gerador_link: FileText,
  reels_texto: Video,
};

function usd(value: number): string {
  return `US$ ${value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: value < 1 ? 3 : 2 })}`;
}

function brl(value: number): string {
  return (value * USD_BRL).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Configurações › Gasto com IA: quanto cada recurso do conteúdo custa (registro de cada chamada). */
export function ConfigGasto() {
  const [data, setData] = useState<SpendPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/content-roteiros/gasto-ia", { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as SpendPayload & { error?: string };
        if (!res.ok) throw new Error(json.error ?? "Não foi possível carregar o gasto.");
        if (active) setData(json);
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
        {error}
      </div>
    );
  }
  if (!data) {
    return (
      <p className="flex items-center gap-2 py-10 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Carregando o gasto…
      </p>
    );
  }

  const max = Math.max(...data.features.map((item) => item.cost), 0.0001);
  const maxDay = Math.max(...data.days.map((item) => item.cost), 0.0001);

  return (
    <div className="space-y-5">
      <section className="grid gap-4 rounded-lg border border-[#dce9eb] bg-white p-5 md:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Wallet className="size-4 text-[#347796]" aria-hidden />
            Últimos 30 dias
          </p>
          <p className="text-3xl font-semibold tabular-nums text-slate-900">{usd(data.total)}</p>
          <p className="text-sm text-slate-500">≈ {brl(data.total)} (câmbio 5,87, sem IOF)</p>
          {data.firstLoggedAt ? (
            <p className="pt-2 text-xs text-slate-500">
              Registro de cada chamada desde {format(parseISO(data.firstLoggedAt), "dd/MM/yyyy")}. Antes disso, o valor está só no relatório da OpenAI.
            </p>
          ) : (
            <p className="pt-2 text-xs text-slate-500">Nenhuma chamada registrada ainda.</p>
          )}
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-500">Por dia</p>
          <div className="flex h-28 items-end gap-1" aria-label="Gasto por dia">
            {data.days.map((item) => (
              <div key={item.day} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${format(parseISO(item.day), "dd/MM")}: ${usd(item.cost)}`}>
                <div className="w-full max-w-8 rounded-t bg-[#347796]" style={{ height: `${Math.max(4, (item.cost / maxDay) * 96)}px` }} />
                <span className="text-xs text-slate-500">{format(parseISO(item.day), "dd/MM")}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-[#dce9eb] bg-white">
        <header className="border-b border-[#eef4f5] px-5 py-3">
          <h3 className="text-sm font-semibold text-slate-900">Por recurso</h3>
          <p className="text-xs text-slate-500">Cada chamada à IA registra os tokens e o custo pelo preço efetivo da OpenAI.</p>
        </header>
        {data.features.length === 0 ? (
          <p className="px-5 py-8 text-sm text-slate-500">Ainda não há chamadas registradas.</p>
        ) : (
          <ul className="divide-y divide-[#eef4f5]">
            {data.features.map((item) => (
              <li key={item.feature} className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3">
                <span className="grid size-9 place-items-center rounded-full bg-[#eaf2f5] text-[#347796]">
                  {createElement(FEATURE_ICONS[item.feature] ?? Sparkles, { className: "size-4", "aria-hidden": true })}
                </span>
                <div className="min-w-0 space-y-1.5">
                  <p className="truncate text-sm font-medium text-slate-900">{item.label}</p>
                  <div className="h-1.5 w-full rounded-full bg-[#eef4f5]">
                    <div className="h-1.5 rounded-full bg-[#47cdd0]" style={{ width: `${Math.max(2, (item.cost / max) * 100)}%` }} />
                  </div>
                  <p className="text-xs text-slate-500">
                    {item.calls.toLocaleString("pt-BR")} {item.calls === 1 ? "chamada" : "chamadas"} · {Math.round(item.tokens / 1000).toLocaleString("pt-BR")} mil tokens ·{" "}
                    {usd(item.calls ? item.cost / item.calls : 0)} por chamada
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold tabular-nums text-slate-900">{usd(item.cost)}</p>
                  <p className="text-xs text-slate-500">≈ {brl(item.cost)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs text-slate-500">
        Preço efetivo da OpenAI em nov/2026 (por milhão de tokens): GPT-5.6 Terra US$ 2,50 entrada nova, 0,20 em cache e 12 de saída;
        GPT-6 Luna US$ 0,12, 0,01 e 0,50. A transcrição dos Reels (Whisper) não entra aqui.
      </p>
    </div>
  );
}
