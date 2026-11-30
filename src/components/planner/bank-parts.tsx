"use client";

import { createElement } from "react";
import {
  AlarmClock,
  AlertTriangle,
  CalendarClock,
  Clock,
  Copy,
  History,
  Hourglass,
  Infinity as InfinityIcon,
  Link2,
  Newspaper,
  PauseCircle,
  Pin,
  Repeat2,
  Share2,
  Sparkles,
  TrendingUp,
  Video,
  type LucideIcon,
} from "lucide-react";
import type { PriorityReason, ReasonTone, RankedBankItem, ValidityState } from "@/lib/content-bank/priority";
import { VALIDITY_LABELS } from "@/lib/content-bank/priority";
import { cn } from "@/lib/utils";

const TONE_CLASSES: Record<ReasonTone, string> = {
  urgent: "bg-red-50 text-red-800 ring-red-200 dark:bg-red-950/40 dark:text-red-300 dark:ring-red-900/60",
  good: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900/60",
  warn: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-900/60",
  neutral: "bg-slate-100 text-slate-700 ring-slate-200 dark:bg-white/10 dark:text-slate-300 dark:ring-white/10",
};

const REASON_ICONS: Record<string, LucideIcon> = {
  data: CalendarClock,
  "validade-fim": AlarmClock,
  rodizio: Repeat2,
  "mesma-area": AlertTriangle,
  continuacao: History,
  "assunto-recente": Copy,
  "assunto-fila": Copy,
  espera: Clock,
  nota: Sparkles,
  "alcance-formato": TrendingUp,
  "alcance-area": TrendingUp,
  fixado: Pin,
  segurado: PauseCircle,
};

const VALIDITY_ICONS: Record<ValidityState, LucideIcon> = {
  fresca: Newspaper,
  vencendo: Hourglass,
  vencida: Hourglass,
  atemporal: InfinityIcon,
  data_no_dia: CalendarClock,
  data_ate: CalendarClock,
  data_passou: CalendarClock,
  nao_informada: Clock,
};

function reasonIcon(reason: PriorityReason, validity?: ValidityState): LucideIcon {
  if (reason.key === "validade") return validity ? VALIDITY_ICONS[validity] : Newspaper;
  return REASON_ICONS[reason.key] ?? Sparkles;
}

/** Etiqueta de um motivo da posição na fila. */
export function ReasonChip({
  reason,
  validity,
  showPoints = false,
  className,
}: {
  reason: PriorityReason;
  validity?: ValidityState;
  showPoints?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1",
        TONE_CLASSES[reason.tone],
        className,
      )}
    >
      {createElement(reasonIcon(reason, validity), { className: "h-3.5 w-3.5 shrink-0", "aria-hidden": true })}
      <span className="truncate">{reason.label}</span>
      {showPoints && reason.points !== 0 ? (
        <span className="ml-0.5 tabular-nums opacity-70">{reason.points > 0 ? `+${reason.points}` : `−${Math.abs(reason.points)}`}</span>
      ) : null}
    </span>
  );
}

/** Os motivos que aparecem no card: os que mais pesam, sem os detalhes de desempate. */
export function topReasons(rank: RankedBankItem, limit = 3): PriorityReason[] {
  const visible = rank.reasons.filter((reason) => !reason.minor);
  return [...visible].sort((a, b) => Math.abs(b.points) - Math.abs(a.points)).slice(0, limit);
}

export function ReasonChips({ rank, limit = 3, className }: { rank: RankedBankItem; limit?: number; className?: string }) {
  const reasons = topReasons(rank, limit);
  if (reasons.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {reasons.map((reason) => (
        <ReasonChip key={reason.key} reason={reason} validity={rank.validity} />
      ))}
    </div>
  );
}

export function validityLabel(state: ValidityState): string {
  return VALIDITY_LABELS[state];
}

/**
 * Capa do item na fila: a primeira imagem da arte, a capa do reel ou, sem
 * arquivo no sistema, uma capa da marca com o tipo (nunca caixa vazia).
 */
export function BankCover({
  imageUrl,
  isReel,
  hasArtLink,
  className,
  children,
}: {
  imageUrl: string | null;
  isReel: boolean;
  hasArtLink: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <span className={cn("relative block aspect-[4/5] overflow-hidden rounded-md bg-slate-100", className)}>
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#04202f] to-[#1a2f44] px-2 text-center">
          <span className="flex size-9 items-center justify-center rounded-full bg-white/10 text-[#47cdd0]">
            {isReel ? <Video className="size-4.5" aria-hidden /> : <Share2 className="size-4.5" aria-hidden />}
          </span>
          {hasArtLink ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-white/80">
              <Link2 className="size-3.5" aria-hidden />
              Arte em link
            </span>
          ) : null}
        </span>
      )}
      {children}
    </span>
  );
}

/** "1º", "2º"… */
export function ordinal(position: number): string {
  return `${position}º`;
}
