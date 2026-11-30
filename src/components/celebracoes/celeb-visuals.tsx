"use client";

import { Cake, Handshake, Megaphone, PartyPopper, Sparkles, Trophy, type LucideIcon } from "lucide-react";
import { EmployeeAvatar } from "@/components/ferias/employee-avatar";
import { GOLD, NAVY } from "@/components/inicio/celebration-social";
import { CELEBRATION_PRAISES, type CelebrationPraiseKey } from "@/lib/inicio/celebrations";
import { awardSealSrc } from "@/lib/rh/bp-awards/types";
import { isMilestone } from "@/lib/celebracoes/rules";
import type { MuralItem, MuralPerson } from "@/lib/celebracoes/types";
import { cn } from "@/lib/utils";

/** Visual comum do mural de celebrações (página, cartão, janela e gestão). */

export const CARD = "rounded-2xl border border-[#e1ebee] bg-white shadow-[0_1px_3px_rgba(4,32,47,0.05)]";
export const INK = "text-[#0d2a38]";
export const MUTED = "text-[#5a717b]";
export const PRIMARY = "bg-[#0f5f70] text-white hover:bg-[#0c5262]";
export const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]";

const firstName = (name: string) => name.split(" ")[0] ?? name;
const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/** Selo do tipo: ícone + rótulo curto, na cor de cada tipo. */
export const TYPE_STYLE: Record<string, { label: string; icon: LucideIcon; className: string }> = {
  aniversario: { label: "Aniversário", icon: Cake, className: "bg-[#fbefd6] text-[#7a5a1e] ring-[#f1dcb0]" },
  empresa: { label: "Tempo de casa", icon: Trophy, className: "bg-[#fbefd6] text-[#7a5a1e] ring-[#f1dcb0]" },
  boas_vindas: { label: "Boas-vindas", icon: Handshake, className: "bg-[#e8f8f8] text-[#1d5670] ring-[#bfe8e9]" },
  conquista: { label: "Conquista", icon: Trophy, className: "bg-[#eef1f8] text-[#48466e] ring-[#d9dcea]" },
  aviso: { label: "Aviso", icon: Megaphone, className: "bg-[#f1f5f6] text-[#3b5560] ring-[#dfe8eb]" },
  outro: { label: "Celebração", icon: PartyPopper, className: "bg-[#fdf0f3] text-[#9b3654] ring-[#f6d3dc]" },
  reconhecimento: { label: "Reconhecimento", icon: Sparkles, className: "bg-[#eaf4ee] text-[#2f6b47] ring-[#cfe6d7]" },
};

export function typeKey(item: Pick<MuralItem, "type" | "topic">): string {
  return item.type === "post" ? (item.topic ?? "outro") : item.type;
}

export function TypeBadge({ item, className }: { item: Pick<MuralItem, "type" | "topic">; className?: string }) {
  const style = TYPE_STYLE[typeKey(item)] ?? TYPE_STYLE.outro;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", style.className, className)}>
      <style.icon className="size-3.5" aria-hidden />
      {style.label}
    </span>
  );
}

/** "Aniversariante do dia", "5 anos de casa", "Chegou ao time". */
export function dateCaption(item: Pick<MuralItem, "type" | "years">): string {
  if (item.type === "aniversario") return "Aniversário";
  if (item.type === "empresa") return item.years ? `${item.years} ${plural(item.years, "ano", "anos")} de casa` : "Tempo de casa";
  return "Chegou ao time";
}

export function MilestoneMark({ years }: { years: number | null }) {
  if (!isMilestone(years)) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold text-[#5c4210]" style={{ backgroundColor: "#f6dfae" }}>
      <Sparkles className="size-3.5" aria-hidden />
      Marco de {years} {plural(years ?? 0, "ano", "anos")}
    </span>
  );
}

/** Selos CIVIL escolhidos por quem publicou. */
export function CivilChips({ values, className }: { values: CelebrationPraiseKey[]; className?: string }) {
  if (!values.length) return null;
  return (
    <span className={cn("flex flex-wrap gap-1.5", className)}>
      {values.map((key) => (
        <span key={key} className="inline-flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-xs font-semibold text-white" style={{ backgroundColor: NAVY }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={awardSealSrc(key)} alt="" className="size-6 object-contain" />
          {CELEBRATION_PRAISES.find((praise) => praise.key === key)?.label ?? key}
        </span>
      ))}
    </span>
  );
}

export function PersonFace({ person, size = "md", className }: { person: MuralPerson; size?: "sm" | "md" | "lg"; className?: string }) {
  const box = size === "lg" ? "h-12 w-12" : size === "md" ? "h-10 w-10" : "h-7 w-7";
  return <EmployeeAvatar name={person.name} avatarUrl={person.avatarUrl} className={cn(box, className)} />;
}

/** Fotos empilhadas de quem foi celebrado. */
export function FacePile({ people, max = 4 }: { people: MuralPerson[]; max?: number }) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <span className="flex items-center">
      {shown.map((person, index) => (
        <EmployeeAvatar key={person.id} name={person.name} avatarUrl={person.avatarUrl} className={cn("h-7 w-7 ring-2 ring-white", index > 0 && "-ml-2")} fallbackClassName="text-[10px]" />
      ))}
      {rest > 0 && <span className={cn("ml-1 text-xs font-semibold tabular-nums", MUTED)}>+{rest}</span>}
    </span>
  );
}

/** Cartão das datas sem arte do Marketing: a mesma linguagem marinho e dourado das peças. */
export function DateFallback({ item, compact = false }: { item: MuralItem; compact?: boolean }) {
  const person = item.celebrated[0];
  if (!person) return null;
  const title = item.type === "boas_vindas" ? "Seja bem-vindo(a)," : "Parabéns,";
  const line =
    item.type === "aniversario"
      ? "Que este novo ciclo seja repleto de realizações."
      : item.type === "empresa"
        ? `${dateCaption(item)} fazendo parte do nosso time.`
        : `${person.position ?? "Nova pessoa"}${person.department ? ` · ${person.department}` : ""}`;
  return (
    <div className={cn("relative flex items-center gap-5 overflow-hidden rounded-xl text-white", compact ? "p-5" : "min-h-[220px] p-6 sm:p-8")} style={{ backgroundColor: NAVY }}>
      <svg aria-hidden viewBox="0 0 400 220" className="pointer-events-none absolute inset-0 h-full w-full" fill="none" preserveAspectRatio="none">
        <path d="M-20 180 C 120 150, 260 200, 420 120" stroke={GOLD} strokeOpacity="0.45" strokeWidth="1" />
        <path d="M-20 205 C 140 175, 280 225, 420 150" stroke={GOLD} strokeOpacity="0.3" strokeWidth="1" />
        <path d="M250 -20 C 300 30, 360 50, 420 46" stroke={GOLD} strokeOpacity="0.3" strokeWidth="1" />
      </svg>
      <EmployeeAvatar
        name={person.name}
        avatarUrl={person.avatarUrl}
        className={cn("relative shrink-0 rounded-xl ring-2 ring-offset-4 ring-offset-[#0D1E2E]", compact ? "h-16 w-16" : "h-24 w-24 sm:h-28 sm:w-28")}
        fallbackClassName="rounded-xl bg-[#16324a] text-2xl text-white"
      />
      <div className="relative min-w-0">
        <p className={cn("font-semibold leading-tight", compact ? "text-xl" : "text-2xl sm:text-3xl")}>
          {title}
          <span className="block" style={{ color: GOLD }}>
            {firstName(person.name)}!
          </span>
        </p>
        <span className="mt-3 block h-px w-10" style={{ backgroundColor: GOLD }} />
        <p className="mt-3 max-w-[34ch] text-sm leading-relaxed text-white/85">{line}</p>
      </div>
    </div>
  );
}
