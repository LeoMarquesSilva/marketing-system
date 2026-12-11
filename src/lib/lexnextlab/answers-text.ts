/**
 * Respostas do briefing em texto corrido (Markdown), para colar num documento,
 * numa conversa com a IA ou mandar para a equipe.
 */

import {
  MODULE_RATINGS,
  MODULE_RATING_LABELS,
  attachmentKey,
  formatFieldValue,
  isAnswered,
  processFilled,
  type BriefingAnswers,
  type BriefingSection,
  type ChoiceAnswer,
  type CountsAnswer,
  type FieldsAnswer,
  type FilesAnswer,
  type ModulesAnswer,
  type MultiAnswer,
  type PeopleAnswer,
  type Person,
  type ProcessesAnswer,
} from "./types";

const EMPTY = "_Sem resposta._";

/** "1 pessoa", "2 pessoas"; unidades com mais de uma palavra ("por mês") ficam como estão. */
function withUnit(n: number, unit: string): string {
  return `${n} ${n === 1 && /^[a-zà-ú]+s$/i.test(unit) ? unit.slice(0, -1) : unit}`;
}

function peopleText(people: Person[] | undefined): string {
  return (people ?? [])
    .filter((p) => p.name.trim() || p.role.trim())
    .map((p) => [p.name.trim() || "Sem nome", p.role.trim()].filter(Boolean).join(" (") + (p.role.trim() ? ")" : ""))
    .join(", ");
}

export function briefingAsText(title: string, clientName: string, sections: BriefingSection[], answers: BriefingAnswers): string {
  const out: string[] = [`# ${title}`, `Cliente: ${clientName}`, ""];
  sections.forEach((section, index) => {
    out.push(`## ${index + 1}. ${section.title}`, "");
    for (const question of section.questions) {
      const value = answers[question.id];
      out.push(`### ${question.title}`);
      const attached = question.attach ? ((answers[attachmentKey(question.id)] as FilesAnswer | undefined)?.files ?? []) : [];
      const attachedText = attached.length ? `Anexos: ${attached.map((f) => f.name).join(", ")}` : "";
      if (!isAnswered(question, value) && question.type !== "processos" && question.type !== "modulos") {
        out.push(attachedText || EMPTY, "");
        continue;
      }
      switch (question.type) {
        case "texto":
        case "paragrafo":
          out.push(String(value).trim());
          break;
        case "campos":
          for (const field of question.fields) {
            const shown = formatFieldValue(field, (value as FieldsAnswer)[field.id]);
            out.push(`- ${field.label}: ${shown || "não informado"}`);
          }
          break;
        case "quantidades": {
          const answer = value as CountsAnswer;
          for (const item of question.items) {
            const n = answer.values?.[item.id];
            if (typeof n === "number") out.push(`- ${item.label}: ${withUnit(n, question.unit)}`);
          }
          for (const extra of answer.extras ?? []) {
            if (extra.label.trim()) out.push(`- ${extra.label.trim()}: ${extra.value === null ? "sem número" : withUnit(extra.value, question.unit)}`);
          }
          if (answer.other?.trim()) out.push(`- Outros: ${answer.other.trim()}`);
          break;
        }
        case "pessoas":
          out.push(peopleText((value as PeopleAnswer).people));
          break;
        case "escolha": {
          const answer = value as ChoiceAnswer;
          const label = question.options.find((o) => o.id === answer.choice)?.label;
          if (label) out.push(label);
          if (answer.other?.trim()) out.push(`Outro: ${answer.other.trim()}`);
          break;
        }
        case "multipla": {
          const answer = value as MultiAnswer;
          for (const id of answer.choices) {
            const label = question.options.find((o) => o.id === id)?.label;
            if (label) out.push(`- ${label}`);
          }
          if (answer.other?.trim()) out.push(`- Outro: ${answer.other.trim()}`);
          break;
        }
        case "processos": {
          const items = ((value as ProcessesAnswer | undefined)?.items ?? []).filter(processFilled);
          if (!items.length) {
            out.push(EMPTY);
            break;
          }
          for (const item of items) {
            out.push("", `**${item.name || "Processo sem nome"}**${item.skipped ? " (não fazem)" : ""}`);
            if (item.skipped) continue;
            const people = peopleText(item.people);
            if (people) out.push(`- Quem faz: ${people}`);
            if (item.who.trim()) out.push(`- Quem faz (anotado): ${item.who.trim()}`);
            if (item.trigger.trim()) out.push(`- Como começa: ${item.trigger.trim()}`);
            const steps = item.steps.filter((step) => step.trim());
            if (steps.length) {
              out.push("- Passo a passo:");
              steps.forEach((step, i) => out.push(`  ${i + 1}. ${step.trim()}`));
            }
            if (item.tools.trim()) out.push(`- Ferramentas: ${item.tools.trim()}`);
            if (item.time.trim()) out.push(`- Tempo: ${item.time.trim()}`);
            if (item.pain.trim()) out.push(`- Onde trava: ${item.pain.trim()}`);
            if (item.ideal.trim()) out.push(`- Como seria o ideal: ${item.ideal.trim()}`);
            if ((item.files ?? []).length) out.push(`- Anexos: ${item.files.map((f) => f.name).join(", ")}`);
          }
          break;
        }
        case "modulos": {
          const answer = (value as ModulesAnswer | undefined) ?? {};
          for (const rating of MODULE_RATINGS) {
            const picked = question.modules.filter((m) => answer[m.id]?.rating === rating);
            if (!picked.length) continue;
            out.push(`**${MODULE_RATING_LABELS[rating]}**`);
            for (const mod of picked) {
              const note = answer[mod.id]?.note?.trim();
              out.push(`- ${mod.name}${note ? `: ${note}` : ""}`);
            }
          }
          const pending = question.modules.filter((m) => !answer[m.id]?.rating);
          if (pending.length) out.push(`**Sem avaliação:** ${pending.map((m) => m.name).join(", ")}`);
          break;
        }
        case "anexos":
          for (const file of (value as FilesAnswer).files) out.push(`- ${file.name}`);
          break;
      }
      if (attachedText) out.push(attachedText);
      out.push("");
    }
  });
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
