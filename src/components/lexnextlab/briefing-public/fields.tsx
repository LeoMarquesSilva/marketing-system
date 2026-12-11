"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  CircleSlash,
  FileText,
  LoaderCircle,
  MessageSquarePlus,
  Paperclip,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { supabase } from "@/utils/supabase/client";
import { cn } from "@/lib/utils";
import {
  LAB_BUCKET,
  MAX_FILE_BYTES,
  MODULE_RATINGS,
  MODULE_RATING_LABELS,
  formatBytes,
  processFilled,
  type AnswerValue,
  type BriefingQuestion,
  type ChoiceAnswer,
  type FileRef,
  type FilesAnswer,
  type ModuleRating,
  type ModulesAnswer,
  type MultiAnswer,
  type ProcessItem,
  type ProcessesAnswer,
} from "@/lib/lexnextlab/types";
import { MODULE_ICONS } from "../shared";

/* Paleta do LexNext Lab (propostas): azul-marinho, dourado e areia. */
export const LAB = {
  navy: "#101f2e",
  gold: "#d5b170",
  goldText: "#8a6a2f",
  sand: "#f8f0e5",
  line: "#eadfcb",
  ink: "#16232e",
  muted: "#5d6a73",
};

const INPUT =
  "w-full rounded-md border border-[#ddd2bf] bg-white px-3 py-2.5 text-[15px] leading-6 text-[#16232e] placeholder:text-[#9aa3a9] outline-none transition-colors focus:border-[#b8893f] focus:ring-[3px] focus:ring-[#d5b170]/30 disabled:cursor-not-allowed disabled:bg-[#faf7f2]";

/** Caixa de texto que cresce com o conteúdo. */
export function AutoTextarea({
  value,
  onChange,
  minRows = 3,
  className,
  ...props
}: Omit<React.ComponentProps<"textarea">, "onChange" | "value"> & {
  value: string;
  onChange: (value: string) => void;
  minRows?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={minRows}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cn(INPUT, "resize-none overflow-hidden", className)}
      {...props}
    />
  );
}

export function TextInput({
  value,
  onChange,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "onChange" | "value"> & { value: string; onChange: (value: string) => void }) {
  return <input type="text" value={value} onChange={(event) => onChange(event.target.value)} className={cn(INPUT, className)} {...props} />;
}

function OptionChip({
  active,
  onClick,
  children,
  role,
  disabled,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  role: "radio" | "checkbox";
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-md border px-3.5 py-2 text-left text-[15px] transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-[#d5b170]/40 disabled:cursor-not-allowed",
        active
          ? "border-[#101f2e] bg-[#101f2e] text-white"
          : "border-[#ddd2bf] bg-white text-[#16232e] hover:border-[#b8893f] hover:bg-[#fdfaf4]"
      )}
    >
      <span
        className={cn(
          "flex size-4.5 shrink-0 items-center justify-center border",
          role === "radio" ? "rounded-full" : "rounded-[4px]",
          active ? "border-[#d5b170] bg-[#d5b170] text-[#101f2e]" : "border-[#c7bba6] bg-white"
        )}
        aria-hidden
      >
        {active && <Check className="size-3" strokeWidth={3} />}
      </span>
      {children}
    </button>
  );
}

function ChoiceField({
  question,
  value,
  onChange,
  disabled,
}: {
  question: Extract<BriefingQuestion, { type: "escolha" | "multipla" }>;
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue) => void;
  disabled: boolean;
}) {
  const multi = question.type === "multipla";
  const single = (value as ChoiceAnswer | undefined) ?? { choice: null, other: "" };
  const many = (value as MultiAnswer | undefined) ?? { choices: [], other: "" };
  const other = (multi ? many.other : single.other) ?? "";
  return (
    <div className="space-y-3">
      <div role={multi ? "group" : "radiogroup"} aria-label={question.title} className="flex flex-wrap gap-2">
        {question.options.map((option) => {
          const active = multi ? many.choices?.includes(option.id) : single.choice === option.id;
          return (
            <OptionChip
              key={option.id}
              role={multi ? "checkbox" : "radio"}
              active={Boolean(active)}
              disabled={disabled}
              onClick={() => {
                if (multi) {
                  const choices = active ? many.choices.filter((id) => id !== option.id) : [...(many.choices ?? []), option.id];
                  onChange({ choices, other });
                } else {
                  onChange({ choice: active ? null : option.id, other });
                }
              }}
            >
              {option.label}
            </OptionChip>
          );
        })}
      </div>
      {question.other && (
        <TextInput
          value={other}
          disabled={disabled}
          aria-label="Outro"
          placeholder={multi ? "Outros (escreva aqui)" : "Outra resposta (escreva aqui)"}
          onChange={(text) => onChange(multi ? { choices: many.choices ?? [], other: text } : { choice: single.choice ?? null, other: text })}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ processos */

function emptyProcess(id: string, name: string, suggested: boolean): ProcessItem {
  return { id, name, suggested, skipped: false, who: "", trigger: "", steps: [""], tools: "", time: "", pain: "", ideal: "" };
}

/** Itens do mapa: os sugeridos sempre aparecem (na ordem), depois os que o cliente criou. */
export function processItems(question: Extract<BriefingQuestion, { type: "processos" }>, value: AnswerValue | undefined): ProcessItem[] {
  const saved = (value as ProcessesAnswer | undefined)?.items ?? [];
  const byId = new Map(saved.map((item) => [item.id, item]));
  const suggested = question.suggestions.map((s) => byId.get(s.id) ?? emptyProcess(s.id, s.name, true));
  const custom = saved.filter((item) => !question.suggestions.some((s) => s.id === item.id));
  return [...suggested, ...custom];
}

function ProcessCard({
  item,
  index,
  hint,
  open,
  onToggle,
  onChange,
  onRemove,
  disabled,
}: {
  item: ProcessItem;
  index: number;
  hint: string | null;
  open: boolean;
  onToggle: () => void;
  onChange: (item: ProcessItem) => void;
  onRemove: (() => void) | null;
  disabled: boolean;
}) {
  const filled = processFilled(item);
  const set = <K extends keyof ProcessItem>(key: K, value: ProcessItem[K]) => onChange({ ...item, [key]: value });
  const bodyId = useId();
  const stepsCount = item.steps.filter((s) => s.trim()).length;

  return (
    <article className={cn("overflow-hidden rounded-lg border bg-white transition-colors", open ? "border-[#c9b48a] shadow-[0_6px_24px_-12px_rgba(16,31,46,0.25)]" : "border-[#eadfcb]")}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left outline-none focus-visible:bg-[#fdfaf4] sm:px-5"
      >
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums",
            item.skipped ? "bg-[#eef0f1] text-[#8a959c]" : filled ? "bg-[#101f2e] text-[#e1c48d]" : "bg-[#f8f0e5] text-[#8a6a2f]"
          )}
        >
          {item.skipped ? <CircleSlash className="size-4" aria-hidden /> : filled ? <Check className="size-4" aria-hidden /> : index + 1}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block text-[15px] font-semibold", item.skipped ? "text-[#8a959c] line-through" : "text-[#16232e]")}>
            {item.name || "Processo novo"}
          </span>
          <span className="block truncate text-sm text-[#5d6a73]">
            {item.skipped
              ? "Não fazemos"
              : stepsCount
                ? `${stepsCount} ${stepsCount === 1 ? "passo" : "passos"} escritos`
                : (hint ?? "Escreva os passos")}
          </span>
        </span>
        <ChevronDown className={cn("size-5 shrink-0 text-[#8a6a2f] transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <div id={bodyId} className="space-y-5 border-t border-[#f1e9da] px-4 py-5 sm:px-5">
          {!item.suggested && (
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-[#16232e]">Nome do processo</span>
              <TextInput value={item.name} disabled={disabled} onChange={(v) => set("name", v)} placeholder="Ex.: Gravação de vídeos no cliente" autoFocus={!item.name} />
            </label>
          )}

          {item.skipped ? (
            <p className="rounded-md bg-[#f6f7f7] px-4 py-3 text-sm text-[#5d6a73]">Marcado como algo que a agência não faz.</p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-[#16232e]">Quem faz</span>
                  <TextInput value={item.who} disabled={disabled} onChange={(v) => set("who", v)} placeholder="Pessoas ou funções" />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-[#16232e]">Como começa</span>
                  <TextInput value={item.trigger} disabled={disabled} onChange={(v) => set("trigger", v)} placeholder="O que dispara este processo" />
                </label>
              </div>

              <fieldset className="space-y-2.5">
                <legend className="text-sm font-medium text-[#16232e]">Passo a passo</legend>
                <p className="text-sm text-[#5d6a73]">Um passo por linha, na ordem em que acontece. Inclua quem faz e onde, se mudar no meio.</p>
                <ol className="space-y-2">
                  {item.steps.map((step, stepIndex) => (
                    <li key={stepIndex} className="flex items-start gap-2.5">
                      <span className="mt-2.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-[#f8f0e5] text-xs font-semibold text-[#8a6a2f] tabular-nums">
                        {stepIndex + 1}
                      </span>
                      <AutoTextarea
                        minRows={1}
                        value={step}
                        disabled={disabled}
                        aria-label={`Passo ${stepIndex + 1}`}
                        placeholder={stepIndex === 0 ? "Ex.: O cliente manda o pedido no grupo do WhatsApp" : "Próximo passo"}
                        onChange={(v) => set("steps", item.steps.map((s, i) => (i === stepIndex ? v : s)))}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && !event.shiftKey && step.trim()) {
                            event.preventDefault();
                            const steps = [...item.steps];
                            steps.splice(stepIndex + 1, 0, "");
                            set("steps", steps);
                            const list = event.currentTarget.closest("ol");
                            window.requestAnimationFrame(() => {
                              list?.querySelectorAll("textarea")[stepIndex + 1]?.focus();
                            });
                          }
                        }}
                      />
                      {item.steps.length > 1 && (
                        <button
                          type="button"
                          disabled={disabled}
                          aria-label={`Tirar o passo ${stepIndex + 1}`}
                          onClick={() => set("steps", item.steps.filter((_, i) => i !== stepIndex))}
                          className="mt-2 flex size-8 shrink-0 items-center justify-center rounded-md text-[#8a959c] hover:bg-[#f6f1e8] hover:text-[#16232e]"
                        >
                          <X className="size-4" aria-hidden />
                        </button>
                      )}
                    </li>
                  ))}
                </ol>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => set("steps", [...item.steps, ""])}
                  className="ml-8 inline-flex min-h-10 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-[#8a6a2f] hover:bg-[#f8f0e5]"
                >
                  <Plus className="size-4" aria-hidden />
                  Adicionar passo
                </button>
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-[#16232e]">Ferramentas usadas</span>
                  <TextInput value={item.tools} disabled={disabled} onChange={(v) => set("tools", v)} placeholder="Ex.: WhatsApp, Trello, Canva" />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-[#16232e]">Quanto tempo leva</span>
                  <TextInput value={item.time} disabled={disabled} onChange={(v) => set("time", v)} placeholder="Ex.: 2 dias por post" />
                </label>
              </div>
              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-[#16232e]">Onde trava ou dá retrabalho</span>
                <AutoTextarea value={item.pain} disabled={disabled} onChange={(v) => set("pain", v)} minRows={2} />
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-[#16232e]">Como seria o ideal</span>
                <AutoTextarea value={item.ideal} disabled={disabled} onChange={(v) => set("ideal", v)} minRows={2} />
              </label>
            </>
          )}

          <div className="flex flex-wrap gap-2 border-t border-[#f1e9da] pt-4">
            <button
              type="button"
              disabled={disabled}
              onClick={() => set("skipped", !item.skipped)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-[#ddd2bf] px-3 text-sm text-[#16232e] hover:bg-[#faf6ee]"
            >
              <CircleSlash className="size-4" aria-hidden />
              {item.skipped ? "Fazemos sim" : "Não fazemos isso"}
            </button>
            {onRemove && (
              <button
                type="button"
                disabled={disabled}
                onClick={onRemove}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md px-3 text-sm text-[#9f2d2d] hover:bg-rose-50"
              >
                <Trash2 className="size-4" aria-hidden />
                Remover processo
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

function ProcessesField({
  question,
  value,
  onChange,
  disabled,
}: {
  question: Extract<BriefingQuestion, { type: "processos" }>;
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue) => void;
  disabled: boolean;
}) {
  const items = processItems(question, value);
  const [openId, setOpenId] = useState<string | null>(items.find((item) => !processFilled(item))?.id ?? null);
  const hints = new Map(question.suggestions.map((s) => [s.id, s.hint]));
  const filled = items.filter(processFilled).length;

  const update = (next: ProcessItem[]) => onChange({ items: next });

  return (
    <div className="space-y-3">
      <p className="text-sm text-[#5d6a73]">
        <span className="font-semibold text-[#16232e] tabular-nums">{filled}</span> de {items.length} processos preenchidos
      </p>
      {items.map((item, index) => (
        <ProcessCard
          key={item.id}
          item={item}
          index={index}
          hint={hints.get(item.id) ?? null}
          open={openId === item.id}
          disabled={disabled}
          onToggle={() => setOpenId((current) => (current === item.id ? null : item.id))}
          onChange={(next) => update(items.map((i) => (i.id === item.id ? next : i)))}
          onRemove={item.suggested ? null : () => update(items.filter((i) => i.id !== item.id))}
        />
      ))}
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          const id = `p-${Date.now().toString(36)}`;
          update([...items, emptyProcess(id, "", false)]);
          setOpenId(id);
        }}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#c9b48a] bg-[#fdfaf4] text-[15px] font-medium text-[#8a6a2f] hover:border-[#b8893f] hover:bg-[#f8f0e5]"
      >
        <Plus className="size-4" aria-hidden />
        Adicionar outro processo
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ módulos */

function ModulesField({
  question,
  value,
  onChange,
  disabled,
}: {
  question: Extract<BriefingQuestion, { type: "modulos" }>;
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue) => void;
  disabled: boolean;
}) {
  const answer = (value as ModulesAnswer | undefined) ?? {};
  const [noteOpen, setNoteOpen] = useState<Set<string>>(() => new Set(Object.keys(answer).filter((id) => answer[id]?.note)));
  const groups = [...new Set(question.modules.map((m) => m.group))];
  const rated = question.modules.filter((m) => answer[m.id]?.rating).length;

  const set = (id: string, patch: Partial<{ rating: ModuleRating | null; note: string }>) =>
    onChange({ ...answer, [id]: { rating: answer[id]?.rating ?? null, note: answer[id]?.note ?? "", ...patch } });

  return (
    <div className="space-y-8">
      <p className="text-sm text-[#5d6a73]">
        <span className="font-semibold text-[#16232e] tabular-nums">{rated}</span> de {question.modules.length} módulos avaliados
      </p>
      {groups.map((group) => (
        <div key={group} className="space-y-3">
          <h4 className="text-xs font-semibold tracking-normal text-[#8a6a2f] uppercase">{group}</h4>
          <div className="grid gap-3 lg:grid-cols-2">
            {question.modules
              .filter((m) => m.group === group)
              .map((mod) => {
                const Icon = MODULE_ICONS[mod.icon] ?? FileText;
                const current = answer[mod.id];
                const showNote = noteOpen.has(mod.id);
                return (
                  <article key={mod.id} className="flex flex-col rounded-lg border border-[#eadfcb] bg-white p-4">
                    <div className="flex gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#eadfcb] bg-[#f8f0e5] text-[#a9803c]">
                        <Icon className="size-5" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <h5 className="text-[15px] font-semibold text-[#16232e]">{mod.name}</h5>
                        <p className="text-sm leading-6 text-[#3f4c55]">{mod.summary}</p>
                      </div>
                    </div>
                    <ul className="mt-3 space-y-1 pl-[3.25rem] text-sm leading-6 text-[#5d6a73]">
                      {mod.bullets.map((bullet) => (
                        <li key={bullet} className="flex gap-2">
                          <span className="mt-2.5 size-1 shrink-0 rounded-full bg-[#c9b48a]" aria-hidden />
                          {bullet}
                        </li>
                      ))}
                    </ul>
                    <div className="mt-auto space-y-2 pt-4">
                      <div role="radiogroup" aria-label={`A ${mod.name} é`} className="grid grid-cols-3 gap-1.5">
                        {MODULE_RATINGS.map((rating) => {
                          const active = current?.rating === rating;
                          return (
                            <button
                              key={rating}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              disabled={disabled}
                              onClick={() => set(mod.id, { rating: active ? null : rating })}
                              className={cn(
                                "min-h-10 rounded-md border px-2 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-[#d5b170]/40",
                                active
                                  ? rating === "essencial"
                                    ? "border-[#101f2e] bg-[#101f2e] text-[#e1c48d]"
                                    : rating === "seria_bom"
                                      ? "border-[#b8893f] bg-[#f8f0e5] text-[#6b5326]"
                                      : "border-[#9aa3a9] bg-[#eef0f1] text-[#3f4c55]"
                                  : "border-[#ddd2bf] bg-white text-[#3f4c55] hover:border-[#b8893f]"
                              )}
                            >
                              {MODULE_RATING_LABELS[rating]}
                            </button>
                          );
                        })}
                      </div>
                      {showNote ? (
                        <AutoTextarea
                          minRows={2}
                          value={current?.note ?? ""}
                          disabled={disabled}
                          aria-label={`Comentário sobre ${mod.name}`}
                          placeholder="Como isso funcionaria na agência? O que mudaria?"
                          onChange={(note) => set(mod.id, { note })}
                        />
                      ) : (
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => setNoteOpen((s) => new Set(s).add(mod.id))}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-1.5 text-sm text-[#8a6a2f] hover:bg-[#f8f0e5]"
                        >
                          <MessageSquarePlus className="size-4" aria-hidden />
                          Comentar
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ anexos */

function FilesField({
  value,
  onChange,
  disabled,
  token,
  preview,
}: {
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue) => void;
  disabled: boolean;
  token: string;
  preview: boolean;
}) {
  const files = useMemo(() => (value as FilesAnswer | undefined)?.files ?? [], [value]);
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(files);
  useEffect(() => {
    latest.current = files;
  }, [files]);

  const send = async (list: FileList) => {
    setError(null);
    for (const file of Array.from(list)) {
      if (file.size > MAX_FILE_BYTES) {
        setError(`"${file.name}" passa de 30 MB. Mande um link do Drive no campo de texto, se precisar.`);
        continue;
      }
      setUploading((u) => [...u, file.name]);
      try {
        const res = await fetch(`/api/briefing/${token}/anexos`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: file.name, size: file.size }),
        });
        const data = (await res.json()) as { path?: string; token?: string; error?: string };
        if (!res.ok || !data.path || !data.token) throw new Error(data.error ?? "Não foi possível enviar.");
        const { error: uploadError } = await supabase.storage
          .from(LAB_BUCKET)
          .uploadToSignedUrl(data.path, data.token, file, { contentType: file.type || undefined });
        if (uploadError) throw new Error(uploadError.message);
        const ref: FileRef = { path: data.path, name: file.name, size: file.size, uploaded_at: new Date().toISOString() };
        latest.current = [...latest.current, ref];
        onChange({ files: latest.current });
      } catch (err) {
        setError(`Não foi possível enviar "${file.name}". ${err instanceof Error ? err.message : ""}`.trim());
      } finally {
        setUploading((u) => u.filter((name) => name !== file.name));
      }
    }
  };

  return (
    <div className="space-y-3">
      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((file) => (
            <li key={file.path} className="flex items-center gap-3 rounded-md border border-[#eadfcb] bg-white px-3 py-2.5">
              <Paperclip className="size-4 shrink-0 text-[#a9803c]" aria-hidden />
              <a
                href={`/api/briefing/${token}/anexos?path=${encodeURIComponent(file.path)}`}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 flex-1 truncate text-sm text-[#16232e] hover:underline"
              >
                {file.name}
              </a>
              <span className="text-xs text-[#8a959c]">{formatBytes(file.size)}</span>
              <button
                type="button"
                disabled={disabled}
                aria-label={`Tirar ${file.name}`}
                onClick={() => onChange({ files: files.filter((f) => f.path !== file.path) })}
                className="flex size-8 items-center justify-center rounded-md text-[#8a959c] hover:bg-[#f6f1e8] hover:text-[#16232e]"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {uploading.map((name) => (
        <p key={name} className="flex items-center gap-2 text-sm text-[#5d6a73]">
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          Enviando {name}…
        </p>
      ))}
      <button
        type="button"
        disabled={disabled || preview}
        onClick={() => input.current?.click()}
        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#c9b48a] bg-[#fdfaf4] px-4 text-[15px] font-medium text-[#8a6a2f] hover:border-[#b8893f] hover:bg-[#f8f0e5] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <Upload className="size-4" aria-hidden />
        {preview ? "Anexos ficam desligados na prévia" : "Anexar arquivos (até 30 MB cada)"}
      </button>
      <input
        ref={input}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          if (event.target.files?.length) void send(event.target.files);
          event.target.value = "";
        }}
      />
      {error && <p className="text-sm text-[#9f2d2d]">{error}</p>}
    </div>
  );
}

/** Campo de resposta conforme o tipo da pergunta. */
export function QuestionField({
  question,
  value,
  onChange,
  disabled,
  token,
  preview,
}: {
  question: BriefingQuestion;
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue) => void;
  disabled: boolean;
  token: string;
  preview: boolean;
}) {
  switch (question.type) {
    case "texto":
      return <TextInput value={typeof value === "string" ? value : ""} onChange={onChange} disabled={disabled} placeholder={question.placeholder} aria-label={question.title} />;
    case "paragrafo":
      return <AutoTextarea value={typeof value === "string" ? value : ""} onChange={onChange} disabled={disabled} placeholder={question.placeholder} aria-label={question.title} />;
    case "escolha":
    case "multipla":
      return <ChoiceField question={question} value={value} onChange={onChange} disabled={disabled} />;
    case "processos":
      return <ProcessesField question={question} value={value} onChange={onChange} disabled={disabled} />;
    case "modulos":
      return <ModulesField question={question} value={value} onChange={onChange} disabled={disabled} />;
    case "anexos":
      return <FilesField value={value} onChange={onChange} disabled={disabled} token={token} preview={preview} />;
  }
}
