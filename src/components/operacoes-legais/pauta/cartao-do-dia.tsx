"use client";

import type { LucideIcon } from "lucide-react";
import { CircleCheck, Repeat, TriangleAlert, UserRoundX, VideoOff } from "lucide-react";
import { ALERTAS_DO_VIOS, somarDias } from "@/lib/audiencias/agenda";
import type { AlertaAudiencia, Audiencia, PessoaPauta } from "@/lib/audiencias/tipos";
import { cn } from "@/lib/utils";
import { Avatar, diaCurto, hora } from "./comum";

/** Uma audiência com os alertas dela (calculados uma vez por tela). */
export interface ComAlertas {
  aud: Audiencia;
  alertas: AlertaAudiencia[];
}

/** O que pede atenção num dia, para o cartão do topo (só o que tem; sem nada, "Tudo em ordem"). */
export function pendenciasDoDia(itens: ComAlertas[]): { icone: LucideIcon; texto: string; grave: boolean }[] {
  const n = (f: (al: AlertaAudiencia) => boolean) => itens.filter((x) => x.alertas.some(f)).length;
  const semTitular = n((al) => al.tipo === "sem_titular" || al.tipo === "recusou");
  const conflito = n((al) => al.tipo === "choque" || al.tipo === "deslocamento");
  const vios = n((al) => ALERTAS_DO_VIOS.includes(al.tipo));
  const semLink = n((al) => al.tipo === "sem_link");
  return [
    semTitular ? { icone: UserRoundX, texto: `${semTitular} sem titular`, grave: true } : null,
    conflito ? { icone: TriangleAlert, texto: `${conflito} com conflito`, grave: true } : null,
    vios ? { icone: Repeat, texto: `${vios} a conferir no VIOS`, grave: true } : null,
    semLink ? { icone: VideoOff, texto: `${semLink} sem link`, grave: false } : null,
  ].filter((p): p is { icone: LucideIcon; texto: string; grave: boolean } => Boolean(p));
}

/**
 * Cartão de um dia no topo: quantas audiências, a primeira e a última hora, quem vai (fotos dos titulares) e o que
 * pede atenção. O primeiro dia (hoje, em geral) vem em azul-marinho, como a faixa do modal. Clicar leva ao dia na lista.
 */
export function CartaoDoDia({
  dia,
  itens,
  hoje,
  pessoas,
  destaque = false,
  carregando,
  aoClicar,
  rotulo: rotuloDado,
}: {
  dia: string;
  itens: ComAlertas[];
  hoje: string;
  pessoas: Map<string, PessoaPauta>;
  destaque?: boolean;
  carregando: boolean;
  aoClicar: () => void;
  /** Rótulo do alto do cartão; sem ele, "Hoje", "Amanhã" ou "Próximo dia". */
  rotulo?: string;
}) {
  const designadas = itens.filter((x) => x.aud.situacao === "designada").sort((a, b) => a.aud.inicio.localeCompare(b.aud.inicio));
  const comHora = designadas.filter((x) => hora(x.aud.inicio) !== "--:--");
  const titulares = [...new Set(designadas.map((x) => x.aud.titularId).filter((id): id is string => Boolean(id)))].map((id) => pessoas.get(id)).filter((p): p is PessoaPauta => Boolean(p));
  const pendencias = pendenciasDoDia(itens);
  const rotulo = rotuloDado ?? (dia === hoje ? "Hoje" : dia === somarDias(hoje, 1) ? "Amanhã" : "Próximo dia");
  const escuro = destaque;
  return (
    <button
      type="button"
      onClick={aoClicar}
      disabled={!designadas.length && !itens.length}
      title={itens.length ? "Ir para este dia na lista" : undefined}
      className={cn(
        "group flex min-w-0 flex-col rounded-lg border p-4 text-left transition-[box-shadow,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0] disabled:cursor-default",
        escuro ? "border-[#10293a] bg-[#10293a] text-white hover:bg-[#143247]" : "border-[#dce9eb] bg-white shadow-[0_1px_2px_rgba(16,41,58,0.05)] hover:bg-[#f6fafb]"
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <p className={cn("text-xs font-semibold uppercase", escuro ? "text-[#47cdd0]" : "text-[#285f7a]")}>{rotulo}</p>
        <p className={cn("text-xs capitalize", escuro ? "text-white/70" : "text-muted-foreground")}>{diaCurto(dia)}</p>
      </div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div>
          <p className={cn("text-[2rem] font-semibold leading-none tabular-nums", escuro ? "text-white" : "text-[#10293a]")}>{carregando ? "—" : designadas.length}</p>
          <p className={cn("mt-1 text-xs", escuro ? "text-white/70" : "text-muted-foreground")}>
            {carregando
              ? "Carregando…"
              : !designadas.length
                ? "Nenhuma audiência"
                : comHora.length
                  ? `${designadas.length === 1 ? "audiência" : "audiências"} · ${hora(comHora[0]!.aud.inicio)}${comHora.length > 1 ? ` a ${hora(comHora[comHora.length - 1]!.aud.inicio)}` : ""}`
                  : designadas.length === 1
                    ? "audiência"
                    : "audiências"}
          </p>
        </div>
        {titulares.length ? (
          <div className="flex shrink-0 -space-x-2" aria-label={`Quem vai: ${titulares.map((p) => p.nomeCurto).join(", ")}`}>
            {titulares.slice(0, 5).map((p) => (
              <Avatar key={p.id} pessoa={p} className={cn("size-8 ring-2", escuro ? "ring-[#10293a]" : "ring-white")} />
            ))}
            {titulares.length > 5 ? (
              <span className={cn("grid size-8 place-items-center rounded-full text-xs font-semibold ring-2", escuro ? "bg-white/15 text-white ring-[#10293a]" : "bg-[#eef3f5] text-foreground/70 ring-white")}>
                +{titulares.length - 5}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      {!carregando && designadas.length ? (
        <div className={cn("mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t pt-2.5 text-xs", escuro ? "border-white/15" : "border-[#eef3f5]")}>
          {pendencias.length ? (
            pendencias.map((p) => (
              <span key={p.texto} className={cn("inline-flex items-center gap-1 font-medium", p.grave ? (escuro ? "text-[#ffb4b4]" : "text-red-700") : escuro ? "text-[#ffd98a]" : "text-amber-800")}>
                <p.icone className="size-3.5" aria-hidden />
                {p.texto}
              </span>
            ))
          ) : (
            <span className={cn("inline-flex items-center gap-1", escuro ? "text-[#8fe3c5]" : "text-emerald-700")}>
              <CircleCheck className="size-3.5" aria-hidden />
              Tudo em ordem
            </span>
          )}
        </div>
      ) : null}
    </button>
  );
}
