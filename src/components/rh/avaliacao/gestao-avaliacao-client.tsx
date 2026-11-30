"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Bell,
  CalendarRange,
  CheckCircle2,
  ClipboardCheck,
  Crown,
  Flag,
  ListChecks,
  Loader2,
  PencilLine,
  Plus,
  Scale,
  Search,
  Send,
  Undo2,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CIVIL_LABELS, type CivilKey } from "@/lib/rh/pdi/civil";
import { formatScore, nextStatus } from "@/lib/rh/avaliacao/rules";
import {
  REVIEW_STATUS_LABELS,
  type CommitteeSummary,
  type HrReviewOverview,
  type ParticipantSummary,
  type ReviewCriterion,
  type ReviewStatus,
} from "@/lib/rh/avaliacao/types";
import { cn } from "@/lib/utils";
import { ChoiceChips, InlineDelete, Switch } from "../form-controls";
import { Hint } from "../hint";
import { AreaTile, PersonPhoto, formatDate } from "../pdi/pdi-visuals";
import { CommitteeDialog } from "./committee-dialog";
import { CycleDialog } from "./cycle-dialog";
import {
  BODY,
  CARD,
  ConceptPill,
  CycleStatusBadge,
  HERO_GLOW,
  INK,
  MUTED,
  PRIMARY,
  ScoreBar,
  StepPill,
  ValueMark,
  levelTone,
} from "./review-visuals";

type Tab = "acompanhamento" | "calibracao" | "resultados" | "criterios";

const STAGES: Array<{ status: ReviewStatus; icon: LucideIcon }> = [
  { status: "rascunho", icon: PencilLine },
  { status: "avaliacao", icon: ClipboardCheck },
  { status: "calibracao", icon: Scale },
  { status: "resultados", icon: Send },
  { status: "encerrado", icon: Flag },
];

const ADVANCE_LABEL: Partial<
  Record<ReviewStatus, { label: string; confirm: string }>
> = {
  rascunho: {
    label: "Abrir avaliações",
    confirm: "Abrir? Todos recebem o aviso no sino para responder.",
  },
  avaliacao: {
    label: "Ir para a calibração",
    confirm:
      "Ir para a calibração? Ninguém mais responde e os comitês começam.",
  },
  calibracao: {
    label: "Ir para os resultados",
    confirm: "Encerrar a calibração? Depois você libera os resultados.",
  },
  resultados: {
    label: "Encerrar ciclo",
    confirm: "Encerrar o ciclo? Ele vira histórico.",
  },
};

function Stat({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-[#e3ecef] bg-white px-3 py-3 sm:flex-row sm:items-start sm:gap-3 sm:px-4">
      <Icon className="size-5 shrink-0 text-[#1d7086] sm:mt-0.5" aria-hidden />
      <div className="min-w-0">
        <p className={cn("text-xs leading-snug sm:text-sm", MUTED)}>{label}</p>
        <p
          className={cn(
            "text-xl font-semibold leading-tight tabular-nums",
            INK,
          )}
        >
          {value}
        </p>
        {hint && (
          <p className={cn("mt-0.5 text-xs leading-snug", MUTED)}>{hint}</p>
        )}
      </div>
    </div>
  );
}

function StageStepper({ status }: { status: ReviewStatus }) {
  const current = STAGES.findIndex((stage) => stage.status === status);
  return (
    <>
      {/* No celular, a lista de etapas quebrava em 3 linhas: vira "Etapa X de 5" com uma barra. */}
      <div className="space-y-1.5 sm:hidden">
        <p className={cn("text-xs", MUTED)}>
          Etapa {current + 1} de {STAGES.length}:{" "}
          <span className={cn("font-semibold", INK)}>
            {REVIEW_STATUS_LABELS[status]}
          </span>
        </p>
        <div className="flex gap-1" aria-hidden>
          {STAGES.map((stage, index) => (
            <span
              key={stage.status}
              className={cn(
                "h-1.5 flex-1 rounded-full",
                index < current
                  ? "bg-emerald-400"
                  : index === current
                    ? "bg-[#0f5f70]"
                    : "bg-[#e1ebee]",
              )}
            />
          ))}
        </div>
      </div>
      <ol className="hidden flex-wrap items-center gap-1.5 sm:flex">
        {STAGES.map((stage, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li key={stage.status} className="flex items-center gap-1.5">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1",
                  active
                    ? "bg-[#0f5f70] text-white ring-[#0f5f70]"
                    : done
                      ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                      : "bg-white text-[#7b929c] ring-[#e1ebee]",
                )}
              >
                {done ? (
                  <CheckCircle2 className="size-3.5" aria-hidden />
                ) : (
                  <stage.icon className="size-3.5" aria-hidden />
                )}
                {REVIEW_STATUS_LABELS[stage.status]}
              </span>
              {index < STAGES.length - 1 && (
                <span className="h-px w-3 bg-[#d5e1e4]" aria-hidden />
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

// ------------------------------------------------------------ critério

function CriterionDialog({
  criterion,
  onClose,
  onSaved,
}: {
  criterion?: ReviewCriterion;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(criterion?.name ?? "");
  const [description, setDescription] = useState(criterion?.description ?? "");
  const [value, setValue] = useState<CivilKey>(
    criterion?.civil_value ?? "cliente",
  );
  const [audience, setAudience] = useState<ReviewCriterion["audience"]>(
    criterion?.audience ?? "todos",
  );
  const [active, setActive] = useState(criterion?.is_active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    const response = await fetch("/api/rh/avaliacao/criterios", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: criterion?.id ?? null,
        name,
        description,
        civil_value: value,
        audience,
        is_active: active,
      }),
    });
    const body = await response.json().catch(() => ({}));
    setSaving(false);
    if (!response.ok)
      setError(body.error ?? "Não foi possível salvar o critério.");
    else onSaved();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      {/* A janela padrão corta o que passa da tela: no celular o critério tem mais altura que a tela. */}
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {criterion ? "Editar critério" : "Novo critério"}
          </DialogTitle>
          <DialogDescription>
            Mudar a biblioteca vale para os próximos ciclos; ciclo aberto guarda
            o texto da época.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="criterio-nome"
              className={cn("text-sm font-medium", INK)}
            >
              Nome
            </label>
            <Input
              id="criterio-nome"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="h-10 rounded-xl"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="criterio-descricao"
              className={cn("text-sm font-medium", INK)}
            >
              O que se espera
            </label>
            <Textarea
              id="criterio-descricao"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="min-h-28 resize-none rounded-xl border-[#dce6e9] text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <span className={cn("text-sm font-medium", INK)}>Valor</span>
            <ChoiceChips
              label="Valor CIVIL"
              size="sm"
              value={value}
              onChange={setValue}
              options={(Object.keys(CIVIL_LABELS) as CivilKey[]).map((key) => ({
                value: key,
                label: CIVIL_LABELS[key],
                leading: <ValueMark value={key} size="sm" />,
              }))}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ChoiceChips
              label="Para quem"
              size="sm"
              value={audience}
              onChange={setAudience}
              options={[
                { value: "todos", label: "Todos", icon: Users },
                { value: "gestores", label: "Só quem lidera", icon: Crown },
              ]}
            />
            <span className="flex items-center gap-2">
              <span className={cn("text-sm", MUTED)}>
                {active ? "Em uso" : "Fora de uso"}
              </span>
              <Switch
                checked={active}
                onChange={setActive}
                label={active ? "Critério em uso" : "Critério fora de uso"}
              />
            </span>
          </div>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>
            <Button
              onClick={save}
              disabled={saving || name.trim().length < 2}
              className={PRIMARY}
            >
              {saving && (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              )}
              Salvar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ tela

export function GestaoAvaliacaoClient({
  initial,
}: {
  initial: HrReviewOverview;
}) {
  const [data, setData] = useState(initial);
  const [tab, setTab] = useState<Tab>("acompanhamento");
  const [editing, setEditing] = useState<"novo" | "editar" | null>(null);
  const [committeeEdit, setCommitteeEdit] = useState<
    CommitteeSummary | "novo" | null
  >(null);
  const [criterionEdit, setCriterionEdit] = useState<
    ReviewCriterion | "novo" | null
  >(null);
  const [asking, setAsking] = useState<"avancar" | "voltar" | "liberar" | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    tone: "ok" | "erro";
    text: string;
  } | null>(null);
  const [filter, setFilter] = useState<"todos" | "auto" | "gestor">("todos");
  const [query, setQuery] = useState("");

  const selected = data.selected;
  const cycle = selected?.cycle ?? null;

  async function reload(cycleId?: string | null) {
    const response = await fetch(
      `/api/rh/avaliacao${cycleId ? `?ciclo=${cycleId}` : cycle ? `?ciclo=${cycle.id}` : ""}`,
    );
    if (response.ok) setData((await response.json()) as HrReviewOverview);
  }

  async function post(
    url: string,
    body: unknown,
    success: (result: Record<string, unknown>) => string,
  ) {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!response.ok)
        throw new Error(
          (result.error as string) ?? "Não foi possível concluir.",
        );
      setMessage({ tone: "ok", text: success(result) });
      await reload();
    } catch (caught) {
      setMessage({
        tone: "erro",
        text:
          caught instanceof Error
            ? caught.message
            : "Não foi possível concluir.",
      });
    } finally {
      setBusy(false);
      setAsking(null);
    }
  }

  const participants = useMemo(() => selected?.participants ?? [], [selected]);
  const term = query.trim().toLowerCase();
  const filtered = participants.filter((row) => {
    if (filter === "auto" && row.self_state === "enviada") return false;
    if (filter === "gestor" && row.manager_state === "enviada") return false;
    return (
      !term ||
      `${row.person.full_name} ${row.person.department ?? ""} ${row.manager?.name ?? ""}`
        .toLowerCase()
        .includes(term)
    );
  });
  const pendingSelf = participants.filter(
    (row) => row.self_state !== "enviada",
  ).length;
  const pendingManager = participants.filter(
    (row) => row.manager_state !== "enviada",
  ).length;
  const notInCommittee = participants.filter((row) => !row.committee).length;
  const openCommittees = (selected?.committees ?? []).filter(
    (committee) => committee.status === "aberto",
  ).length;
  const releasable = participants.filter(
    (row) => row.manager_state === "enviada" && !row.released_at,
  ).length;

  const pendingByManager = useMemo(() => {
    const map = new Map<
      string,
      { manager: ParticipantSummary["manager"]; count: number }
    >();
    for (const row of participants) {
      if (row.manager_state === "enviada" || !row.manager) continue;
      const entry = map.get(row.manager.id) ?? {
        manager: row.manager,
        count: 0,
      };
      entry.count += 1;
      map.set(row.manager.id, entry);
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [participants]);

  const next = cycle ? nextStatus(cycle.status) : null;
  const advance = cycle ? ADVANCE_LABEL[cycle.status] : undefined;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className={cn("text-xl font-semibold sm:text-2xl", INK)}>
            Gestão da avaliação
          </h1>
          <p className={cn("text-sm", MUTED)}>
            Ciclos, acompanhamento, comitês de calibração e resultados.
          </p>
        </div>
        <Button
          onClick={() => setEditing("novo")}
          className={cn("h-10 rounded-xl", PRIMARY)}
        >
          <Plus className="size-4" aria-hidden />
          Novo ciclo
        </Button>
      </header>

      {data.cycles.length > 1 && (
        <ChoiceChips
          label="Ciclo"
          size="sm"
          value={cycle?.id ?? ""}
          onChange={(id) => void reload(id)}
          options={data.cycles.map((item) => ({
            value: item.id,
            label: item.name,
          }))}
        />
      )}

      {!cycle ? (
        <div
          className={cn(
            CARD,
            "flex flex-col items-center px-6 py-12 text-center",
          )}
        >
          <span className="grid size-12 place-items-center rounded-2xl bg-[#eaf4f6] text-[#1d7086]">
            <ClipboardCheck className="size-6" aria-hidden />
          </span>
          <p className={cn("mt-3 font-semibold", INK)}>Nenhum ciclo ainda</p>
          <p className={cn("mt-1 max-w-md text-sm", MUTED)}>
            Crie o ciclo com os critérios CIVIL e as pessoas avaliadas; nada é
            enviado até você abrir.
          </p>
          <Button
            onClick={() => setEditing("novo")}
            className={cn("mt-4 h-10 rounded-xl", PRIMARY)}
          >
            <Plus className="size-4" aria-hidden />
            Novo ciclo
          </Button>
        </div>
      ) : (
        <>
          <section className={cn(CARD, "relative overflow-clip")}>
            <div aria-hidden className={HERO_GLOW} />
            <div className="relative space-y-5 px-6 py-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className={cn("text-lg font-semibold sm:text-xl", INK)}>
                      {cycle.name}
                    </h2>
                    <CycleStatusBadge status={cycle.status} />
                  </div>
                  <p
                    className={cn(
                      "mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm",
                      MUTED,
                    )}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarRange
                        className="size-4 text-[#1d7086]"
                        aria-hidden
                      />
                      Período: {formatDate(cycle.period_start)} a{" "}
                      {formatDate(cycle.period_end)}
                    </span>
                    <span>Autoavaliação até {formatDate(cycle.self_due)}</span>
                    <span>Gestores até {formatDate(cycle.manager_due)}</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {cycle.status !== "encerrado" && (
                    <Button
                      variant="outline"
                      onClick={() => setEditing("editar")}
                      className="h-10 rounded-xl"
                    >
                      <PencilLine className="size-4" aria-hidden />
                      Editar
                    </Button>
                  )}
                  {cycle.status === "rascunho" && (
                    <InlineDelete
                      label="Apagar ciclo"
                      question="Apagar o ciclo?"
                      onConfirm={async () => {
                        const response = await fetch(
                          `/api/rh/avaliacao/ciclos/${cycle.id}`,
                          { method: "DELETE" },
                        );
                        if (response.ok) await reload(null);
                      }}
                    />
                  )}
                </div>
              </div>

              <StageStepper status={cycle.status} />

              <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
                <Stat
                  icon={Users}
                  label="Pessoas avaliadas"
                  value={String(selected!.stats.participants)}
                />
                <Stat
                  icon={ClipboardCheck}
                  label="Autoavaliações"
                  value={`${selected!.stats.self_done}/${selected!.stats.participants}`}
                />
                <Stat
                  icon={CheckCircle2}
                  label="Avaliações dos gestores"
                  value={`${selected!.stats.manager_done}/${selected!.stats.participants}`}
                />
                <Stat
                  icon={Send}
                  label="Resultados liberados"
                  value={String(selected!.stats.released)}
                  hint={
                    selected!.stats.released
                      ? `${selected!.stats.received} confirmaram · ${selected!.stats.devolutivas} devolutivas feitas`
                      : undefined
                  }
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[#e6eef0] pt-4">
                {next &&
                  advance &&
                  (asking === "avancar" ? (
                    <span className="flex flex-wrap items-center gap-2 text-sm">
                      <span className={cn("font-medium", INK)}>
                        {advance.confirm}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setAsking(null)}
                        disabled={busy}
                      >
                        Voltar
                      </Button>
                      <Button
                        size="sm"
                        disabled={busy}
                        className={PRIMARY}
                        onClick={() =>
                          post(
                            `/api/rh/avaliacao/ciclos/${cycle.id}/etapa`,
                            { to: next },
                            () => `Ciclo em "${REVIEW_STATUS_LABELS[next]}".`,
                          )
                        }
                      >
                        {busy && (
                          <Loader2
                            className="size-4 animate-spin"
                            aria-hidden
                          />
                        )}
                        Confirmar
                      </Button>
                    </span>
                  ) : (
                    <Hint
                      label={
                        cycle.status === "calibracao" && openCommittees
                          ? `Encerre ${openCommittees === 1 ? "o comitê aberto" : `os ${openCommittees} comitês abertos`} antes.`
                          : undefined
                      }
                      wrap
                    >
                      <Button
                        onClick={() => setAsking("avancar")}
                        disabled={
                          cycle.status === "calibracao" && openCommittees > 0
                        }
                        className={cn("h-10 rounded-xl", PRIMARY)}
                      >
                        {advance.label}
                      </Button>
                    </Hint>
                  ))}
                {cycle.status === "calibracao" &&
                  (asking === "voltar" ? (
                    <span className="flex flex-wrap items-center gap-2 text-sm">
                      <span className={cn("font-medium", INK)}>
                        Reabrir as avaliações para quem atrasou?
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setAsking(null)}
                      >
                        Voltar
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          post(
                            `/api/rh/avaliacao/ciclos/${cycle.id}/etapa`,
                            { to: "avaliacao" },
                            () => "Avaliações reabertas.",
                          )
                        }
                      >
                        Reabrir
                      </Button>
                    </span>
                  ) : (
                    <Button
                      variant="ghost"
                      onClick={() => setAsking("voltar")}
                      className="h-10 rounded-xl"
                    >
                      <Undo2 className="size-4" aria-hidden />
                      Reabrir avaliações
                    </Button>
                  ))}
                {cycle.status === "avaliacao" && (
                  <>
                    <Button
                      variant="outline"
                      disabled={busy || !pendingSelf}
                      onClick={() =>
                        post(
                          `/api/rh/avaliacao/ciclos/${cycle.id}/lembrar`,
                          { target: "auto", participant_ids: null },
                          (r) =>
                            `Lembrete enviado a ${r.count} ${r.count === 1 ? "pessoa" : "pessoas"}.`,
                        )
                      }
                      className="h-10 rounded-xl"
                    >
                      <Bell className="size-4" aria-hidden />
                      Lembrar autoavaliações ({pendingSelf})
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy || !pendingManager}
                      onClick={() =>
                        post(
                          `/api/rh/avaliacao/ciclos/${cycle.id}/lembrar`,
                          { target: "gestor", participant_ids: null },
                          (r) =>
                            `Lembrete enviado a ${r.count} ${r.count === 1 ? "gestor" : "gestores"}.`,
                        )
                      }
                      className="h-10 rounded-xl"
                    >
                      <Bell className="size-4" aria-hidden />
                      Lembrar gestores ({pendingManager})
                    </Button>
                  </>
                )}
                {cycle.status === "resultados" &&
                  (asking === "liberar" ? (
                    <span className="flex flex-wrap items-center gap-2 text-sm">
                      <span className={cn("font-medium", INK)}>
                        Liberar {releasable}{" "}
                        {releasable === 1 ? "resultado" : "resultados"}? Cada
                        pessoa e o gestor recebem o aviso.
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setAsking(null)}
                      >
                        Voltar
                      </Button>
                      <Button
                        size="sm"
                        disabled={busy}
                        className={PRIMARY}
                        onClick={() =>
                          post(
                            `/api/rh/avaliacao/ciclos/${cycle.id}/liberar`,
                            { participant_ids: null },
                            (r) =>
                              `${r.count} ${r.count === 1 ? "resultado liberado" : "resultados liberados"}.`,
                          )
                        }
                      >
                        {busy && (
                          <Loader2
                            className="size-4 animate-spin"
                            aria-hidden
                          />
                        )}
                        Liberar
                      </Button>
                    </span>
                  ) : (
                    <Button
                      variant="outline"
                      disabled={!releasable}
                      onClick={() => setAsking("liberar")}
                      className="h-10 rounded-xl"
                    >
                      <Send className="size-4" aria-hidden />
                      Liberar resultados ({releasable})
                    </Button>
                  ))}
              </div>
              {message && (
                <p
                  className={cn(
                    "text-sm",
                    message.tone === "ok" ? "text-emerald-700" : "text-red-700",
                  )}
                >
                  {message.text}
                </p>
              )}
            </div>
          </section>

          <div
            className={cn(
              CARD,
              "flex max-w-full gap-1 overflow-x-auto p-1 [mask-image:linear-gradient(to_right,#000_88%,transparent)] [scrollbar-width:none] sm:inline-flex sm:[mask-image:none]",
            )}
            role="tablist"
            aria-label="Gestão da avaliação"
          >
            {(
              [
                {
                  id: "acompanhamento",
                  label: "Acompanhamento",
                  icon: ClipboardCheck,
                },
                {
                  id: "calibracao",
                  label: "Calibração",
                  icon: Scale,
                  count: selected!.committees.length,
                },
                { id: "resultados", label: "Resultados", icon: BarChart3 },
                { id: "criterios", label: "Critérios", icon: ListChecks },
              ] as Array<{
                id: Tab;
                label: string;
                icon: LucideIcon;
                count?: number;
              }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={cn(
                  "inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#47cdd0]",
                  tab === item.id
                    ? "bg-[#e8f8f8] text-[#1d5670] shadow-[inset_0_0_0_1px_#47cdd0]"
                    : "text-[#3b5560] hover:bg-[#f4fafb]",
                )}
              >
                <item.icon className="size-4" aria-hidden />
                {item.label}
                {item.count ? (
                  <span className="rounded-full bg-[#eef5f7] px-1.5 text-xs font-semibold leading-5 text-[#3b5560] tabular-nums">
                    {item.count}
                  </span>
                ) : null}
              </button>
            ))}
          </div>

          {tab === "acompanhamento" && (
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
              <section className="min-w-0 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <ChoiceChips
                    label="Filtro"
                    size="sm"
                    value={filter}
                    onChange={setFilter}
                    options={[
                      {
                        value: "todos",
                        label: "Todos",
                        count: participants.length,
                      },
                      {
                        value: "auto",
                        label: "Falta autoavaliação",
                        count: pendingSelf,
                      },
                      {
                        value: "gestor",
                        label: "Falta o gestor",
                        count: pendingManager,
                      },
                    ]}
                  />
                  <div className="relative min-w-52 flex-1">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7b929c]"
                      aria-hidden
                    />
                    <Input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Buscar pessoa, área ou gestor"
                      className="h-9 rounded-xl pl-9"
                      aria-label="Buscar"
                    />
                  </div>
                </div>
                <ul className={cn(CARD, "divide-y divide-[#f0f4f5]")}>
                  {filtered.map((row) => (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center gap-3 px-4 py-3"
                    >
                      <PersonPhoto
                        person={row.person}
                        size="sm"
                        className="size-9"
                      />
                      <div className="min-w-40 flex-1">
                        <p className={cn("truncate text-sm font-medium", INK)}>
                          {row.person.name}
                          {row.is_leader && (
                            <Hint label="Responde também os critérios de liderança">
                              <Crown
                                className="ml-1.5 inline size-3.5 text-[#c8963e]"
                                aria-label="Liderança"
                              />
                            </Hint>
                          )}
                        </p>
                        <p
                          className={cn(
                            "flex items-center gap-1.5 truncate text-xs",
                            MUTED,
                          )}
                        >
                          {row.person.department ?? "Sem área"}
                          {row.manager && (
                            <>
                              <span aria-hidden>·</span>
                              <PersonPhoto
                                person={row.manager}
                                size="xs"
                                className="size-4"
                              />
                              {row.manager.name}
                            </>
                          )}
                          {!row.manager && (
                            <span className="text-amber-700">· sem gestor</span>
                          )}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StepPill state={row.self_state} label="Auto" />
                        <StepPill state={row.manager_state} label="Gestor" />
                        {row.final_score !== null &&
                          cycle.status !== "avaliacao" && (
                            <ConceptPill
                              score={row.final_score}
                              scale={cycle.scale}
                            />
                          )}
                        {row.released_at && (
                          <span
                            className={cn(
                              "text-xs",
                              row.received_at ? "text-emerald-700" : MUTED,
                            )}
                          >
                            {row.received_at ? "Recebeu" : "Liberado"}
                          </span>
                        )}
                        {row.manager_state === "enviada" && (
                          <Link
                            href={`/avaliacao/${row.id}/resultado`}
                            className="ml-1 text-xs font-semibold text-[#1d7086] hover:underline"
                          >
                            Ver resultado
                          </Link>
                        )}
                      </div>
                    </li>
                  ))}
                  {!filtered.length && (
                    <li className={cn("px-4 py-8 text-center text-sm", MUTED)}>
                      Ninguém com esse filtro.
                    </li>
                  )}
                </ul>
              </section>
              <aside className="space-y-3">
                <h3 className={cn("text-sm font-semibold", INK)}>
                  Gestores com avaliação pendente
                </h3>
                {pendingByManager.length ? (
                  <ul className={cn(CARD, "divide-y divide-[#f0f4f5]")}>
                    {pendingByManager.map((item) => (
                      <li
                        key={item.manager!.id}
                        className="flex items-center gap-3 px-4 py-2.5"
                      >
                        <PersonPhoto person={item.manager} size="sm" />
                        <span
                          className={cn("min-w-0 flex-1 truncate text-sm", INK)}
                        >
                          {item.manager!.name}
                        </span>
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-amber-800 ring-1 ring-amber-200">
                          {item.count}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={cn(CARD, "px-4 py-4 text-sm text-emerald-700")}>
                    Nenhum gestor com pendência.
                  </p>
                )}
              </aside>
            </div>
          )}

          {tab === "calibracao" && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p
                  className={cn(
                    "text-sm",
                    notInCommittee && cycle.status !== "encerrado"
                      ? "text-amber-800"
                      : MUTED,
                  )}
                >
                  {notInCommittee
                    ? `${notInCommittee} ${notInCommittee === 1 ? "pessoa ainda não está" : "pessoas ainda não estão"} em nenhum comitê.`
                    : "Todas as pessoas estão em um comitê."}
                </p>
                {(cycle.status === "rascunho" ||
                  cycle.status === "avaliacao" ||
                  cycle.status === "calibracao") && (
                  <Button
                    onClick={() => setCommitteeEdit("novo")}
                    className={cn("h-10 rounded-xl", PRIMARY)}
                  >
                    <Plus className="size-4" aria-hidden />
                    Novo comitê
                  </Button>
                )}
              </div>
              {selected!.committees.length === 0 ? (
                <div
                  className={cn(
                    CARD,
                    "flex flex-col items-center px-6 py-10 text-center",
                  )}
                >
                  <span className="grid size-12 place-items-center rounded-2xl bg-violet-50 text-violet-700">
                    <Scale className="size-6" aria-hidden />
                  </span>
                  <p className={cn("mt-3 font-semibold", INK)}>
                    Nenhum comitê ainda
                  </p>
                  <p className={cn("mt-1 max-w-md text-sm", MUTED)}>
                    Monte um comitê por área ou hub, com um facilitador e os
                    gestores que discutem as notas.
                  </p>
                </div>
              ) : (
                <ul className="grid gap-3 md:grid-cols-2">
                  {selected!.committees.map((committee) => (
                    <li
                      key={committee.id}
                      className={cn(CARD, "space-y-3 p-4")}
                    >
                      <div className="flex items-start gap-3">
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-700">
                          <Scale className="size-5" aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className={cn("truncate font-semibold", INK)}>
                            {committee.name}
                          </p>
                          <p className={cn("text-sm", MUTED)}>
                            {committee.participant_ids.length} em pauta ·{" "}
                            {committee.status === "encerrado"
                              ? "encerrado"
                              : "aberto"}
                          </p>
                        </div>
                        {committee.status === "encerrado" && (
                          <CheckCircle2
                            className="size-5 text-emerald-600"
                            aria-label="Encerrado"
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "flex items-center gap-1.5 text-xs",
                            MUTED,
                          )}
                        >
                          <PersonPhoto
                            person={committee.facilitator}
                            size="xs"
                          />
                          {committee.facilitator?.name ?? "Sem facilitador"}
                        </span>
                        <span className="flex -space-x-1.5">
                          {committee.members.slice(0, 8).map((member) => (
                            <PersonPhoto
                              key={member.id}
                              person={member}
                              size="xs"
                              className="ring-2 ring-white"
                            />
                          ))}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {cycle.status !== "resultados" &&
                          cycle.status !== "encerrado" && (
                            <>
                              <InlineDelete
                                label={`Apagar ${committee.name}`}
                                question="Apagar o comitê?"
                                onConfirm={async () => {
                                  const response = await fetch(
                                    `/api/rh/avaliacao/comites/${committee.id}`,
                                    { method: "DELETE" },
                                  );
                                  if (response.ok) await reload();
                                }}
                              />
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setCommitteeEdit(committee)}
                              >
                                <PencilLine className="size-4" aria-hidden />
                                Editar
                              </Button>
                            </>
                          )}
                        <Link
                          href={`/avaliacao/comite/${committee.id}`}
                          className={cn(
                            "inline-flex h-8 items-center rounded-lg px-3 text-sm font-semibold",
                            PRIMARY,
                          )}
                        >
                          Abrir
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {tab === "resultados" && <Results data={data} />}

          {tab === "criterios" && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className={cn("text-sm", MUTED)}>
                  Biblioteca usada para montar os próximos ciclos. Texto
                  original do ciclo 2026 do Feedz.
                </p>
                <Button
                  onClick={() => setCriterionEdit("novo")}
                  className={cn("h-10 rounded-xl", PRIMARY)}
                >
                  <Plus className="size-4" aria-hidden />
                  Novo critério
                </Button>
              </div>
              <ul className="grid gap-3 lg:grid-cols-2">
                {data.criteria_library.map((criterion) => (
                  <li key={criterion.id}>
                    <button
                      type="button"
                      onClick={() => setCriterionEdit(criterion)}
                      className={cn(
                        CARD,
                        "flex w-full gap-3 p-4 text-left outline-none transition-shadow hover:shadow-[0_8px_24px_-12px_rgba(4,32,47,0.18)] focus-visible:ring-2 focus-visible:ring-[#47cdd0]",
                        !criterion.is_active && "opacity-60",
                      )}
                    >
                      <ValueMark value={criterion.civil_value} size="md" />
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            "flex flex-wrap items-center gap-2 font-semibold",
                            INK,
                          )}
                        >
                          {criterion.name}
                          {criterion.audience === "gestores" && (
                            <span className="rounded-full bg-[#fbf4e8] px-2 py-0.5 text-xs font-medium text-[#8a6a2c]">
                              Liderança
                            </span>
                          )}
                          {!criterion.is_active && (
                            <span className="rounded-full bg-[#f1f5f6] px-2 py-0.5 text-xs font-medium text-[#5a717b]">
                              Fora de uso
                            </span>
                          )}
                        </span>
                        <span
                          className={cn(
                            "mt-1 line-clamp-3 block text-sm leading-6",
                            BODY,
                          )}
                        >
                          {criterion.description}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {editing && (
        <CycleDialog
          data={data}
          cycle={editing === "editar" ? (cycle ?? undefined) : undefined}
          cycleCriteria={editing === "editar" ? selected?.criteria : undefined}
          participants={
            editing === "editar"
              ? participants.map((row) => ({
                  employee_id: row.person.id,
                  manager_employee_id: row.manager?.id ?? null,
                  is_leader: row.is_leader,
                }))
              : undefined
          }
          onClose={() => setEditing(null)}
          onSaved={async (id) => {
            setEditing(null);
            await reload(id);
          }}
        />
      )}
      {committeeEdit && cycle && (
        <CommitteeDialog
          data={data}
          cycleId={cycle.id}
          participants={participants}
          committees={selected?.committees ?? []}
          committee={committeeEdit === "novo" ? undefined : committeeEdit}
          onClose={() => setCommitteeEdit(null)}
          onSaved={async () => {
            setCommitteeEdit(null);
            await reload();
          }}
        />
      )}
      {criterionEdit && (
        <CriterionDialog
          criterion={criterionEdit === "novo" ? undefined : criterionEdit}
          onClose={() => setCriterionEdit(null)}
          onSaved={async () => {
            setCriterionEdit(null);
            await reload();
          }}
        />
      )}
    </div>
  );
}

// -------------------------------------------------------------- resultados

function Results({ data }: { data: HrReviewOverview }) {
  const selected = data.selected!;
  const { analytics, cycle } = selected;
  const max = cycle.scale[cycle.scale.length - 1]?.value ?? 4;
  const totalDistribution = analytics.distribution.reduce(
    (sum, item) => sum + item.count,
    0,
  );
  if (analytics.company_average === null) {
    return (
      <div
        className={cn(
          CARD,
          "flex flex-col items-center px-6 py-12 text-center",
        )}
      >
        <span className="grid size-12 place-items-center rounded-2xl bg-[#eaf4f6] text-[#1d7086]">
          <BarChart3 className="size-6" aria-hidden />
        </span>
        <p className={cn("mt-3 font-semibold", INK)}>Sem notas ainda</p>
        <p className={cn("mt-1 max-w-md text-sm", MUTED)}>
          Os números aparecem quando os gestores começarem a enviar as
          avaliações.
        </p>
      </div>
    );
  }
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className={cn(CARD, "space-y-4 p-5")}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className={cn("text-base font-semibold", INK)}>
            Distribuição dos resultados
          </h3>
          <p className={cn("text-sm", MUTED)}>
            Média da empresa{" "}
            <span className={cn("font-semibold tabular-nums", INK)}>
              {formatScore(analytics.company_average)}
            </span>
          </p>
        </div>
        <ul className="space-y-2.5">
          {analytics.distribution.map((item, index) => (
            <li
              key={item.label}
              className="grid grid-cols-[9rem_minmax(0,1fr)_3rem] items-center gap-3"
            >
              <span
                className={cn(
                  "inline-flex w-fit rounded-full px-2 py-0.5 text-xs font-semibold ring-1",
                  levelTone(
                    cycle.scale[index]?.value ?? index + 1,
                    cycle.scale,
                  ),
                )}
              >
                {item.label}
              </span>
              <span className="block h-2.5 overflow-hidden rounded-full bg-[#eef3f5]">
                <span
                  className="block h-full rounded-full bg-[linear-gradient(90deg,#2bb3b1,#0f6f80)]"
                  style={{
                    width: `${totalDistribution ? (item.count / totalDistribution) * 100 : 0}%`,
                  }}
                />
              </span>
              <span
                className={cn(
                  "text-right text-sm font-semibold tabular-nums",
                  INK,
                )}
              >
                {item.count}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className={cn(CARD, "space-y-4 p-5")}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className={cn("text-base font-semibold", INK)}>
            Por valor CIVIL
          </h3>
          {analytics.previous_cycle && (
            <p className={cn("text-xs", MUTED)}>
              Marca dourada: {analytics.previous_cycle.name}
            </p>
          )}
        </div>
        <ul className="space-y-3">
          {analytics.by_value
            .filter((item) => item.average !== null || item.previous !== null)
            .map((item) => (
              <li
                key={item.value}
                className="grid grid-cols-[auto_minmax(0,1fr)_3rem] items-center gap-3"
              >
                <ValueMark value={item.value} size="sm" />
                <span className="min-w-0">
                  <span className={cn("block truncate text-sm", BODY)}>
                    {CIVIL_LABELS[item.value]}
                  </span>
                  <ScoreBar
                    value={item.average}
                    max={max}
                    marker={item.previous}
                    markerLabel="Ciclo anterior"
                    className="mt-1.5"
                  />
                </span>
                <span
                  className={cn(
                    "text-right text-sm font-semibold tabular-nums",
                    INK,
                  )}
                >
                  {formatScore(item.average)}
                </span>
              </li>
            ))}
        </ul>
      </section>

      <section className={cn(CARD, "space-y-4 p-5 lg:col-span-2")}>
        <h3 className={cn("text-base font-semibold", INK)}>
          Critérios, do mais baixo ao mais alto
        </h3>
        <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">
          {analytics.by_criterion.map((item) => (
            <li
              key={item.name}
              className="grid grid-cols-[auto_minmax(0,1fr)_3rem] items-center gap-3"
            >
              <ValueMark value={item.civil_value} size="sm" />
              <span className="min-w-0">
                <span className={cn("block truncate text-sm", BODY)}>
                  {item.name}
                </span>
                <ScoreBar
                  value={item.average}
                  max={max}
                  marker={item.previous}
                  markerLabel="Ciclo anterior"
                  className="mt-1.5"
                />
              </span>
              <span
                className={cn(
                  "text-right text-sm font-semibold tabular-nums",
                  INK,
                )}
              >
                {formatScore(item.average)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className={cn(CARD, "space-y-4 p-5")}>
        <h3 className={cn("text-base font-semibold", INK)}>Por área</h3>
        <ul className="space-y-3">
          {analytics.by_area.map((item) => (
            <li
              key={item.area}
              className="grid grid-cols-[auto_minmax(0,1fr)_3rem] items-center gap-3"
            >
              <AreaTile area={item.area} className="size-7" />
              <span className="min-w-0">
                <span className={cn("block truncate text-sm", BODY)}>
                  {item.area} <span className={MUTED}>· {item.count}</span>
                </span>
                <ScoreBar
                  value={item.average}
                  max={max}
                  marker={analytics.company_average}
                  markerLabel="Média da empresa"
                  className="mt-1.5"
                />
              </span>
              <span
                className={cn(
                  "text-right text-sm font-semibold tabular-nums",
                  INK,
                )}
              >
                {formatScore(item.average)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className={cn(CARD, "space-y-4 p-5")}>
        <div>
          <h3 className={cn("text-base font-semibold", INK)}>
            Consistência por gestor
          </h3>
          <p className={cn("text-xs", MUTED)}>
            Média que cada gestor deu, com a autoavaliação da equipe dele na
            marca dourada. Ajuda o comitê a achar quem é muito leniente ou duro.
          </p>
        </div>
        <ul className="space-y-3">
          {analytics.by_manager.map((item) => (
            <li
              key={item.manager.id}
              className="grid grid-cols-[auto_minmax(0,1fr)_3rem] items-center gap-3"
            >
              <PersonPhoto person={item.manager} size="sm" />
              <span className="min-w-0">
                <span className={cn("block truncate text-sm", BODY)}>
                  {item.manager.name}{" "}
                  <span className={MUTED}>· {item.count}</span>
                </span>
                <ScoreBar
                  value={item.average}
                  max={max}
                  marker={item.self_average}
                  markerLabel="Autoavaliação da equipe"
                  className="mt-1.5"
                />
              </span>
              <span
                className={cn(
                  "text-right text-sm font-semibold tabular-nums",
                  INK,
                )}
              >
                {formatScore(item.average)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
