"use client";

import Link from "next/link";
import { ArrowRight, CalendarClock, ClipboardCheck, History, Scale, UserRoundCheck, Users } from "lucide-react";
import type { MyCycleView, MyReviewOverview, ParticipantSummary } from "@/lib/rh/avaliacao/types";
import { cn } from "@/lib/utils";
import { PersonPhoto, formatDate } from "../pdi/pdi-visuals";
import { BODY, CARD, ConceptPill, CycleStatusBadge, HERO_GLOW, INK, MUTED, PRIMARY, StepPill, dueText } from "./review-visuals";

function ActionLink({ href, label, primary }: { href: string; label: string; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#47cdd0]",
        primary ? PRIMARY : "border border-[#d5e3e7] bg-white text-[#1d5670] hover:bg-[#f4fafb]",
      )}
    >
      {label}
      <ArrowRight className="size-4" aria-hidden />
    </Link>
  );
}

function selfAction(view: MyCycleView, me: ParticipantSummary): { href: string; label: string; primary: boolean } | null {
  if (me.released_at) return { href: `/avaliacao/${me.id}/resultado`, label: "Ver meu resultado", primary: true };
  if (view.cycle.status === "avaliacao") {
    if (me.self_state === "enviada") return { href: `/avaliacao/${me.id}?tipo=auto`, label: "Ver minhas respostas", primary: false };
    return { href: `/avaliacao/${me.id}?tipo=auto`, label: me.self_state === "rascunho" ? "Continuar" : "Começar", primary: true };
  }
  return me.self_state === "enviada" ? { href: `/avaliacao/${me.id}?tipo=auto`, label: "Ver minhas respostas", primary: false } : null;
}

function teamAction(view: MyCycleView, row: ParticipantSummary): { href: string; label: string; primary: boolean } {
  const results = view.cycle.status === "resultados" || view.cycle.status === "encerrado";
  if (results && row.manager_state === "enviada") return { href: `/avaliacao/${row.id}/resultado`, label: "Resultado", primary: !row.received_at };
  if (view.cycle.status === "avaliacao" && row.manager_state !== "enviada") {
    return { href: `/avaliacao/${row.id}?tipo=gestor`, label: row.manager_state === "rascunho" ? "Continuar" : "Avaliar", primary: true };
  }
  return { href: `/avaliacao/${row.id}?tipo=gestor`, label: "Ver", primary: false };
}

function CycleBlock({ view, today }: { view: MyCycleView; today: string }) {
  const { cycle, me, team, committees } = view;
  const selfDue = dueText(cycle.self_due, today);
  const managerDue = dueText(cycle.manager_due, today);
  const pendingTeam = team.filter((row) => row.manager_state !== "enviada").length;
  const action = me ? selfAction(view, me) : null;

  return (
    <div className="space-y-6">
      <section className={cn(CARD, "relative overflow-clip")}>
        <div aria-hidden className={HERO_GLOW} />
        <div className="relative space-y-5 px-6 py-6">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={cn("text-lg font-semibold sm:text-xl", INK)}>{cycle.name}</h2>
            <CycleStatusBadge status={cycle.status} />
          </div>
          <p className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-sm", MUTED)}>
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="size-4 text-[#1d7086]" aria-hidden />
              Período avaliado: {formatDate(cycle.period_start)} a {formatDate(cycle.period_end)}
            </span>
          </p>
          {cycle.description && <p className={cn("max-w-3xl whitespace-pre-line text-sm leading-6", BODY)}>{cycle.description}</p>}

          {me && (
            <div className="flex flex-col gap-4 rounded-xl border border-[#e3ecef] bg-white/80 p-4 sm:flex-row sm:items-center">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#eaf4f6] text-[#1d7086]">
                <UserRoundCheck className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("font-semibold", INK)}>Minha autoavaliação</p>
                <p className={cn("mt-0.5 flex flex-wrap items-center gap-2 text-sm", MUTED)}>
                  <StepPill state={me.self_state} />
                  {cycle.status === "avaliacao" && me.self_state !== "enviada" && (
                    <span className={cn(selfDue.late && "font-medium text-rose-700")}>Prazo: {selfDue.label}</span>
                  )}
                  {me.released_at && me.final_score !== null && <ConceptPill score={me.final_score} scale={cycle.scale} />}
                  {!me.released_at && (cycle.status === "calibracao" || cycle.status === "resultados") && <span>O resultado sai depois da calibração.</span>}
                </p>
              </div>
              {action && <ActionLink {...action} />}
            </div>
          )}
        </div>
      </section>

      {team.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h3 className={cn("flex items-center gap-2 text-base font-semibold", INK)}>
              <Users className="size-4 text-[#1d7086]" aria-hidden />
              Avaliar minha equipe
            </h3>
            {cycle.status === "avaliacao" && (
              <p className={cn("text-sm", pendingTeam ? (managerDue.late ? "font-medium text-rose-700" : MUTED) : "text-emerald-700")}>
                {pendingTeam ? `${pendingTeam} de ${team.length} para avaliar · ${managerDue.label}` : "Toda a equipe avaliada"}
              </p>
            )}
          </div>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {team.map((row) => {
              const teamLink = teamAction(view, row);
              return (
                <li key={row.id} className={cn(CARD, "flex flex-col gap-3 p-4")}>
                  <div className="flex items-center gap-3">
                    <PersonPhoto person={row.person} size="md" className="size-11" />
                    <div className="min-w-0">
                      <p className={cn("truncate font-semibold", INK)}>{row.person.name}</p>
                      <p className={cn("truncate text-xs", MUTED)}>{row.person.position ?? row.person.department ?? ""}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <StepPill state={row.self_state} label="Autoavaliação" />
                    <StepPill state={row.manager_state} label="Sua avaliação" />
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-2">
                    {row.released_at ? (
                      <span className={cn("text-xs", row.received_at ? "text-emerald-700" : MUTED)}>{row.received_at ? "Recebeu o resultado" : "Resultado liberado"}</span>
                    ) : (
                      <span />
                    )}
                    <ActionLink {...teamLink} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {committees.length > 0 && (
        <section className="space-y-3">
          <h3 className={cn("flex items-center gap-2 text-base font-semibold", INK)}>
            <Scale className="size-4 text-[#1d7086]" aria-hidden />
            Comitês de calibração
          </h3>
          <ul className="grid gap-3 md:grid-cols-2">
            {committees.map((committee) => (
              <li key={committee.id} className={cn(CARD, "flex items-center gap-4 p-4")}>
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-700">
                  <Scale className="size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate font-semibold", INK)}>{committee.name}</p>
                  <p className={cn("text-sm", MUTED)}>
                    {committee.participant_ids.length} {committee.participant_ids.length === 1 ? "pessoa" : "pessoas"} em pauta ·{" "}
                    {committee.status === "encerrado" ? "encerrado" : cycle.status === "calibracao" ? "em calibração" : "abre na calibração"}
                  </p>
                </div>
                <ActionLink href={`/avaliacao/comite/${committee.id}`} label="Abrir" primary={cycle.status === "calibracao" && committee.status === "aberto"} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function MinhasAvaliacoesClient({ data, today }: { data: MyReviewOverview; today: string }) {
  if (!data.me) {
    return <p className={cn(CARD, "px-5 py-8 text-sm", BODY)}>Seu usuário ainda não está ligado a um cadastro de colaborador. Fale com Pessoas e Cultura.</p>;
  }
  return (
    <div className="space-y-8">
      <header className="flex items-center gap-4">
        <PersonPhoto person={data.me} size="lg" className="size-14 shrink-0 ring-2 ring-[#E1B16D] ring-offset-2 ring-offset-white sm:size-16" />
        <div className="min-w-0">
          <h1 className={cn("text-xl font-semibold leading-tight sm:text-2xl", INK)}>Avaliação de competências</h1>
          <p className={cn("mt-1 text-sm sm:text-[15px]", MUTED)}>Como colocamos em prática os valores CIVIL no dia a dia: sua visão e a do seu gestor.</p>
        </div>
      </header>

      {data.active.length === 0 ? (
        <div className={cn(CARD, "flex flex-col items-center px-6 py-12 text-center")}>
          <span className="grid size-12 place-items-center rounded-2xl bg-[#eaf4f6] text-[#1d7086]">
            <ClipboardCheck className="size-6" aria-hidden />
          </span>
          <p className={cn("mt-3 font-semibold", INK)}>Nenhuma avaliação aberta agora</p>
          <p className={cn("mt-1 max-w-md text-sm", MUTED)}>Quando Pessoas e Cultura abrir o ciclo, sua autoavaliação aparece aqui e no sino.</p>
        </div>
      ) : (
        data.active.map((view) => <CycleBlock key={view.cycle.id} view={view} today={today} />)
      )}

      {data.history.length > 0 && (
        <section className="space-y-3">
          <h3 className={cn("flex items-center gap-2 text-base font-semibold", INK)}>
            <History className="size-4 text-[#1d7086]" aria-hidden />
            Meus resultados anteriores
          </h3>
          <ul className={cn(CARD, "divide-y divide-[#eef3f5]")}>
            {data.history.map((item) => (
              <li key={item.participant_id}>
                <Link
                  href={`/avaliacao/${item.participant_id}/resultado`}
                  className="flex items-center gap-3 px-5 py-3.5 outline-none transition-colors hover:bg-[#f7fbfc] focus-visible:bg-[#f4fafb]"
                >
                  <span className={cn("min-w-0 flex-1 truncate font-medium", INK)}>{item.cycle.name}</span>
                  <span className={cn("text-xs tabular-nums", MUTED)}>{formatDate(item.cycle.period_end)}</span>
                  <ArrowRight className="size-4 text-[#7b929c]" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
