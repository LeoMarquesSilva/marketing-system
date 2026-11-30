"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Gift, HandHeart, Info, ListChecks, Medal as MedalIcon, Power, Target, Trophy, UsersRound } from "lucide-react";
import { ChoiceChips } from "@/components/rh/form-controls";
import { AreaTile, PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import { ACTION_LABEL, GAMI_ACTIONS } from "@/lib/rh/gamificacao/catalog";
import type { GamiOverview, Kudos } from "@/lib/rh/gamificacao/types";
import { cn } from "@/lib/utils";
import { GivePointsDialog } from "./give-points-dialog";
import { ActionTile, BODY, CARD, CivilSeal, FOCUS, INK, MEDAL_ICON, MUTED, PositionMark, PRIMARY, ProgressBar, formatDay, shortDate } from "./gami-visuals";

const RANKING_SUBTITLE = {
  completo: "Todo mundo que concorre neste ciclo",
  top3: "Os três primeiros e a sua posição",
  so_rh: "O ranking completo fica com Pessoas e Cultura; aqui aparece só a sua posição",
} as const;

function SectionHeader({ icon: Icon, tile, title, subtitle, aside }: { icon: typeof Trophy; tile: string; title: string; subtitle?: string; aside?: React.ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-3 px-5 pb-2 pt-4">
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

function KudosItem({ item, side }: { item: Kudos; side: "recebidos" | "dados" }) {
  const other = side === "recebidos" ? item.from : item.to;
  return (
    <li className="flex gap-3 py-3.5">
      <PersonPhoto person={other} size="md" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={cn("text-sm font-semibold", INK)}>{side === "recebidos" ? other.name : `Para ${other.name}`}</span>
          <span className={cn("text-[12px]", MUTED)}>{shortDate(item.created_at)}</span>
        </div>
        <p className={cn("whitespace-pre-line text-sm leading-6", BODY)}>{item.message}</p>
        <CivilSeal value={item.civil_value} />
      </div>
      <span className="shrink-0 self-start rounded-full bg-[#e5f5ee] px-2.5 py-1 text-[12px] font-bold tabular-nums text-[#1c5f40]">+{item.points}</span>
    </li>
  );
}

export function GamificacaoClient({ data }: { data: GamiOverview }) {
  const router = useRouter();
  const [giving, setGiving] = useState(false);
  const [kudosTab, setKudosTab] = useState<"recebidos" | "dados">("recebidos");
  const { settings, me, cycle } = data;
  const models = new Set(settings.models);

  const myLines = useMemo(() => new Map((me?.actions ?? []).map((line) => [line.key, line])), [me]);
  const [expanded, setExpanded] = useState(false);
  const ranking = data.ranking;
  const podium = settings.ranking_visibility === "top3" ? ranking.filter((row) => row.position <= 3) : ranking;
  // Empates podem encher o pódio: mostra os primeiros e resume o resto (a própria linha nunca some).
  const limit = settings.ranking_visibility === "completo" ? 10 : 5;
  const top = expanded ? podium : podium.slice(0, limit);
  const hiddenCount = podium.length - top.length;
  const mineHidden = podium.slice(top.length).find((row) => row.person.id === me?.person.id);
  const mineApart = (settings.ranking_visibility === "top3" ? ranking.find((row) => row.position > 3) : undefined) ?? mineHidden;

  if (!settings.enabled) {
    return (
      <div className={cn(CARD, "mx-auto flex max-w-xl flex-col items-center gap-3 px-6 py-10 text-center")}>
        <span className="grid size-12 place-items-center rounded-full bg-[#eef5f7] text-[#3e84a8]">
          <Power className="size-5" aria-hidden />
        </span>
        <div>
          <p className={cn("font-semibold", INK)}>A gamificação ainda não foi ligada</p>
          <p className={cn("mt-1 text-sm", MUTED)}>Pessoas e Cultura escolhe os modelos, os pontos e o prêmio em Gestão › Configurações. Quando ligar, seus pontos aparecem aqui.</p>
        </div>
      </div>
    );
  }

  const earned = data.medals.filter((medal) => medal.earned).length;

  return (
    <div className="space-y-5">
      <section className={cn(CARD, "grid gap-5 overflow-hidden p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]")}>
        <div className="min-w-0 space-y-4">
          <div className="flex items-center gap-4">
            {me && <PersonPhoto person={me.person} size="lg" className="hidden size-16 sm:flex" />}
            <div className="min-w-0">
              <p className={cn("text-sm font-medium", BODY)}>Seus pontos em {cycle.label}</p>
              <p className={cn("mt-1 text-4xl font-bold leading-none tabular-nums sm:text-5xl", INK)}>
                {(me?.total ?? 0).toLocaleString("pt-BR")}
                <span className={cn("ml-2 text-lg font-semibold", MUTED)}>{(me?.total ?? 0) === 1 ? "ponto" : "pontos"}</span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {models.has("acoes") && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eef6f8] px-3 py-1 text-[13px] text-[#1d5670]">
                <ListChecks className="size-3.5" aria-hidden />
                Ações <strong className="font-semibold tabular-nums">{(me?.actions ?? []).reduce((sum, line) => sum + line.points, 0)}</strong>
              </span>
            )}
            {models.has("colegas") && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fdf0f3] px-3 py-1 text-[13px] text-[#8a2f4c]">
                <HandHeart className="size-3.5" aria-hidden />
                Colegas <strong className="font-semibold tabular-nums">{me?.kudos_points ?? 0}</strong>
              </span>
            )}
            {models.has("missoes") && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eef1f8] px-3 py-1 text-[13px] text-[#48466e]">
                <Target className="size-3.5" aria-hidden />
                Missões <strong className="font-semibold tabular-nums">{me?.missions_points ?? 0}</strong>
              </span>
            )}
          </div>
          {data.out_of_contest ? (
            <p className={cn("flex items-start gap-2 text-sm", BODY)}>
              <Info className="mt-0.5 size-4 shrink-0 text-[#3e84a8]" aria-hidden />
              Você participa e pode dar pontos, mas não concorre ao ranking nem ao prêmio (regra definida por Pessoas e Cultura).
            </p>
          ) : data.my_position ? (
            <p className={cn("text-sm", BODY)}>
              Você está em <strong className={cn("font-semibold", INK)}>{data.my_position}º lugar</strong> entre {data.ranking_total} {data.ranking_total === 1 ? "pessoa" : "pessoas"}.
            </p>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-3 rounded-2xl bg-[#f4f9fa] p-4">
          {data.prize_text ? (
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#fbf3e3] text-[#7a5a22]">
                <Gift className="size-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className={cn("text-sm font-semibold", INK)}>Prêmio do ciclo</p>
                <p className={cn("text-sm leading-6", BODY)}>{data.prize_text}</p>
              </div>
            </div>
          ) : (
            <p className={cn("text-sm", MUTED)}>Neste ciclo não há prêmio: os pontos valem pelo reconhecimento.</p>
          )}
          {models.has("colegas") && (
            <div className="mt-auto space-y-2 border-t border-[#e1ebee] pt-3">
              <p className={cn("text-[13px]", BODY)}>
                Você ainda tem <strong className={cn("font-semibold tabular-nums", INK)}>{data.allowance_left}</strong> de {settings.peer_allowance} pontos para dar.
              </p>
              <button
                type="button"
                onClick={() => setGiving(true)}
                disabled={data.allowance_left === 0}
                className={cn("inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold", PRIMARY, FOCUS)}
              >
                <HandHeart className="size-4" aria-hidden />
                Dar pontos a um colega
              </button>
            </div>
          )}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <section className={cn(CARD, "pb-2")}>
            <SectionHeader icon={Trophy} tile="bg-[#fbf3e3] text-[#7a5a22]" title={`Ranking de ${cycle.label}`} subtitle={RANKING_SUBTITLE[settings.ranking_visibility]} />
            {ranking.length === 0 ? (
              <p className={cn("px-5 py-8 text-center text-sm", MUTED)}>Ninguém pontuou ainda neste ciclo.</p>
            ) : (
              <ol className="px-3">
                {top.map((row) => {
                  const mine = row.person.id === me?.person.id;
                  return (
                    <li key={row.person.id} className={cn("flex items-center gap-3 rounded-xl px-2 py-2.5", mine && "bg-[#eef7f9]")}>
                      <PositionMark position={row.position} />
                      <PersonPhoto person={row.person} size="md" />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block truncate text-sm font-semibold", INK)}>
                          {row.person.name}
                          {mine && <span className={cn("ml-1.5 font-normal", MUTED)}>(você)</span>}
                        </span>
                        <span className={cn("block truncate text-[12px]", MUTED)}>{row.person.department ?? "Área não informada"}</span>
                      </span>
                      <span className={cn("shrink-0 text-sm font-bold tabular-nums", INK)}>{row.total.toLocaleString("pt-BR")}</span>
                    </li>
                  );
                })}
                {(hiddenCount > 0 || (expanded && podium.length > limit)) && (
                  <li className="px-2 py-1">
                    <button
                      type="button"
                      onClick={() => setExpanded((value) => !value)}
                      className={cn("text-[13px] font-semibold text-[#347796] hover:text-[#285f7a] hover:underline", FOCUS)}
                    >
                      {expanded
                        ? "Mostrar menos"
                        : settings.ranking_visibility === "top3"
                          ? `E mais ${hiddenCount} ${hiddenCount === 1 ? "pessoa empatada" : "pessoas empatadas"} no pódio`
                          : `Ver o ranking inteiro (mais ${hiddenCount})`}
                    </button>
                  </li>
                )}
                {mineApart && (
                  <>
                    <li aria-hidden className="mx-auto my-1 h-4 w-px bg-[#dce7ea]" />
                    <li className="flex items-center gap-3 rounded-xl bg-[#eef7f9] px-2 py-2.5">
                      <PositionMark position={mineApart.position} />
                      <PersonPhoto person={mineApart.person} size="md" />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block truncate text-sm font-semibold", INK)}>
                          {mineApart.person.name} <span className={cn("font-normal", MUTED)}>(você)</span>
                        </span>
                        <span className={cn("block truncate text-[12px]", MUTED)}>{mineApart.person.department ?? "Área não informada"}</span>
                      </span>
                      <span className={cn("shrink-0 text-sm font-bold tabular-nums", INK)}>{mineApart.total.toLocaleString("pt-BR")}</span>
                    </li>
                  </>
                )}
              </ol>
            )}
          </section>

          {models.has("areas") && (
            <section className={cn(CARD, "pb-3")}>
              <SectionHeader icon={UsersRound} tile="bg-[#e6f0f5] text-[#285f7a]" title="Disputa por área" subtitle="Média de pontos por pessoa de cada área" />
              {data.areas.length === 0 ? (
                <p className={cn("px-5 py-6 text-center text-sm", MUTED)}>Sem pontos no ciclo ainda.</p>
              ) : (
                <ol className="space-y-3 px-5 pt-2">
                  {data.areas.map((area, index) => {
                    const max = data.areas[0]?.average || 1;
                    const mine = area.area === me?.person.department;
                    return (
                      <li key={area.area} className="flex items-center gap-3">
                        <span className={cn("w-5 shrink-0 text-right text-sm font-semibold tabular-nums", MUTED)}>{index + 1}</span>
                        <AreaTile area={area.area} className="size-7" />
                        <span className="min-w-0 flex-1 space-y-1">
                          <span className="flex items-baseline justify-between gap-2 text-sm">
                            <span className={cn("truncate", mine ? cn("font-semibold", INK) : BODY)}>{area.area}</span>
                            <span className={cn("shrink-0 font-semibold tabular-nums", INK)}>{area.average.toLocaleString("pt-BR")}</span>
                          </span>
                          <ProgressBar value={area.average} total={max} />
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          )}

          <section className={cn(CARD, "pb-2")}>
            <SectionHeader
              icon={HandHeart}
              tile="bg-[#fdf0f3] text-[#a33a5b]"
              title="Reconhecimentos"
              subtitle="Pontos entre colegas neste ciclo"
              aside={
                <ChoiceChips
                  label="Reconhecimentos"
                  size="sm"
                  value={kudosTab}
                  onChange={setKudosTab}
                  options={[
                    { value: "recebidos", label: "Recebidos", count: data.kudos_received.length },
                    { value: "dados", label: "Dados", count: data.kudos_given.length },
                  ]}
                />
              }
            />
            {!models.has("colegas") ? (
              <p className={cn("px-5 py-6 text-center text-sm", MUTED)}>O reconhecimento entre colegas está desligado.</p>
            ) : (kudosTab === "recebidos" ? data.kudos_received : data.kudos_given).length === 0 ? (
              <p className={cn("px-5 py-6 text-center text-sm", MUTED)}>{kudosTab === "recebidos" ? "Você ainda não recebeu pontos neste ciclo." : "Você ainda não deu pontos neste ciclo."}</p>
            ) : (
              <ul className="divide-y divide-[#eef3f5] px-5">
                {(kudosTab === "recebidos" ? data.kudos_received : data.kudos_given).map((item) => (
                  <KudosItem key={item.id} item={item} side={kudosTab} />
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-5 lg:col-span-5">
          {models.has("missoes") && (
            <section className={cn(CARD, "pb-3")}>
              <SectionHeader icon={Target} tile="bg-[#eef1f8] text-[#48466e]" title="Missões" subtitle="Complete para ganhar os pontos extras" />
              {data.missions.length === 0 ? (
                <p className={cn("px-5 py-6 text-center text-sm", MUTED)}>Nenhuma missão neste ciclo.</p>
              ) : (
                <ul className="space-y-3 px-5 pt-1">
                  {data.missions.map(({ mission, count, done }) => (
                    <li key={mission.id} className="flex items-start gap-3">
                      <ActionTile action={mission.action_key} size="md" />
                      <span className="min-w-0 flex-1 space-y-1.5">
                        <span className="flex items-start justify-between gap-2">
                          <span className={cn("text-sm font-semibold", INK)}>{mission.title}</span>
                          <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[12px] font-bold tabular-nums", done ? "bg-[#e5f5ee] text-[#1c5f40]" : "bg-[#f4f8f9] text-[#3b5560]")}>
                            {done && <Check className="-mt-0.5 mr-0.5 inline size-3" aria-hidden />}+{mission.points}
                          </span>
                        </span>
                        {mission.description && <span className={cn("block text-[13px]", MUTED)}>{mission.description}</span>}
                        <span className="flex items-center gap-2">
                          <ProgressBar value={count} total={mission.target} done={done} className="flex-1" />
                          <span className={cn("shrink-0 text-[12px] font-semibold tabular-nums", MUTED)}>
                            {Math.min(count, mission.target)}/{mission.target}
                          </span>
                        </span>
                        <span className={cn("block text-[12px]", MUTED)}>Até {formatDay(mission.ends_on)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {models.has("acoes") && (
            <section className={cn(CARD, "pb-3")}>
              <SectionHeader icon={ListChecks} tile="bg-[#e3f7f7] text-[#1f7f82]" title="Como ganhar pontos" subtitle="O que já conta neste ciclo e o limite de cada ação" />
              {data.rules.length === 0 ? (
                <p className={cn("px-5 py-6 text-center text-sm", MUTED)}>Nenhuma ação vale pontos agora.</p>
              ) : (
                <ul className="divide-y divide-[#eef3f5] px-5">
                  {GAMI_ACTIONS.filter((action) => data.rules.some((rule) => rule.key === action.key)).map((action) => {
                    const rule = data.rules.find((item) => item.key === action.key)!;
                    const line = myLines.get(action.key);
                    const full = Boolean(rule.cycle_limit && line && line.count >= rule.cycle_limit);
                    return (
                      <li key={action.key} className="flex items-center gap-3 py-2.5">
                        <ActionTile action={action.key} />
                        <span className="min-w-0 flex-1">
                          <span className={cn("block text-sm", INK)}>{ACTION_LABEL[action.key]}</span>
                          <span className={cn("block text-[12px]", MUTED)}>
                            {rule.cycle_limit ? `Conta até ${rule.cycle_limit} por ciclo` : "Sem limite por ciclo"}
                            {line ? ` · você fez ${line.count}` : ""}
                          </span>
                        </span>
                        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[12px] font-bold tabular-nums", full ? "bg-[#e5f5ee] text-[#1c5f40]" : "bg-[#f4f8f9] text-[#3b5560]")}>+{rule.points}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {models.has("medalhas") && (
            <section className={cn(CARD, "pb-4")}>
              <SectionHeader icon={MedalIcon} tile="bg-[#fbf3e3] text-[#7a5a22]" title="Medalhas do ano" subtitle={`${earned} de ${data.medals.length} conquistadas`} />
              <ul className="grid grid-cols-2 gap-2.5 px-5 pt-1 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
                {data.medals.map((medal) => {
                  const Icon = MEDAL_ICON[medal.key];
                  return (
                    <li key={medal.key} className={cn("flex flex-col items-center gap-2 rounded-xl border px-2.5 py-3 text-center", medal.earned ? "border-[#f1dcb0] bg-[#fffaf0]" : "border-[#eef3f5] bg-white")}>
                      <span className={cn("grid size-11 place-items-center rounded-full", medal.earned ? "bg-[#f6dfae] text-[#5c4210]" : "bg-[#f1f5f6] text-[#9fb1b8]")}>
                        <Icon className="size-5" aria-hidden />
                      </span>
                      <span className={cn("text-[13px] font-semibold leading-tight", medal.earned ? INK : BODY)}>{medal.title}</span>
                      <span className={cn("text-[12px] leading-snug", MUTED)}>{medal.description}</span>
                      {!medal.earned && (
                        <span className="w-full space-y-1">
                          <ProgressBar value={medal.progress} total={medal.threshold} />
                          <span className={cn("block text-[11px] font-semibold tabular-nums", MUTED)}>
                            {medal.progress}/{medal.threshold}
                          </span>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {data.awards.length > 0 && (
            <section className={cn(CARD, "pb-3")}>
              <SectionHeader icon={Gift} tile="bg-[#fbf3e3] text-[#7a5a22]" title="Seus prêmios" />
              <ul className="divide-y divide-[#eef3f5] px-5">
                {data.awards.map((award) => (
                  <li key={award.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0">
                      <span className={cn("block text-sm font-semibold", INK)}>{award.prize ?? "Prêmio do ciclo"}</span>
                      <span className={cn("block text-[12px]", MUTED)}>{formatDay(award.awarded_at)}</span>
                    </span>
                    <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold", award.delivered_at ? "bg-[#e5f5ee] text-[#1c5f40]" : "bg-[#fdf3e1] text-[#7c510e]")}>
                      {award.delivered_at ? "Entregue" : "A entregar"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {models.has("colegas") && (
        <GivePointsDialog
          open={giving}
          onOpenChange={setGiving}
          people={data.people}
          allowanceLeft={data.allowance_left}
          maxPerPerson={settings.peer_max_per_person}
          given={data.kudos_given}
          onDone={() => router.refresh()}
        />
      )}
    </div>
  );
}
