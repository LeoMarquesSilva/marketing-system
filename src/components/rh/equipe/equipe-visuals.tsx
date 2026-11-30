"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  Award,
  CalendarHeart,
  ClipboardCheck,
  Flag,
  LogIn,
  Megaphone,
  MessageCircleHeart,
  Palmtree,
  PartyPopper,
  Sparkles,
  Sprout,
  Sun,
  type LucideIcon,
} from "lucide-react";
import type { MemberRelation, MemberSignal, SignalKey, SignalTone, TeamAction, TimelineKind, UpcomingKind } from "@/lib/rh/equipe/types";
import { cn } from "@/lib/utils";

export const CARD = "rounded-2xl border border-[#e1ebee] bg-white shadow-[0_1px_3px_rgba(4,32,47,0.05)]";
export const INK = "text-[#0d2a38]";
export const BODY = "text-[#3b5560]";
export const MUTED = "text-[#5a717b]";
export const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]";

export const SIGNAL_ICON: Record<SignalKey, LucideIcon> = {
  one_on_one: CalendarHeart,
  feedback: MessageCircleHeart,
  pdi: Sprout,
  avaliacao: ClipboardCheck,
  comunicados: Megaphone,
  acesso: LogIn,
};

export const SIGNAL_NAME: Record<SignalKey, string> = {
  one_on_one: "1:1",
  feedback: "Feedback",
  pdi: "PDI",
  avaliacao: "Avaliação",
  comunicados: "Comunicados",
  acesso: "Acesso",
};

/** Tons por estado: ícone em quadrado colorido + texto escuro (sem faixa lateral). */
export const TONE_TILE: Record<SignalTone, string> = {
  alerta: "bg-[#fdecea] text-[#b3261e]",
  atencao: "bg-[#fdf3e1] text-[#9a6412]",
  ok: "bg-[#e5f5ee] text-[#1d7a4f]",
  neutro: "bg-[#eef3f5] text-[#4a6470]",
};

export const TONE_TEXT: Record<SignalTone, string> = {
  alerta: "text-[#9f1f17]",
  atencao: "text-[#7c510e]",
  ok: "text-[#1c5f40]",
  neutro: "text-[#3b5560]",
};

export const TONE_LABEL: Record<SignalTone, string> = {
  alerta: "Precisa de ação",
  atencao: "Vale olhar",
  ok: "Em dia",
  neutro: "Informação",
};

export const RELATION_LABEL: Record<MemberRelation, string> = {
  direto: "Direto",
  indireto: "Indireto",
  area: "Pela área",
};

export const DATE_ICON: Record<UpcomingKind, LucideIcon> = {
  aniversario: PartyPopper,
  tempo_de_casa: Award,
  boas_vindas: Sparkles,
  ferias: Palmtree,
  recesso: Sun,
  fim_pdi: Flag,
};

export const DATE_TILE: Record<UpcomingKind, string> = {
  aniversario: "bg-[#fbf3e3] text-[#7a5a22]",
  tempo_de_casa: "bg-[#eef1f8] text-[#48466e]",
  boas_vindas: "bg-[#e3f7f7] text-[#176a6d]",
  ferias: "bg-[#e5f5ee] text-[#1d7a4f]",
  recesso: "bg-[#eaf2f7] text-[#285f7a]",
  fim_pdi: "bg-[#e6f0f5] text-[#285f7a]",
};

export const TIMELINE_ICON: Record<TimelineKind, LucideIcon> = {
  feedback: MessageCircleHeart,
  boa_pratica: Sparkles,
  one_on_one: CalendarHeart,
  pdi: Sprout,
  avaliacao: ClipboardCheck,
  celebracao: PartyPopper,
};

export const TIMELINE_TILE: Record<TimelineKind, string> = {
  feedback: "bg-[#e3f7f7] text-[#1f7f82]",
  boa_pratica: "bg-[#fbf3e3] text-[#9c7434]",
  one_on_one: "bg-[#e6f0f5] text-[#285f7a]",
  pdi: "bg-[#e5f5ee] text-[#1d7a4f]",
  avaliacao: "bg-[#eef1f8] text-[#48466e]",
  celebracao: "bg-[#fdf0f3] text-[#a33a5b]",
};

export function SignalTile({ signal, size = "sm" }: { signal: Pick<MemberSignal, "key" | "tone">; size?: "sm" | "md" }) {
  const Icon = SIGNAL_ICON[signal.key];
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-lg", TONE_TILE[signal.tone], size === "md" ? "size-9" : "size-7")}
      title={`${SIGNAL_NAME[signal.key]} · ${TONE_LABEL[signal.tone]}`}
    >
      <Icon className={size === "md" ? "size-[18px]" : "size-4"} aria-hidden />
    </span>
  );
}

/** Linha de sinal: ícone + frase pronta. */
export function SignalLine({ signal, className }: { signal: MemberSignal; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <SignalTile signal={signal} />
      <span className={cn("min-w-0 truncate text-sm", signal.tone === "ok" || signal.tone === "neutro" ? BODY : cn("font-medium", TONE_TEXT[signal.tone]))}>
        {signal.label}
      </span>
    </span>
  );
}

export function ActionLink({ action, variant = "soft", className }: { action: TeamAction | null; variant?: "soft" | "solid" | "text"; className?: string }) {
  if (!action?.href) return null;
  return (
    <Link
      href={action.href}
      onClick={(event) => event.stopPropagation()}
      className={cn(
        "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors sm:h-9",
        FOCUS,
        variant === "solid" && "bg-[#0f5f70] text-white hover:bg-[#0c5262]",
        variant === "soft" && "bg-[#eef6f8] text-[#0f5f70] hover:bg-[#e1eff3]",
        variant === "text" && "h-auto px-0 text-[#347796] hover:text-[#285f7a] hover:underline",
        className
      )}
    >
      {action.label}
      <ArrowUpRight className="size-3.5" aria-hidden />
    </Link>
  );
}

/** Anel de cobertura (0 a 100%). */
export function CoverageRing({ value, total, size = 56 }: { value: number; total: number; size?: number }) {
  const percent = total ? Math.round((value / total) * 100) : 0;
  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const tone = !total ? "#cfdadd" : percent >= 80 ? "#1d9a63" : percent >= 50 ? "#d89a2b" : "#d0453a";
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#e6eef1" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={tone}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - (total ? value / total : 0))}
        />
      </svg>
      <span className={cn("absolute text-[12px] font-bold tabular-nums", INK)}>{total ? `${percent}%` : "—"}</span>
    </span>
  );
}

/** Barra curta de cobertura para as linhas da Gestão. */
export function CoverageBar({ value, total, label }: { value: number; total: number; label: string }) {
  const percent = total ? Math.round((value / total) * 100) : 0;
  const tone = !total ? "bg-[#cfdadd]" : percent >= 80 ? "bg-[#1d9a63]" : percent >= 50 ? "bg-[#d89a2b]" : "bg-[#d0453a]";
  return (
    <span className="flex min-w-0 flex-col gap-1.5">
      <span className="flex items-baseline justify-between gap-2 text-[12px]">
        <span className={MUTED}>{label}</span>
        <span className={cn("font-semibold tabular-nums", INK)}>
          {value} de {total}
        </span>
      </span>
      <span className="h-1.5 overflow-hidden rounded-full bg-[#e6eef1]">
        <span className={cn("block h-full rounded-full", tone)} style={{ width: `${percent}%` }} />
      </span>
    </span>
  );
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function formatDay(iso: string): string {
  const day = iso.slice(0, 10);
  return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
}

export function monthLabel(iso: string): string {
  const local = new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return `${MONTHS[Number(local.slice(5, 7)) - 1]} de ${local.slice(0, 4)}`;
}

export function dayOfMonth(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
}

export function daysLabel(value: number | null): string {
  if (value === null) return "nunca";
  if (value === 0) return "hoje";
  if (value === 1) return "ontem";
  return `há ${value} dias`;
}
