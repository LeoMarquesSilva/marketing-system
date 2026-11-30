"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ChipDeFiltro<T extends string> {
  valor: T;
  rotulo: string;
  icone: LucideIcon;
  contagem: number;
  dica: string;
  /** O mais grave (falta no VIOS, sem titular): vermelho-escuro quando ligado, como "Demanda de risco" na Vistagem. */
  grave?: boolean;
}

/** Os motivos em chips com a contagem; clicar filtra, clicar de novo volta a mostrar tudo. "Todos" vem primeiro. */
export function ChipsDeFiltro<T extends string>({
  valor,
  chips,
  total,
  onChange,
  rotulo = "Filtrar por motivo",
}: {
  valor: T | "";
  chips: ChipDeFiltro<T>[];
  total: number;
  onChange: (valor: T | "") => void;
  rotulo?: string;
}) {
  const classe = (ativo: boolean, grave?: boolean) =>
    cn(
      "inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-sm transition-colors duration-150",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]/50",
      ativo
        ? grave
          ? "border-[#8f1d26] bg-[#8f1d26] font-medium text-white"
          : "border-[#347796] bg-[#347796] font-medium text-white"
        : "border-input bg-white text-muted-foreground hover:bg-[#47cdd0]/10 hover:text-foreground"
    );
  const contagem = (n: number, ativo: boolean) => (
    <span className={cn("rounded-full px-1.5 text-xs font-semibold tabular-nums", ativo ? "bg-white/20 text-white" : "bg-[#eef3f5] text-foreground/70")}>{n}</span>
  );
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap items-center gap-1.5">
      <button type="button" aria-pressed={!valor} onClick={() => onChange("")} className={classe(!valor)}>
        Todos
        {contagem(total, !valor)}
      </button>
      {chips.map((c) => {
        const ativo = valor === c.valor;
        const Icone = c.icone;
        return (
          <button key={c.valor} type="button" aria-pressed={ativo} title={ativo ? "Clique de novo para mostrar todos" : c.dica} onClick={() => onChange(ativo ? "" : c.valor)} className={classe(ativo, c.grave)}>
            <Icone className={cn("size-4", !ativo && (c.grave ? "text-[#8f1d26]" : "text-[#3e84a8]"))} aria-hidden />
            {c.rotulo}
            {contagem(c.contagem, ativo)}
          </button>
        );
      })}
    </div>
  );
}
