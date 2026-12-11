"use client";

import { CircleSlash, FileText, Paperclip, Wrench, Clock3, UserRound, Zap, AlertTriangle, Lightbulb } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  MODULE_RATINGS,
  MODULE_RATING_LABELS,
  attachmentKey,
  formatBytes,
  formatFieldValue,
  isAnswered,
  questionDone,
  processFilled,
  type AnswerValue,
  type BriefingQuestion,
  type BriefingSection,
  type ChoiceAnswer,
  type CountsAnswer,
  type FieldsAnswer,
  type FilesAnswer,
  type ModuleRating,
  type ModulesAnswer,
  type MultiAnswer,
  type FileRef,
  type PeopleAnswer,
  type Person,
  type ProcessItem,
  type ProcessesAnswer,
} from "@/lib/lexnextlab/types";
import { MODULE_ICONS, SECTION_ICONS, teamFileHref } from "./shared";

const RATING_STYLE: Record<ModuleRating, string> = {
  essencial: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  seria_bom: "bg-[#e8f8f8] text-[#285f7a] ring-[#47cdd0]/40",
  nao_preciso: "bg-slate-50 text-slate-600 ring-slate-200",
};

function FilesView({ files }: { files: FileRef[] }) {
  if (!files.length) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {files.map((file) => (
        <li key={file.path}>
          <a
            href={teamFileHref(file.path, file.name)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-md border border-[#dce9eb] bg-white px-3 py-2 text-sm text-[#285f7a] hover:border-[#47cdd0]/60"
          >
            <Paperclip className="size-4" aria-hidden />
            <span className="max-w-56 truncate">{file.name}</span>
            <span className="text-xs text-[#8a9ca3]">{formatBytes(file.size)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function PeopleView({ people }: { people: Person[] }) {
  const filled = people.filter((p) => p.name.trim() || p.role.trim());
  if (!filled.length) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {filled.map((person, i) => (
        <li key={i} className="inline-flex items-center gap-2 rounded-md bg-[#f2f6f7] px-2.5 py-1 text-sm">
          <UserRound className="size-3.5 text-[#5a717b]" aria-hidden />
          <span className="font-medium text-[#0d2a38]">{person.name.trim() || "Sem nome"}</span>
          {person.role.trim() && <span className="text-[#5a717b]">· {person.role.trim()}</span>}
        </li>
      ))}
    </ul>
  );
}

function Empty() {
  return <p className="text-sm italic text-[#8a9ca3]">Sem resposta.</p>;
}

function ProcessView({ item }: { item: ProcessItem }) {
  if (item.skipped) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-dashed border-[#dce9eb] px-4 py-3 text-sm text-[#5a717b]">
        <CircleSlash className="size-4" aria-hidden />
        <span className="font-medium text-[#3b5560]">{item.name}</span>: não fazem.
      </div>
    );
  }
  const steps = item.steps.filter((step) => step.trim());
  const facts: Array<{ icon: typeof UserRound; label: string; value: string }> = [
    { icon: UserRound, label: "Quem faz (anotado)", value: item.who },
    { icon: Zap, label: "Como começa", value: item.trigger },
    { icon: Wrench, label: "Ferramentas", value: item.tools },
    { icon: Clock3, label: "Tempo", value: item.time },
  ].filter((fact) => fact.value.trim());
  return (
    <article className="rounded-md border border-[#dce9eb] bg-white">
      <header className="border-b border-[#eef3f4] px-4 py-3">
        <h4 className="text-sm font-semibold text-[#0d2a38]">{item.name || "Processo sem nome"}</h4>
      </header>
      <div className="grid gap-4 px-4 py-4 lg:grid-cols-[1fr_17rem]">
        <div className="space-y-2">
          <p className="text-xs font-semibold tracking-normal text-[#5a717b] uppercase">Passo a passo</p>
          {steps.length ? (
            <ol className="space-y-2">
              {steps.map((step, index) => (
                <li key={index} className="flex gap-3 text-sm leading-6 text-[#0d2a38]">
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-[#f8f0e5] text-xs font-semibold text-[#8a6a2f] tabular-nums">
                    {index + 1}
                  </span>
                  <span className="whitespace-pre-wrap">{step.trim()}</span>
                </li>
              ))}
            </ol>
          ) : (
            <Empty />
          )}
        </div>
        {(facts.length > 0 || (item.people ?? []).length > 0) && (
          <dl className="space-y-3 text-sm">
            {(item.people ?? []).some((p) => p.name.trim() || p.role.trim()) && (
              <div>
                <dt className="flex items-center gap-1.5 text-xs font-medium text-[#5a717b]">
                  <UserRound className="size-3.5" aria-hidden />
                  Quem faz
                </dt>
                <dd className="mt-1">
                  <PeopleView people={item.people} />
                </dd>
              </div>
            )}
            {facts.map(({ icon: Icon, label, value }) => (
              <div key={label}>
                <dt className="flex items-center gap-1.5 text-xs font-medium text-[#5a717b]">
                  <Icon className="size-3.5" aria-hidden />
                  {label}
                </dt>
                <dd className="mt-0.5 whitespace-pre-wrap text-[#0d2a38]">{value.trim()}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {(item.files ?? []).length > 0 && (
        <div className="border-t border-[#eef3f4] px-4 py-3">
          <FilesView files={item.files} />
        </div>
      )}
      {(item.pain.trim() || item.ideal.trim()) && (
        <div className="grid gap-px border-t border-[#eef3f4] bg-[#eef3f4] sm:grid-cols-2">
          {item.pain.trim() && (
            <div className="bg-amber-50/50 px-4 py-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                <AlertTriangle className="size-3.5" aria-hidden />
                Onde trava
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-[#0d2a38]">{item.pain.trim()}</p>
            </div>
          )}
          {item.ideal.trim() && (
            <div className="bg-emerald-50/40 px-4 py-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <Lightbulb className="size-3.5" aria-hidden />
                Como seria o ideal
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-[#0d2a38]">{item.ideal.trim()}</p>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function AnswerView({ question, value, token }: { question: BriefingQuestion; value: AnswerValue | undefined; token?: string }) {
  switch (question.type) {
    case "texto":
    case "paragrafo":
      return isAnswered(question, value) ? (
        <p className="whitespace-pre-wrap text-sm leading-6 text-[#0d2a38]">{String(value).trim()}</p>
      ) : (
        <Empty />
      );
    case "campos": {
      if (!isAnswered(question, value)) return <Empty />;
      const answer = value as FieldsAnswer;
      return (
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {question.fields.map((field) => {
            const shown = formatFieldValue(field, answer[field.id]);
            return (
              <div key={field.id} className={field.wide ? "sm:col-span-2" : undefined}>
                <dt className="text-xs text-[#5a717b]">{field.label}</dt>
                <dd className={cn("text-sm", shown ? "font-medium text-[#0d2a38]" : "text-[#8a9ca3]")}>{shown || "Não informado"}</dd>
              </div>
            );
          })}
        </dl>
      );
    }
    case "pessoas":
      return isAnswered(question, value) ? <PeopleView people={(value as PeopleAnswer).people} /> : <Empty />;
    case "quantidades": {
      if (!isAnswered(question, value)) return <Empty />;
      const answer = value as CountsAnswer;
      const filled = question.items.filter((item) => typeof answer.values?.[item.id] === "number");
      const extras = (answer.extras ?? []).filter((e) => e.label.trim());
      const total = filled.reduce((sum, item) => sum + (answer.values[item.id] ?? 0), 0) + extras.reduce((sum, e) => sum + (e.value ?? 0), 0);
      return (
        <div className="space-y-2">
          <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {filled.map((item) => (
              <li key={item.id} className="flex items-baseline justify-between gap-3 border-b border-dashed border-[#e6eef0] py-1 text-sm">
                <span className="text-[#3b5560]">{item.label}</span>
                <span className="font-semibold text-[#0d2a38] tabular-nums">{answer.values[item.id]}</span>
              </li>
            ))}
            {extras.map((extra, i) => (
              <li key={`extra-${i}`} className="flex items-baseline justify-between gap-3 border-b border-dashed border-[#e6eef0] py-1 text-sm">
                <span className="text-[#3b5560]">{extra.label.trim()}</span>
                <span className="font-semibold text-[#0d2a38] tabular-nums">{extra.value ?? "–"}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-[#5a717b]">
            Total: <span className="font-semibold text-[#0d2a38] tabular-nums">{total}</span> {question.unit}
            {question.items.length > filled.length ? ` · ${question.items.length - filled.length} sem número` : ""}
          </p>
          {answer.other?.trim() && <p className="text-sm text-[#0d2a38]">Outros: {answer.other.trim()}</p>}
        </div>
      );
    }
    case "escolha": {
      if (!isAnswered(question, value)) return <Empty />;
      const answer = value as ChoiceAnswer;
      const label = question.options.find((o) => o.id === answer.choice)?.label;
      return (
        <div className="flex flex-wrap gap-1.5">
          {label && <span className="rounded-md bg-[#347796] px-2.5 py-1 text-sm font-medium text-white">{label}</span>}
          {answer.other?.trim() && <span className="rounded-md bg-[#f2f6f7] px-2.5 py-1 text-sm text-[#0d2a38]">Outro: {answer.other.trim()}</span>}
        </div>
      );
    }
    case "multipla": {
      if (!isAnswered(question, value)) return <Empty />;
      const answer = value as MultiAnswer;
      return (
        <div className="flex flex-wrap gap-1.5">
          {question.options
            .filter((o) => answer.choices.includes(o.id))
            .map((o) => (
              <span key={o.id} className="rounded-md bg-[#e8f8f8] px-2.5 py-1 text-sm font-medium text-[#285f7a]">
                {o.label}
              </span>
            ))}
          {answer.other?.trim() && <span className="rounded-md bg-[#f2f6f7] px-2.5 py-1 text-sm text-[#0d2a38]">Outro: {answer.other.trim()}</span>}
        </div>
      );
    }
    case "processos": {
      const items = ((value as ProcessesAnswer | undefined)?.items ?? []).filter(processFilled);
      if (!items.length) return <Empty />;
      return (
        <div className="space-y-3">
          {items.map((item) => (
            <ProcessView key={item.id} item={item} />
          ))}
        </div>
      );
    }
    case "modulos": {
      const answer = (value as ModulesAnswer | undefined) ?? {};
      const groups = [...MODULE_RATINGS, null] as const;
      return (
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.map((rating) => {
            const picked = question.modules.filter((m) => (answer[m.id]?.rating ?? null) === rating);
            if (!picked.length) return null;
            return (
              <div key={rating ?? "sem"} className="space-y-2">
                <p className="text-xs font-semibold text-[#5a717b]">
                  {rating ? MODULE_RATING_LABELS[rating] : "Sem avaliação"} · {picked.length}
                </p>
                <ul className="divide-y divide-[#eef3f4] rounded-md border border-[#dce9eb] bg-white">
                  {picked.map((mod) => {
                    const Icon = MODULE_ICONS[mod.icon] ?? FileText;
                    const note = answer[mod.id]?.note?.trim();
                    return (
                      <li key={mod.id} className="flex gap-3 px-3 py-2.5">
                        <Icon className="mt-0.5 size-4 shrink-0 text-[#3e84a8]" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-[#0d2a38]">{mod.name}</span>
                            {rating && (
                              <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", RATING_STYLE[rating])}>
                                {MODULE_RATING_LABELS[rating]}
                              </span>
                            )}
                          </div>
                          {note && <p className="mt-0.5 whitespace-pre-wrap text-sm text-[#3b5560]">{note}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      );
    }
    case "anexos": {
      const files = (value as FilesAnswer | undefined)?.files ?? [];
      if (!files.length) return <Empty />;
      return (
        <ul className="flex flex-wrap gap-2">
          {files.map((file) => (
            <li key={file.path}>
              <a
                href={token ? `/api/briefing/${token}/anexos?path=${encodeURIComponent(file.path)}` : teamFileHref(file.path, file.name)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-md border border-[#dce9eb] bg-white px-3 py-2 text-sm text-[#285f7a] hover:border-[#47cdd0]/60"
              >
                <Paperclip className="size-4" aria-hidden />
                <span className="max-w-56 truncate">{file.name}</span>
                <span className="text-xs text-[#8a9ca3]">{formatBytes(file.size)}</span>
              </a>
            </li>
          ))}
        </ul>
      );
    }
  }
}

/** Respostas do briefing por seção, só leitura (tela da equipe). */
export function BriefingAnswersView({
  sections,
  answers,
}: {
  sections: BriefingSection[];
  answers: Record<string, AnswerValue>;
}) {
  return (
    <div className="space-y-6">
      {sections.map((section, index) => {
        const Icon = SECTION_ICONS[section.icon] ?? FileText;
        const done = section.questions.filter((q) => questionDone(q, answers)).length;
        return (
          <section
            key={section.id}
            id={`secao-${section.id}`}
            className="scroll-mt-24 rounded-lg border border-[#dce9eb] bg-white shadow-[0_1px_3px_rgba(15,31,46,0.05)]"
          >
            <header className="flex items-center gap-3 border-b border-[#eef3f4] px-5 py-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#eddec3] bg-[#f8f0e5] text-[#a9803c]">
                <Icon className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-[#5a717b]">Etapa {index + 1}</p>
                <h2 className="text-base font-semibold text-[#0d2a38]">{section.title}</h2>
              </div>
              <span className="text-xs text-[#5a717b] tabular-nums">
                {done} de {section.questions.length}
              </span>
            </header>
            <div className="divide-y divide-[#f0f4f5]">
              {section.questions.map((question) => (
                <div key={question.id} className="space-y-2 px-5 py-4">
                  <h3 className="text-sm font-medium text-[#3b5560]">{question.title}</h3>
                  <AnswerView question={question} value={answers[question.id]} />
                  {question.attach && <FilesView files={(answers[attachmentKey(question.id)] as { files?: FileRef[] } | undefined)?.files ?? []} />}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
