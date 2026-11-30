"use client";

import { useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  CalendarPlus,
  ChevronRight,
  FileText,
  Inbox,
  ListOrdered,
  Loader2,
  PauseCircle,
  Pin,
  Hourglass,
  CalendarClock,
  Infinity as InfinityIcon,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AreaIcon, getAreaIconStyle } from "@/lib/area-icons";
import {
  calendarItemArea,
  calendarItemPeople,
  isReelItem,
  type CalendarItem,
} from "@/lib/planner-calendar";
import type { RankedBankItem, ValidityState } from "@/lib/content-bank/priority";
import type { BankPriorityUpdate } from "@/lib/content-bank/types";
import { cn } from "@/lib/utils";
import { ContentTypeTag, PeopleAvatars } from "./calendar-item-parts";
import { BankCover, ReasonChips, ordinal } from "./bank-parts";
import { useArtReview } from "./art-review-context";
import { ArtReviewChip } from "./art-review-panel";

/** Selo do revisor de arte no card da fila. */
function ArtReviewChipFor({ id }: { id: string }) {
  const review = useArtReview(id);
  return review ? <ArtReviewChip review={review} /> : null;
}

export type CopyBadge = "gerando" | "pronto" | "falhou" | "sem_arte";

export interface BankQueueEntry {
  item: CalendarItem;
  rank: RankedBankItem;
  coverUrl: string | null;
  /** Título limpo (manchete da notícia, sem link nem veículo). */
  title: string;
  /** Legenda e mensagem do grupo: prontas, sendo geradas, com erro ou à espera da arte. */
  copyBadge: CopyBadge | null;
}

const COPY_BADGES: Record<CopyBadge, { label: string; className: string }> = {
  pronto: { label: "Legenda e mensagem prontas", className: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  gerando: { label: "Escrevendo legenda e mensagem…", className: "bg-[#eaf2f5] text-[#285f7a] ring-[#cfe4ea]" },
  falhou: { label: "Textos: tentar de novo no detalhe", className: "bg-amber-50 text-amber-800 ring-amber-200" },
  sem_arte: { label: "Textos saem quando a arte subir", className: "bg-slate-100 text-slate-600 ring-slate-200" },
};

function CopyBadgeChip({ badge }: { badge: CopyBadge | null }) {
  if (!badge) return null;
  const { label, className } = COPY_BADGES[badge];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1", className)}>
      {badge === "gerando" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <FileText className="h-3.5 w-3.5" aria-hidden />}
      {label}
    </span>
  );
}

type QuickUpdate = Omit<BankPriorityUpdate, "kind" | "id">;

interface BankQueueProps {
  entries: BankQueueEntry[];
  loading: boolean;
  error: string | null;
  /** Id do item que está sendo agendado ou salvo. */
  busyId: string | null;
  today: string;
  onOpen: (entry: BankQueueEntry) => void;
  onSchedule: (entry: BankQueueEntry, day: string) => void;
  onQuickUpdate: (entry: BankQueueEntry, update: QuickUpdate) => void;
}

type QueueFilter = "todos" | "data" | "fresca" | "vencendo" | "atemporal" | "nao_informada";

const FILTERS: { id: QueueFilter; label: string; match: (state: ValidityState) => boolean }[] = [
  { id: "todos", label: "Todos na ordem", match: () => true },
  { id: "data", label: "Data marcada", match: (state) => state === "data_ate" || state === "data_no_dia" },
  { id: "fresca", label: "Notícia fresca", match: (state) => state === "fresca" },
  { id: "vencendo", label: "Vencendo", match: (state) => state === "vencendo" },
  { id: "atemporal", label: "Atemporal", match: (state) => state === "atemporal" },
  { id: "nao_informada", label: "Sem validade", match: (state) => state === "nao_informada" },
];

function dayLabel(day: string, today: string): string {
  if (day === today) return "hoje";
  const date = parseISO(day);
  const tomorrow = format(new Date(parseISO(today).getTime() + 24 * 60 * 60 * 1000), "yyyy-MM-dd");
  if (day === tomorrow) return "amanhã";
  return format(date, "EEE dd/MM", { locale: ptBR });
}

function AreaChip({ area }: { area: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
      <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full ring-1", getAreaIconStyle(area))}>
        <AreaIcon area={area} className="h-3 w-3" aria-hidden />
      </span>
      <span className="truncate">{area}</span>
    </span>
  );
}

function hasArtLink(item: CalendarItem): boolean {
  return item.kind === "request" && Boolean(item.request.art_link?.trim());
}

/** Validade não informada: marca ali mesmo (atemporal) ou abre o detalhe para escolher a data. */
function QuickValidity({ entry, busy, onOpen, onQuickUpdate }: { entry: BankQueueEntry; busy: boolean; onOpen: () => void; onQuickUpdate: (update: QuickUpdate) => void }) {
  if (entry.rank.validity !== "nao_informada") return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
      <span>Validade:</span>
      <button
        type="button"
        disabled={busy}
        onClick={() => onQuickUpdate({ validity: "atemporal" })}
        className="inline-flex h-7 items-center gap-1 rounded-full border border-[#dce9eb] bg-white px-2.5 font-medium text-slate-700 transition-colors hover:bg-[#47cdd0]/10 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
      >
        <InfinityIcon className="h-3.5 w-3.5" aria-hidden />
        Atemporal
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onOpen}
        className="inline-flex h-7 items-center gap-1 rounded-full border border-[#dce9eb] bg-white px-2.5 font-medium text-slate-700 transition-colors hover:bg-[#47cdd0]/10 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
      >
        <CalendarClock className="h-3.5 w-3.5" aria-hidden />
        Tem data…
      </button>
    </div>
  );
}

function ScheduleButton({
  entry,
  busy,
  today,
  onSchedule,
  variant = "default",
  label,
}: {
  entry: BankQueueEntry;
  busy: boolean;
  today: string;
  onSchedule: (day: string) => void;
  variant?: "default" | "outline";
  label?: (day: string) => string;
}) {
  const day = entry.rank.suggestedDay;
  if (!day) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant={variant}
      disabled={busy}
      onClick={() => onSchedule(day)}
      className={cn("shrink-0", variant === "default" && "bg-[#347796] text-white hover:bg-[#285f7a]")}
      title="Coloca no calendário neste dia (dá para mudar depois)"
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CalendarPlus className="h-4 w-4" aria-hidden />}
      {label ? label(day) : `Agendar ${dayLabel(day, today)}`}
    </Button>
  );
}

/** 1º da fila: a peça em destaque, com os motivos e o agendamento sugerido. */
function NextUpCard({ entry, props }: { entry: BankQueueEntry; props: BankQueueProps }) {
  const { item, rank } = entry;
  const busy = props.busyId === item.id;
  return (
    <article className="grid gap-4 rounded-lg border border-[#cfe4ea] bg-white p-4 shadow-[0_1px_2px_rgba(4,32,47,0.04)] sm:grid-cols-[168px_minmax(0,1fr)] dark:border-white/10 dark:bg-white/5">
      <button type="button" onClick={() => props.onOpen(entry)} className="block w-full max-w-[220px] text-left sm:max-w-none" aria-label={`Abrir ${entry.title}`}>
        <BankCover imageUrl={entry.coverUrl} isReel={isReelItem(item)} hasArtLink={hasArtLink(item)}>
          <span className="absolute left-2 top-2 rounded-full bg-[#04202f] px-2.5 py-1 text-xs font-semibold text-white shadow-sm">
            1º · Próximo
          </span>
        </BankCover>
      </button>
      <div className="flex min-w-0 flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <ContentTypeTag reel={isReelItem(item)} className="text-xs" />
          <AreaChip area={calendarItemArea(item)} />
          <CopyBadgeChip badge={entry.copyBadge} />
          {entry.item.kind === "request" ? <ArtReviewChipFor id={entry.item.id} /> : null}
        </div>
        <button type="button" onClick={() => props.onOpen(entry)} className="text-left">
          <h3 className="line-clamp-3 text-base font-semibold leading-snug text-slate-900 dark:text-white">{entry.title}</h3>
        </button>
        <PeopleAvatars people={calendarItemPeople(item)} size="sm" />
        <ReasonChips rank={rank} limit={4} />
        <QuickValidity entry={entry} busy={busy} onOpen={() => props.onOpen(entry)} onQuickUpdate={(update) => props.onQuickUpdate(entry, update)} />
        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          <ScheduleButton entry={entry} busy={busy} today={props.today} onSchedule={(day) => props.onSchedule(entry, day)} label={(day) => `Agendar para ${dayLabel(day, props.today)}`} />
          <Button type="button" size="sm" variant="outline" onClick={() => props.onOpen(entry)}>
            Detalhes
            <ChevronRight className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>
    </article>
  );
}

/** 2º e 3º: cards menores ao lado do 1º. */
function OnDeckCard({ entry, props }: { entry: BankQueueEntry; props: BankQueueProps }) {
  const { item, rank } = entry;
  const busy = props.busyId === item.id;
  return (
    <article className="grid grid-cols-[84px_minmax(0,1fr)] gap-3 rounded-lg border border-[#dce9eb] bg-white p-3 dark:border-white/10 dark:bg-white/5">
      <button type="button" onClick={() => props.onOpen(entry)} className="block text-left" aria-label={`Abrir ${entry.title}`}>
        <BankCover imageUrl={entry.coverUrl} isReel={isReelItem(item)} hasArtLink={hasArtLink(item)}>
          <span className="absolute left-1.5 top-1.5 rounded-full bg-[#04202f]/85 px-2 py-0.5 text-xs font-semibold text-white">
            {ordinal(rank.position ?? 0)}
          </span>
        </BankCover>
      </button>
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <ContentTypeTag reel={isReelItem(item)} className="text-xs" />
          <AreaChip area={calendarItemArea(item)} />
          <CopyBadgeChip badge={entry.copyBadge} />
          {entry.item.kind === "request" ? <ArtReviewChipFor id={entry.item.id} /> : null}
        </div>
        <button type="button" onClick={() => props.onOpen(entry)} className="text-left">
          <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900 dark:text-white">{entry.title}</h3>
        </button>
        <ReasonChips rank={rank} limit={2} />
        <QuickValidity entry={entry} busy={busy} onOpen={() => props.onOpen(entry)} onQuickUpdate={(update) => props.onQuickUpdate(entry, update)} />
        <div className="mt-auto pt-1">
          <ScheduleButton entry={entry} busy={busy} today={props.today} onSchedule={(day) => props.onSchedule(entry, day)} variant="outline" />
        </div>
      </div>
    </article>
  );
}

/** Linha da lista (depois do 3º e nos grupos fora da fila). */
function QueueRow({
  entry,
  props,
  lead,
  actions,
}: {
  entry: BankQueueEntry;
  props: BankQueueProps;
  lead: React.ReactNode;
  actions: React.ReactNode;
}) {
  const { item, rank } = entry;
  const people = calendarItemPeople(item);
  return (
    <li className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="w-8 shrink-0 text-right text-sm font-semibold tabular-nums text-slate-500 dark:text-slate-400">{lead}</span>
        <button type="button" onClick={() => props.onOpen(entry)} className="block w-11 shrink-0" aria-label={`Abrir ${entry.title}`}>
          <BankCover imageUrl={entry.coverUrl} isReel={isReelItem(item)} hasArtLink={hasArtLink(item)} className="rounded" />
        </button>
        <div className="min-w-0 flex-1 space-y-1">
          <button type="button" onClick={() => props.onOpen(entry)} className="block max-w-full text-left">
            <span className="line-clamp-1 text-sm font-medium text-slate-900 dark:text-white">{entry.title}</span>
          </button>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <ContentTypeTag reel={isReelItem(item)} className="text-xs" />
            <AreaChip area={calendarItemArea(item)} />
          <CopyBadgeChip badge={entry.copyBadge} />
          {entry.item.kind === "request" ? <ArtReviewChipFor id={entry.item.id} /> : null}
            {people[0] ? <span className="truncate text-xs text-slate-500 dark:text-slate-400">{people[0].name}</span> : null}
          </div>
          <ReasonChips rank={rank} limit={2} />
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 pl-11 sm:pl-0">{actions}</div>
    </li>
  );
}

function Section({
  icon: Icon,
  title,
  count,
  hint,
  children,
  tone = "default",
}: {
  icon: typeof Inbox;
  title: string;
  count: number;
  hint?: string;
  children: React.ReactNode;
  tone?: "default" | "muted";
}) {
  return (
    <section
      className={cn(
        "rounded-lg border bg-white dark:bg-white/5",
        tone === "muted" ? "border-dashed border-[#cfe0e4] dark:border-white/10" : "border-[#dce9eb] dark:border-white/10",
      )}
    >
      <header className="flex flex-wrap items-center gap-2 border-b border-[#eef4f5] px-4 py-3 dark:border-white/10">
        <Icon className="h-4 w-4 text-[#347796]" aria-hidden />
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
        <span className="rounded-full bg-[#eaf2f5] px-2 py-0.5 text-xs font-semibold text-[#285f7a] dark:bg-white/10 dark:text-slate-200">{count}</span>
        {hint ? <p className="w-full text-xs text-slate-500 sm:ml-auto sm:w-auto dark:text-slate-400">{hint}</p> : null}
      </header>
      {children}
    </section>
  );
}

export function BankQueue(props: BankQueueProps) {
  const { entries, loading, error, busyId, today } = props;
  const [filter, setFilter] = useState<QueueFilter>("todos");

  const queue = useMemo(() => entries.filter((entry) => entry.rank.group === "fila"), [entries]);
  const onDay = useMemo(() => entries.filter((entry) => entry.rank.group === "agendar_no_dia"), [entries]);
  const expired = useMemo(() => entries.filter((entry) => entry.rank.group === "vencido"), [entries]);
  const held = useMemo(() => entries.filter((entry) => entry.rank.group === "segurado"), [entries]);
  const top = queue.slice(0, 3);
  const rest = queue.slice(3);
  const counts = useMemo(() => {
    const result = new Map<QueueFilter, number>();
    for (const option of FILTERS) result.set(option.id, rest.filter((entry) => option.match(entry.rank.validity)).length);
    return result;
  }, [rest]);
  const activeFilter = counts.get(filter) ? filter : "todos";
  const visibleRest = rest.filter((entry) => FILTERS.find((option) => option.id === activeFilter)!.match(entry.rank.validity));

  return (
    <div className="space-y-4">
      <section aria-labelledby="bank-queue-title" className="space-y-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="bank-queue-title" className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <ListOrdered className="h-4.5 w-4.5 text-[#347796]" aria-hidden />
            Próximos a postar
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ordem por data marcada, validade da notícia, vez da área e assunto. Fixe ou segure no detalhe.
          </p>
          {loading ? (
            <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              Atualizando a fila…
            </span>
          ) : null}
        </div>

        {error ? (
          <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {error} A fila usa só o rodízio enquanto isso.
          </p>
        ) : null}

        {queue.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-[#cfe0e4] bg-white px-4 py-10 text-center dark:border-white/10 dark:bg-white/5">
            <Inbox className="h-7 w-7 text-[#347796]" aria-hidden />
            <p className="text-sm font-medium text-slate-900 dark:text-white">Nada na fila agora.</p>
            <p className="max-w-sm text-sm text-slate-500">
              {entries.length > 0 ? "O que está no banco está vencido, segurado ou esperando o dia marcado." : "Quando o Marketing concluir um post ou reel, ele aparece aqui."}
            </p>
          </div>
        ) : (
          <div className="grid gap-3 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <NextUpCard entry={top[0]} props={props} />
            {top.length > 1 ? (
              <div className="grid content-start gap-3">
                {top.slice(1).map((entry) => (
                  <OnDeckCard key={entry.item.id} entry={entry} props={props} />
                ))}
              </div>
            ) : null}
          </div>
        )}
      </section>

      {rest.length > 0 ? (
        <Section icon={ListOrdered} title="Depois na fila" count={rest.length}>
          <div className="flex gap-1.5 overflow-x-auto border-b border-[#eef4f5] px-4 py-2.5 dark:border-white/10" role="group" aria-label="Filtrar por validade" style={{ scrollbarWidth: "none" }}>
            {FILTERS.filter((option) => option.id === "todos" || counts.get(option.id)).map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={activeFilter === option.id}
                onClick={() => setFilter(option.id)}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                  activeFilter === option.id
                    ? "border-[#347796] bg-[#347796] text-white"
                    : "border-[#dce9eb] bg-white text-slate-700 hover:bg-[#47cdd0]/10 dark:border-white/10 dark:bg-white/5 dark:text-slate-200",
                )}
              >
                {option.label}
                {option.id !== "todos" ? <span className={activeFilter === option.id ? "text-white/80" : "text-slate-400"}>{counts.get(option.id)}</span> : null}
              </button>
            ))}
          </div>
          <ul className="divide-y divide-[#eef4f5] dark:divide-white/10">
            {visibleRest.map((entry) => (
              <QueueRow
                key={entry.item.id}
                entry={entry}
                props={props}
                lead={ordinal(entry.rank.position ?? 0)}
                actions={
                  <>
                    <QuickValidity entry={entry} busy={busyId === entry.item.id} onOpen={() => props.onOpen(entry)} onQuickUpdate={(update) => props.onQuickUpdate(entry, update)} />
                    <ScheduleButton entry={entry} busy={busyId === entry.item.id} today={today} onSchedule={(day) => props.onSchedule(entry, day)} variant="outline" />
                  </>
                }
              />
            ))}
          </ul>
        </Section>
      ) : null}

      {onDay.length > 0 ? (
        <Section icon={CalendarClock} title="No dia marcado" count={onDay.length} hint="Saem só no dia escolhido; até lá ficam fora da fila.">
          <ul className="divide-y divide-[#eef4f5] dark:divide-white/10">
            {onDay.map((entry) => (
              <QueueRow
                key={entry.item.id}
                entry={entry}
                props={props}
                lead={<CalendarClock className="ml-auto h-4 w-4 text-[#347796]" aria-hidden />}
                actions={
                  <ScheduleButton
                    entry={entry}
                    busy={busyId === entry.item.id}
                    today={today}
                    onSchedule={(day) => props.onSchedule(entry, day)}
                    variant="outline"
                    label={(day) => `Agendar para ${dayLabel(day, today)}`}
                  />
                }
              />
            ))}
          </ul>
        </Section>
      ) : null}

      {expired.length > 0 ? (
        <Section icon={Hourglass} title="Vencidos" count={expired.length} hint="Notícia velha ou data que passou. Poste mesmo assim, refaça como atemporal ou segure." tone="muted">
          <ul className="divide-y divide-[#eef4f5] dark:divide-white/10">
            {expired.map((entry) => {
              const busy = busyId === entry.item.id;
              return (
                <QueueRow
                  key={entry.item.id}
                  entry={entry}
                  props={props}
                  lead={<Hourglass className="ml-auto h-4 w-4 text-amber-600" aria-hidden />}
                  actions={
                    <>
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => props.onQuickUpdate(entry, { manual: "fixado" })}>
                        <Pin className="h-4 w-4" aria-hidden />
                        Postar mesmo assim
                      </Button>
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => props.onQuickUpdate(entry, { validity: "atemporal" })}>
                        <InfinityIcon className="h-4 w-4" aria-hidden />
                        É atemporal
                      </Button>
                      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => props.onQuickUpdate(entry, { manual: "segurado" })}>
                        <PauseCircle className="h-4 w-4" aria-hidden />
                        Segurar
                      </Button>
                    </>
                  }
                />
              );
            })}
          </ul>
        </Section>
      ) : null}

      {held.length > 0 ? (
        <Section icon={PauseCircle} title="Segurados" count={held.length} hint="Fora da fila por decisão do Marketing." tone="muted">
          <ul className="divide-y divide-[#eef4f5] dark:divide-white/10">
            {held.map((entry) => (
              <QueueRow
                key={entry.item.id}
                entry={entry}
                props={props}
                lead={<PauseCircle className="ml-auto h-4 w-4 text-slate-400" aria-hidden />}
                actions={
                  <Button type="button" size="sm" variant="outline" disabled={busyId === entry.item.id} onClick={() => props.onQuickUpdate(entry, { manual: null })}>
                    <RotateCcw className="h-4 w-4" aria-hidden />
                    Voltar para a fila
                  </Button>
                }
              />
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
