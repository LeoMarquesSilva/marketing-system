"use client";

import { useState } from "react";
import { ClipboardList, Loader2, PencilLine, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { InlineDelete } from "@/components/rh/form-controls";
import { AreaTile, PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import { commsCall as call } from "@/lib/comunicados/client";
import { INTERVIEW_QUESTIONS, SCALE_LABELS } from "@/lib/rh/desligamentos/interview";
import { GROUP_LABEL, KIND_LABEL, REHIRE_LABEL, TENURE_LABEL, type InterviewAnswers, type TerminationRecord } from "@/lib/rh/desligamentos/types";
import { cn } from "@/lib/utils";
import { BODY, FOCUS, INK, MUTED, formatDay } from "@/components/rh/equipe/equipe-visuals";

const NPS_TONE = (value: number) =>
  value <= 6 ? "border-[#f1c9c4] bg-[#fdf1ef] text-[#9f2a1f]" : value <= 8 ? "border-[#f0dcb5] bg-[#fdf7ea] text-[#8a5a10]" : "border-[#bfe3cf] bg-[#eef8f2] text-[#1c6a43]";

const NPS_SOLID = (value: number) =>
  value <= 6 ? "border-[#b3261e] bg-[#b3261e] text-white" : value <= 8 ? "border-[#b7791f] bg-[#b7791f] text-white" : "border-[#1d7a4f] bg-[#1d7a4f] text-white";

function tenureText(months: number | null): string {
  if (months === null) return "Não informado";
  if (months < 12) return months === 1 ? "1 mês" : `${months} meses`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return `${years} ${years === 1 ? "ano" : "anos"}${rest ? ` e ${rest} ${rest === 1 ? "mês" : "meses"}` : ""}`;
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-[#f6f9fa] px-3.5 py-2.5">
      <p className={cn("text-[12px]", MUTED)}>{label}</p>
      <p className={cn("mt-0.5 text-sm font-medium", INK)}>{value}</p>
    </div>
  );
}

function InterviewForm({ initial, onCancel, onSave }: { initial: InterviewAnswers | null; onCancel: () => void; onSave: (answers: InterviewAnswers) => Promise<void> }) {
  const [answers, setAnswers] = useState<InterviewAnswers>(initial ?? {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: string, value: number | string | null) => setAnswers((current) => ({ ...current, [key]: value }));
  const chip = (selected: boolean, tone?: string) =>
    cn(
      "inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-2.5 text-sm font-semibold transition-colors",
      FOCUS,
      selected ? (tone ?? "border-[#0f5f70] bg-[#0f5f70] text-white") : "border-[#dce9eb] bg-white text-[#3b5560] hover:bg-[#f4fafb]"
    );

  return (
    <div className="space-y-5">
      <p className={cn("text-sm", MUTED)}>As mesmas perguntas para todos. Quem conduz é Pessoas e Cultura, nunca o gestor direto.</p>
      {INTERVIEW_QUESTIONS.map((question) => (
        <div key={question.key} className="space-y-2">
          <p className={cn("text-sm font-medium", INK)}>{question.label}</p>
          {question.kind === "texto" && (
            <Textarea
              value={(answers[question.key] as string | undefined) ?? ""}
              onChange={(event) => set(question.key, event.target.value)}
              rows={2}
              maxLength={4000}
              placeholder={question.hint}
              aria-label={question.label}
            />
          )}
          {question.kind === "escala" && (
            <div role="radiogroup" aria-label={question.label} className="flex flex-wrap gap-1.5">
              {SCALE_LABELS.map((label, index) => {
                const value = index + 1;
                const selected = answers[question.key] === value;
                return (
                  <button key={label} type="button" role="radio" aria-checked={selected} onClick={() => set(question.key, selected ? null : value)} className={chip(selected)}>
                    {label}
                  </button>
                );
              })}
            </div>
          )}
          {question.kind === "nps" && (
            <div role="radiogroup" aria-label={question.label} className="flex flex-wrap gap-1.5">
              {Array.from({ length: 11 }, (_, value) => {
                const selected = answers[question.key] === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => set(question.key, selected ? null : value)}
                    // Escala sempre em vermelho, amarelo e verde suaves (como no NPS); a escolhida fica cheia.
                    className={cn(
                      "inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-2.5 text-sm font-semibold tabular-nums transition-colors",
                      FOCUS,
                      selected ? NPS_SOLID(value) : cn(NPS_TONE(value), "hover:brightness-95")
                    )}
                  >
                    {value}
                  </button>
                );
              })}
            </div>
          )}
          {question.kind === "escolha" && (
            <div role="radiogroup" aria-label={question.label} className="flex flex-wrap gap-1.5">
              {question.options.map((option) => {
                const selected = answers[question.key] === option.value;
                return (
                  <button key={option.value} type="button" role="radio" aria-checked={selected} onClick={() => set(question.key, selected ? null : option.value)} className={chip(selected)}>
                    {option.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ))}
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={cn("h-10 rounded-lg px-4 text-sm font-semibold text-[#3b5560] hover:bg-[#eef3f5]", FOCUS)}>
          Cancelar
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await onSave(answers);
            } catch (caught) {
              setError(caught instanceof Error ? caught.message : "Não foi possível salvar.");
              setBusy(false);
            }
          }}
          className={cn("inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0f5f70] px-4 text-sm font-semibold text-white hover:bg-[#0c5262] disabled:opacity-50", FOCUS)}
        >
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Salvar entrevista
        </button>
      </div>
    </div>
  );
}

function InterviewView({ answers }: { answers: InterviewAnswers }) {
  return (
    <dl className="space-y-3">
      {INTERVIEW_QUESTIONS.filter((question) => answers[question.key] !== undefined && answers[question.key] !== null && answers[question.key] !== "").map((question) => {
        const value = answers[question.key];
        let shown: React.ReactNode = String(value);
        if (question.kind === "escala" && typeof value === "number") shown = `${SCALE_LABELS[value - 1]} (${value} de 5)`;
        if (question.kind === "nps" && typeof value === "number")
          shown = <span className={cn("inline-flex rounded-md border px-2 py-0.5 font-semibold tabular-nums", NPS_TONE(value))}>{value}</span>;
        if (question.kind === "escolha") shown = question.options.find((option) => option.value === value)?.label ?? String(value);
        return (
          <div key={question.key}>
            <dt className={cn("text-[12px]", MUTED)}>{question.label}</dt>
            <dd className={cn("mt-0.5 whitespace-pre-wrap text-sm", BODY)}>{shown}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Detalhe de um desligamento: dados do registro e a entrevista. */
export function RecordDialog({
  record,
  onClose,
  onEdit,
  onChanged,
}: {
  record: TerminationRecord;
  onClose: () => void;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const [interview, setInterview] = useState(record.interview);
  const [editing, setEditing] = useState(false);
  const { person } = record;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="flex-row items-start gap-4 space-y-0 border-b border-[#eef3f5] px-5 py-5 text-left sm:px-6">
          <PersonPhoto person={person} size="lg" className="size-14" />
          <div className="min-w-0 flex-1">
            <DialogTitle className={cn("truncate text-lg font-semibold", INK)}>{person.name}</DialogTitle>
            <DialogDescription asChild>
              <div className={cn("mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm", MUTED)}>
                {record.department && <AreaTile area={record.department} className="size-5" />}
                <span>{[record.position, record.department].filter(Boolean).join(" · ") || "Cargo não informado"}</span>
              </div>
            </DialogDescription>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={onEdit} className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#eef6f8] px-3 text-sm font-semibold text-[#0f5f70] hover:bg-[#e1eff3]", FOCUS)}>
                <PencilLine className="size-4" aria-hidden />
                Editar registro
              </button>
              {!editing && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0f5f70] px-3 text-sm font-semibold text-white hover:bg-[#0c5262]", FOCUS)}
                >
                  <ClipboardList className="size-4" aria-hidden />
                  {interview ? "Editar entrevista" : "Fazer entrevista"}
                </button>
              )}
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className={cn("rounded-lg p-2 text-[#5a717b] hover:bg-[#eef3f5]", FOCUS)}>
            <X className="size-5" aria-hidden />
          </button>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
          {editing ? (
            <InterviewForm
              initial={interview}
              onCancel={() => setEditing(false)}
              onSave={async (answers) => {
                const saved = await call<{ interview: InterviewAnswers | null }>(`/api/rh/desligamentos/${record.id}/entrevista`, { method: "PUT", body: answers });
                setInterview(saved.interview);
                setEditing(false);
                onChanged();
              }}
            />
          ) : (
            <>
              <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Fact label="Último dia" value={`${formatDay(record.last_day)}${record.upcoming ? " (ainda não chegou)" : ""}`} />
                <Fact label="Tipo" value={record.kind ? `${KIND_LABEL[record.kind]} · ${GROUP_LABEL[record.group]}` : "Não informado"} />
                <Fact label="Motivo" value={record.reason?.name ?? "Não informado"} />
                <Fact label="Tempo de casa" value={`${tenureText(record.tenure_months)}${record.tenure_band ? ` · ${TENURE_LABEL[record.tenure_band]}` : ""}`} />
                <Fact label="Gestor direto" value={record.manager?.name ?? "Não informado"} />
                <Fact label="Saída lamentada" value={record.regrettable === null ? "Não informado" : record.regrettable ? "Sim" : "Não"} />
                <Fact label="Recontrataria" value={record.rehire ? REHIRE_LABEL[record.rehire] : "Não informado"} />
                <Fact label="Origem" value={record.source === "feedz" ? "Feedz" : "ORQESTRAI"} />
              </section>
              {record.notes && (
                <section>
                  <h3 className={cn("mb-1.5 text-sm font-semibold", INK)}>Observação</h3>
                  <p className={cn("whitespace-pre-wrap text-sm", BODY)}>{record.notes}</p>
                </section>
              )}
              <section>
                <h3 className={cn("mb-2.5 text-sm font-semibold", INK)}>Entrevista de desligamento</h3>
                {interview ? (
                  <InterviewView answers={interview} />
                ) : (
                  <p className={cn("rounded-xl bg-[#f6f9fa] px-4 py-5 text-center text-sm", MUTED)}>Ainda não feita.</p>
                )}
              </section>
              <section className="flex items-center justify-between gap-3 border-t border-[#eef3f5] pt-4">
                <span />
                <span className="flex items-center gap-2 text-sm text-[#5a717b]">
                  Apagar registro
                  <InlineDelete
                    idleClassName="p-2.5"
                    label="Apagar o registro do desligamento"
                    question="Apagar?"
                    onConfirm={async () => {
                      await call(`/api/rh/desligamentos/${record.id}`, { method: "DELETE" });
                      onChanged();
                      onClose();
                    }}
                  />
                </span>
              </section>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
