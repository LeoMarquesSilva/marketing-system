"use client";

import { useState } from "react";
import { format, parseISO } from "date-fns";
import { CheckCircle2, ExternalLink, ListOrdered, Loader2, PauseCircle, Pin, Sparkles } from "lucide-react";
import { DatePickerField } from "@/components/ui/date-picker-field";
import type { BankManual, BankPrioritySetting, BankValidity, PublishDateMode } from "@/lib/content-bank/priority";
import { saveBankPrioritySetting } from "@/lib/content-bank/client";
import type { BankDetailContext, BankPriorityUpdate } from "@/lib/content-bank/types";
import { cn } from "@/lib/utils";
import { ReasonChip, ordinal, validityLabel } from "./bank-parts";

const EMPTY: BankPrioritySetting = { validity: null, publishDate: null, publishDateMode: null, manual: null, manualAt: null };

const GROUP_LABELS = {
  fila: "Na fila",
  agendar_no_dia: "Espera o dia marcado",
  vencido: "Vencido: fora da fila",
  segurado: "Segurado: fora da fila",
} as const;

function Segment<T extends string>({
  options,
  value,
  onChange,
  disabled,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-lg border border-[#dce9eb] bg-white p-0.5 dark:border-white/10 dark:bg-white/5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className={cn(
            "rounded-md px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-60",
            value === option.value ? "bg-[#347796] text-white shadow-sm" : "text-slate-600 hover:bg-[#47cdd0]/10 dark:text-slate-300",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Prioridade no banco, dentro do modal do post/reel: por que está nesta posição,
 * validade (atemporal ou com data), fixar e segurar. Salva a cada mudança.
 */
export function BankPriorityPanel({ bank }: { bank: BankDetailContext }) {
  const [setting, setSetting] = useState<BankPrioritySetting>(bank.setting ?? EMPTY);
  const [draftDate, setDraftDate] = useState(bank.setting?.publishDate ?? "");
  const [draftMode, setDraftMode] = useState<PublishDateMode>(bank.setting?.publishDateMode ?? "ate");
  const [choosingDate, setChoosingDate] = useState(bank.setting?.validity === "data");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (update: Omit<BankPriorityUpdate, "kind" | "id">) => {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const next = await saveBankPrioritySetting({ kind: bank.kind, id: bank.id, ...update });
      setSetting(next);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  };

  const newsDay = bank.news?.newsDate ? format(new Date(bank.news.newsDate), "dd/MM") : null;
  const validityValue: "auto" | BankValidity = choosingDate ? "data" : (setting.validity ?? "auto");
  const validityOptions: { value: "auto" | BankValidity; label: string }[] = [
    { value: "auto", label: newsDay ? `Pela notícia (${newsDay})` : "Não informada" },
    { value: "atemporal", label: "Atemporal" },
    { value: "data", label: "Tem data" },
  ];

  const onValidity = (value: "auto" | BankValidity) => {
    if (value === "data") {
      setChoosingDate(true);
      if (draftDate) void save({ validity: "data", publishDate: draftDate, publishDateMode: draftMode });
      return;
    }
    setChoosingDate(false);
    void save({ validity: value === "auto" ? null : value });
  };

  const onDate = (value: string) => {
    setDraftDate(value);
    if (value) void save({ validity: "data", publishDate: value, publishDateMode: draftMode });
  };

  const onMode = (value: PublishDateMode) => {
    setDraftMode(value);
    if (draftDate) void save({ validity: "data", publishDate: draftDate, publishDateMode: value });
  };

  const toggleManual = (value: BankManual) => void save({ manual: setting.manual === value ? null : value });

  const rank = bank.rank;
  const reasons = rank ? [...rank.reasons].sort((a, b) => Math.abs(b.points) - Math.abs(a.points)) : [];

  return (
    <section aria-label="Prioridade no banco" className="space-y-4 rounded-lg border border-[#dce9eb] bg-[#f7fbfc] p-4 dark:border-white/10 dark:bg-white/5">
      <div className="flex flex-wrap items-center gap-2">
        <ListOrdered className="h-4 w-4 text-[#347796]" aria-hidden />
        <p className="text-sm font-semibold text-slate-900 dark:text-white">
          {rank?.position ? `${ordinal(rank.position)} na fila de postagem` : rank ? GROUP_LABELS[rank.group] : "Prioridade no banco"}
        </p>
        {rank?.suggestedDay ? (
          <span className="text-xs text-slate-500">· sugestão: {format(parseISO(rank.suggestedDay), "dd/MM")}</span>
        ) : null}
        <span className="ml-auto inline-flex items-center gap-1 text-xs text-slate-500" aria-live="polite">
          {saving ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              Salvando…
            </>
          ) : saved ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
              Salvo: a fila se reorganiza
            </>
          ) : null}
        </span>
      </div>

      {reasons.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Por que nesta posição</p>
          <div className="flex flex-wrap gap-1.5">
            {reasons.map((reason) => (
              <ReasonChip key={reason.key} reason={reason} validity={rank?.validity} showPoints />
            ))}
          </div>
        </div>
      ) : null}

      <div className="space-y-2">
        <p className="text-xs font-medium text-slate-500">
          Validade{rank ? <span className="font-normal"> · hoje: {validityLabel(rank.validity).toLowerCase()}</span> : null}
        </p>
        <Segment label="Validade" options={validityOptions} value={validityValue} onChange={onValidity} disabled={saving} />
        {choosingDate ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-[160px] shrink-0">
              <DatePickerField value={draftDate} onChange={onDate} placeholder="Escolha a data" />
            </div>
            <Segment
              label="Quando publicar"
              options={[
                { value: "ate", label: "Até o dia" },
                { value: "no_dia", label: "No dia" },
              ]}
              value={draftMode}
              onChange={onMode}
              disabled={saving}
            />
          </div>
        ) : null}
        {choosingDate ? (
          <p className="text-xs text-slate-500">
            &quot;No dia&quot; serve para data comemorativa e evento; &quot;até o dia&quot;, para o que pode sair antes.
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-slate-500">Na fila</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={setting.manual === "fixado"}
            disabled={saving}
            onClick={() => toggleManual("fixado")}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors disabled:opacity-60",
              setting.manual === "fixado"
                ? "border-[#347796] bg-[#347796] text-white"
                : "border-[#dce9eb] bg-white text-slate-700 hover:bg-[#47cdd0]/10 dark:border-white/10 dark:bg-white/5 dark:text-slate-200",
            )}
          >
            <Pin className="h-3.5 w-3.5" aria-hidden />
            {setting.manual === "fixado" ? "Fixado no topo" : "Fixar no topo"}
          </button>
          <button
            type="button"
            aria-pressed={setting.manual === "segurado"}
            disabled={saving}
            onClick={() => toggleManual("segurado")}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors disabled:opacity-60",
              setting.manual === "segurado"
                ? "border-slate-700 bg-slate-700 text-white"
                : "border-[#dce9eb] bg-white text-slate-700 hover:bg-[#47cdd0]/10 dark:border-white/10 dark:bg-white/5 dark:text-slate-200",
            )}
          >
            <PauseCircle className="h-3.5 w-3.5" aria-hidden />
            {setting.manual === "segurado" ? "Segurado" : "Segurar"}
          </button>
        </div>
      </div>

      {bank.roteiroId && (rank?.validity === "vencida" || rank?.validity === "vencendo") ? (
        <a
          href={`/conteudo/roteiros?contentId=${encodeURIComponent(bank.roteiroId)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#347796] hover:underline"
        >
          <Sparkles className="h-4 w-4" aria-hidden />
          Refazer como atemporal no Gerador
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </section>
  );
}
