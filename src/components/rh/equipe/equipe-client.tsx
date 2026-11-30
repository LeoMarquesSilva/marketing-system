"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarDays,
  CalendarHeart,
  ChevronRight,
  Inbox,
  MessageCircleHeart,
  PartyPopper,
  Sprout,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { ChoiceChips, PersonPicker } from "@/components/rh/form-controls";
import { AreaTile, PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import type { MemberRelation, SignalKey, TeamMember, TeamPanel } from "@/lib/rh/equipe/types";
import type { PdiPerson } from "@/lib/rh/pdi/types";
import { cn } from "@/lib/utils";
import {
  ActionLink,
  BODY,
  CARD,
  CoverageRing,
  DATE_ICON,
  DATE_TILE,
  FOCUS,
  INK,
  MUTED,
  RELATION_LABEL,
  SignalLine,
  SignalTile,
  TONE_TEXT,
} from "./equipe-visuals";
import { PersonDialog } from "./person-dialog";

type Filter = "todos" | MemberRelation | "alerta" | `pendente:${SignalKey}`;

const ATTENTION_PREVIEW = 6;
const UPCOMING_PREVIEW = 8;
const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function CoverageStat({
  icon: Icon,
  label,
  value,
  total,
  hint,
  active,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  total: number;
  hint: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        CARD,
        "flex min-w-0 flex-col items-start gap-2.5 p-4 text-left transition-[box-shadow,border-color] hover:border-[#c9dfe4] hover:shadow-[0_10px_24px_-18px_rgba(4,32,47,0.45)] sm:flex-row sm:items-center sm:gap-3.5 sm:p-5",
        FOCUS,
        active && "border-[#7fc3cb] shadow-[0_0_0_3px_rgba(71,205,208,0.18)]"
      )}
    >
      <CoverageRing value={value} total={total} />
      <span className="min-w-0">
        <span className={cn("flex items-center gap-1.5 text-sm font-medium", BODY)}>
          <Icon className="size-4 text-[#347796]" aria-hidden />
          {label}
        </span>
        <span className={cn("block text-2xl font-bold leading-tight tabular-nums", INK)}>
          {value} <span className={cn("text-base font-semibold", MUTED)}>de {total}</span>
        </span>
        <span className={cn("hidden text-[12px] sm:block", MUTED)}>{hint}</span>
      </span>
    </button>
  );
}

function MemberCard({ member, onOpen }: { member: TeamMember; onOpen: () => void }) {
  const { person } = member;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        CARD,
        "group flex flex-col gap-3.5 p-4 text-left transition-[box-shadow,border-color] hover:border-[#c9dfe4] hover:shadow-[0_10px_24px_-18px_rgba(4,32,47,0.45)]",
        FOCUS
      )}
    >
      <span className="flex w-full items-start gap-3">
        <PersonPhoto person={person} size="md" className="size-12" />
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-[15px] font-semibold", INK)}>{person.name}</span>
          <span className={cn("flex min-w-0 items-center gap-1.5 text-[12px]", MUTED)}>
            {person.department && <AreaTile area={person.department} className="size-4 rounded [&_svg]:size-3" />}
            <span className="line-clamp-2">{person.position ?? person.department ?? "Cargo não informado"}</span>
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="rounded-full bg-[#eef3f5] px-2 py-0.5 text-[12px] font-semibold text-[#3b5560]">{RELATION_LABEL[member.relation]}</span>
          {member.alerts > 0 && (
            <span className="rounded-full bg-[#fdecea] px-2 py-0.5 text-[12px] font-semibold text-[#9f1f17]">
              {member.alerts === 1 ? "1 pendência" : `${member.alerts} pendências`}
            </span>
          )}
        </span>
      </span>
      {member.relation !== "direto" && member.manager && <span className={cn("-mt-1.5 text-[12px]", MUTED)}>Gestor direto: {member.manager.name}</span>}

      <span className="flex w-full flex-col gap-2 border-t border-[#eef3f5] pt-3">
        {member.signals.map((signal) => (
          <SignalLine key={signal.key} signal={signal} />
        ))}
      </span>

      {member.dates.length > 0 && (
        <span className="flex w-full flex-wrap gap-1.5">
          {member.dates.slice(0, 2).map((date) => {
            const Icon = DATE_ICON[date.kind];
            return (
              <span key={`${date.kind}-${date.on}`} className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium", DATE_TILE[date.kind])}>
                <Icon className="size-3.5" aria-hidden />
                {date.label}
              </span>
            );
          })}
        </span>
      )}

      <span className={cn("mt-auto flex items-center gap-1 text-[12px] font-semibold text-[#347796] group-hover:underline")}>
        Abrir a ficha
        <ChevronRight className="size-3.5" aria-hidden />
      </span>
    </button>
  );
}

function weekday(iso: string): string {
  return WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()];
}

export function EquipeClient({ panel }: { panel: TeamPanel }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("todos");
  const [allAttention, setAllAttention] = useState(false);
  const [allUpcoming, setAllUpcoming] = useState(false);
  const [open, setOpen] = useState<PdiPerson | null>(null);
  const { stats, members, settings } = panel;
  const leaderParam = panel.viewing_self ? null : (panel.leader?.id ?? null);

  const counts = useMemo(() => {
    const map: Record<MemberRelation, number> = { direto: 0, indireto: 0, area: 0 };
    for (const member of members) map[member.relation] += 1;
    return map;
  }, [members]);

  const visible = useMemo(() => {
    if (filter === "todos") return members;
    if (filter === "alerta") return members.filter((member) => member.alerts > 0);
    if (filter.startsWith("pendente:")) {
      const key = filter.slice("pendente:".length) as SignalKey;
      return members.filter((member) => member.signals.some((signal) => signal.key === key && (signal.tone === "alerta" || signal.tone === "atencao")));
    }
    return members.filter((member) => member.relation === filter);
  }, [members, filter]);

  const toggle = (next: Filter) => setFilter((current) => (current === next ? "todos" : next));
  const attention = allAttention ? panel.attention : panel.attention.slice(0, ATTENTION_PREVIEW);
  const upcoming = allUpcoming ? panel.upcoming : panel.upcoming.slice(0, UPCOMING_PREVIEW);
  const title = panel.viewing_self ? "Minha equipe" : `Equipe de ${panel.leader?.name ?? "gestor"}`;

  const leaderPicker = panel.viewer.isHr && panel.leaders.length > 0 && (
    <div className="w-full sm:w-72">
      <PersonPicker
        label="Ver o painel de outro gestor"
        value={panel.viewing_self ? null : (panel.leader?.id ?? null)}
        people={panel.leaders}
        placeholder="Ver o painel de outro gestor"
        emptyLabel={panel.viewer.employeeId ? "Minha equipe" : undefined}
        onChange={(id) => {
          setFilter("todos");
          router.push(id && id !== panel.viewer.employeeId ? `/equipe?gestor=${id}` : "/equipe");
        }}
      />
    </div>
  );

  if (!panel.leader) {
    return (
      <div className="space-y-4">
        {leaderPicker}
        <p className={cn(CARD, "px-5 py-8 text-center text-sm", BODY)}>
          Seu usuário ainda não está ligado a um cadastro de colaborador. Fale com Pessoas e Cultura.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className={cn(CARD, "relative overflow-hidden p-5 sm:p-6")}>
        <div className="pointer-events-none absolute -right-32 -top-40 h-80 w-[44rem] rounded-full bg-[radial-gradient(closest-side,#dcf1f1,rgba(220,241,241,0))]" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <PersonPhoto person={panel.leader} size="lg" className="size-14" />
            <div className="min-w-0">
              <h2 className={cn("line-clamp-2 text-xl font-semibold", INK)}>{title}</h2>
              <p className={cn("text-sm", BODY)}>
                {stats.size === 0
                  ? "Ninguém na equipe ainda"
                  : `${stats.size} ${stats.size === 1 ? "pessoa" : "pessoas"}${stats.direct !== stats.size ? ` · ${stats.direct} ${stats.direct === 1 ? "direta" : "diretas"}` : ""}`}
              </p>
            </div>
          </div>
          {leaderPicker}
        </div>
      </section>

      {stats.size === 0 ? (
        <div className={cn(CARD, "flex flex-col items-center gap-2 px-5 py-12 text-center")}>
          <span className="grid size-12 place-items-center rounded-xl bg-[#eef3f5] text-[#4a6470]">
            <UsersRound className="size-6" aria-hidden />
          </span>
          <p className={cn("text-base font-semibold", INK)}>Nenhum liderado cadastrado</p>
          <p className={cn("max-w-md text-sm", BODY)}>
            A equipe vem do gestor direto de cada pessoa e da liderança por área. Pessoas e Cultura define isso em PDI › Gestão › Gestores diretos.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <CoverageStat
              icon={CalendarHeart}
              label="1:1 em dia"
              value={stats.one_on_one_ok}
              total={stats.size}
              hint={`1:1 com o gestor direto nos últimos ${settings.one_on_one_days} dias`}
              active={filter === "pendente:one_on_one"}
              onClick={() => toggle("pendente:one_on_one")}
            />
            <CoverageStat
              icon={MessageCircleHeart}
              label="Feedback em dia"
              value={stats.feedback_ok}
              total={stats.size}
              hint={`Feedback do gestor direto nos últimos ${settings.feedback_days} dias`}
              active={filter === "pendente:feedback"}
              onClick={() => toggle("pendente:feedback")}
            />
            <CoverageStat
              icon={Sprout}
              label="PDI em dia"
              value={stats.pdi_ok}
              total={stats.size}
              hint="PDI ativo, sem ação vencida e atualizado"
              active={filter === "pendente:pdi"}
              onClick={() => toggle("pendente:pdi")}
            />
            <button
              type="button"
              onClick={() => toggle("alerta")}
              aria-pressed={filter === "alerta"}
              className={cn(
                CARD,
                "flex min-w-0 flex-col items-start gap-2.5 p-4 text-left transition-[box-shadow,border-color] hover:border-[#c9dfe4] hover:shadow-[0_10px_24px_-18px_rgba(4,32,47,0.45)] sm:flex-row sm:items-center sm:gap-3.5 sm:p-5",
                FOCUS,
                stats.with_alerts > 0 && "bg-[linear-gradient(135deg,#fff6f4_0%,#ffffff_70%)]",
                filter === "alerta" && "border-[#7fc3cb] shadow-[0_0_0_3px_rgba(71,205,208,0.18)]"
              )}
            >
              <span className={cn("grid size-14 shrink-0 place-items-center rounded-2xl", stats.with_alerts ? "bg-[#fdecea] text-[#b3261e]" : "bg-[#e5f5ee] text-[#1d7a4f]")}>
                <AlertTriangle className="size-6" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className={cn("block text-sm font-medium", BODY)}>Precisa de ação</span>
                <span className={cn("block text-2xl font-bold leading-tight tabular-nums", INK)}>
                  {stats.with_alerts} <span className={cn("text-base font-semibold", MUTED)}>{stats.with_alerts === 1 ? "pessoa" : "pessoas"}</span>
                </span>
                <span className={cn("hidden text-[12px] sm:block", MUTED)}>Com pelo menos uma pendência do gestor</span>
              </span>
            </button>
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            <section className={cn(CARD, "flex flex-col lg:col-span-7 xl:col-span-8")}>
              <header className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#fdecea] text-[#b3261e]">
                    <AlertTriangle className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <h3 className={cn("text-base font-semibold", INK)}>Precisa de atenção</h3>
                    <p className={cn("text-[12px]", MUTED)}>Em ordem: primeiro o que pede ação, depois o que vale olhar</p>
                  </div>
                </div>
                <span className={cn("text-sm font-semibold tabular-nums", MUTED)}>{panel.attention.length}</span>
              </header>
              {panel.attention.length ? (
                <ul className="divide-y divide-[#eef3f5] px-5 pb-3">
                  {attention.map((item, index) => (
                    <li key={`${item.person.id}-${item.key}-${index}`} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-3">
                      <button
                        type="button"
                        onClick={() => setOpen(item.person)}
                        className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left", FOCUS)}
                      >
                        <PersonPhoto person={item.person} size="md" />
                        <span className="min-w-0">
                          <span className={cn("block truncate text-sm font-semibold", INK)}>{item.person.name}</span>
                          <span className="mt-0.5 flex min-w-0 items-center gap-2">
                            <SignalTile signal={item} />
                            <span className={cn("truncate text-sm", item.tone === "alerta" ? cn("font-medium", TONE_TEXT.alerta) : TONE_TEXT.atencao)}>{item.text}</span>
                          </span>
                        </span>
                      </button>
                      <ActionLink action={item.action} variant={item.tone === "alerta" ? "solid" : "soft"} className="ml-[52px] self-start sm:ml-0 sm:self-auto" />
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex flex-col items-center gap-2 px-5 pb-8 pt-4 text-center">
                  <span className="grid size-11 place-items-center rounded-xl bg-[#e5f5ee] text-[#1d7a4f]">
                    <Inbox className="size-5" aria-hidden />
                  </span>
                  <p className={cn("text-sm font-medium", INK)}>Tudo em dia com a equipe</p>
                </div>
              )}
              {panel.attention.length > ATTENTION_PREVIEW && (
                <button
                  type="button"
                  onClick={() => setAllAttention((value) => !value)}
                  className={cn("mx-3 mb-3 mt-auto inline-flex h-10 items-center self-start rounded-lg px-2 text-sm font-semibold text-[#347796] hover:bg-[#eef6f8]", FOCUS)}
                >
                  {allAttention ? "Mostrar menos" : `Ver todos (${panel.attention.length})`}
                </button>
              )}
            </section>

            <section className={cn(CARD, "flex flex-col lg:col-span-5 xl:col-span-4")}>
              <header className="flex items-center gap-3 px-5 pb-2 pt-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#fbf3e3] text-[#9c7434]">
                  <CalendarDays className="size-5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <h3 className={cn("text-base font-semibold", INK)}>Próximos 30 dias</h3>
                  <p className={cn("text-[12px]", MUTED)}>Aniversários, tempo de casa, férias e prazos do PDI</p>
                </div>
              </header>
              {panel.upcoming.length ? (
                <ul className="space-y-1 px-3 pb-3">
                  {upcoming.map((date, index) => {
                    const Icon = DATE_ICON[date.kind];
                    return (
                      <li key={`${date.person.id}-${date.kind}-${index}`}>
                        <button
                          type="button"
                          onClick={() => setOpen(date.person)}
                          className={cn("flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-[#f4fafb]", FOCUS)}
                        >
                          <span className="flex w-11 shrink-0 flex-col items-center leading-none">
                            {date.ongoing ? (
                              <span className={cn("text-[12px] font-semibold uppercase", MUTED)}>agora</span>
                            ) : (
                              <>
                                <span className={cn("text-[12px] font-semibold uppercase", MUTED)}>{weekday(date.on)}</span>
                                <span className={cn("text-lg font-bold tabular-nums", INK)}>{date.on.slice(8, 10)}</span>
                              </>
                            )}
                          </span>
                          <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", DATE_TILE[date.kind])}>
                            <Icon className="size-4" aria-hidden />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={cn("block truncate text-sm font-semibold", INK)}>{date.person.name}</span>
                            <span className={cn("block truncate text-[12px]", MUTED)}>{date.label}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="flex flex-col items-center gap-2 px-5 pb-8 pt-4 text-center">
                  <span className="grid size-11 place-items-center rounded-xl bg-[#eef3f5] text-[#4a6470]">
                    <PartyPopper className="size-5" aria-hidden />
                  </span>
                  <p className={cn("text-sm", MUTED)}>Nenhuma data nos próximos 30 dias</p>
                </div>
              )}
              {panel.upcoming.length > UPCOMING_PREVIEW && (
                <button
                  type="button"
                  onClick={() => setAllUpcoming((value) => !value)}
                  className={cn("mx-3 mb-3 mt-auto inline-flex h-10 items-center self-start rounded-lg px-2 text-sm font-semibold text-[#347796] hover:bg-[#eef6f8]", FOCUS)}
                >
                  {allUpcoming ? "Mostrar menos" : `Ver todas (${panel.upcoming.length})`}
                </button>
              )}
            </section>
          </div>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className={cn("text-base font-semibold", INK)}>Pessoas</h3>
              <ChoiceChips
                label="Filtrar pessoas"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "todos" as Filter, label: "Todos", count: members.length },
                  ...(counts.direto && counts.direto !== members.length ? [{ value: "direto" as Filter, label: "Diretos", count: counts.direto }] : []),
                  ...(counts.indireto ? [{ value: "indireto" as Filter, label: "Indiretos", count: counts.indireto }] : []),
                  ...(counts.area ? [{ value: "area" as Filter, label: "Pela área", count: counts.area }] : []),
                  { value: "alerta" as Filter, label: "Com pendência", count: stats.with_alerts },
                  ...(filter.startsWith("pendente:")
                    ? [{ value: filter, label: filter === "pendente:one_on_one" ? "1:1 fora do prazo" : filter === "pendente:feedback" ? "Feedback fora do prazo" : "PDI a acompanhar", count: visible.length }]
                    : []),
                ]}
              />
            </div>
            {visible.length ? (
              <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
                {visible.map((member) => (
                  <MemberCard key={member.person.id} member={member} onOpen={() => setOpen(member.person)} />
                ))}
              </div>
            ) : (
              <p className={cn(CARD, "px-5 py-8 text-center text-sm", MUTED)}>Ninguém neste filtro.</p>
            )}
          </section>
        </>
      )}

      {open && <PersonDialog memberId={open.id} leaderId={leaderParam} person={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
