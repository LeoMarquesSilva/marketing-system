"use client";

import {
  Award,
  Building2,
  CalendarHeart,
  ClipboardCheck,
  ClipboardList,
  Crown,
  HandHeart,
  HeartHandshake,
  ListChecks,
  Medal,
  Megaphone,
  MessageCircleHeart,
  MessageSquareText,
  MessagesSquare,
  Sparkles,
  Sprout,
  Target,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { CELEBRATION_PRAISES } from "@/lib/inicio/celebrations";
import { awardSealSrc } from "@/lib/rh/bp-awards/types";
import type { CivilValueKey, GamiActionKey, GamiModel, MedalKey } from "@/lib/rh/gamificacao/catalog";
import { cn } from "@/lib/utils";

export { BODY, CARD, FOCUS, INK, MUTED, formatDay } from "@/components/rh/equipe/equipe-visuals";

export const PRIMARY = "bg-[#0f5f70] text-white hover:bg-[#0c5262] disabled:bg-[#9fb9c0]";
export const SOFT = "bg-[#eef6f8] text-[#0f5f70] hover:bg-[#e1eff3]";

export const ACTION_ICON: Record<GamiActionKey, LucideIcon> = {
  feedback_enviado: MessageCircleHeart,
  feedback_recebido: MessagesSquare,
  elogio_civil: Sparkles,
  comentario_mural: MessageSquareText,
  conquista_publicada: Trophy,
  one_on_one: CalendarHeart,
  pdi_acao_concluida: Sprout,
  pdi_atualizacao: TrendingUp,
  comunicado_ciencia: Megaphone,
  pesquisa_respondida: ClipboardList,
  avaliacao_enviada: ClipboardCheck,
  bp_awards_voto: Award,
};

/** Cor do ícone por módulo de origem (a mesma família de tons do Painel do gestor). */
export const ACTION_TILE: Record<GamiActionKey, string> = {
  feedback_enviado: "bg-[#e3f7f7] text-[#1f7f82]",
  feedback_recebido: "bg-[#e3f7f7] text-[#1f7f82]",
  elogio_civil: "bg-[#fdf0f3] text-[#a33a5b]",
  comentario_mural: "bg-[#fdf0f3] text-[#a33a5b]",
  conquista_publicada: "bg-[#fdf0f3] text-[#a33a5b]",
  one_on_one: "bg-[#e6f0f5] text-[#285f7a]",
  pdi_acao_concluida: "bg-[#e5f5ee] text-[#1d7a4f]",
  pdi_atualizacao: "bg-[#e5f5ee] text-[#1d7a4f]",
  comunicado_ciencia: "bg-[#fdf3e1] text-[#9a6412]",
  pesquisa_respondida: "bg-[#eef1f8] text-[#48466e]",
  avaliacao_enviada: "bg-[#eef1f8] text-[#48466e]",
  bp_awards_voto: "bg-[#fbf3e3] text-[#7a5a22]",
};

export const MODEL_ICON: Record<GamiModel, LucideIcon> = {
  colegas: HandHeart,
  acoes: ListChecks,
  missoes: Target,
  medalhas: Medal,
  areas: Building2,
};

export const MEDAL_ICON: Record<MedalKey, LucideIcon> = {
  primeiro_feedback: MessageCircleHeart,
  reconhecedor: HeartHandshake,
  valor_civil: Award,
  pdi_em_movimento: Sprout,
  presenca_1_1: CalendarHeart,
  voz_da_equipe: Megaphone,
};

export const CIVIL_LABEL = Object.fromEntries(CELEBRATION_PRAISES.map((praise) => [praise.key, praise.label])) as Record<CivilValueKey, string>;

export function ActionTile({ action, size = "sm" }: { action: GamiActionKey; size?: "sm" | "md" }) {
  const Icon = ACTION_ICON[action];
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-lg", ACTION_TILE[action], size === "md" ? "size-9" : "size-7")} aria-hidden>
      <Icon className={size === "md" ? "size-[18px]" : "size-4"} />
    </span>
  );
}

/** Selo do valor CIVIL (o mesmo do BP Awards) com o nome. */
export function CivilSeal({ value, compact, className }: { value: CivilValueKey; compact?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5 rounded-full bg-[#04202f] py-0.5 pl-0.5 pr-2.5 text-xs font-semibold text-white", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={awardSealSrc(value)} alt="" className="size-6 shrink-0 object-contain" />
      <span className="truncate">{compact ? CIVIL_LABEL[value].split(" ")[0] : CIVIL_LABEL[value]}</span>
    </span>
  );
}

/** Posição no ranking: coroa para o 1º, medalha para 2º e 3º, número para o resto. */
export function PositionMark({ position }: { position: number }) {
  if (position <= 3) {
    const tone = position === 1 ? "bg-[#f6dfae] text-[#5c4210]" : position === 2 ? "bg-[#e6ecef] text-[#3b5560]" : "bg-[#f3e1d3] text-[#7a4a26]";
    const Icon = position === 1 ? Crown : Medal;
    return (
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", tone)} aria-label={`${position}º lugar`}>
        <Icon className="size-[18px]" aria-hidden />
      </span>
    );
  }
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#f4f8f9] text-sm font-bold tabular-nums text-[#3b5560]" aria-label={`${position}º lugar`}>
      {position}
    </span>
  );
}

export function points(value: number): string {
  return `${value.toLocaleString("pt-BR")} ${value === 1 ? "ponto" : "pontos"}`;
}

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "short" }).replace(".", "");
}

/** Barra de progresso fina (missões e medalhas). */
export function ProgressBar({ value, total, done, className }: { value: number; total: number; done?: boolean; className?: string }) {
  const percent = total ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return (
    <span className={cn("block h-1.5 overflow-hidden rounded-full bg-[#e6eef1]", className)} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(value, total)}>
      <span className={cn("block h-full rounded-full transition-[width]", done ? "bg-[#1d9a63]" : "bg-[#347796]")} style={{ width: `${percent}%` }} />
    </span>
  );
}
