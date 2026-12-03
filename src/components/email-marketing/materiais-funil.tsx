"use client";

import type { ReactNode } from "react";
import { ArrowDown, Bot, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface EtapaFunil {
  id: string;
  rotulo: string;
  valor: number;
  icone: LucideIcon;
  /** Texto do title ao passar o mouse. */
  dica?: string;
}

const pct = (n: number, base: number) => (base > 0 ? Math.round((n / base) * 100) : 0);

/**
 * Funil por etapas, numa cor só (é a mesma grandeza caindo de etapa em etapa): barra proporcional à
 * primeira etapa, número e % sobre o início, e entre as etapas quantos seguiram da anterior.
 */
export function Funil({
  titulo,
  subtitulo,
  icone,
  etapas,
  nota,
  acao,
  vazio,
}: {
  titulo: string;
  subtitulo?: ReactNode;
  icone?: ReactNode;
  etapas: EtapaFunil[];
  /** Linha no rodapé (ex.: acessos de robô fora da conta). */
  nota?: ReactNode;
  acao?: ReactNode;
  vazio?: string;
}) {
  const base = etapas[0]?.valor ?? 0;
  return (
    <section className="flex flex-col overflow-hidden rounded-lg border border-[#dce9eb] bg-white shadow-sm">
      <header className="flex items-start gap-3 border-b border-[#eaf2f5] px-4 py-3">
        {icone}
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-[#0d2a38]">{titulo}</h3>
          {subtitulo && <div className="mt-0.5 text-xs text-[#5a717b]">{subtitulo}</div>}
        </div>
        {acao}
      </header>
      {base === 0 && vazio ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">{vazio}</p>
      ) : (
        <ol className="flex-1 px-4 py-3">
          {etapas.map((etapa, i) => {
            const anterior = etapas[i - 1];
            const largura = base ? Math.max((etapa.valor / base) * 100, etapa.valor ? 2 : 0) : 0;
            const Icone = etapa.icone;
            return (
              <li key={etapa.id}>
                {anterior &&
                  (anterior.valor ? (
                    <p className="flex items-center gap-1.5 py-1 pl-[38px] text-xs text-[#5a717b]">
                      <ArrowDown className="size-3" aria-hidden />
                      {pct(etapa.valor, anterior.valor)}% seguiram
                    </p>
                  ) : (
                    <span className="block h-3" aria-hidden />
                  ))}
                <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-2.5" title={etapa.dica}>
                  <span className="flex size-7 items-center justify-center rounded-md bg-[#eaf2f5] text-[#285f7a]">
                    <Icone className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm text-[#0d2a38]">{etapa.rotulo}</p>
                    <span className="mt-1 block h-2.5 overflow-hidden rounded-full bg-[#eef4f6]">
                      <span
                        className={cn("block h-full rounded-full transition-[width]", i === 0 ? "bg-[#9cc3d6]" : "bg-[#347796]")}
                        style={{ width: `${largura}%` }}
                      />
                    </span>
                  </div>
                  <div className="w-16 text-right">
                    <p className="text-lg font-semibold leading-tight tabular-nums text-[#0d2a38]">{etapa.valor.toLocaleString("pt-BR")}</p>
                    {i > 0 && <p className="text-xs tabular-nums text-[#5a717b]">{pct(etapa.valor, base)}%</p>}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {nota && (
        <p className="flex items-start gap-2 border-t border-[#eaf2f5] bg-[#f7fafb] px-4 py-2.5 text-xs text-[#3b5560]">
          <Bot className="mt-0.5 size-3.5 shrink-0 text-[#3e84a8]" />
          <span>{nota}</span>
        </p>
      )}
    </section>
  );
}
