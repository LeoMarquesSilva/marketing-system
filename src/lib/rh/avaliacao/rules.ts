import type { CivilKey } from "@/lib/rh/pdi/civil";
import type { CycleCriterion, ReviewAnswer, ReviewSettings, ReviewStatus, ScaleLevel, StepState } from "./types";
import { DEFAULT_REVIEW_SETTINGS, DEFAULT_SCALE } from "./types";

/** Regras puras da avaliação (sem banco), testadas em rules.test.ts. */

export const STATUS_ORDER: ReviewStatus[] = ["rascunho", "avaliacao", "calibracao", "resultados", "encerrado"];

/** Próxima etapa do ciclo (null = já encerrado). */
export function nextStatus(status: ReviewStatus): ReviewStatus | null {
  const index = STATUS_ORDER.indexOf(status);
  return index >= 0 && index < STATUS_ORDER.length - 1 ? STATUS_ORDER[index + 1] : null;
}

/** Voltar uma etapa só é permitido da calibração para as avaliações (reabrir para quem atrasou). */
export function canGoBack(from: ReviewStatus, to: ReviewStatus): boolean {
  return from === "calibracao" && to === "avaliacao";
}

export function normalizeSettings(raw: unknown): ReviewSettings {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<ReviewSettings>;
  return {
    manager_sees_self: value.manager_sees_self ?? DEFAULT_REVIEW_SETTINGS.manager_sees_self,
    comment_required: value.comment_required ?? DEFAULT_REVIEW_SETTINGS.comment_required,
    ai_enabled: value.ai_enabled ?? DEFAULT_REVIEW_SETTINGS.ai_enabled,
    leadership_criteria: value.leadership_criteria ?? DEFAULT_REVIEW_SETTINGS.leadership_criteria,
  };
}

export function normalizeScale(raw: unknown): ScaleLevel[] {
  if (!Array.isArray(raw)) return DEFAULT_SCALE;
  const levels = raw
    .map((item) => item as Partial<ScaleLevel>)
    .filter((item) => typeof item.value === "number" && typeof item.label === "string")
    .map((item) => ({ value: item.value as number, label: item.label as string, description: item.description ?? "" }))
    .sort((a, b) => a.value - b.value);
  return levels.length >= 2 ? levels : DEFAULT_SCALE;
}

/** Critérios que valem para a pessoa: os de liderança só para quem lidera (quando o ciclo liga essa opção). */
export function criteriaFor(criteria: CycleCriterion[], isLeader: boolean, settings: ReviewSettings): CycleCriterion[] {
  return criteria.filter((criterion) => criterion.audience === "todos" || (settings.leadership_criteria && isLeader));
}

export function stepState(submittedAt: string | null, answers: Array<Pick<ReviewAnswer, "score" | "comment">>): StepState {
  if (submittedAt) return "enviada";
  return answers.some((answer) => answer.score !== null || (answer.comment ?? "").trim()) ? "rascunho" : "pendente";
}

/** Média ponderada das notas (só as que existem). Duas casas. */
export function weightedAverage(criteria: CycleCriterion[], scores: Map<string, number | null>): number | null {
  let sum = 0;
  let weights = 0;
  for (const criterion of criteria) {
    const score = scores.get(criterion.id);
    if (typeof score !== "number") continue;
    sum += score * criterion.weight;
    weights += criterion.weight;
  }
  return weights ? Math.round((sum / weights) * 100) / 100 : null;
}

export function simpleAverage(values: Array<number | null | undefined>): number | null {
  const list = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  return list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 100) / 100 : null;
}

/** Conceito da nota: arredonda para o nível mais próximo da escala (2,5 vira 3). */
export function conceptFor(score: number | null, scale: ScaleLevel[]): ScaleLevel | null {
  if (score === null) return null;
  const rounded = Math.round(score + 1e-9);
  return scale.find((level) => level.value === rounded) ?? (rounded < scale[0].value ? scale[0] : scale[scale.length - 1]);
}

/** O que falta para enviar: critério sem nota ou sem comentário (quando obrigatório). */
export function missingForSubmit(
  criteria: CycleCriterion[],
  answers: Array<Pick<ReviewAnswer, "criterion_id" | "score" | "comment">>,
  commentRequired: boolean,
): string[] {
  const byId = new Map(answers.map((answer) => [answer.criterion_id, answer]));
  return criteria
    .filter((criterion) => {
      const answer = byId.get(criterion.id);
      if (!answer || typeof answer.score !== "number") return true;
      return commentRequired && !(answer.comment ?? "").trim();
    })
    .map((criterion) => criterion.name);
}

/** Critérios mais baixos do gestor para o PDI sugerido (até `limit`, só abaixo de "atende plenamente"). */
export function lowestCriteria<T extends { score: number }>(items: T[], limit = 3, below = 3): T[] {
  return [...items]
    .filter((item) => item.score < below)
    .sort((a, b) => a.score - b.score)
    .slice(0, limit);
}

/** Média por valor CIVIL a partir das notas por critério. */
export function averageByValue(
  criteria: CycleCriterion[],
  scores: Map<string, number | null>,
): Map<CivilKey, number | null> {
  const groups = new Map<CivilKey, Array<number | null>>();
  for (const criterion of criteria) {
    const list = groups.get(criterion.civil_value) ?? [];
    list.push(scores.get(criterion.id) ?? null);
    groups.set(criterion.civil_value, list);
  }
  return new Map([...groups].map(([value, list]) => [value, simpleAverage(list)]));
}

/** Faixas da distribuição: uma por conceito da escala. */
export function distribution(scores: Array<number | null>, scale: ScaleLevel[]): Array<{ label: string; count: number }> {
  const counts = new Map(scale.map((level) => [level.value, 0]));
  for (const score of scores) {
    const level = conceptFor(score, scale);
    if (level) counts.set(level.value, (counts.get(level.value) ?? 0) + 1);
  }
  return scale.map((level) => ({ label: level.label, count: counts.get(level.value) ?? 0 }));
}

export function formatScore(value: number | null): string {
  return value === null ? "–" : value.toFixed(2).replace(".", ",");
}
