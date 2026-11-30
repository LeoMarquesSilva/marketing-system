"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ClipboardList,
  Download,
  HeartCrack,
  ListChecks,
  Loader2,
  Percent,
  Plus,
  Quote,
  Table2,
  UserMinus,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ChoiceChips, Switch } from "@/components/rh/form-controls";
import { AreaTile, PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import { commsCall as call } from "@/lib/comunicados/client";
import {
  GROUP_LABEL,
  TENURE_LABEL,
  type BreakdownRow,
  type MonthPoint,
  type PeriodKey,
  type TerminationGroup,
  type TerminationReason,
  type TerminationRecord,
  type TurnoverOverview,
} from "@/lib/rh/desligamentos/types";
import { cn } from "@/lib/utils";
import { BODY, CARD, FOCUS, INK, MUTED, formatDay } from "@/components/rh/equipe/equipe-visuals";
import { RecordDialog } from "./record-dialog";
import { TerminationDialog } from "./termination-dialog";

/** Paleta validada (scripts/validate_palette.js, modo claro): admissões, voluntário, involuntário, outros. */
const SERIES = {
  admissions: { color: "#1f78b4", label: "Admissões" },
  voluntary: { color: "#c07a1a", label: "Voluntário" },
  involuntary: { color: "#7b4fb0", label: "Involuntário" },
  other: { color: "#2a9d8f", label: "Acordo e outros" },
} as const;

const GROUP_CHIP: Record<TerminationGroup, string> = {
  voluntario: "bg-[#fbf1e3] text-[#7a4a0c]",
  involuntario: "bg-[#f1ebf8] text-[#553585]",
  acordo: "bg-[#e5f4f2] text-[#1b6a61]",
  outro: "bg-[#e5f4f2] text-[#1b6a61]",
  nao_informado: "bg-[#eef3f5] text-[#4a6470]",
};

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const monthName = (month: string, withYear = false) => `${MONTHS[Number(month.slice(5, 7)) - 1]}${withYear ? ` ${month.slice(2, 4)}` : ""}`;

function Stat({ icon: Icon, label, value, hint, tone }: { icon: LucideIcon; label: string; value: string; hint: string; tone: string }) {
  return (
    <div className={cn(CARD, "flex min-w-0 flex-col items-start gap-2.5 p-4 sm:flex-row sm:items-center sm:gap-3.5 sm:p-5")}>
      <span className={cn("grid size-12 shrink-0 place-items-center rounded-2xl", tone)}>
        <Icon className="size-6" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className={cn("block text-sm font-medium", BODY)}>{label}</span>
        <span className={cn("block text-2xl font-bold leading-tight tabular-nums", INK)}>{value}</span>
        <span className={cn("hidden text-[12px] sm:block", MUTED)}>{hint}</span>
      </span>
    </div>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
      {Object.values(SERIES).map((series) => (
        <li key={series.label} className={cn("flex items-center gap-1.5 text-[12px]", BODY)}>
          <span className="size-2.5 rounded-sm" style={{ background: series.color }} aria-hidden />
          {series.label}
        </li>
      ))}
    </ul>
  );
}

function MonthlyChart({ months }: { months: MonthPoint[] }) {
  const [hover, setHover] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  // Leitura fixa acima das barras (o balão flutuante ficava escondido pela área rolável):
  // mês com o mouse em cima, senão o tocado, senão o último mês com movimento.
  const lastActive = [...months].reverse().find((point) => point.admissions + point.voluntary + point.involuntary + point.other > 0);
  const shown = months.find((point) => point.month === (hover ?? selected)) ?? lastActive ?? months.at(-1) ?? null;
  const max = Math.max(1, ...months.map((point) => Math.max(point.admissions, point.voluntary + point.involuntary + point.other)));
  const height = 168;
  const scale = (value: number) => (value / max) * height;
  const showYear = new Set(months.map((point) => point.month.slice(0, 4))).size > 1;
  const ticks = [max, Math.round(max / 2), 0].filter((value, index, list) => list.indexOf(value) === index);

  return (
    <section className={cn(CARD, "p-5")}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className={cn("text-base font-semibold", INK)}>Admissões e desligamentos por mês</h2>
          <p className={cn("text-[12px]", MUTED)}>Passe o mouse ou toque num mês para ver os números e a taxa</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Legend />
          <button
            type="button"
            onClick={() => setTable((value) => !value)}
            aria-pressed={table}
            className={cn("inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[#347796] hover:bg-[#eef6f8] sm:h-9", FOCUS)}
          >
            <Table2 className="size-3.5" aria-hidden />
            {table ? "Ver gráfico" : "Ver tabela"}
          </button>
        </div>
      </div>
      {table ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className={cn("text-left text-[12px]", MUTED)}>
                <th className="py-2 font-medium">Mês</th>
                <th className="py-2 text-right font-medium">Admissões</th>
                <th className="py-2 text-right font-medium">Voluntário</th>
                <th className="py-2 text-right font-medium">Involuntário</th>
                <th className="py-2 text-right font-medium">Acordo e outros</th>
                <th className="py-2 text-right font-medium">Taxa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef3f5] tabular-nums">
              {months.map((point) => (
                <tr key={point.month} className={BODY}>
                  <td className="py-2 capitalize">{monthName(point.month, true)}</td>
                  <td className="py-2 text-right">{point.admissions}</td>
                  <td className="py-2 text-right">{point.voluntary}</td>
                  <td className="py-2 text-right">{point.involuntary}</td>
                  <td className="py-2 text-right">{point.other}</td>
                  <td className="py-2 text-right">{point.rate === null ? "—" : `${point.rate.toLocaleString("pt-BR")}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
        {shown && (
          <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl bg-[#f6f9fa] px-3.5 py-2.5 text-sm" aria-live="polite">
            <span className={cn("font-semibold capitalize", INK)}>{monthName(shown.month, true)}</span>
            {(["admissions", "voluntary", "involuntary", "other"] as const).map((key) => (
              <span key={key} className={cn("flex items-center gap-1.5", BODY)}>
                <span className="size-2.5 rounded-sm" style={{ background: SERIES[key].color }} aria-hidden />
                {SERIES[key].label}
                <span className={cn("font-semibold tabular-nums", INK)}>{shown[key]}</span>
              </span>
            ))}
            <span className={cn("flex items-center gap-1.5", BODY)}>
              Taxa do mês
              <span className={cn("font-semibold tabular-nums", INK)}>{shown.rate === null ? "—" : `${shown.rate.toLocaleString("pt-BR")}%`}</span>
            </span>
          </div>
        )}
        <div className="flex gap-2">
          <div className="relative w-6 shrink-0" style={{ height }} aria-hidden>
            {ticks.map((tick) => (
              <span key={tick} className={cn("absolute right-0 -translate-y-1/2 text-[12px] tabular-nums", MUTED)} style={{ top: height - scale(tick) }}>
                {tick}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1 overflow-x-auto">
            <div className="relative flex min-w-max items-end gap-1 sm:min-w-0" style={{ height: height + 24 }}>
              {ticks.map((tick) => (
                <span key={tick} className="pointer-events-none absolute inset-x-0 border-t border-[#eef3f5]" style={{ top: height - scale(tick) }} aria-hidden />
              ))}
              {months.map((point, index) => {
                const leaving = point.voluntary + point.involuntary + point.other;
                const active = shown?.month === point.month;
                return (
                  <button
                    key={point.month}
                    type="button"
                    aria-pressed={selected === point.month}
                    onMouseEnter={() => setHover(point.month)}
                    onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover(point.month)}
                    onBlur={() => setHover(null)}
                    onClick={() => setSelected(point.month)}
                    aria-label={`${monthName(point.month, true)}: ${point.admissions} admissões, ${leaving} desligamentos`}
                    className={cn("relative flex min-w-[38px] flex-1 flex-col items-center rounded-md", FOCUS, active && "bg-[#f4fafb]")}
                    style={{ height: height + 24 }}
                  >
                    <span className="flex flex-1 items-end gap-[3px]">
                      <span className="w-3 rounded-t-[4px]" style={{ height: scale(point.admissions), background: SERIES.admissions.color }} />
                      <span className="flex w-3 flex-col-reverse gap-[2px]">
                        {(["voluntary", "involuntary", "other"] as const).map((key, index, list) =>
                          point[key] ? (
                            <span
                              key={key}
                              className={cn(list.slice(index + 1).every((next) => !point[next]) && "rounded-t-[4px]")}
                              style={{ height: Math.max(2, scale(point[key]) - 2), background: SERIES[key].color }}
                            />
                          ) : null
                        )}
                      </span>
                    </span>
                    <span className={cn("mt-1.5 h-[18px] text-[12px] capitalize", active ? cn("font-semibold", INK) : MUTED)}>
                      {monthName(point.month, showYear && (index === 0 || point.month.endsWith("-01")))}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        </>
      )}
    </section>
  );
}

function Breakdown({ title, rows, people = false, hint }: { title: string; rows: BreakdownRow[]; people?: boolean; hint?: string }) {
  const max = Math.max(1, ...rows.map((row) => row.total));
  return (
    <section className={cn(CARD, "p-5")}>
      <h2 className={cn("text-base font-semibold", INK, !hint && "mb-3")}>{title}</h2>
      {hint && <p className={cn("mb-3 text-[12px]", MUTED)}>{hint}</p>}
      {rows.length ? (
        <ul className="space-y-2.5">
          {rows.slice(0, 8).map((row) => (
            <li key={row.key} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto] items-center gap-3">
              <span className="flex min-w-0 items-center gap-2">
                {people && row.person ? <PersonPhoto person={row.person} size="xs" /> : !people && row.key !== "nao_informado" && title === "Por área" ? <AreaTile area={row.label} className="size-5" /> : null}
                <span className={cn("truncate text-sm", BODY)}>{row.label}</span>
              </span>
              <span className="h-2.5 overflow-hidden rounded-full bg-[#eef3f5]">
                {/* Série única (total): cor neutra da marca, para não confundir com "voluntário" do gráfico. */}
                <span className="block h-full rounded-full bg-[#0f5f70]" style={{ width: `${(row.total / max) * 100}%` }} />
              </span>
              <span className={cn("text-right text-[12px] tabular-nums", MUTED)}>
                <span className={cn("text-sm font-semibold", INK)}>{row.total}</span>
                {row.voluntary ? ` · ${row.voluntary} vol.` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={cn("text-sm", MUTED)}>Nenhum desligamento no período.</p>
      )}
    </section>
  );
}

function ReasonsDialog({ reasons, onClose, onChanged }: { reasons: TerminationReason[]; onClose: () => void; onChanged: () => void }) {
  const [list, setList] = useState(reasons);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = async (body: { id?: string; name: string; is_active: boolean }) => {
    setBusy(body.id ?? "novo");
    setError(null);
    try {
      const saved = await call<TerminationReason>("/api/rh/desligamentos/motivos", { method: "POST", body });
      setList((current) => (body.id ? current.map((item) => (item.id === saved.id ? saved : item)) : [...current, saved]));
      if (!body.id) setName("");
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Motivos de desligamento</DialogTitle>
          <DialogDescription>Desligado, o motivo some da lista, mas os registros antigos continuam com ele.</DialogDescription>
        </DialogHeader>
        <ul className="divide-y divide-[#eef3f5]">
          {list.map((reason) => (
            <li key={reason.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className={cn("text-sm", reason.is_active ? INK : MUTED)}>{reason.name}</span>
              <Switch label={`Usar o motivo ${reason.name}`} checked={reason.is_active} disabled={busy === reason.id} onChange={(value) => save({ id: reason.id, name: reason.name, is_active: value })} />
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Novo motivo" maxLength={80} aria-label="Novo motivo" />
          <button
            type="button"
            disabled={!name.trim() || busy === "novo"}
            onClick={() => save({ name: name.trim(), is_active: true })}
            className={cn("inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[#0f5f70] px-3 text-sm font-semibold text-white hover:bg-[#0c5262] disabled:opacity-50", FOCUS)}
          >
            {busy === "novo" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />}
            Adicionar
          </button>
        </div>
        {error && <p className="text-sm text-red-700">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}

async function exportRecords(records: TerminationRecord[], label: string) {
  const XLSX = await import("xlsx");
  const rows = records.map((record) => ({
    Pessoa: record.person.full_name,
    Cargo: record.position ?? "",
    Área: record.department ?? "",
    "Gestor direto": record.manager?.full_name ?? "",
    Admissão: record.admission_date ? formatDay(record.admission_date) : "",
    "Último dia": formatDay(record.last_day),
    "Tempo de casa": record.tenure_band ? TENURE_LABEL[record.tenure_band] : "",
    Tipo: GROUP_LABEL[record.group],
    Motivo: record.reason?.name ?? "Não informado",
    Lamentada: record.regrettable === null ? "" : record.regrettable ? "Sim" : "Não",
    Recontrataria: record.rehire ?? "",
    Entrevista: record.interview ? "Feita" : "Não",
    Origem: record.source === "feedz" ? "Feedz" : "ORQESTRAI",
  }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), "Desligamentos");
  XLSX.writeFile(book, `desligamentos - ${label}.xlsx`);
}

export function TurnoverClient({ data, initialRegister = null }: { data: TurnoverOverview; initialRegister?: string | null }) {
  const router = useRouter();
  // ?registrar=<pessoa> (aviso do VIOS no sino do RH): já abre o registro com a pessoa.
  const [registering, setRegistering] = useState<{ employeeId: string | null; record: TerminationRecord | null } | null>(() =>
    initialRegister && data.people.some((person) => person.id === initialRegister) ? { employeeId: initialRegister, record: null } : null
  );
  const [opened, setOpened] = useState<TerminationRecord | null>(null);
  const [reasonsOpen, setReasonsOpen] = useState(false);
  const [groupFilter, setGroupFilter] = useState<"todos" | TerminationGroup>("todos");
  const { summary, interview } = data;
  const refresh = () => router.refresh();

  const records = useMemo(() => (groupFilter === "todos" ? data.records : data.records.filter((record) => record.group === groupFilter)), [data.records, groupFilter]);
  const groups = useMemo(() => {
    const map = new Map<TerminationGroup, number>();
    for (const record of data.records) map.set(record.group, (map.get(record.group) ?? 0) + 1);
    return map;
  }, [data.records]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ChoiceChips<PeriodKey>
          label="Período"
          value={data.period.key}
          onChange={(key) => router.push(key === "12m" ? "/rh/turnover" : `/rh/turnover?periodo=${key}`)}
          options={[
            { value: "12m", label: "Últimos 12 meses" },
            { value: "ano", label: "Este ano" },
            { value: "ano_anterior", label: "Ano passado" },
            { value: "tudo", label: "Todo o histórico" },
          ]}
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setReasonsOpen(true)}
            className={cn("inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#dce9eb] bg-white px-3.5 text-sm font-semibold text-[#3b5560] hover:bg-[#f4fafb]", FOCUS)}
          >
            <ListChecks className="size-4" aria-hidden />
            Motivos
          </button>
          <button
            type="button"
            onClick={() => setRegistering({ employeeId: null, record: null })}
            className={cn("inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0f5f70] px-4 text-sm font-semibold text-white hover:bg-[#0c5262]", FOCUS)}
          >
            <UserMinus className="size-4" aria-hidden />
            Registrar desligamento
          </button>
        </div>
      </div>

      {data.unregistered.length > 0 && (
        <section className={cn(CARD, "bg-[linear-gradient(135deg,#fff8ec_0%,#ffffff_70%)] p-5")}>
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#fdf3e1] text-[#9a6412]">
              <AlertTriangle className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 className={cn("text-base font-semibold", INK)}>
                {data.unregistered.length === 1 ? "1 pessoa saiu sem registro" : `${data.unregistered.length} pessoas saíram sem registro`}
              </h2>
              <p className={cn("text-sm", BODY)}>Estão inativas no VIOS, mas sem último dia, tipo e motivo. Ficam fora das contas até o registro.</p>
            </div>
          </div>
          <ul className="mt-4 flex flex-wrap gap-2">
            {data.unregistered.map((person) => (
              <li key={person.id}>
                <button
                  type="button"
                  onClick={() => setRegistering({ employeeId: person.id, record: null })}
                  className={cn("flex min-h-10 items-center gap-2 rounded-full border border-[#e6eef1] bg-white py-1 pl-1 pr-3 text-sm hover:border-[#c9dfe4] hover:bg-[#f8fbfc]", FOCUS)}
                >
                  <PersonPhoto person={person} size="xs" />
                  <span className={BODY}>{person.name}</span>
                  <Plus className="size-3.5 text-[#347796]" aria-label="Registrar" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat
          icon={Percent}
          label="Taxa de turnover"
          value={summary.rate === null ? "—" : `${summary.rate.toLocaleString("pt-BR")}%`}
          hint={`Desligamentos ÷ média de ativos (${summary.headcount_start} no início, ${summary.headcount_end} no fim)`}
          tone="bg-[#e6f0f5] text-[#285f7a]"
        />
        <Stat
          icon={UserMinus}
          label="Desligamentos"
          value={String(summary.terminations)}
          hint={`${summary.voluntary} voluntários · ${summary.involuntary} involuntários · ${summary.agreement + summary.other} acordo e outros${summary.not_informed ? ` · ${summary.not_informed} sem tipo` : ""}`}
          tone="bg-[#fbf1e3] text-[#7a4a0c]"
        />
        <Stat icon={UserPlus} label="Admissões" value={String(summary.admissions)} hint={data.period.label} tone="bg-[#e7f0f8] text-[#1f5f8f]" />
        <Stat icon={HeartCrack} label="Saídas lamentadas" value={String(summary.regrettable)} hint="Pedidos de demissão de quem a empresa queria manter" tone="bg-[#f1ebf8] text-[#553585]" />
      </div>

      <MonthlyChart months={data.months} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Breakdown title="Por área" rows={data.by_department} />
        <Breakdown title="Por gestor direto" rows={data.by_manager} people />
        <Breakdown
          title="Por tempo de casa"
          rows={data.by_tenure}
          hint={data.by_tenure.some((row) => row.key === "nao_informado") ? "Não informado: a admissão no cadastro está em branco ou depois da saída." : undefined}
        />
        <Breakdown title="Por motivo" rows={data.by_reason} />
      </div>

      <section className={cn(CARD, "p-5")}>
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#e6f0f5] text-[#285f7a]">
            <ClipboardList className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className={cn("text-base font-semibold", INK)}>Entrevistas de desligamento</h2>
            <p className={cn("text-[12px]", MUTED)}>
              {interview.count} de {summary.terminations} no período · conduzidas por Pessoas e Cultura
            </p>
          </div>
        </div>
        {interview.count ? (
          <div className="mt-4 grid gap-5 lg:grid-cols-3">
            <div className="space-y-2.5">
              {interview.scores.map((score) => (
                <div key={score.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
                  <span className={cn("truncate text-sm", BODY)}>{score.label}</span>
                  <span className={cn("text-sm font-semibold tabular-nums", INK)}>{score.average === null ? "—" : `${score.average.toLocaleString("pt-BR")} de 5`}</span>
                  <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-[#eef3f5]">
                    <span className="block h-full rounded-full bg-[#1f78b4]" style={{ width: `${((score.average ?? 0) / 5) * 100}%` }} />
                  </span>
                </div>
              ))}
            </div>
            <div className="rounded-xl bg-[#f6f9fa] p-4">
              <p className={cn("text-sm", BODY)}>Recomendaria o escritório (0 a 10)</p>
              <p className={cn("mt-1 text-3xl font-bold tabular-nums", INK)}>{interview.recommend.average === null ? "—" : interview.recommend.average.toLocaleString("pt-BR")}</p>
              <p className={cn("mt-2 text-[12px]", MUTED)}>
                {interview.recommend.promoters} de 9 a 10 · {interview.recommend.passives} de 7 a 8 · {interview.recommend.detractors} de 0 a 6
                {interview.recommend.nps !== null && ` · saldo ${interview.recommend.nps > 0 ? "+" : ""}${interview.recommend.nps}`}
              </p>
            </div>
            <div>
              <p className={cn("mb-2 text-sm font-medium", INK)}>O que teria feito ficar</p>
              {interview.stay.length ? (
                <ul className="space-y-2">
                  {interview.stay.slice(0, 4).map((item) => (
                    <li key={item.id} className="flex gap-2.5">
                      <Quote className="mt-0.5 size-4 shrink-0 text-[#9fb1b8]" aria-hidden />
                      <span className="min-w-0">
                        <span className={cn("line-clamp-3 text-sm", BODY)}>{item.text}</span>
                        <span className={cn("text-[12px]", MUTED)}>{item.person.name}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={cn("text-sm", MUTED)}>Sem respostas ainda.</p>
              )}
            </div>
          </div>
        ) : (
          <p className={cn("mt-4 rounded-xl bg-[#f6f9fa] px-4 py-5 text-center text-sm", MUTED)}>
            Nenhuma entrevista no período. Abra um desligamento no histórico e clique em “Fazer entrevista”.
          </p>
        )}
      </section>

      <section className={cn(CARD, "overflow-hidden")}>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eef3f5] px-5 py-4">
          <div>
            <h2 className={cn("text-base font-semibold", INK)}>Histórico</h2>
            <p className={cn("text-[12px]", MUTED)}>{data.period.label} · clique para ver o registro e a entrevista</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ChoiceChips<"todos" | TerminationGroup>
              label="Filtrar por tipo"
              value={groupFilter}
              onChange={setGroupFilter}
              options={[
                { value: "todos", label: "Todos", count: data.records.length },
                ...(["voluntario", "involuntario", "acordo", "outro", "nao_informado"] as TerminationGroup[])
                  .filter((group) => groups.get(group))
                  .map((group) => ({ value: group, label: GROUP_LABEL[group], count: groups.get(group) })),
              ]}
            />
            <button
              type="button"
              disabled={!records.length}
              onClick={() => exportRecords(records, data.period.label)}
              className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#dce9eb] bg-white px-3 text-sm font-semibold text-[#3b5560] hover:bg-[#f4fafb] disabled:opacity-50", FOCUS)}
            >
              <Download className="size-4" aria-hidden />
              Excel
            </button>
          </div>
        </header>
        {records.length ? (
          <ul className="divide-y divide-[#eef3f5]">
            {records.map((record) => (
              <li key={record.id}>
                <button
                  type="button"
                  onClick={() => setOpened(record)}
                  className={cn("grid w-full gap-3 px-5 py-3.5 text-left hover:bg-[#f8fbfc] md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_auto] md:items-center", FOCUS)}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <PersonPhoto person={record.person} size="md" />
                    <span className="min-w-0">
                      <span className={cn("block truncate text-sm font-semibold", INK)}>{record.person.name}</span>
                      <span className={cn("flex min-w-0 items-center gap-1.5 text-[12px]", MUTED)}>
                        {record.department && <AreaTile area={record.department} className="size-4 rounded [&_svg]:size-3" />}
                        <span className="line-clamp-2">{[record.position, record.department].filter(Boolean).join(" · ") || "Cargo não informado"}</span>
                      </span>
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className={cn("rounded-full px-2.5 py-0.5 text-[12px] font-semibold", GROUP_CHIP[record.group])}>{GROUP_LABEL[record.group]}</span>
                    <span className={cn("truncate text-sm", BODY)}>{record.reason?.name ?? "Motivo não informado"}</span>
                    {record.regrettable && <span className="rounded-full bg-[#f1ebf8] px-2 py-0.5 text-[12px] font-semibold text-[#553585]">Lamentada</span>}
                    {record.interview && <span className="rounded-full bg-[#e6f0f5] px-2 py-0.5 text-[12px] font-semibold text-[#285f7a]">Entrevista</span>}
                  </span>
                  <span className={cn("text-sm tabular-nums md:text-right", record.upcoming ? "font-semibold text-[#9a6412]" : MUTED)}>
                    {record.upcoming ? `Sai em ${formatDay(record.last_day)}` : formatDay(record.last_day)}
                    {record.tenure_band && <span className={cn("block text-[12px]", MUTED)}>{TENURE_LABEL[record.tenure_band]} de casa</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={cn("px-5 py-8 text-center text-sm", MUTED)}>Nenhum desligamento registrado no período.</p>
        )}
      </section>

      {registering && (
        <TerminationDialog
          record={registering.record}
          employeeId={registering.employeeId}
          people={data.people}
          reasons={data.reasons}
          today={data.today}
          onClose={() => setRegistering(null)}
          onSaved={() => {
            setRegistering(null);
            setOpened(null);
            refresh();
          }}
        />
      )}
      {opened && !registering && (
        <RecordDialog
          key={opened.id}
          record={opened}
          onClose={() => setOpened(null)}
          onEdit={() => setRegistering({ employeeId: null, record: opened })}
          onChanged={refresh}
        />
      )}
      {reasonsOpen && <ReasonsDialog reasons={data.reasons} onClose={() => setReasonsOpen(false)} onChanged={refresh} />}
    </div>
  );
}
