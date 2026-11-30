"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  BarChart3,
  CalendarDays,
  Copy,
  FileText,
  Heart,
  Loader2,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  MousePointerClick,
  PencilLine,
  Plus,
  Search,
  ShieldCheck,
  Tags,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FilterMenu } from "@/components/ui/filter-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChoiceChips, Switch } from "@/components/rh/form-controls";
import { PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import { commsCall } from "@/lib/comunicados/client";
import { readRate } from "@/lib/comunicados/rules";
import { STATE_LABELS, TAG_COLOR_KEYS, TAG_COLORS, type CommsState, type CommsTag, type ManageOverview, type ManageRow, type TagColor } from "@/lib/comunicados/types";
import { searchKey } from "@/lib/rh/registration/combo-search";
import { cn } from "@/lib/utils";
import { AnnouncementEditor } from "./announcement-editor";
import { CARD, FOCUS, INK, KindBadge, MUTED, PRIMARY, StateBadge, TagChip, formatDay, formatDayTime } from "./comms-visuals";
import { Pager, usePagination } from "./comms-pager";
import { ReadReportDialog } from "./read-report-dialog";

type Tab = "comunicados" | "etiquetas";
type StateFilter = "todos" | CommsState;

type StatTone = "teal" | "slate" | "blue";

const STAT_TONE: Record<StatTone, string> = {
  teal: "bg-[#e1f3f4] text-[#0f6f78]",
  slate: "bg-[#eef3f5] text-[#4a6470]",
  blue: "bg-[#e9f0fa] text-[#3d6ea6]",
};

/** Cartão de número do topo. Os que filtram a lista viram botão (e mostram quando estão ativos). */
function Stat({
  label,
  value,
  hint,
  icon: Icon,
  tone,
  glow,
  active,
  onClick,
  className,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: typeof Megaphone;
  tone: StatTone;
  /** Fundo levemente colorido nos números principais (no ar e leitura). */
  glow?: boolean;
  active?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const body = (
    <>
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl sm:size-12", STAT_TONE[tone])}>
        <Icon className="size-5 sm:size-6" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium leading-tight text-[#3b5560]">{label}</span>
        <span className={cn("text-[1.75rem] font-bold leading-tight tabular-nums sm:text-3xl", INK)}>{value}</span>
        {/* No celular a dica some: quebrava em 3 linhas e desalinhava a grade. */}
        {hint && <span className={cn("hidden text-xs leading-snug sm:block", MUTED)}>{hint}</span>}
      </span>
    </>
  );
  const base = cn(
    CARD,
    "flex min-w-0 items-start gap-3 p-4 text-left sm:gap-4 sm:p-5",
    glow && "bg-[linear-gradient(135deg,#f0f9fa_0%,#ffffff_70%)]",
    className,
  );
  if (!onClick) return <div className={base}>{body}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        base,
        "transition-[box-shadow,border-color] hover:border-[#c9dfe4] hover:shadow-[0_10px_24px_-18px_rgba(4,32,47,0.45)]",
        FOCUS,
        active && "border-[#7fc3cb] shadow-[0_0_0_3px_rgba(71,205,208,0.18)]",
      )}
    >
      {body}
    </button>
  );
}

function dateLine(row: ManageRow): string {
  if (row.state === "agendado") return `Agendado para ${formatDayTime(row.publish_at)}`;
  if (row.state === "rascunho") return `Rascunho · editado em ${formatDay(row.updated_at)}`;
  return `Publicado em ${formatDay(row.published_at)}${row.expires_at ? (row.state === "expirado" ? ` · saiu do mural em ${formatDay(row.expires_at)}` : ` · no mural até ${formatDay(row.expires_at)}`) : ""}`;
}

function ReadMeter({ row }: { row: ManageRow }) {
  if (row.state === "rascunho" || row.state === "agendado") {
    return (
      <span className={cn("text-sm", MUTED)}>
        {row.state === "agendado" ? (row.recipients === 1 ? "1 pessoa vai receber" : `${row.recipients} pessoas vão receber`) : "Ainda não enviado"}
      </span>
    );
  }
  const feedz = row.source === "feedz" && row.feedz_read !== null;
  const read = feedz ? (row.feedz_read ?? 0) : row.read;
  const total = feedz ? (row.feedz_read ?? 0) + (row.feedz_unread ?? 0) : row.recipients;
  const rate = readRate(read, total) ?? 0;
  return (
    <span className="flex w-full flex-col gap-2">
      <span className="flex items-baseline justify-between gap-2 text-sm">
        <span className={INK}>
          <span className="tabular-nums">{read}</span> de <span className="tabular-nums">{total}</span> {row.kind === "obrigatorio" ? "confirmaram" : "leram"}
        </span>
        <span className={cn("font-medium tabular-nums", INK)}>{rate}%</span>
      </span>
      <span className="h-2 overflow-hidden rounded-full bg-[#e6eef1]">
        <span className="block h-full rounded-full bg-[#14858c]" style={{ width: `${rate}%` }} />
      </span>
    </span>
  );
}

function Thumb({ row }: { row: ManageRow }) {
  if (row.image_url) {
    return (
      <span className="relative block aspect-[7/8] w-14 shrink-0 overflow-hidden rounded-xl bg-[#eef3f5] ring-1 ring-[#e1ebee] sm:w-[4.5rem]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={row.image_url} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
      </span>
    );
  }
  const Icon = row.kind === "obrigatorio" ? ShieldCheck : Megaphone;
  return (
    <span className="grid aspect-[7/8] w-14 shrink-0 place-items-center rounded-xl bg-[linear-gradient(135deg,#f0f8f9,#e1f0f2)] text-[#1d7086] ring-1 ring-[#e1ebee] sm:w-[4.5rem]">
      <Icon className="size-6" aria-hidden />
    </span>
  );
}

function RowMenu({
  row,
  onEdit,
  onReport,
  onAction,
  onDelete,
}: {
  row: ManageRow;
  onEdit: () => void;
  onReport: () => void;
  onAction: (action: "arquivar" | "desarquivar" | "duplicar") => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const item = (label: string, icon: typeof Copy, run: () => void, danger = false) => (
    <button
      type="button"
      onClick={() => {
        setOpen(false);
        run();
      }}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm",
        FOCUS,
        danger ? "text-red-700 hover:bg-red-50" : "text-[#0d2a38] hover:bg-[#f1f7f8]",
      )}
    >
      {(() => {
        const Icon = icon;
        return <Icon className="size-4" aria-hidden />;
      })()}
      {label}
    </button>
  );
  const published = row.state === "no_ar" || row.state === "expirado" || row.state === "arquivado";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(event) => event.stopPropagation()}
          aria-label={`Ações de ${row.subject}`}
          className={cn("grid size-11 shrink-0 place-items-center rounded-xl text-[#3b5560] hover:bg-[#eef5f7]", FOCUS)}
        >
          <MoreHorizontal className="size-5" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-52 p-1.5" onClick={(event) => event.stopPropagation()}>
        {published && item("Ver leitura", BarChart3, onReport)}
        {item(published ? "Editar texto e arte" : "Editar", PencilLine, onEdit)}
        {item("Duplicar", Copy, () => onAction("duplicar"))}
        {(row.state === "no_ar" || row.state === "expirado") && item("Arquivar", Archive, () => onAction("arquivar"))}
        {row.state === "arquivado" && item("Tirar do arquivo", ArchiveRestore, () => onAction("desarquivar"))}
        {item("Apagar", Trash2, onDelete, true)}
      </PopoverContent>
    </Popover>
  );
}

function TagDialog({ tag, onClose, onSaved }: { tag: CommsTag | null; onClose: () => void; onSaved: (tags: CommsTag[]) => void }) {
  const [name, setName] = useState(tag?.name ?? "");
  const [color, setColor] = useState<TagColor>(tag?.color ?? "teal");
  const [active, setActive] = useState(tag?.is_active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const body = { name, color, is_active: active };
      const { tags } = tag
        ? await commsCall<{ tags: CommsTag[] }>(`/api/rh/comunicados/etiquetas/${tag.id}`, { method: "PUT", body })
        : await commsCall<{ tags: CommsTag[] }>("/api/rh/comunicados/etiquetas", { method: "POST", body });
      onSaved(tags);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{tag ? "Editar etiqueta" : "Nova etiqueta"}</DialogTitle>
          <DialogDescription>A etiqueta agrupa os comunicados por tema na página e no filtro.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="etiqueta-nome" className={cn("text-sm font-semibold", INK)}>
              Nome
            </label>
            <Input id="etiqueta-nome" value={name} onChange={(event) => setName(event.target.value)} maxLength={60} className="h-10 rounded-xl" />
          </div>
          <div className="space-y-1.5">
            <span className={cn("text-sm font-semibold", INK)}>Cor</span>
            <div role="radiogroup" aria-label="Cor" className="flex flex-wrap gap-2">
              {TAG_COLOR_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={color === key}
                  onClick={() => setColor(key)}
                  className={cn("rounded-full p-0.5 ring-2", FOCUS, color === key ? "ring-[#0f5f70]" : "ring-transparent")}
                >
                  <span className={cn("block rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset", TAG_COLORS[key])}>{name.trim() || "Etiqueta"}</span>
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center justify-between gap-3 rounded-xl border border-[#e6eef0] px-4 py-3">
            <span>
              <span className={cn("block text-sm font-semibold", INK)}>Em uso</span>
              <span className={cn("block text-xs", MUTED)}>Fora de uso some do editor, mas continua nos comunicados antigos.</span>
            </span>
            <Switch checked={active} onChange={setActive} label={active ? "Etiqueta em uso" : "Etiqueta fora de uso"} />
          </label>
          {error && <p className="text-sm text-red-700">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={saving || name.trim().length < 2} className={PRIMARY}>
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function GestaoComunicadosClient({ initial }: { initial: ManageOverview }) {
  const router = useRouter();
  const params = useSearchParams();
  const [data, setData] = useState(initial);
  const [tab, setTab] = useState<Tab>("comunicados");
  const [stateFilter, setStateFilter] = useState<StateFilter>("todos");
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [editor, setEditor] = useState<{ id: string | null } | null>(params.get("novo") ? { id: null } : null);
  const [report, setReport] = useState<string | null>(params.get("c"));
  const [deleting, setDeleting] = useState<ManageRow | null>(null);
  const [tagEdit, setTagEdit] = useState<{ tag: CommsTag | null } | null>(null);
  const [tagDelete, setTagDelete] = useState<CommsTag | null>(null);
  const [notice, setNoticeState] = useState<{ text: string; reportId: string | null } | null>(null);
  const setNotice = (text: string | null, reportId: string | null = null) => setNoticeState(text ? { text, reportId } : null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (params.get("novo") || params.get("c")) router.replace("/rh/comunicados", { scroll: false });
    // Só limpa o endereço depois de abrir o que ele pedia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reload = useCallback(async () => {
    try {
      setData(await commsCall<ManageOverview>("/api/rh/comunicados"));
    } catch (caught) {
      setError((caught as Error).message);
    }
  }, []);

  async function runAction(row: ManageRow, action: "arquivar" | "desarquivar" | "duplicar") {
    setError(null);
    try {
      const result = await commsCall<{ id: string }>(`/api/rh/comunicados/${row.id}/acao`, { method: "POST", body: { acao: action } });
      await reload();
      if (action === "duplicar") {
        setNotice("Cópia criada como rascunho.");
        setEditor({ id: result.id });
      } else {
        setNotice(action === "arquivar" ? "Comunicado arquivado: sumiu da página e do mural." : "Comunicado de volta ao ar.");
      }
    } catch (caught) {
      setError((caught as Error).message);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await commsCall(`/api/rh/comunicados/${deleting.id}`, { method: "DELETE" });
      setDeleting(null);
      setNotice("Comunicado apagado.");
      await reload();
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmTagDelete() {
    if (!tagDelete) return;
    setBusy(true);
    try {
      await commsCall(`/api/rh/comunicados/etiquetas/${tagDelete.id}`, { method: "DELETE" });
      setTagDelete(null);
      await reload();
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const term = searchKey(query);
  const byState = (state: StateFilter) => data.rows.filter((row) => state === "todos" || row.state === state);
  const base = byState(stateFilter).filter((row) => !term || searchKey(`${row.subject} ${row.tag?.name ?? ""} ${row.audience_label}`).includes(term));
  const visible = tagFilter.length ? base.filter((row) => row.tag && tagFilter.includes(row.tag.id)) : base;
  // 20 por página: só o histórico do Feedz são 81 linhas. Filtro novo volta para a página 1.
  const paging = usePagination(visible, 20, `${stateFilter}|${tagFilter.join(",")}|${term}`);
  const listTop = useRef<HTMLElement>(null);
  const tagOptions = useMemo(
    () =>
      data.tags
        .map((tag) => ({ value: tag.id, label: tag.name, count: base.filter((row) => row.tag?.id === tag.id).length }))
        .filter((option) => option.count > 0 || tagFilter.includes(option.value)),
    [data.tags, base, tagFilter],
  );

  const stateOptions: Array<{ value: StateFilter; label: string; count: number }> = [
    { value: "todos", label: "Todos", count: data.rows.length },
    ...(["no_ar", "agendado", "rascunho", "expirado", "arquivado"] as CommsState[])
      .map((state) => ({ value: state as StateFilter, label: STATE_LABELS[state], count: byState(state).length }))
      .filter((option) => option.count > 0 || option.value === stateFilter),
  ];

  return (
    <div className="space-y-6">
      {/* Topo no modelo do usuário (24/11/2026): ícone, título da área, frase e a ação principal. */}
      <div className="flex flex-wrap items-center gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(135deg,#eef8f9,#dceff1)] text-[#0f5f70] ring-1 ring-[#d3e8eb] sm:size-14">
          <Megaphone className="size-6 sm:size-7" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <h2 className={cn("text-2xl font-bold leading-tight sm:text-[1.75rem]", INK)}>Comunicados</h2>
          <p className={cn("mt-0.5 text-sm sm:text-[0.95rem]", MUTED)}>
            {data.can_publish_all ? "Publique para o escritório e acompanhe quem leu." : "Publique para a sua equipe e acompanhe quem leu."}
          </p>
        </div>
        <Button
          onClick={() => setEditor({ id: null })}
          className={cn("h-12 w-full rounded-xl px-6 text-base shadow-[0_10px_24px_-14px_rgba(15,95,112,0.8)] sm:w-auto", PRIMARY)}
        >
          <Plus className="size-5" aria-hidden />
          Novo comunicado
        </Button>
      </div>
      <section aria-label="Resumo" className="grid grid-cols-2 gap-3 sm:grid-cols-6 sm:gap-4 xl:grid-cols-5">
        <Stat
          label="No ar"
          value={data.stats.live}
          icon={Megaphone}
          tone="teal"
          glow
          active={stateFilter === "no_ar"}
          onClick={() => setStateFilter(stateFilter === "no_ar" ? "todos" : "no_ar")}
          className="sm:col-span-2 xl:col-span-1"
        />
        <Stat
          label="Agendados"
          value={data.stats.scheduled}
          icon={CalendarDays}
          tone="slate"
          active={stateFilter === "agendado"}
          onClick={() => setStateFilter(stateFilter === "agendado" ? "todos" : "agendado")}
          className="sm:col-span-2 xl:col-span-1"
        />
        <Stat
          label="Rascunhos"
          value={data.stats.drafts}
          icon={FileText}
          tone="slate"
          active={stateFilter === "rascunho"}
          onClick={() => setStateFilter(stateFilter === "rascunho" ? "todos" : "rascunho")}
          className="sm:col-span-2 xl:col-span-1"
        />
        <Stat
          label="Leitura em 90 dias"
          value={data.stats.read_rate_90d === null ? "—" : `${data.stats.read_rate_90d}%`}
          hint="Só o que saiu pelo ORQESTRAI"
          icon={BarChart3}
          tone="teal"
          glow
          className="sm:col-span-3 xl:col-span-1"
        />
        <Stat
          label="Falta confirmar"
          value={data.stats.pending_mandatory}
          hint="Pessoas em leitura obrigatória no ar"
          icon={Users}
          tone="blue"
          className="col-span-2 sm:col-span-3 xl:col-span-1"
        />
      </section>

      {notice && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">
          <span className="min-w-0 flex-1">{notice.text}</span>
          {notice.reportId && (
            <button
              type="button"
              onClick={() => {
                setReport(notice.reportId);
                setNotice(null);
              }}
              className={cn("inline-flex h-9 items-center rounded-lg bg-white px-3 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100", FOCUS)}
            >
              Ver leitura
            </button>
          )}
          <button type="button" onClick={() => setNotice(null)} className={cn("inline-flex h-9 items-center rounded-lg px-2 text-sm font-semibold underline", FOCUS)}>
            Fechar
          </button>
        </div>
      )}
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {data.can_publish_all && (
        <div role="tablist" aria-label="Seções" className="flex gap-1 border-b border-[#e1ebee]">
          {[
            { value: "comunicados" as const, label: "Comunicados", icon: Megaphone },
            { value: "etiquetas" as const, label: "Etiquetas", icon: Tags },
          ].map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={tab === item.value}
              onClick={() => setTab(item.value)}
              className={cn(
                "-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-4 pb-3 pt-1 text-[0.95rem] font-semibold",
                FOCUS,
                tab === item.value ? "border-[#0f5f70] text-[#0f5f70]" : "border-transparent text-[#5a717b] hover:text-[#0d2a38]",
              )}
            >
              <item.icon className="size-4" aria-hidden />
              {item.label}
            </button>
          ))}
        </div>
      )}

      {tab === "comunicados" ? (
        <section ref={listTop} className="scroll-mt-36 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <ChoiceChips label="Situação" value={stateFilter} onChange={setStateFilter} options={stateOptions} />
            {tagOptions.length > 0 && (
              <FilterMenu
                label="Etiqueta"
                options={tagOptions}
                selected={tagFilter}
                onToggle={(value) => setTagFilter((current) => (current.includes(value) ? current.filter((item) => item !== value) : [...current, value]))}
                onClear={() => setTagFilter([])}
              />
            )}
            <div className="relative ml-auto w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7b929c]" aria-hidden />
              <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar comunicado" className="h-11 rounded-xl bg-white pl-9" aria-label="Buscar comunicado" />
            </div>
          </div>

          {visible.length ? (
            <>
            <ul className="space-y-3">
              {paging.items.map((row) => {
                const published = row.state === "no_ar" || row.state === "expirado" || row.state === "arquivado";
                const open = () => (published ? setReport(row.id) : setEditor({ id: row.id }));
                return (
                  <li key={row.id} className={cn(CARD, "flex items-start gap-2 p-3 transition-[border-color,box-shadow] hover:border-[#cfe1e6] hover:shadow-[0_10px_24px_-18px_rgba(4,32,47,0.4)] sm:gap-3 sm:p-4 lg:items-center")}>
                    <button
                      type="button"
                      onClick={open}
                      className={cn("flex min-w-0 flex-1 flex-col gap-3 rounded-xl text-left lg:flex-row lg:items-center lg:gap-5", FOCUS)}
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                        <Thumb row={row} />
                        <span className="flex min-w-0 flex-1 flex-col gap-2">
                          <span className={cn("line-clamp-2 text-[0.95rem] font-semibold leading-snug sm:text-base", INK)}>{row.subject}</span>
                          <span className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm", MUTED)}>
                            <StateBadge state={row.state} />
                            <TagChip tag={row.tag} icon />
                            <KindBadge kind={row.kind} />
                            <span className="inline-flex items-center gap-1.5">
                              <Users className="size-4 shrink-0" aria-hidden />
                              {row.audience_label}
                            </span>
                            <span className="hidden h-4 w-px bg-[#d9e5e9] sm:block" aria-hidden />
                            <span className="inline-flex items-center gap-1.5">
                              <CalendarDays className="size-4 shrink-0" aria-hidden />
                              {dateLine(row)}
                            </span>
                          </span>
                          {row.author && (
                            <span className="inline-flex items-center gap-2 text-sm text-[#3b5560]">
                              <PersonPhoto person={row.author} size="xs" />
                              {row.author.name}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="flex w-full items-center gap-5 lg:w-auto lg:shrink-0 lg:self-stretch lg:border-l lg:border-[#e6eef1] lg:pl-5">
                        <span className="min-w-0 flex-1 lg:w-56 lg:flex-none">
                          <ReadMeter row={row} />
                        </span>
                        <span className={cn("flex shrink-0 items-center gap-3 text-sm tabular-nums", MUTED)}>
                          <span className="inline-flex items-center gap-1" aria-label={row.likes === 1 ? "1 curtida" : `${row.likes} curtidas`}>
                            <Heart className="size-[1.1rem]" aria-hidden />
                            {row.likes > 0 && row.likes}
                          </span>
                          {row.comments > 0 && (
                            <span className="inline-flex items-center gap-1" aria-label={`${row.comments} comentários`}>
                              <MessageCircle className="size-[1.1rem]" aria-hidden />
                              {row.comments}
                            </span>
                          )}
                          {row.cta_label && row.clicks > 0 && (
                            <span className="inline-flex items-center gap-1" aria-label={`${row.clicks} cliques no botão`} title={`Cliques em “${row.cta_label}”`}>
                              <MousePointerClick className="size-[1.1rem]" aria-hidden />
                              {row.clicks}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                    {row.can_edit && <span className="hidden h-12 w-px shrink-0 bg-[#e6eef1] lg:block" aria-hidden />}
                    {row.can_edit && (
                      <RowMenu
                        row={row}
                        onEdit={() => setEditor({ id: row.id })}
                        onReport={() => setReport(row.id)}
                        onAction={(action) => runAction(row, action)}
                        onDelete={() => setDeleting(row)}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
            <Pager
              page={paging.page}
              pageCount={paging.pageCount}
              total={paging.total}
              size={paging.size}
              noun={paging.total === 1 ? "comunicado" : "comunicados"}
              onChange={paging.setPage}
              scrollTo={listTop}
            />
            </>
          ) : (
            <div className={cn(CARD, "grid place-items-center gap-3 px-6 py-14 text-center")}>
              <span className="grid size-12 place-items-center rounded-2xl bg-[#e8f8f8] text-[#1d7086]">
                <Megaphone className="size-6" aria-hidden />
              </span>
              <p className={cn("font-semibold", INK)}>{data.rows.length ? "Nada com esses filtros" : "Nenhum comunicado ainda"}</p>
              <p className={cn("max-w-md text-sm", MUTED)}>
                {data.rows.length ? "Troque a situação, a etiqueta ou a busca." : "Crie o primeiro: ele aparece no mural, na página de Comunicados e no sino de quem recebe."}
              </p>
            </div>
          )}
        </section>
      ) : (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={cn("text-sm", MUTED)}>Etiqueta fora de uso some do editor, mas continua nos comunicados antigos.</p>
            <Button variant="outline" onClick={() => setTagEdit({ tag: null })} className="h-10 rounded-xl">
              <Plus className="size-4" aria-hidden />
              Nova etiqueta
            </Button>
          </div>
          <ul className={cn(CARD, "divide-y divide-[#f0f4f5]")}>
            {data.tags.map((tag) => (
              <li key={tag.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <TagChip tag={tag} className={cn(!tag.is_active && "opacity-50")} />
                <span className={cn("text-xs", MUTED)}>
                  {tag.count === 1 ? "1 comunicado" : `${tag.count ?? 0} comunicados`}
                  {!tag.is_active && " · fora de uso"}
                </span>
                <span className="ml-auto flex items-center gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setTagEdit({ tag })} aria-label={`Editar ${tag.name}`}>
                    <PencilLine className="size-4" aria-hidden />
                    Editar
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setTagDelete(tag)} className="text-[#7b929c] hover:text-red-700" aria-label={`Apagar ${tag.name}`}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {editor && (
        <AnnouncementEditor
          key={editor.id ?? "novo"}
          overview={data}
          editingId={editor.id}
          onClose={() => setEditor(null)}
          onSaved={async (message, saved) => {
            setEditor(null);
            setNotice(message, saved?.status === "publicado" ? saved.id : null);
            await reload();
          }}
        />
      )}
      {report && <ReadReportDialog key={report} id={report} onClose={() => setReport(null)} onChanged={reload} />}
      {tagEdit && (
        <TagDialog
          tag={tagEdit.tag}
          onClose={() => setTagEdit(null)}
          onSaved={async () => {
            setTagEdit(null);
            await reload();
          }}
        />
      )}

      {deleting && (
        <Dialog open onOpenChange={(open) => !open && !busy && setDeleting(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Apagar comunicado?</DialogTitle>
              <DialogDescription>
                {deleting.state === "rascunho" || deleting.state === "agendado"
                  ? `“${deleting.subject}” ainda não foi enviado e é apagado. Não dá para desfazer.`
                  : `“${deleting.subject}” some para todo mundo, com leituras, curtidas e comentários. Não dá para desfazer.`}
                {deleting.state === "no_ar" ? " Para só tirar do ar, use Arquivar." : ""}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setDeleting(null)} disabled={busy}>
                Cancelar
              </Button>
              <Button onClick={confirmDelete} disabled={busy} className="bg-red-700 text-white hover:bg-red-800">
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
                Apagar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {tagDelete && (
        <Dialog open onOpenChange={(open) => !open && !busy && setTagDelete(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Apagar a etiqueta?</DialogTitle>
              <DialogDescription>
                {tagDelete.count
                  ? `${tagDelete.count === 1 ? "1 comunicado fica" : `${tagDelete.count} comunicados ficam`} sem etiqueta. Para só esconder do editor, deixe fora de uso.`
                  : "Nenhum comunicado usa esta etiqueta."}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setTagDelete(null)} disabled={busy}>
                Cancelar
              </Button>
              <Button onClick={confirmTagDelete} disabled={busy} className="bg-red-700 text-white hover:bg-red-800">
                {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
                Apagar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
