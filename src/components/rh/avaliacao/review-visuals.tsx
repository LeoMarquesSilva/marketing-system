"use client";

import { CheckCircle2, CircleDashed, Crown, PencilLine, type LucideIcon } from "lucide-react";
import { CIVIL_LABELS, civilSealSrc, type CivilKey } from "@/lib/rh/pdi/civil";
import { conceptFor, formatScore } from "@/lib/rh/avaliacao/rules";
import { REVIEW_STATUS_LABELS, type ReviewStatus, type ScaleLevel, type StepState } from "@/lib/rh/avaliacao/types";
import { cn } from "@/lib/utils";
import { Hint } from "../hint";

export const CARD = "rounded-2xl border border-[#e1ebee] bg-white shadow-[0_1px_3px_rgba(4,32,47,0.05)]";
export const INK = "text-[#0d2a38]";
export const BODY = "text-[#3b5560]";
export const MUTED = "text-[#5a717b]";
export const HERO_GLOW =
  "pointer-events-none absolute -right-32 -top-40 h-80 w-[44rem] rounded-full bg-[radial-gradient(closest-side,#dcf1f1,rgba(220,241,241,0))]";
export const PRIMARY = "bg-[#0f5f70] text-white hover:bg-[#0c5262]";

/** Selo do valor CIVIL (e coroa para os critérios de liderança). */
export function ValueMark({ value, size = "md", className }: { value: CivilKey; size?: "sm" | "md" | "lg"; className?: string }) {
  const src = civilSealSrc(value);
  const box = size === "sm" ? "size-5" : size === "md" ? "size-8" : "size-11";
  return (
    <Hint label={CIVIL_LABELS[value]}>
      <span className={cn("grid shrink-0 place-items-center rounded-lg bg-[#0f1f2e] p-0.5", box, className)} aria-label={CIVIL_LABELS[value]}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="size-full object-contain" />
        ) : (
          <Crown className={cn("text-[#E1B16D]", size === "sm" ? "size-3" : "size-4")} aria-hidden />
        )}
      </span>
    </Hint>
  );
}

const STEP: Record<StepState, { label: string; icon: LucideIcon; className: string }> = {
  pendente: { label: "Não começou", icon: CircleDashed, className: "bg-[#f1f5f6] text-[#5a717b] ring-[#dfe8eb]" },
  rascunho: { label: "Em rascunho", icon: PencilLine, className: "bg-amber-50 text-amber-800 ring-amber-200" },
  enviada: { label: "Enviada", icon: CheckCircle2, className: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
};

export function StepPill({ state, label, className }: { state: StepState; label?: string; className?: string }) {
  const style = STEP[state];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1", style.className, className)}>
      <style.icon className="size-3.5" aria-hidden />
      {label ? `${label}: ${style.label.toLowerCase()}` : style.label}
    </span>
  );
}

const STATUS_TONE: Record<ReviewStatus, string> = {
  rascunho: "bg-[#f1f5f6] text-[#3b5560] ring-[#dfe8eb]",
  avaliacao: "bg-[#e8f8f8] text-[#1d5670] ring-[#a9e2e3]",
  calibracao: "bg-violet-50 text-violet-800 ring-violet-200",
  resultados: "bg-amber-50 text-amber-800 ring-amber-200",
  encerrado: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};

export function CycleStatusBadge({ status, className }: { status: ReviewStatus; className?: string }) {
  return <span className={cn("inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1", STATUS_TONE[status], className)}>{REVIEW_STATUS_LABELS[status]}</span>;
}

/** Cor de cada conceito da escala (1 a 4): do vermelho suave ao verde. */
const LEVEL_TONE = [
  "bg-rose-50 text-rose-800 ring-rose-200",
  "bg-amber-50 text-amber-800 ring-amber-200",
  "bg-[#e8f8f8] text-[#1d5670] ring-[#a9e2e3]",
  "bg-emerald-50 text-emerald-800 ring-emerald-200",
];

export function levelTone(value: number, scale: ScaleLevel[]): string {
  const index = Math.max(0, scale.findIndex((level) => level.value === value));
  return LEVEL_TONE[Math.min(LEVEL_TONE.length - 1, Math.round((index / Math.max(1, scale.length - 1)) * (LEVEL_TONE.length - 1)))];
}

export function ConceptPill({ score, scale, showScore = true, className }: { score: number | null; scale: ScaleLevel[]; showScore?: boolean; className?: string }) {
  const level = conceptFor(score, scale);
  if (!level || score === null) return <span className={cn("text-xs", MUTED)}>Sem nota</span>;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1", levelTone(level.value, scale), className)}>
      {level.label}
      {showScore && <span className="font-normal tabular-nums opacity-80">{formatScore(score)}</span>}
    </span>
  );
}

/** Barra de nota na escala (1 a 4), com marca opcional de referência (autoavaliação, ano anterior). */
export function ScoreBar({
  value,
  max = 4,
  marker,
  markerLabel,
  tone = "primary",
  className,
}: {
  value: number | null;
  max?: number;
  marker?: number | null;
  markerLabel?: string;
  tone?: "primary" | "muted";
  className?: string;
}) {
  const pct = (score: number) => `${Math.max(0, Math.min(100, (score / max) * 100))}%`;
  return (
    <span className={cn("relative block h-2 overflow-visible rounded-full bg-[#e9f0f2]", className)}>
      {value !== null && (
        <span
          className={cn("block h-full rounded-full", tone === "primary" ? "bg-[linear-gradient(90deg,#2bb3b1,#0f6f80)]" : "bg-[#b9c8cd]")}
          style={{ width: pct(value) }}
        />
      )}
      {typeof marker === "number" && (
        <Hint label={markerLabel ? `${markerLabel}: ${formatScore(marker)}` : formatScore(marker)}>
          <span className="absolute top-1/2 h-3.5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#E1B16D] ring-2 ring-white" style={{ left: pct(marker) }} />
        </Hint>
      )}
    </span>
  );
}

/** Quebra o nome do valor em até duas linhas equilibradas ("Inteligência" / "em resultados"). */
function labelLines(label: string): string[] {
  const words = label.split(" ");
  if (words.length < 2) return [label];
  let best = [label];
  let bestGap = Infinity;
  for (let cut = 1; cut < words.length; cut += 1) {
    const first = words.slice(0, cut).join(" ");
    const second = words.slice(cut).join(" ");
    const gap = Math.abs(first.length - second.length);
    if (gap < bestGap) {
      bestGap = gap;
      best = [first, second];
    }
  }
  return best;
}

/** Gráfico de teia por valor CIVIL (SVG próprio, sem biblioteca). */
export function RadarChart({
  axes,
  series,
  max = 4,
  size = 360,
}: {
  axes: Array<{ key: CivilKey; label: string }>;
  series: Array<{ label: string; color: string; values: Array<number | null>; dashed?: boolean }>;
  max?: number;
  size?: number;
}) {
  if (axes.length < 3) return null;
  // Mais larga que alta: os nomes ficam dos lados; em cima e embaixo basta uma linha de folga.
  const width = size;
  const height = Math.round(size * 0.7);
  const cx = width / 2;
  const cy = height / 2 + 8;
  const radius = size / 2 - 92;
  const point = (index: number, value: number) => {
    const angle = (Math.PI * 2 * index) / axes.length - Math.PI / 2;
    const r = (Math.max(0, Math.min(max, value)) / max) * radius;
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)] as const;
  };
  const rings = Array.from({ length: max }, (_, index) => index + 1);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="mx-auto block w-full max-w-[380px]" role="img" aria-label="Notas por valor CIVIL">
      {rings.map((ring) => (
        <polygon
          key={ring}
          points={axes.map((_, index) => point(index, ring).join(",")).join(" ")}
          fill={ring === max ? "#f7fbfc" : "none"}
          stroke="#e1ebee"
          strokeWidth={1}
        />
      ))}
      {axes.map((axis, index) => {
        const [x, y] = point(index, max);
        const [lx, ly] = point(index, max + 0.45);
        // Rótulo para fora do desenho: à direita alinha no início, à esquerda no fim; no máximo duas linhas.
        const anchor = lx > cx + 8 ? "start" : lx < cx - 8 ? "end" : "middle";
        const lines = labelLines(axis.label);
        const above = ly < cy - 8 && anchor === "middle";
        return (
          <g key={axis.key}>
            <line x1={cx} y1={cy} x2={x} y2={y} stroke="#e1ebee" />
            <text x={lx} y={ly} textAnchor={anchor} dominantBaseline="middle" className="fill-[#3b5560] text-xs font-medium">
              {lines.map((line, lineIndex) => (
                <tspan key={lineIndex} x={lx} dy={lineIndex === 0 ? `${-(lines.length - 1) * (above ? 1.1 : 0.55)}em` : "1.1em"}>
                  {line}
                </tspan>
              ))}
            </text>
          </g>
        );
      })}
      {series.map((item) => {
        const points = item.values.map((value, index) => (value === null ? null : point(index, value)));
        if (points.some((p) => p === null)) return null;
        return (
          <g key={item.label}>
            <polygon
              points={points.map((p) => (p as readonly number[]).join(",")).join(" ")}
              fill={item.dashed ? "none" : `${item.color}26`}
              stroke={item.color}
              strokeWidth={2}
              strokeDasharray={item.dashed ? "4 4" : undefined}
            />
            {points.map((p, index) => (
              <circle key={index} cx={(p as readonly number[])[0]} cy={(p as readonly number[])[1]} r={3} fill={item.color} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export function LegendDot({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs", MUTED)}>
      <span className={cn("h-1.5 w-4 rounded-full", dashed && "border-t-2 border-dashed bg-transparent")} style={dashed ? { borderColor: color } : { background: color }} aria-hidden />
      {label}
    </span>
  );
}

/** Prazo: "até 21/11" ou "vence hoje" ou "venceu em 16/11". */
export function dueText(due: string, today: string): { label: string; late: boolean } {
  const [, m, d] = due.split("-");
  if (due === today) return { label: "vence hoje", late: false };
  if (due < today) return { label: `venceu em ${d}/${m}`, late: true };
  return { label: `até ${d}/${m}`, late: false };
}

export { formatScore };
