"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarCheck2, CalendarPlus, CheckCircle2, History, Loader2, Scale, Sprout, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CIVIL_LABELS, type CivilKey } from "@/lib/rh/pdi/civil";
import { formatScore } from "@/lib/rh/avaliacao/rules";
import type { ReviewResult } from "@/lib/rh/avaliacao/types";
import type { PdiPerson, PdiType } from "@/lib/rh/pdi/types";
import { cn } from "@/lib/utils";
import { ScheduleDialog } from "../one-on-one/schedule-dialog";
import { PlanEditorDialog } from "../pdi/plan-editor-dialog";
import { PersonPhoto, formatDate } from "../pdi/pdi-visuals";
import { BODY, CARD, ConceptPill, HERO_GLOW, INK, LegendDot, MUTED, PRIMARY, RadarChart, ScoreBar, ValueMark } from "./review-visuals";

const TEAL = "#0f6f80";
const GOLD = "#c8963e";
const GRAY = "#94a6ad";

const whenLabel = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

function Delta({ now, before }: { now: number | null; before: number | null }) {
  if (now === null || before === null) return null;
  const diff = Math.round((now - before) * 100) / 100;
  if (Math.abs(diff) < 0.01) return <span className={cn("text-xs", MUTED)}>igual ao ano anterior</span>;
  const up = diff > 0;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium", up ? "text-emerald-700" : "text-rose-700")}>
      {up ? <TrendingUp className="size-3.5" aria-hidden /> : <TrendingDown className="size-3.5" aria-hidden />}
      {up ? "+" : ""}
      {formatScore(diff)} vs ano anterior
    </span>
  );
}

export function ReviewResultClient({ result }: { result: ReviewResult }) {
  const router = useRouter();
  const { cycle, participant } = result;
  const person = participant.person;
  const first = person.name.split(" ")[0];
  const [receiving, setReceiving] = useState(false);
  const [received, setReceived] = useState(participant.received_at);
  const [scheduling, setScheduling] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pdi, setPdi] = useState<{ loading: boolean; types?: PdiType[]; people?: PdiPerson[]; error?: string } | null>(null);

  const axes = result.by_value.filter((item) => item.value !== "lideranca").map((item) => ({ key: item.value, label: CIVIL_LABELS[item.value] }));
  const radarValues = (key: "manager" | "self" | "previous") => result.by_value.filter((item) => item.value !== "lideranca").map((item) => item[key]);
  const hasPrevious = radarValues("previous").every((value) => value !== null);
  const groups = useMemo(() => {
    const map = new Map<CivilKey, typeof result.criteria>();
    for (const item of result.criteria) map.set(item.criterion.civil_value, [...(map.get(item.criterion.civil_value) ?? []), item]);
    return [...map];
  }, [result]);

  const isManager = result.viewer === "gestor";
  const isOwner = result.viewer === "colaborador";
  const canAct = isManager || result.viewer === "rh";

  async function confirmReceived() {
    setReceiving(true);
    const response = await fetch(`/api/avaliacao/${participant.id}/recebido`, { method: "POST" });
    setReceiving(false);
    if (response.ok) {
      setReceived(new Date().toISOString());
      router.refresh();
    }
  }

  async function openPdi() {
    setPdi({ loading: true });
    try {
      const response = await fetch("/api/pdi");
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "O PDI não abriu.");
      const people = (body.creatable as PdiPerson[]).filter((item) => item.id === person.id);
      if (!people.length) throw new Error("Você não pode criar PDI para esta pessoa.");
      setPdi({ loading: false, types: body.types as PdiType[], people });
    } catch (caught) {
      setPdi({ loading: false, error: caught instanceof Error ? caught.message : "O PDI não abriu." });
    }
  }

  return (
    <div className="space-y-6">
      <Link href="/avaliacao" className={cn("inline-flex items-center gap-1.5 text-sm font-medium hover:underline", MUTED)}>
        <ArrowLeft className="size-4" aria-hidden />
        Minhas avaliações
      </Link>

      <header className={cn(CARD, "relative overflow-clip")}>
        <div aria-hidden className={HERO_GLOW} />
        <div className="relative grid gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div className="flex min-w-0 items-center gap-4">
            <PersonPhoto person={person} size="lg" className="size-14 shrink-0 ring-2 ring-[#E1B16D] ring-offset-2 ring-offset-white sm:size-16" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#3e84a8]">Resultado · {cycle.name}</p>
              <h1 className={cn("truncate text-xl font-semibold leading-tight sm:text-2xl", INK)}>{person.full_name}</h1>
              <p className={cn("mt-0.5 text-sm", MUTED)}>
                {person.position ?? person.department ?? ""}
                {participant.manager ? ` · gestor: ${participant.manager.name}` : ""}
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-1 rounded-2xl border border-[#e3ecef] bg-white/80 px-5 py-4 lg:min-w-72">
            <p className={cn("text-sm", MUTED)}>Resultado final</p>
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn("text-3xl font-semibold tabular-nums", INK)}>{formatScore(participant.final_score)}</span>
              <ConceptPill score={participant.final_score} scale={cycle.scale} showScore={false} />
            </div>
            <p className={cn("text-xs", MUTED)}>
              Média das notas do gestor (escala de 1 a {cycle.scale[cycle.scale.length - 1]?.value ?? 4}). Autoavaliação: {formatScore(result.self_average)}.
            </p>
            {result.previous && <Delta now={participant.final_score} before={result.previous.final_score} />}
          </div>
        </div>
      </header>

      {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      {/* Devolutiva e confirmação (decisão 8) */}
      {(isOwner || canAct) && participant.released_at && (
        <section className={cn(CARD, "flex flex-col gap-4 p-5 md:flex-row md:items-center")}>
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#eaf4f6] text-[#1d7086]">
            <CalendarCheck2 className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className={cn("font-semibold", INK)}>Devolutiva</p>
            <p className={cn("text-sm", MUTED)}>
              {result.devolutiva
                ? result.devolutiva.status === "realizada"
                  ? `Conversa feita em ${formatDate(result.devolutiva.starts_at)}.`
                  : `1:1 de devolutiva marcada para ${whenLabel(result.devolutiva.starts_at)}.`
                : isOwner
                  ? "Seu gestor vai marcar uma 1:1 para conversar sobre o resultado."
                  : `Marque uma 1:1 de devolutiva com ${first}: a conversa fica registrada ao concluir a reunião.`}
              {received ? ` ${isOwner ? "Você" : first} confirmou o recebimento em ${formatDate(received)}.` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canAct && !result.devolutiva && participant.manager && (
              <Button onClick={() => setScheduling(true)} className={cn("h-10 rounded-xl", PRIMARY)}>
                <CalendarPlus className="size-4" aria-hidden />
                Marcar devolutiva
              </Button>
            )}
            {result.devolutiva && participant.manager && (
              <Link
                href={`/1-1/${participant.manager.id}/${person.id}`}
                className="inline-flex h-10 items-center rounded-xl border border-[#d5e3e7] bg-white px-4 text-sm font-semibold text-[#1d5670] hover:bg-[#f4fafb]"
              >
                Abrir a 1:1
              </Link>
            )}
            {isOwner && !received && (
              <Button onClick={confirmReceived} disabled={receiving} className={cn("h-10 rounded-xl", PRIMARY)}>
                {receiving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
                Recebi e conversei com meu gestor
              </Button>
            )}
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section className={cn(CARD, "space-y-4 p-5 lg:self-start")}>
          <h2 className={cn("text-base font-semibold", INK)}>Valores CIVIL</h2>
          <RadarChart
            axes={axes}
            series={[
              ...(hasPrevious && result.previous ? [{ label: "Ano anterior", color: GRAY, values: radarValues("previous"), dashed: true }] : []),
              { label: "Autoavaliação", color: GOLD, values: radarValues("self") },
              { label: "Gestor", color: TEAL, values: radarValues("manager") },
            ]}
          />
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
            <LegendDot color={TEAL} label="Gestor" />
            <LegendDot color={GOLD} label="Autoavaliação" />
            {hasPrevious && result.previous && <LegendDot color={GRAY} label={result.previous.cycle_name} dashed />}
          </div>
          <ul className="space-y-2.5 border-t border-[#eef3f5] pt-4">
            {result.by_value.map((item) => (
              <li key={item.value} className="flex items-center gap-2.5">
                <ValueMark value={item.value} size="sm" />
                <span className={cn("min-w-0 flex-1 truncate text-sm", BODY)}>{CIVIL_LABELS[item.value]}</span>
                <span className={cn("text-sm font-semibold tabular-nums", INK)}>{formatScore(item.manager)}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="min-w-0 space-y-6">
          {groups.map(([value, items]) => (
            <section key={value} className="space-y-3">
              <h2 className="flex items-center gap-2.5">
                <ValueMark value={value} size="md" />
                <span className={cn("text-base font-semibold", INK)}>{CIVIL_LABELS[value]}</span>
              </h2>
              {items.map((item) => (
                <article key={item.criterion.id} className={cn(CARD, "space-y-3 p-5")}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className={cn("font-semibold", INK)}>{item.criterion.name}</h3>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <ConceptPill score={item.manager?.score ?? null} scale={cycle.scale} />
                      {item.previous !== null && <Delta now={item.manager?.score ?? null} before={item.previous} />}
                    </span>
                  </div>
                  <ScoreBar value={item.manager?.score ?? null} max={cycle.scale[cycle.scale.length - 1]?.value ?? 4} marker={item.self?.score ?? null} markerLabel="Autoavaliação" />
                  <p className={cn("flex flex-wrap gap-x-4 gap-y-1 text-xs", MUTED)}>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3 w-1 rounded-full bg-[#E1B16D]" aria-hidden />
                      Autoavaliação: {formatScore(item.self?.score ?? null)}
                    </span>
                    {item.manager?.original_score !== null && item.manager?.original_score !== undefined && (
                      <span className="inline-flex items-center gap-1 text-violet-700">
                        <Scale className="size-3.5" aria-hidden />
                        Calibrada: era {item.manager.original_score}
                      </span>
                    )}
                  </p>
                  {item.manager?.comment && (
                    <div>
                      <p className="text-xs font-semibold text-[#1d5670]">Gestor</p>
                      <p className={cn("mt-1 whitespace-pre-line text-sm leading-6", BODY)}>{item.manager.comment}</p>
                    </div>
                  )}
                  {item.self?.comment && (
                    <div className="rounded-xl bg-[#f7f4ee] px-4 py-3">
                      <p className="text-xs font-semibold text-[#8a6a2c]">Autoavaliação</p>
                      <p className={cn("mt-1 whitespace-pre-line text-sm leading-6", BODY)}>{item.self.comment}</p>
                    </div>
                  )}
                </article>
              ))}
            </section>
          ))}
        </div>
      </div>

      {/* PDI a partir da avaliação (decisão 9) */}
      {canAct && (
        <section className={cn(CARD, "space-y-4 p-5")}>
          <div className="flex flex-wrap items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
              <Sprout className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 basis-56">
              <p className={cn("font-semibold", INK)}>PDI a partir da avaliação</p>
              <p className={cn("text-sm", MUTED)}>
                {result.existing_pdi
                  ? "Já existe um PDI criado a partir deste ciclo."
                  : result.pdi_suggestion.length
                    ? "Os critérios mais baixos viram as frentes do plano. Você revisa e completa as ações antes de salvar."
                    : `Nenhum critério abaixo de "atende plenamente": o PDI pode focar no que ${first} quer desenvolver.`}
              </p>
            </div>
            {result.existing_pdi ? (
              <Link href={`/pdi/${result.existing_pdi.id}`} className="inline-flex h-10 items-center rounded-xl border border-[#d5e3e7] bg-white px-4 text-sm font-semibold text-[#1d5670] hover:bg-[#f4fafb]">
                Abrir o PDI
              </Link>
            ) : (
              <Button onClick={openPdi} disabled={pdi?.loading} className={cn("h-10 rounded-xl", PRIMARY)}>
                {pdi?.loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sprout className="size-4" aria-hidden />}
                Criar PDI sugerido
              </Button>
            )}
          </div>
          {!result.existing_pdi && result.pdi_suggestion.length > 0 && (
            <ul className="grid gap-2 sm:grid-cols-3">
              {result.pdi_suggestion.map((item) => (
                <li key={item.name} className="flex items-center gap-2.5 rounded-xl border border-[#eef3f5] px-3 py-2.5">
                  <ValueMark value={item.civil_value} size="sm" />
                  <span className={cn("min-w-0 flex-1 text-sm", INK)}>{item.name}</span>
                  <ConceptPill score={item.score} scale={cycle.scale} showScore={false} />
                </li>
              ))}
            </ul>
          )}
          {pdi?.error && <p className="text-sm text-red-700">{pdi.error}</p>}
        </section>
      )}

      {result.calibration_log.length > 0 && (
        <section className={cn(CARD, "space-y-3 p-5")}>
          <h2 className={cn("flex items-center gap-2 text-base font-semibold", INK)}>
            <History className="size-4 text-violet-700" aria-hidden />
            Histórico da calibração
          </h2>
          <ul className="space-y-2.5">
            {result.calibration_log.map((entry, index) => (
              <li key={index} className="flex gap-3 text-sm">
                <PersonPhoto person={entry.by} size="xs" className="mt-0.5" />
                <span className={BODY}>
                  <span className={cn("font-medium", INK)}>{entry.criterion ?? "Nota final"}</span>: {entry.from_score ?? "–"} → {entry.to_score ?? "–"}. {entry.note}
                  <span className={cn("ml-1 text-xs", MUTED)}>
                    {entry.by?.name ?? ""} · {formatDate(entry.created_at)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {scheduling && participant.manager && (
        <ScheduleDialog
          pairs={[{ leader: participant.manager, member: person, label: `com ${first}`, person, relation: "Devolutiva" }]}
          initialPair={{ leaderId: participant.manager.id, memberId: person.id }}
          initialCategoryId={result.devolutiva_category_id}
          onClose={() => setScheduling(false)}
          onDone={(warning) => {
            setScheduling(false);
            setNotice(warning ? `Devolutiva marcada. ${warning}` : "Devolutiva marcada. Ela aparece nas 1:1 e no Outlook.");
            router.refresh();
          }}
        />
      )}

      {pdi?.types && pdi.people && (
        <PlanEditorDialog
          people={pdi.people}
          types={pdi.types}
          defaultEmployeeId={person.id}
          draft={{
            title: `PDI – ${cycle.name}`,
            origin_label: cycle.name,
            goals: result.pdi_suggestion.map((item) => ({ title: item.name, description: item.comment ?? "", competency: item.name })),
          }}
          onClose={() => setPdi(null)}
          onCreated={(id) => router.push(`/pdi/${id}`)}
        />
      )}
    </div>
  );
}
