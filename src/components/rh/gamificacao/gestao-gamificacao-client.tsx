"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Dices, Gift, HandHeart, Loader2, Pencil, Plus, Settings2, Target, Trophy, UserX, UsersRound } from "lucide-react";
import { ChoiceChips, InlineDelete, Switch } from "@/components/rh/form-controls";
import { AreaTile, PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import { commsCall as call } from "@/lib/comunicados/client";
import { ACTION_LABEL } from "@/lib/rh/gamificacao/catalog";
import { prizeText, ranking } from "@/lib/rh/gamificacao/rules";
import type { Award, GamiHrOverview, Mission, PrizeCandidate } from "@/lib/rh/gamificacao/types";
import { cn } from "@/lib/utils";
import { GamiSettingsTab } from "./gami-settings-tab";
import { ActionTile, BODY, CARD, CIVIL_LABEL, CivilSeal, FOCUS, INK, MUTED, PositionMark, PRIMARY, SOFT, formatDay, shortDate } from "./gami-visuals";
import { MissionDialog } from "./mission-dialog";

type Tab = "placar" | "premios" | "reconhecimentos" | "missoes" | "configuracoes";

const RULE_LABEL: Record<string, string> = {
  meta: "Meta de pontos",
  top: "Ranking",
  sorteio: "Sorteio",
  destaque_civil: "Destaque CIVIL",
  manual: "Manual",
};

function SectionHeader({ icon: Icon, tile, title, subtitle, aside }: { icon: typeof Trophy; tile: string; title: string; subtitle?: string; aside?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eef3f5] px-5 py-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", tile)}>
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className={cn("text-base font-semibold", INK)}>{title}</h2>
          {subtitle && <p className={cn("text-[12px]", MUTED)}>{subtitle}</p>}
        </div>
      </div>
      {aside}
    </header>
  );
}

function Stat({ icon: Icon, tile, label, value, detail }: { icon: typeof Trophy; tile: string; label: string; value: string; detail?: string }) {
  return (
    <div className={cn(CARD, "flex min-w-0 items-center gap-3.5 p-4 sm:p-5")}>
      <span className={cn("grid size-12 shrink-0 place-items-center rounded-2xl", tile)}>
        <Icon className="size-[22px]" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className={cn("block text-sm font-medium", BODY)}>{label}</span>
        <span className={cn("block text-2xl font-bold leading-tight tabular-nums", INK)}>{value}</span>
        {detail && <span className={cn("block truncate text-[12px]", MUTED)}>{detail}</span>}
      </span>
    </div>
  );
}

function candidateReason(candidate: PrizeCandidate, goal: number | null): string {
  if (candidate.rule === "top") return `${candidate.placement}º lugar · ${candidate.points.toLocaleString("pt-BR")} pontos`;
  if (candidate.rule === "destaque_civil" && candidate.civil_value) return `${CIVIL_LABEL[candidate.civil_value]} · ${candidate.points} ${candidate.points === 1 ? "reconhecimento" : "reconhecimentos"}`;
  return `${candidate.points.toLocaleString("pt-BR")} pontos${goal ? ` (meta ${goal.toLocaleString("pt-BR")})` : ""}`;
}

export function GestaoGamificacaoClient({ data }: { data: GamiHrOverview }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("placar");
  const [showZero, setShowZero] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missionOpen, setMissionOpen] = useState(false);
  const [editing, setEditing] = useState<Mission | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const { settings, cycle } = data;

  // No celular a faixa de abas rola: a aba aberta (ex.: pelo botão "Abrir configurações") vem para a vista.
  useEffect(() => {
    tabsRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab]);

  const positions = useMemo(() => new Map(ranking(data.scores).map((row) => [row.person.id, row.position])), [data.scores]);
  const contestants = data.scores.filter((score) => score.eligible);
  const outside = data.scores.filter((score) => !score.eligible);
  const withPoints = contestants.filter((score) => score.total > 0);
  const listed = showZero ? contestants : withPoints;
  const totalPoints = data.scores.reduce((sum, score) => sum + score.total, 0);
  const givers = new Set(data.kudos.map((item) => item.from.id)).size;
  const awardedKey = new Set(data.awards.map((award) => `${award.person.id}:${award.rule}`));
  const pending = data.candidates.filter((candidate) => !awardedKey.has(`${candidate.person.id}:${candidate.rule}`));
  const prize = prizeText(settings);

  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await action();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível concluir.");
    } finally {
      setBusy(null);
    }
  };

  const register = (list: PrizeCandidate[]) =>
    run(list.length === 1 ? `registrar:${list[0].person.id}` : "registrar", () =>
      call("/api/rh/gamificacao/premios", {
        method: "POST",
        body: {
          cycle_start: cycle.start,
          winners: list.map((candidate) => ({ employee_id: candidate.person.id, rule: candidate.rule, placement: candidate.placement, civil_value: candidate.civil_value, points: candidate.points })),
        },
      })
    );

  const tabs: Array<{ id: Tab; label: string; icon: typeof Trophy; count?: number }> = [
    { id: "placar", label: "Placar", icon: Trophy },
    { id: "premios", label: "Prêmios", icon: Gift, count: pending.length || undefined },
    { id: "reconhecimentos", label: "Reconhecimentos", icon: HandHeart, count: data.kudos.length || undefined },
    { id: "missoes", label: "Missões", icon: Target },
    { id: "configuracoes", label: "Configurações", icon: Settings2 },
  ];

  const cyclePicker = (
    <ChoiceChips
      label="Ciclo"
      size="sm"
      value={cycle.start}
      onChange={(start) => router.push(`/rh/gamificacao?ciclo=${start}`)}
      options={data.cycles.map((item) => ({ value: item.start, label: item.label }))}
    />
  );

  return (
    <div className="space-y-5">
      {!settings.enabled && tab !== "configuracoes" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#fdf3e1] px-5 py-4">
          <p className="text-sm text-[#7c510e]">
            <strong className="font-semibold">A gamificação está desligada.</strong> O placar abaixo é uma prévia com os modelos ligados; o colaborador ainda não vê nada.
          </p>
          <button type="button" onClick={() => setTab("configuracoes")} className={cn("h-9 rounded-lg bg-white px-3 text-sm font-semibold text-[#7c510e] hover:bg-[#fffaf1]", FOCUS)}>
            Abrir configurações
          </button>
        </div>
      )}

      <div ref={tabsRef} className={cn(CARD, "flex max-w-full gap-1 overflow-x-auto p-1 [mask-image:linear-gradient(to_right,#000_88%,transparent)] [scrollbar-width:none] sm:inline-flex sm:[mask-image:none]")} role="tablist" aria-label="Gestão da gamificação">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              "inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#47cdd0]",
              tab === item.id ? "bg-[#e8f8f8] text-[#1d5670] shadow-[inset_0_0_0_1px_#47cdd0]" : "text-[#3b5560] hover:bg-[#f4fafb]"
            )}
          >
            <item.icon className="size-4" aria-hidden />
            {item.label}
            {item.count ? <span className="rounded-full bg-[#eef5f7] px-1.5 text-xs font-semibold leading-5 text-[#3b5560] tabular-nums">{item.count}</span> : null}
          </button>
        ))}
      </div>

      {error && <p className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-800">{error}</p>}

      {(tab === "placar" || tab === "premios" || tab === "reconhecimentos") && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className={cn("text-sm font-medium", BODY)}>Ciclo</span>
          {cyclePicker}
        </div>
      )}

      {tab === "placar" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat icon={UsersRound} tile="bg-[#e6f0f5] text-[#285f7a]" label="Pontuaram no ciclo" value={`${withPoints.length}`} detail={`de ${contestants.length} que concorrem`} />
            <Stat icon={Trophy} tile="bg-[#fbf3e3] text-[#7a5a22]" label="Pontos no ciclo" value={totalPoints.toLocaleString("pt-BR")} detail={withPoints[0] ? `Líder: ${withPoints[0].person.name}` : "Ninguém pontuou ainda"} />
            <Stat icon={HandHeart} tile="bg-[#fdf0f3] text-[#a33a5b]" label="Pontos entre colegas" value={`${data.kudos.length}`} detail={`${givers} ${givers === 1 ? "pessoa deu" : "pessoas deram"} pontos`} />
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            <section className={cn(CARD, "overflow-hidden lg:col-span-8")}>
              <SectionHeader
                icon={Trophy}
                tile="bg-[#fbf3e3] text-[#7a5a22]"
                title={`Ranking de ${cycle.label}`}
                subtitle="Completo, como só a Gestão vê"
                aside={
                  <ChoiceChips
                    label="Quem aparece"
                    size="sm"
                    value={showZero ? "todos" : "pontuaram"}
                    onChange={(value) => setShowZero(value === "todos")}
                    options={[
                      { value: "pontuaram", label: "Pontuaram", count: withPoints.length },
                      { value: "todos", label: "Todos", count: contestants.length },
                    ]}
                  />
                }
              />
              {listed.length === 0 ? (
                <p className={cn("px-5 py-10 text-center text-sm", MUTED)}>Ninguém pontuou neste ciclo ainda.</p>
              ) : (
                <ol className="divide-y divide-[#eef3f5]">
                  {listed.map((score) => (
                    <li key={score.person.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3">
                      <PositionMark position={positions.get(score.person.id) ?? 0} />
                      <span className="flex min-w-0 items-center gap-3">
                        <PersonPhoto person={score.person} size="md" />
                        <span className="min-w-0">
                          <span className={cn("block truncate text-sm font-semibold", INK)}>{score.person.name}</span>
                          <span className={cn("block truncate text-[12px]", MUTED)}>
                            {[
                              score.actions.length ? `Ações ${score.actions.reduce((sum, line) => sum + line.points, 0)}` : null,
                              score.kudos_points ? `Colegas ${score.kudos_points}` : null,
                              score.missions_points ? `Missões ${score.missions_points}` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ") || (score.person.department ?? "Sem pontos")}
                          </span>
                        </span>
                      </span>
                      <span className={cn("text-sm font-bold tabular-nums", INK)}>{score.total.toLocaleString("pt-BR")}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <div className="space-y-5 lg:col-span-4">
              <section className={cn(CARD, "overflow-hidden")}>
                <SectionHeader icon={UsersRound} tile="bg-[#e6f0f5] text-[#285f7a]" title="Por área" subtitle="Média por pessoa que concorre" />
                {data.areas.length === 0 ? (
                  <p className={cn("px-5 py-6 text-center text-sm", MUTED)}>Sem pontos no ciclo.</p>
                ) : (
                  <ol className="space-y-2.5 px-5 py-4">
                    {data.areas.map((area) => (
                      <li key={area.area} className="flex items-center gap-2.5">
                        <AreaTile area={area.area} />
                        <span className={cn("min-w-0 flex-1 truncate text-sm", BODY)}>{area.area}</span>
                        <span className={cn("text-[12px] tabular-nums", MUTED)}>{area.people} p.</span>
                        <span className={cn("w-12 text-right text-sm font-semibold tabular-nums", INK)}>{area.average.toLocaleString("pt-BR")}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <section className={cn(CARD, "overflow-hidden")}>
                <SectionHeader icon={UserX} tile="bg-[#eef3f5] text-[#4a6470]" title="Fora da disputa" subtitle="Pontuam, mas não entram no ranking nem no prêmio" />
                {outside.length === 0 ? (
                  <p className={cn("px-5 py-6 text-center text-sm", MUTED)}>Ninguém fora da disputa.</p>
                ) : (
                  <ul className="divide-y divide-[#eef3f5]">
                    {outside
                      .slice()
                      .sort((a, b) => b.total - a.total || a.person.name.localeCompare(b.person.name, "pt-BR"))
                      .map((score) => (
                        <li key={score.person.id} className="flex items-center gap-3 px-5 py-2.5">
                          <PersonPhoto person={score.person} size="sm" />
                          <span className="min-w-0 flex-1">
                            <span className={cn("block truncate text-sm", INK)}>{score.person.name}</span>
                            <span className={cn("block truncate text-[12px]", MUTED)}>{score.person.position ?? "Cargo não informado"}</span>
                          </span>
                          <span className={cn("text-sm font-semibold tabular-nums", BODY)}>{score.total.toLocaleString("pt-BR")}</span>
                        </li>
                      ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </>
      )}

      {tab === "premios" && (
        <div className="grid gap-5 lg:grid-cols-12">
          <section className={cn(CARD, "overflow-hidden lg:col-span-7")}>
            <SectionHeader icon={Gift} tile="bg-[#fbf3e3] text-[#7a5a22]" title={settings.prize_mode === "sorteio" ? "Sorteio do ciclo" : "Quem ganha pela regra"} subtitle={prize ?? "Sem prêmio configurado"} />
            {settings.prize_mode === "nenhum" ? (
              <div className="flex flex-col items-center gap-3 px-5 py-10 text-center">
                <p className={cn("text-sm", MUTED)}>Nenhuma regra de prêmio escolhida.</p>
                <button type="button" onClick={() => setTab("configuracoes")} className={cn("h-9 rounded-lg px-3 text-sm font-semibold", SOFT, FOCUS)}>
                  Escolher em Configurações
                </button>
              </div>
            ) : settings.prize_mode === "sorteio" ? (
              <div className="space-y-4 px-5 py-5">
                <p className={cn("text-sm", BODY)}>
                  {data.eligible_for_draw.length} {data.eligible_for_draw.length === 1 ? "pessoa pode" : "pessoas podem"} ser sorteadas: receberam pontos de pelo menos {settings.prize_min_givers}{" "}
                  {settings.prize_min_givers === 1 ? "colega" : "colegas diferentes"} em {cycle.label}.
                </p>
                {data.eligible_for_draw.length > 0 && (
                  <ul className="flex flex-wrap gap-2">
                    {data.eligible_for_draw.map((person) => (
                      <li key={person.id} className="flex items-center gap-2 rounded-full border border-[#e6eef1] py-1 pl-1 pr-3 text-sm">
                        <PersonPhoto person={person} size="xs" />
                        <span className={BODY}>{person.name}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  disabled={!data.eligible_for_draw.length || busy === "sorteio"}
                  onClick={() => run("sorteio", () => call("/api/rh/gamificacao/premios/sorteio", { method: "POST", body: { cycle_start: cycle.start } }))}
                  className={cn("inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold", PRIMARY, FOCUS)}
                >
                  {busy === "sorteio" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Dices className="size-4" aria-hidden />}
                  Sortear um vencedor
                </button>
                <p className={cn("text-[12px]", MUTED)}>O sorteio é feito no servidor e fica registrado com o número de participantes. Quem já foi sorteado no ciclo não entra de novo.</p>
              </div>
            ) : data.candidates.length === 0 ? (
              <p className={cn("px-5 py-10 text-center text-sm", MUTED)}>Ninguém atingiu a regra em {cycle.label} ainda.</p>
            ) : (
              <>
                {settings.prize_mode === "top" && data.candidates.length > settings.prize_top_n && (
                  <p className="border-b border-[#eef3f5] bg-[#fdf3e1] px-5 py-2.5 text-[13px] text-[#7c510e]">
                    Há empate: {data.candidates.length} pessoas dividem os {settings.prize_top_n} primeiros lugares. Registre só quem o critério de desempate do RH escolher.
                  </p>
                )}
                <ul className="divide-y divide-[#eef3f5]">
                  {data.candidates.map((candidate) => {
                    const done = awardedKey.has(`${candidate.person.id}:${candidate.rule}`);
                    return (
                      <li key={`${candidate.person.id}-${candidate.civil_value ?? candidate.rule}`} className="flex flex-wrap items-center gap-3 px-5 py-3">
                        <PersonPhoto person={candidate.person} size="md" />
                        <span className="min-w-0 flex-1">
                          <span className={cn("block truncate text-sm font-semibold", INK)}>{candidate.person.name}</span>
                          <span className={cn("block truncate text-[12px]", MUTED)}>{candidateReason(candidate, settings.prize_goal)}</span>
                        </span>
                        {done ? (
                          <span className="rounded-full bg-[#e5f5ee] px-2.5 py-1 text-[12px] font-semibold text-[#1c5f40]">Registrado</span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => register([candidate])}
                            className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold", SOFT, FOCUS)}
                          >
                            {busy === `registrar:${candidate.person.id}` && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
                            Registrar
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {pending.length > 1 && (
                  <div className="border-t border-[#eef3f5] px-5 py-3">
                    <button type="button" disabled={busy !== null} onClick={() => register(pending)} className={cn("inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold", PRIMARY, FOCUS)}>
                      {busy === "registrar" && <Loader2 className="size-4 animate-spin" aria-hidden />}
                      Registrar os {pending.length}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          <section className={cn(CARD, "overflow-hidden lg:col-span-5")}>
            <SectionHeader icon={Trophy} tile="bg-[#e5f5ee] text-[#1d7a4f]" title="Vencedores registrados" subtitle={`${data.awards.length} em ${cycle.label}`} />
            {data.awards.length === 0 ? (
              <p className={cn("px-5 py-10 text-center text-sm", MUTED)}>Nenhum vencedor registrado neste ciclo.</p>
            ) : (
              <ul className="divide-y divide-[#eef3f5]">
                {data.awards.map((award: Award) => (
                  <li key={award.id} className="flex items-center gap-3 px-5 py-3">
                    <PersonPhoto person={award.person} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-sm font-semibold", INK)}>{award.person.name}</span>
                      <span className={cn("block truncate text-[12px]", MUTED)}>
                        {RULE_LABEL[award.rule] ?? award.rule}
                        {award.placement ? ` · ${award.placement}º` : ""}
                        {award.civil_value ? ` · ${CIVIL_LABEL[award.civil_value as keyof typeof CIVIL_LABEL] ?? award.civil_value}` : ""}
                        {award.prize ? ` · ${award.prize}` : ""}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={cn("text-[12px]", MUTED)}>
                        Entregue<span className="hidden sm:inline">{award.delivered_at ? ` em ${formatDay(award.delivered_at)}` : ""}</span>
                      </span>
                      <Switch
                        label={`Prêmio de ${award.person.name} entregue`}
                        checked={Boolean(award.delivered_at)}
                        disabled={busy !== null}
                        onChange={(delivered) => run(`entrega:${award.id}`, () => call(`/api/rh/gamificacao/premios/${award.id}`, { method: "PATCH", body: { delivered } }))}
                      />
                      <InlineDelete label={`Apagar o prêmio de ${award.person.name}`} question="Apagar?" onConfirm={() => run(`apagar:${award.id}`, () => call(`/api/rh/gamificacao/premios/${award.id}`, { method: "DELETE" }))} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {tab === "reconhecimentos" && (
        <section className={cn(CARD, "overflow-hidden")}>
          <SectionHeader icon={HandHeart} tile="bg-[#fdf0f3] text-[#a33a5b]" title="Pontos entre colegas" subtitle={`${data.kudos.length} em ${cycle.label}. Tirar os pontos apaga da tela de quem recebeu e devolve a cota de quem deu.`} />
          {data.kudos.length === 0 ? (
            <p className={cn("px-5 py-10 text-center text-sm", MUTED)}>Ninguém deu pontos neste ciclo.</p>
          ) : (
            <ul className="divide-y divide-[#eef3f5]">
              {data.kudos.map((item) => (
                <li key={item.id} className="flex gap-3 px-5 py-4">
                  <span className="flex shrink-0 items-center">
                    <PersonPhoto person={item.from} size="md" />
                    <PersonPhoto person={item.to} size="md" className="-ml-3 ring-2 ring-white" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className={cn("text-sm", BODY)}>
                      <strong className={cn("font-semibold", INK)}>{item.from.name}</strong> deu <strong className={cn("font-semibold tabular-nums", INK)}>{item.points}</strong> para{" "}
                      <strong className={cn("font-semibold", INK)}>{item.to.name}</strong>
                      <span className={cn("ml-2 text-[12px]", MUTED)}>{shortDate(item.created_at)}</span>
                    </p>
                    <p className={cn("whitespace-pre-line text-sm leading-6", BODY)}>{item.message}</p>
                    <CivilSeal value={item.civil_value} />
                  </div>
                  <span className="shrink-0 self-start">
                    <InlineDelete label={`Tirar os pontos de ${item.from.name} para ${item.to.name}`} question="Tirar os pontos?" onConfirm={() => run(`kudos:${item.id}`, () => call(`/api/rh/gamificacao/pontos/${item.id}`, { method: "DELETE" }))} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === "missoes" && (
        <section className={cn(CARD, "overflow-hidden")}>
          <SectionHeader
            icon={Target}
            tile="bg-[#eef1f8] text-[#48466e]"
            title="Missões"
            subtitle={settings.models.includes("missoes") ? "Desafios com prazo que valem pontos ao completar" : "O modelo Missões está desligado: elas só aparecem para o colaborador quando você ligar em Configurações"}
            aside={
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setMissionOpen(true);
                }}
                className={cn("inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold", PRIMARY, FOCUS)}
              >
                <Plus className="size-4" aria-hidden />
                Nova missão
              </button>
            }
          />
          {data.missions.length === 0 ? (
            <p className={cn("px-5 py-10 text-center text-sm", MUTED)}>Nenhuma missão criada. Comece por um dos modelos prontos.</p>
          ) : (
            <ul className="divide-y divide-[#eef3f5]">
              {data.missions.map((mission) => {
                const ended = mission.ends_on < new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
                const status = !mission.is_active ? { label: "Desligada", tone: "bg-[#eef3f5] text-[#3b5560]" } : ended ? { label: "Encerrada", tone: "bg-[#f4f8f9] text-[#5a717b]" } : { label: "Ativa", tone: "bg-[#e5f5ee] text-[#1c5f40]" };
                return (
                  <li key={mission.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                    <ActionTile action={mission.action_key} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={cn("text-sm font-semibold", INK)}>{mission.title}</span>
                        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", status.tone)}>{status.label}</span>
                      </span>
                      <span className={cn("block text-[12px]", MUTED)}>
                        {ACTION_LABEL[mission.action_key]} · {mission.target}× · +{mission.points} pontos · {formatDay(mission.starts_on)} a {formatDay(mission.ends_on)}
                      </span>
                    </span>
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Editar ${mission.title}`}
                        onClick={() => {
                          setEditing(mission);
                          setMissionOpen(true);
                        }}
                        className={cn("rounded-lg p-2 text-[#5a717b] hover:bg-[#f4f8f9] hover:text-[#0d2a38]", FOCUS)}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </button>
                      <InlineDelete label={`Apagar a missão ${mission.title}`} onConfirm={() => run(`missao:${mission.id}`, () => call(`/api/rh/gamificacao/missoes/${mission.id}`, { method: "DELETE" }))} />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {tab === "configuracoes" && <GamiSettingsTab settings={settings} rules={data.rules} people={data.people} />}

      <MissionDialog open={missionOpen} onOpenChange={setMissionOpen} mission={editing} cycle={cycle} onSaved={() => router.refresh()} />
    </div>
  );
}
