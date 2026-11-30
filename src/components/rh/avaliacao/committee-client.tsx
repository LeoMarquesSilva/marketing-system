"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, Loader2, Lock, LockOpen, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { formatScore } from "@/lib/rh/avaliacao/rules";
import type { CommitteeDetail, CommitteeRow, CycleCriterion } from "@/lib/rh/avaliacao/types";
import { cn } from "@/lib/utils";
import { Hint } from "../hint";
import { PersonPhoto } from "../pdi/pdi-visuals";
import { BODY, CARD, ConceptPill, CycleStatusBadge, HERO_GLOW, INK, MUTED, PRIMARY, ScoreBar, StepPill, ValueMark, levelTone } from "./review-visuals";

type Adjust = { row: CommitteeRow; criterion: CycleCriterion; current: number | null };

export function CommitteeClient({ detail: initial }: { detail: CommitteeDetail }) {
  const [detail, setDetail] = useState(initial);
  const isHr = detail.viewer_is_hr;
  const [open, setOpen] = useState<string | null>(null);
  const [comment, setComment] = useState<string | null>(null);
  const [adjust, setAdjust] = useState<Adjust | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const { committee, cycle } = detail;
  const max = cycle.scale[cycle.scale.length - 1]?.value ?? 4;
  const criteriaById = useMemo(() => new Map(detail.criteria.map((criterion) => [criterion.id, criterion])), [detail.criteria]);

  async function reload() {
    const response = await fetch(`/api/avaliacao/comites/${committee.id}`);
    if (response.ok) setDetail((await response.json()) as CommitteeDetail);
  }

  async function saveAdjust() {
    if (!adjust || score === null) return;
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/avaliacao/comites/${committee.id}/calibrar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ participant_id: adjust.row.participant.id, criterion_id: adjust.criterion.id, score, note }),
    });
    const body = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(body.error ?? "Não foi possível ajustar a nota.");
      return;
    }
    setAdjust(null);
    await reload();
  }

  async function setStatus(status: "aberto" | "encerrado") {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/avaliacao/comites/${committee.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const body = await response.json().catch(() => ({}));
    setBusy(false);
    setClosing(false);
    if (!response.ok) setError(body.error ?? "Não foi possível mudar o comitê.");
    else await reload();
  }

  const calibrated = detail.rows.reduce((total, row) => total + row.answers.filter((answer) => answer.original !== null).length, 0);

  return (
    <div className="space-y-6">
      <Link href="/avaliacao" className={cn("inline-flex items-center gap-1.5 text-sm font-medium hover:underline", MUTED)}>
        <ArrowLeft className="size-4" aria-hidden />
        Minhas avaliações
      </Link>

      <header className={cn(CARD, "relative overflow-clip")}>
        <div aria-hidden className={HERO_GLOW} />
        <div className="relative flex flex-col gap-5 px-6 py-6 lg:flex-row lg:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <span className="hidden size-14 shrink-0 place-items-center rounded-2xl bg-violet-50 text-violet-700 sm:grid">
              <Scale className="size-7" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-[#3e84a8]">
                Comitê de calibração · {cycle.name}
                <CycleStatusBadge status={cycle.status} />
              </p>
              <h1 className={cn("mt-1 line-clamp-2 text-xl font-semibold leading-tight sm:text-2xl", INK)}>{committee.name}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <span className={cn("flex items-center gap-2 text-sm", MUTED)}>
                  <PersonPhoto person={committee.facilitator} size="xs" />
                  Facilitador: {committee.facilitator?.name ?? "–"}
                </span>
                {committee.members.length > 0 && (
                  <span className="flex -space-x-2">
                    {committee.members.map((member) => (
                      <PersonPhoto key={member.id} person={member} size="xs" className="ring-2 ring-white" />
                    ))}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {committee.status === "encerrado" ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-700 ring-1 ring-emerald-200">
                  <Lock className="size-4" aria-hidden />
                  Comitê encerrado
                </span>
                {isHr && cycle.status === "calibracao" && (
                  <Button variant="outline" onClick={() => setStatus("aberto")} disabled={busy}>
                    <LockOpen className="size-4" aria-hidden />
                    Reabrir
                  </Button>
                )}
              </>
            ) : detail.can_calibrate ? (
              closing ? (
                <span className="flex flex-wrap items-center gap-2 text-sm">
                  <span className={cn("font-medium", INK)}>Encerrar? As notas calibradas viram o resultado.</span>
                  <Button variant="ghost" size="sm" onClick={() => setClosing(false)} disabled={busy}>
                    Voltar
                  </Button>
                  <Button size="sm" onClick={() => setStatus("encerrado")} disabled={busy} className={PRIMARY}>
                    {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Lock className="size-4" aria-hidden />}
                    Encerrar
                  </Button>
                </span>
              ) : (
                <Button onClick={() => setClosing(true)} className={cn("h-10 rounded-xl", PRIMARY)}>
                  <Lock className="size-4" aria-hidden />
                  Encerrar comitê
                </Button>
              )
            ) : (
              <span className={cn("text-sm", MUTED)}>{cycle.status === "calibracao" ? "Só o facilitador ajusta as notas." : "A calibração abre quando o RH passar o ciclo para a etapa de calibração."}</span>
            )}
          </div>
        </div>
      </header>

      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
        <div className={cn(CARD, "p-4 md:p-5")}>
          <p className={cn("text-sm", MUTED)}>Pessoas em pauta</p>
          <p className={cn("text-2xl font-semibold tabular-nums", INK)}>{detail.rows.length}</p>
        </div>
        <div className={cn(CARD, "order-last col-span-2 p-4 md:order-none md:col-span-1 md:p-5")}>
          <p className={cn("text-sm", MUTED)}>Média do grupo (gestores)</p>
          <p className={cn("flex items-center gap-2 text-2xl font-semibold tabular-nums", INK)}>
            {formatScore(detail.group_average)}
            <ConceptPill score={detail.group_average} scale={cycle.scale} showScore={false} />
          </p>
        </div>
        <div className={cn(CARD, "p-4 md:p-5")}>
          <p className={cn("text-sm", MUTED)}>Notas ajustadas</p>
          <p className={cn("text-2xl font-semibold tabular-nums", INK)}>{calibrated}</p>
        </div>
      </div>

      {detail.managers.length > 0 && (
        <section className={cn(CARD, "space-y-3 p-5")}>
          <div>
            <h2 className={cn("text-base font-semibold", INK)}>Média de cada gestor</h2>
            <p className={cn("text-sm", MUTED)}>Quem dá notas muito acima ou abaixo do grupo pede uma conversa antes de ajustar.</p>
          </div>
          <ul className="space-y-3">
            {detail.managers.map((item) => {
              const gap = item.average !== null && detail.group_average !== null ? item.average - detail.group_average : 0;
              return (
                <li key={item.manager.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                  <PersonPhoto person={item.manager} size="sm" />
                  <div className="min-w-0">
                    <p className={cn("truncate text-sm font-medium", INK)}>
                      {item.manager.name} <span className={cn("font-normal", MUTED)}>· {item.count} {item.count === 1 ? "pessoa" : "pessoas"}</span>
                    </p>
                    <ScoreBar value={item.average} max={max} marker={detail.group_average} markerLabel="Média do grupo" className="mt-1.5" />
                  </div>
                  <span className={cn("text-sm font-semibold tabular-nums", Math.abs(gap) >= 0.4 ? (gap > 0 ? "text-amber-700" : "text-rose-700") : INK)}>
                    {formatScore(item.average)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className={cn("text-base font-semibold", INK)}>Pauta</h2>
        <ul className="space-y-3">
          {detail.rows.map((row) => {
            const expanded = open === row.participant.id;
            return (
              <li key={row.participant.id} className={CARD}>
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? null : row.participant.id)}
                  aria-expanded={expanded}
                  className="flex w-full flex-wrap items-center gap-3 px-5 py-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
                >
                  <PersonPhoto person={row.participant.person} size="md" className="size-11 self-start sm:self-center" />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate font-semibold", INK)}>{row.participant.person.name}</span>
                    <span className={cn("block truncate text-xs", MUTED)}>
                      {row.participant.person.position ?? ""}
                      {row.participant.manager ? ` · gestor: ${row.participant.manager.name}` : ""}
                    </span>
                    {/* No celular a nota desce para baixo do nome, para o nome não sumir. */}
                    <span className="mt-2 flex flex-wrap items-center gap-2 sm:hidden">
                      {row.participant.manager_state === "enviada" ? (
                        <ConceptPill score={row.manager_average} scale={cycle.scale} />
                      ) : (
                        <StepPill state={row.participant.manager_state} label="Gestor" />
                      )}
                      {row.answers.some((answer) => answer.original !== null) && <Scale className="size-4 text-violet-700" aria-label="Nota ajustada" />}
                    </span>
                  </span>
                  <span className={cn("hidden text-xs sm:block", MUTED)}>
                    {row.participant.self_state === "enviada" ? `Autoavaliação ${formatScore(row.self_average)}` : "Sem autoavaliação"}
                  </span>
                  <span className="hidden items-center gap-3 sm:flex">
                    {row.participant.manager_state === "enviada" ? (
                      <ConceptPill score={row.manager_average} scale={cycle.scale} />
                    ) : (
                      <StepPill state={row.participant.manager_state} label="Gestor" />
                    )}
                    {row.answers.some((answer) => answer.original !== null) && (
                      <Hint label="Tem nota ajustada pelo comitê">
                        <Scale className="size-4 text-violet-700" aria-label="Nota ajustada" />
                      </Hint>
                    )}
                  </span>
                  <ChevronDown className={cn("size-4 shrink-0 self-start text-[#7b929c] transition-transform sm:self-center", expanded && "rotate-180")} aria-hidden />
                </button>
                {expanded && (
                  <div className="space-y-2 border-t border-[#eef3f5] px-5 py-4">
                    {row.participant.manager_state !== "enviada" && (
                      <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">O gestor ainda não enviou a avaliação desta pessoa.</p>
                    )}
                    <ul className="divide-y divide-[#f0f4f5]">
                      {row.answers.map((answer) => {
                        const criterion = criteriaById.get(answer.criterion_id);
                        if (!criterion) return null;
                        const commentKey = `${row.participant.id}:${answer.criterion_id}`;
                        const showComment = comment === commentKey;
                        return (
                          <li key={answer.criterion_id} className="grid gap-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <ValueMark value={criterion.civil_value} size="sm" />
                              <span className={cn("min-w-0 text-sm", BODY)}>
                                {criterion.name}
                                {answer.comment && (
                                  <button
                                    type="button"
                                    onClick={() => setComment(showComment ? null : commentKey)}
                                    aria-expanded={showComment}
                                    className={cn("ml-1.5 rounded text-xs underline decoration-dotted outline-none hover:text-[#1d5670] focus-visible:ring-2 focus-visible:ring-[#47cdd0]", MUTED)}
                                  >
                                    {showComment ? "esconder comentário" : "comentário"}
                                  </button>
                                )}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 pl-7 sm:pl-0">
                              <span className={cn("text-xs sm:w-24 sm:text-right", MUTED)}>auto {answer.self ?? "–"}</span>
                              {answer.original !== null && <span className="text-xs text-violet-700 line-through">{answer.original}</span>}
                              <button
                                type="button"
                                disabled={!detail.can_calibrate || answer.manager === null}
                                onClick={() => {
                                  setAdjust({ row, criterion, current: answer.manager });
                                  setScore(answer.manager);
                                  setNote("");
                                  setError(null);
                                }}
                                className={cn(
                                  "grid h-8 min-w-10 place-items-center rounded-lg px-2 text-sm font-bold tabular-nums ring-1 outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-[#47cdd0] enabled:hover:shadow-[0_0_0_3px_rgba(71,205,208,0.25)]",
                                  answer.manager !== null ? levelTone(answer.manager, cycle.scale) : "bg-[#f4f7f8] text-[#7b929c] ring-[#e1ebee]",
                                )}
                                aria-label={`Nota do gestor em ${criterion.name}: ${answer.manager ?? "sem nota"}${detail.can_calibrate ? ". Ajustar" : ""}`}
                              >
                                {answer.manager ?? "–"}
                              </button>
                            </div>
                            {showComment && (
                              <p className={cn("ml-7 whitespace-pre-line rounded-lg bg-[#f6f9fa] px-3 py-2 text-xs leading-5 sm:col-span-2", BODY)}>
                                <span className="font-semibold text-[#1d5670]">Gestor: </span>
                                {answer.comment}
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <Dialog open={Boolean(adjust)} onOpenChange={(value) => !value && setAdjust(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          {adjust && (
            <>
              <DialogHeader>
                <DialogTitle>Ajustar nota</DialogTitle>
                <DialogDescription>
                  {adjust.criterion.name} · {adjust.row.participant.person.name}. A nota do gestor era {adjust.current ?? "–"}.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div role="radiogroup" aria-label="Nova nota" className="grid grid-cols-2 gap-2">
                  {cycle.scale.map((level) => {
                    const selected = score === level.value;
                    return (
                      <button
                        key={level.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setScore(level.value)}
                        className={cn(
                          "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#47cdd0]",
                          selected ? "border-[#47cdd0] bg-[#e8f8f8] shadow-[inset_0_0_0_1px_#47cdd0]" : "border-[#e1ebee] hover:border-[#9fd9da]",
                        )}
                      >
                        <span className={cn("grid size-8 place-items-center rounded-lg text-sm font-bold ring-1", levelTone(level.value, cycle.scale))}>{level.value}</span>
                        <span className={cn("text-sm font-semibold", INK)}>{level.label}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="justificativa" className={cn("text-sm font-medium", INK)}>
                    Por que a nota muda?
                  </label>
                  <Textarea
                    id="justificativa"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="O que o comitê considerou (fica no histórico; o colaborador não vê)."
                    className="min-h-24 resize-none rounded-xl border-[#dce6e9] text-sm"
                  />
                </div>
                {error && <p className="text-sm text-red-700">{error}</p>}
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setAdjust(null)} disabled={busy}>
                  Cancelar
                </Button>
                <Button onClick={saveAdjust} disabled={busy || score === null || score === adjust.current || note.trim().length < 3} className={PRIMARY}>
                  {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
                  Salvar ajuste
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
