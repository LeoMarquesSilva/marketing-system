/**
 * Respostas do briefing em texto corrido (Markdown), para colar num documento,
 * numa conversa com a IA ou mandar para a equipe.
 */

import {
  MODULE_RATINGS,
  MODULE_RATING_LABELS,
  isAnswered,
  processFilled,
  type BriefingAnswers,
  type BriefingSection,
  type ChoiceAnswer,
  type FilesAnswer,
  type ModulesAnswer,
  type MultiAnswer,
  type ProcessesAnswer,
} from "./types";

const EMPTY = "_Sem resposta._";

export function briefingAsText(title: string, clientName: string, sections: BriefingSection[], answers: BriefingAnswers): string {
  const out: string[] = [`# ${title}`, `Cliente: ${clientName}`, ""];
  sections.forEach((section, index) => {
    out.push(`## ${index + 1}. ${section.title}`, "");
    for (const question of section.questions) {
      const value = answers[question.id];
      out.push(`### ${question.title}`);
      if (!isAnswered(question, value) && question.type !== "processos" && question.type !== "modulos") {
        out.push(EMPTY, "");
        continue;
      }
      switch (question.type) {
        case "texto":
        case "paragrafo":
          out.push(String(value).trim());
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
            if (item.who.trim()) out.push(`- Quem faz: ${item.who.trim()}`);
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
      out.push("");
    }
  });
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
