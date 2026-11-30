"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Loader2,
  MessageCircleHeart,
  NotebookPen,
  Send,
  Sparkles,
  Sprout,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { CIVIL_LABELS, type CivilKey } from "@/lib/rh/pdi/civil";
import { missingForSubmit } from "@/lib/rh/avaliacao/rules";
import type {
  CycleCriterion,
  ReviewAnswer,
  ReviewEvidence,
  ReviewForm,
} from "@/lib/rh/avaliacao/types";
import { cn } from "@/lib/utils";
import { Hint } from "../hint";
import { PersonPhoto, formatDate } from "../pdi/pdi-visuals";
import {
  BODY,
  CARD,
  ConceptPill,
  INK,
  MUTED,
  PRIMARY,
  ValueMark,
  levelTone,
} from "./review-visuals";

type Draft = Record<
  string,
  { score: number | null; comment: string; ai_assisted: boolean }
>;
type SaveState = "idle" | "saving" | "saved" | "error";

const SCROLL = "[scrollbar-color:#c9d6da_transparent] [scrollbar-width:thin]";

function toDraft(criteria: CycleCriterion[], answers: ReviewAnswer[]): Draft {
  const byId = new Map(answers.map((answer) => [answer.criterion_id, answer]));
  return Object.fromEntries(
    criteria.map((criterion) => {
      const answer = byId.get(criterion.id);
      return [
        criterion.id,
        {
          score: answer?.score ?? null,
          comment: answer?.comment ?? "",
          ai_assisted: answer?.ai_assisted ?? false,
        },
      ];
    }),
  );
}

function groupByValue(
  criteria: CycleCriterion[],
): Array<{ value: CivilKey; items: CycleCriterion[] }> {
  const groups: Array<{ value: CivilKey; items: CycleCriterion[] }> = [];
  for (const criterion of criteria) {
    const last = groups[groups.length - 1];
    if (last && last.value === criterion.civil_value)
      last.items.push(criterion);
    else groups.push({ value: criterion.civil_value, items: [criterion] });
  }
  return groups;
}

// ---------------------------------------------------------------- escala

function ScalePicker({
  form,
  value,
  disabled,
  onChange,
  criterionName,
}: {
  form: ReviewForm;
  value: number | null;
  disabled: boolean;
  onChange: (value: number) => void;
  criterionName: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = form.cycle.scale.find(
    (level) => level.value === (hover ?? value),
  );
  return (
    <div className="space-y-2">
      <div
        role="radiogroup"
        aria-label={`Nota em ${criterionName}`}
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {form.cycle.scale.map((level) => {
          const selected = value === level.value;
          return (
            <button
              key={level.value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => onChange(level.value)}
              onMouseEnter={() => setHover(level.value)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(level.value)}
              onBlur={() => setHover(null)}
              className={cn(
                "flex min-h-14 items-center gap-2.5 rounded-xl border px-3 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#47cdd0] disabled:cursor-default",
                selected
                  ? "border-[#47cdd0] bg-[#e8f8f8] shadow-[inset_0_0_0_1px_#47cdd0]"
                  : "border-[#e1ebee] bg-white enabled:hover:border-[#9fd9da] enabled:hover:bg-[#f7fcfc]",
                disabled && !selected && "opacity-60",
              )}
            >
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-lg text-sm font-bold tabular-nums ring-1",
                  selected
                    ? levelTone(level.value, form.cycle.scale)
                    : "bg-[#f4f7f8] text-[#3b5560] ring-[#e1ebee]",
                )}
              >
                {level.value}
              </span>
              <span
                className={cn(
                  "text-sm font-semibold leading-tight",
                  selected ? "text-[#1d5670]" : INK,
                )}
              >
                {level.label}
              </span>
            </button>
          );
        })}
      </div>
      <p className={cn("min-h-5 text-xs leading-5", MUTED)}>
        {shown
          ? shown.description
          : "Escolha o conceito que melhor descreve o período."}
      </p>
    </div>
  );
}

// ------------------------------------------------------------- critério

function CriterionCard({
  form,
  criterion,
  entry,
  selfAnswer,
  disabled,
  onChange,
  highlight,
}: {
  form: ReviewForm;
  criterion: CycleCriterion;
  entry: Draft[string];
  selfAnswer: ReviewAnswer | null;
  disabled: boolean;
  onChange: (patch: Partial<Draft[string]>) => void;
  highlight: boolean;
}) {
  const [ai, setAi] = useState<{
    loading: boolean;
    text?: string;
    tip?: string;
    error?: string;
  } | null>(null);

  async function improve() {
    setAi({ loading: true });
    try {
      const response = await fetch("/api/avaliacao/ia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: entry.comment,
          criterion: criterion.name,
          type: form.type,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "A IA não respondeu.");
      setAi({ loading: false, text: body.text, tip: body.tip });
    } catch (caught) {
      setAi({
        loading: false,
        error: caught instanceof Error ? caught.message : "A IA não respondeu.",
      });
    }
  }

  const canImprove =
    form.cycle.settings.ai_enabled &&
    !disabled &&
    entry.comment.trim().length >= 10;
  return (
    <article
      id={`criterio-${criterion.id}`}
      className={cn(
        CARD,
        "scroll-mt-24 space-y-4 p-5",
        highlight &&
          "border-amber-300 shadow-[0_0_0_3px_rgba(251,191,36,0.18)]",
      )}
    >
      <header className="space-y-1.5">
        <h3 className={cn("text-base font-semibold", INK)}>{criterion.name}</h3>
        {criterion.description && (
          <p className={cn("text-sm leading-6", BODY)}>
            {criterion.description}
          </p>
        )}
      </header>

      {selfAnswer && (
        <div className="rounded-xl bg-[#f7f4ee] px-4 py-3">
          <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#8a6a2c]">
            Autoavaliação de {form.participant.person.name.split(" ")[0]}
            <ConceptPill
              score={selfAnswer.score}
              scale={form.cycle.scale}
              showScore={false}
            />
          </p>
          {selfAnswer.comment && (
            <p
              className={cn(
                "mt-1.5 whitespace-pre-line text-sm leading-6",
                BODY,
              )}
            >
              {selfAnswer.comment}
            </p>
          )}
        </div>
      )}

      <ScalePicker
        form={form}
        value={entry.score}
        disabled={disabled}
        onChange={(score) => onChange({ score })}
        criterionName={criterion.name}
      />

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`comentario-${criterion.id}`}
            className={cn("text-sm font-medium", INK)}
          >
            Comentário
            {form.cycle.settings.comment_required ? "" : " (opcional)"}
          </label>
          {form.cycle.settings.ai_enabled && !disabled && (
            <Hint
              label={
                canImprove
                  ? "Deixa o texto mais claro e específico, sem mudar os fatos. A IA não mexe na nota."
                  : "Escreva ao menos uma frase para pedir ajuda da IA."
              }
              wrap
            >
              <button
                type="button"
                onClick={improve}
                disabled={!canImprove || ai?.loading}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[#5b3fa3] outline-none transition-colors hover:bg-[#f4f0fc] focus-visible:ring-2 focus-visible:ring-[#47cdd0] disabled:opacity-50"
              >
                {ai?.loading ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <Wand2 className="size-3.5" aria-hidden />
                )}
                Melhorar com IA
              </button>
            </Hint>
          )}
        </div>
        {disabled ? (
          <p
            className={cn(
              "whitespace-pre-line rounded-xl bg-[#f7fafb] px-4 py-3 text-sm leading-6",
              entry.comment ? BODY : MUTED,
            )}
          >
            {entry.comment || "Sem comentário."}
          </p>
        ) : (
          <Textarea
            id={`comentario-${criterion.id}`}
            value={entry.comment}
            onChange={(event) => onChange({ comment: event.target.value })}
            placeholder={
              form.type === "auto"
                ? "Um exemplo concreto do período: o que você fez e o que mudou."
                : "O que você observou no período, com um exemplo, e o que espera dali em diante."
            }
            className="max-h-80 min-h-24 resize-none rounded-xl border-[#dce6e9] px-4 py-3 text-sm leading-6 [field-sizing:content]"
          />
        )}
        {ai && !ai.loading && (ai.text || ai.error) && (
          <div
            className={cn(
              "rounded-xl border p-4",
              ai.error
                ? "border-red-200 bg-red-50"
                : "border-[#d9cff0] bg-[#faf8fe]",
            )}
          >
            {ai.error ? (
              <p className="text-sm text-red-700">{ai.error}</p>
            ) : (
              <>
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#5b3fa3]">
                  <Sparkles className="size-3.5" aria-hidden />
                  Sugestão da IA
                </p>
                <p
                  className={cn(
                    "mt-2 whitespace-pre-line text-sm leading-6",
                    INK,
                  )}
                >
                  {ai.text}
                </p>
                {ai.tip && (
                  <p className={cn("mt-2 text-xs", MUTED)}>{ai.tip}</p>
                )}
                <div className="mt-3 flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      onChange({
                        comment: ai.text ?? entry.comment,
                        ai_assisted: true,
                      });
                      setAi(null);
                    }}
                    className="bg-[#5b3fa3] hover:bg-[#4b3389]"
                  >
                    <Check className="size-4" aria-hidden />
                    Usar esta versão
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setAi(null)}>
                    Manter o meu
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

// ------------------------------------------------------------ evidências

function EvidenceContent({
  evidence,
  participantId,
  aiEnabled,
}: {
  evidence: ReviewEvidence;
  participantId: string;
  aiEnabled: boolean;
}) {
  const [summary, setSummary] = useState<{
    loading: boolean;
    error?: string;
    data?: { highlights: SummaryItem[]; attention: SummaryItem[] };
  } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showAllMeetings, setShowAllMeetings] = useState(false);
  const feedbacks = showAll
    ? evidence.feedbacks
    : evidence.feedbacks.slice(0, 4);

  async function summarize() {
    setSummary({ loading: true });
    try {
      const response = await fetch(`/api/avaliacao/${participantId}/resumo`, {
        method: "POST",
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "A IA não respondeu.");
      setSummary({ loading: false, data: body });
    } catch (caught) {
      setSummary({
        loading: false,
        error: caught instanceof Error ? caught.message : "A IA não respondeu.",
      });
    }
  }

  const empty =
    !evidence.feedbacks.length &&
    !evidence.meetings.length &&
    !evidence.pdis.length;
  return (
    <div className="space-y-5">
      {aiEnabled && !empty && (
        <div className="rounded-xl border border-[#e4dcf5] bg-[#faf8fe] p-4">
          {!summary?.data ? (
            <>
              <p className="flex items-center gap-1.5 text-sm font-semibold text-[#5b3fa3]">
                <Sparkles className="size-4" aria-hidden />
                Resumo do período com IA
              </p>
              <p className={cn("mt-1 text-xs leading-5", MUTED)}>
                Destaques e pontos de atenção a partir dos feedbacks, das 1:1 e
                do PDI. A IA não sugere nota.
              </p>
              <Button
                size="sm"
                onClick={summarize}
                disabled={summary?.loading}
                className="mt-3 bg-[#5b3fa3] hover:bg-[#4b3389]"
              >
                {summary?.loading ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Wand2 className="size-4" aria-hidden />
                )}
                Gerar resumo
              </Button>
              {summary?.error && (
                <p className="mt-2 text-xs text-red-700">{summary.error}</p>
              )}
            </>
          ) : (
            <SummaryView data={summary.data} />
          )}
        </div>
      )}

      {empty && (
        <p className={cn("rounded-xl bg-[#f7fafb] px-4 py-3 text-sm", MUTED)}>
          Nada registrado no ORQESTRAI neste período: sem feedbacks visíveis,
          1:1 ou PDI.
        </p>
      )}

      {evidence.feedbacks.length > 0 && (
        <section className="space-y-2.5">
          <h4
            className={cn("flex items-center gap-2 text-sm font-semibold", INK)}
          >
            <MessageCircleHeart className="size-4 text-[#1d7086]" aria-hidden />
            Feedbacks recebidos ({evidence.feedbacks.length})
          </h4>
          <ul className="space-y-2">
            {feedbacks.map((item) => (
              <li
                key={item.id}
                className="rounded-xl border border-[#eef3f5] bg-white p-3"
              >
                <p className="flex items-center gap-2 text-xs">
                  <PersonPhoto person={item.from} size="xs" />
                  <span className={cn("font-semibold", INK)}>
                    {item.from.name}
                  </span>
                  <span className={MUTED}>· {formatDate(item.created_at)}</span>
                </p>
                <p
                  className={cn("mt-1.5 line-clamp-4 text-xs leading-5", BODY)}
                >
                  {item.message.replace(/\s+/g, " ")}
                </p>
              </li>
            ))}
          </ul>
          {evidence.feedbacks.length > 4 && (
            <button
              type="button"
              onClick={() => setShowAll((value) => !value)}
              className="text-xs font-semibold text-[#1d7086] hover:underline"
            >
              {showAll
                ? "Mostrar menos"
                : `Ver os ${evidence.feedbacks.length}`}
            </button>
          )}
        </section>
      )}
      {evidence.private_feedbacks > 0 && (
        <p className={cn("text-xs", MUTED)}>
          {evidence.private_feedbacks === 1
            ? "1 feedback privado"
            : `${evidence.private_feedbacks} feedbacks privados`}{" "}
          no período (só a pessoa lê).
        </p>
      )}

      {evidence.meetings.length > 0 && (
        <section className="space-y-2.5">
          <h4
            className={cn("flex items-center gap-2 text-sm font-semibold", INK)}
          >
            <CalendarDays className="size-4 text-[#1d7086]" aria-hidden />
            Reuniões 1:1 ({evidence.meetings.length})
          </h4>
          <ul className="space-y-2">
            {(showAllMeetings
              ? evidence.meetings
              : evidence.meetings.slice(0, 4)
            ).map((meeting) => {
              const done = meeting.actions.filter(
                (action) => action.done,
              ).length;
              return (
                <li
                  key={meeting.id}
                  className="rounded-xl border border-[#eef3f5] bg-white p-3"
                >
                  <p className="flex flex-wrap items-center gap-x-2 text-xs">
                    <span className={cn("font-semibold tabular-nums", INK)}>
                      {formatDate(meeting.starts_at)}
                    </span>
                    {meeting.category && (
                      <span className={MUTED}>· {meeting.category}</span>
                    )}
                  </p>
                  {meeting.topics.length > 0 && (
                    <p
                      className={cn(
                        "mt-1 line-clamp-2 text-xs leading-5",
                        BODY,
                      )}
                    >
                      Pauta: {meeting.topics.join(" · ")}
                    </p>
                  )}
                  {meeting.actions.length > 0 && (
                    <p className={cn("mt-1 text-xs", MUTED)}>
                      Ações: {done} de {meeting.actions.length} feitas
                    </p>
                  )}
                  {meeting.my_note && (
                    // flex anula o line-clamp: o corte fica no texto, ao lado do ícone.
                    <div className="mt-1.5 flex gap-1.5">
                      <NotebookPen
                        className="mt-0.5 size-3.5 shrink-0 text-[#7b929c]"
                        aria-hidden
                      />
                      <p
                        className={cn(
                          "line-clamp-3 min-w-0 text-xs leading-5",
                          BODY,
                        )}
                      >
                        {meeting.my_note.replace(/\s+/g, " ")}
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {evidence.meetings.length > 4 && (
            <button
              type="button"
              onClick={() => setShowAllMeetings((value) => !value)}
              className="text-xs font-semibold text-[#1d7086] hover:underline"
            >
              {showAllMeetings
                ? "Mostrar menos"
                : `Ver as ${evidence.meetings.length}`}
            </button>
          )}
        </section>
      )}

      {evidence.pdis.length > 0 && (
        <section className="space-y-2.5">
          <h4
            className={cn("flex items-center gap-2 text-sm font-semibold", INK)}
          >
            <Sprout className="size-4 text-[#1d7086]" aria-hidden />
            PDI
          </h4>
          {evidence.pdis.map((plan) => (
            <Link
              key={plan.id}
              href={`/pdi/${plan.id}`}
              target="_blank"
              className="block rounded-xl border border-[#eef3f5] bg-white p-3 outline-none hover:bg-[#f7fbfc] focus-visible:ring-2 focus-visible:ring-[#47cdd0]"
            >
              <p className={cn("line-clamp-2 text-xs font-semibold", INK)}>
                {plan.title}
              </p>
              <span className="mt-2 flex items-center gap-2">
                <span className="block h-1.5 flex-1 overflow-hidden rounded-full bg-[#e9f0f2]">
                  <span
                    className="block h-full rounded-full bg-[linear-gradient(90deg,#2bb3b1,#0f6f80)]"
                    style={{ width: `${plan.progress}%` }}
                  />
                </span>
                <span className={cn("text-xs font-semibold tabular-nums", INK)}>
                  {plan.progress}%
                </span>
              </span>
              {plan.goals.length > 0 && (
                <ul className="mt-2 space-y-0.5">
                  {plan.goals.map((goal) => (
                    <li
                      key={goal.title}
                      className={cn(
                        "flex justify-between gap-2 text-xs",
                        MUTED,
                      )}
                    >
                      <span className="truncate">{goal.title}</span>
                      <span className="tabular-nums">{goal.progress}%</span>
                    </li>
                  ))}
                </ul>
              )}
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}

type SummaryItem = { text: string; value: CivilKey | null; sources: string[] };

function SummaryView({
  data,
}: {
  data: { highlights: SummaryItem[]; attention: SummaryItem[] };
}) {
  const list = (items: SummaryItem[]) => (
    <ul className="mt-2 space-y-2">
      {items.map((item, index) => (
        <li key={index} className="flex gap-2 text-xs leading-5">
          {item.value ? (
            <ValueMark value={item.value} size="sm" className="mt-0.5" />
          ) : (
            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#9a8cc8]" />
          )}
          <span className={BODY}>
            {item.text}
            {item.sources.length > 0 && (
              <span className={cn("ml-1 tabular-nums", MUTED)}>
                {item.sources.join(" ")}
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-[#5b3fa3]">
        <Sparkles className="size-4" aria-hidden />
        Resumo do período
      </p>
      {data.highlights.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-emerald-700">Destaques</p>
          {list(data.highlights)}
        </div>
      )}
      {data.attention.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-amber-800">
            Pontos de atenção
          </p>
          {list(data.attention)}
        </div>
      )}
      <p className={cn("text-xs", MUTED)}>
        F = feedback, R = reunião 1:1, P = PDI, na ordem da lista ao lado.
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ tela

export function ReviewFormClient({ form: initial }: { form: ReviewForm }) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [draft, setDraft] = useState<Draft>(() =>
    toDraft(initial.criteria, initial.answers),
  );
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const timer = useRef<number | null>(null);
  const pending = useRef(false);

  const disabled = !form.can_edit;
  const answered = form.criteria.filter(
    (criterion) => typeof draft[criterion.id]?.score === "number",
  ).length;
  const groups = useMemo(() => groupByValue(form.criteria), [form.criteria]);
  const selfById = useMemo(
    () =>
      new Map(
        (form.self_answers ?? []).map((answer) => [
          answer.criterion_id,
          answer,
        ]),
      ),
    [form.self_answers],
  );
  const person = form.participant.person;
  const isSelf = form.type === "auto";

  const payload = useCallback(
    (current: Draft) => ({
      answers: form.criteria.map((criterion) => ({
        criterion_id: criterion.id,
        score: current[criterion.id]?.score ?? null,
        comment: current[criterion.id]?.comment ?? "",
        ai_assisted: current[criterion.id]?.ai_assisted ?? false,
      })),
    }),
    [form.criteria],
  );

  const save = useCallback(
    async (current: Draft) => {
      setSaveState("saving");
      try {
        const response = await fetch(
          `/api/avaliacao/${form.participant.id}?tipo=${form.type}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload(current)),
          },
        );
        if (!response.ok) throw new Error();
        pending.current = false;
        setSaveState("saved");
      } catch {
        setSaveState("error");
      }
    },
    [form.participant.id, form.type, payload],
  );

  // Salva sozinho 1,2 s depois da última mudança.
  function update(criterionId: string, patch: Partial<Draft[string]>) {
    setDraft((current) => {
      const next = {
        ...current,
        [criterionId]: { ...current[criterionId], ...patch },
      };
      pending.current = true;
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void save(next), 1200);
      return next;
    });
    if (highlight === criterionId) setHighlight(null);
  }

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  // Primeiro critério ainda sem nota (ou sem comentário, quando obrigatório): o botão da barra leva até ele.
  const nextPending = form.can_edit
    ? (form.criteria.find((criterion) => {
        const entry = draft[criterion.id];
        return (
          typeof entry?.score !== "number" ||
          (form.cycle.settings.comment_required && !entry.comment.trim())
        );
      }) ?? null)
    : null;

  function goTo(criterionId: string) {
    setHighlight(criterionId);
    document
      .getElementById(`criterio-${criterionId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function send() {
    const missing = missingForSubmit(
      form.criteria,
      form.criteria.map((criterion) => ({
        criterion_id: criterion.id,
        score: draft[criterion.id]?.score ?? null,
        comment: draft[criterion.id]?.comment ?? "",
      })),
      form.cycle.settings.comment_required,
    );
    if (missing.length) {
      const first = form.criteria.find(
        (criterion) => criterion.name === missing[0],
      );
      setAsking(false);
      setError(
        `Falta ${form.cycle.settings.comment_required ? "nota ou comentário" : "nota"} em ${missing.length === 1 ? `"${missing[0]}"` : `${missing.length} critérios`}.`,
      );
      if (first) {
        setHighlight(first.id);
        document
          .getElementById(`criterio-${first.id}`)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }
    setSending(true);
    setError(null);
    if (timer.current) window.clearTimeout(timer.current);
    try {
      const response = await fetch(
        `/api/avaliacao/${form.participant.id}/enviar?tipo=${form.type}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload(draft)),
        },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error ?? "Não foi possível enviar.");
      pending.current = false;
      const now = new Date().toISOString();
      setForm((current) => ({
        ...current,
        can_edit: false,
        submitted_at: now,
      }));
      setAsking(false);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Não foi possível enviar.",
      );
    } finally {
      setSending(false);
    }
  }

  const evidence = form.evidence ? (
    <EvidenceContent
      evidence={form.evidence}
      participantId={form.participant.id}
      aiEnabled={form.cycle.settings.ai_enabled}
    />
  ) : null;
  const evidenceCount = form.evidence
    ? form.evidence.feedbacks.length +
      form.evidence.meetings.length +
      form.evidence.pdis.length
    : 0;

  return (
    <div className={cn("space-y-6", form.can_edit && "pb-24")}>
      <Link
        href="/avaliacao"
        className={cn(
          "inline-flex items-center gap-1.5 text-sm font-medium hover:underline",
          MUTED,
        )}
      >
        <ArrowLeft className="size-4" aria-hidden />
        Minhas avaliações
      </Link>

      <header className={cn(CARD, "relative overflow-clip")}>
        <div
          aria-hidden
          className="pointer-events-none absolute -right-32 -top-40 h-80 w-[44rem] rounded-full bg-[radial-gradient(closest-side,#dcf1f1,rgba(220,241,241,0))]"
        />
        <div className="relative flex flex-col gap-5 px-6 py-6 md:flex-row md:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <PersonPhoto
              person={person}
              size="lg"
              className="size-14 shrink-0 ring-2 ring-[#E1B16D] ring-offset-2 ring-offset-white sm:size-16"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#3e84a8]">
                {isSelf
                  ? "Minha autoavaliação"
                  : `Avaliação do gestor · ${form.cycle.name}`}
              </p>
              <h1
                className={cn(
                  "line-clamp-2 text-xl font-semibold leading-tight sm:text-2xl",
                  INK,
                )}
              >
                {isSelf ? form.cycle.name : person.full_name}
              </h1>
              <p className={cn("mt-0.5 text-sm", MUTED)}>
                Período avaliado: {formatDate(form.cycle.period_start)} a{" "}
                {formatDate(form.cycle.period_end)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4 md:w-72">
            <div className="flex-1">
              <p
                className={cn(
                  "flex items-baseline justify-between text-sm",
                  MUTED,
                )}
              >
                <span>Critérios respondidos</span>
                <span className={cn("font-semibold tabular-nums", INK)}>
                  {answered} de {form.criteria.length}
                </span>
              </p>
              <span className="mt-2 block h-2 overflow-hidden rounded-full bg-[#e9f0f2]">
                <span
                  className="block h-full rounded-full bg-[linear-gradient(90deg,#2bb3b1,#0f6f80)] transition-[width]"
                  style={{
                    width: `${form.criteria.length ? (answered / form.criteria.length) * 100 : 0}%`,
                  }}
                />
              </span>
            </div>
          </div>
        </div>
        {(form.submitted_at || !form.can_edit) && (
          <p className="relative flex items-center gap-2 border-t border-[#e6eef0] bg-[#f7fbfc] px-6 py-3 text-sm text-[#1d5670]">
            <CheckCircle2 className="size-4 text-emerald-600" aria-hidden />
            {form.submitted_at
              ? `Enviada em ${formatDate(form.submitted_at)}. As respostas não mudam mais.`
              : "As avaliações deste ciclo estão fechadas; aqui fica só a leitura."}
          </p>
        )}
      </header>

      {!isSelf &&
        form.self_answers === null &&
        !form.participant.self_submitted_at && (
          <p
            className={cn(
              "rounded-xl bg-[#f7f4ee] px-4 py-3 text-sm text-[#8a6a2c]",
            )}
          >
            {person.name.split(" ")[0]} ainda não enviou a autoavaliação. Ela
            aparece aqui quando for enviada.
          </p>
        )}
      {!isSelf &&
        form.self_answers === null &&
        form.participant.self_submitted_at &&
        !form.cycle.settings.manager_sees_self && (
          <p
            className={cn(
              "rounded-xl bg-[#f7f4ee] px-4 py-3 text-sm text-[#8a6a2c]",
            )}
          >
            Neste ciclo, a autoavaliação aparece para você depois que enviar a
            sua.
          </p>
        )}

      <div
        className={cn(
          "grid gap-6",
          evidence && "lg:grid-cols-[minmax(0,1fr)_360px]",
        )}
      >
        <div className="min-w-0 space-y-8">
          {evidence && (
            <button
              type="button"
              onClick={() => setEvidenceOpen(true)}
              className={cn(
                CARD,
                "flex w-full items-center gap-3 p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0] lg:hidden",
              )}
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#eaf4f6] text-[#1d7086]">
                <Sparkles className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block font-semibold", INK)}>
                  O que aconteceu no período
                </span>
                <span className={cn("block text-sm", MUTED)}>
                  {evidenceCount
                    ? `${evidenceCount} registros entre feedbacks, 1:1 e PDI`
                    : "Nada registrado no período"}
                </span>
              </span>
              <ChevronRight
                className="size-5 shrink-0 text-[#7b929c]"
                aria-hidden
              />
            </button>
          )}

          {groups.map((group) => (
            <section
              key={`${group.value}-${group.items[0].id}`}
              className="space-y-3"
            >
              <h2 className="flex items-center gap-2.5">
                <ValueMark value={group.value} size="md" />
                <span className={cn("text-base font-semibold", INK)}>
                  {CIVIL_LABELS[group.value]}
                </span>
              </h2>
              {group.items.map((criterion) => (
                <CriterionCard
                  key={criterion.id}
                  form={form}
                  criterion={criterion}
                  entry={draft[criterion.id]}
                  selfAnswer={selfById.get(criterion.id) ?? null}
                  disabled={disabled}
                  onChange={(patch) => update(criterion.id, patch)}
                  highlight={highlight === criterion.id}
                />
              ))}
            </section>
          ))}
        </div>

        {evidence && (
          <aside className="hidden lg:block">
            <div className={cn(CARD, "p-5")}>
              <h2 className={cn("mb-4 text-base font-semibold", INK)}>
                O que aconteceu no período
              </h2>
              {evidence}
            </div>
          </aside>
        )}
      </div>

      {form.can_edit && (
        // O main do layout corta a rolagem (overflow-x), então sticky não pega: barra fixa que respeita o menu lateral e o de baixo.
        <div className="fixed inset-x-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 md:bottom-4 md:left-[calc(var(--app-sidebar-width)+1.5rem)] md:right-6">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-[#dce9eb] bg-white/95 px-4 py-3 shadow-[0_12px_32px_rgba(3,32,47,0.12)] backdrop-blur sm:px-5">
            {/* Entre sm e xl o status fica numa linha própria: com três botões ao lado ele virava uma coluna de uma palavra.
                No celular os botões são só ícones, então cabe um status curto na mesma linha. */}
            <p
              className={cn(
                "min-w-0 flex-1 text-sm sm:basis-full xl:basis-auto",
                (error || asking) && "basis-full",
                asking && "hidden sm:block",
                error ? "text-red-700" : MUTED,
              )}
            >
              {error ? (
                <span className="inline-flex items-center gap-1.5">
                  <CircleAlert className="size-4 shrink-0" aria-hidden />
                  {error}
                </span>
              ) : saveState === "saving" ? (
                "Salvando…"
              ) : saveState === "saved" ? (
                <>
                  <span className="sm:hidden">Rascunho salvo</span>
                  <span className="hidden sm:inline">
                    Rascunho salvo. Dá para sair e voltar depois.
                  </span>
                </>
              ) : saveState === "error" ? (
                <span className="text-red-700">
                  <span className="sm:hidden">
                    Não salvou. Confira a conexão.
                  </span>
                  <span className="hidden sm:inline">
                    Não foi possível salvar o rascunho. Confira a conexão.
                  </span>
                </span>
              ) : (
                <>
                  <span className="sm:hidden">Salva sozinho</span>
                  <span className="hidden sm:inline">
                    As respostas salvam sozinhas enquanto você preenche.
                  </span>
                </>
              )}
            </p>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {!asking && nextPending && (
                <Button
                  variant="ghost"
                  onClick={() => goTo(nextPending.id)}
                  className="h-10 rounded-xl px-3 text-[#1d5670]"
                  aria-label="Ir para o próximo critério sem resposta"
                >
                  <ArrowDown className="size-4" aria-hidden />
                  <span className="hidden sm:inline">Próximo sem resposta</span>
                </Button>
              )}
              {evidence && !asking && (
                <Button
                  variant="outline"
                  onClick={() => setEvidenceOpen(true)}
                  className="h-10 rounded-xl px-3"
                  aria-label="O que aconteceu no período"
                >
                  <Sparkles className="size-4" aria-hidden />
                  <span className="hidden sm:inline">O que aconteceu</span>
                </Button>
              )}
              {asking ? (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <span
                    className={cn(
                      "basis-full text-right text-sm font-medium sm:basis-auto",
                      INK,
                    )}
                  >
                    Enviar? Depois não dá para mudar.
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setAsking(false)}
                    disabled={sending}
                  >
                    Voltar
                  </Button>
                  <Button
                    size="sm"
                    onClick={send}
                    disabled={sending}
                    className={PRIMARY}
                  >
                    {sending ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <Send className="size-4" aria-hidden />
                    )}
                    Enviar
                  </Button>
                </div>
              ) : (
                <Button
                  onClick={() => setAsking(true)}
                  className={cn("h-10 rounded-xl px-5", PRIMARY)}
                >
                  <Send className="size-4" aria-hidden />
                  {isSelf ? "Enviar autoavaliação" : "Enviar avaliação"}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {evidence && (
        <Dialog open={evidenceOpen} onOpenChange={setEvidenceOpen}>
          <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-lg">
            <DialogHeader className="border-b border-[#e6eef0] px-6 py-4 text-left">
              <DialogTitle>O que aconteceu no período</DialogTitle>
              <DialogDescription>
                {person.name}, de {formatDate(form.cycle.period_start)} a{" "}
                {formatDate(form.cycle.period_end)}
              </DialogDescription>
            </DialogHeader>
            <div
              className={cn("min-h-0 flex-1 overflow-y-auto px-6 py-5", SCROLL)}
            >
              {evidence}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
