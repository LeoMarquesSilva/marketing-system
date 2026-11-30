/**
 * Entrevista de desligamento (decisão 3 de 26/11/2026): o RH conduz e preenche, com as mesmas
 * perguntas para todos, para dar para comparar por área, gestor e tempo de casa.
 */

export type InterviewQuestion =
  | { key: string; kind: "texto"; label: string; hint?: string }
  | { key: string; kind: "escala"; label: string }
  | { key: string; kind: "nps"; label: string }
  | { key: string; kind: "escolha"; label: string; options: Array<{ value: string; label: string }> };

export const SCALE_LABELS = ["Muito ruim", "Ruim", "Regular", "Boa", "Muito boa"] as const;

export const INTERVIEW_QUESTIONS: InterviewQuestion[] = [
  { key: "motivo", kind: "texto", label: "Por que está saindo?", hint: "Com as palavras da pessoa." },
  { key: "teria_ficado", kind: "texto", label: "O que teria feito ficar?" },
  { key: "gestor", kind: "escala", label: "Relação com o gestor direto" },
  { key: "equipe", kind: "escala", label: "Ambiente e equipe" },
  { key: "crescimento", kind: "escala", label: "Aprendizado e crescimento" },
  { key: "remuneracao", kind: "escala", label: "Remuneração e benefícios" },
  { key: "carga", kind: "escala", label: "Carga de trabalho" },
  { key: "recomendaria", kind: "nps", label: "De 0 a 10, quanto recomendaria o escritório para um amigo trabalhar?" },
  { key: "melhor", kind: "texto", label: "O que o escritório faz de melhor?" },
  { key: "melhorar", kind: "texto", label: "O que precisa melhorar?" },
  {
    key: "voltaria",
    kind: "escolha",
    label: "Voltaria a trabalhar aqui?",
    options: [
      { value: "sim", label: "Sim" },
      { value: "talvez", label: "Talvez" },
      { value: "nao", label: "Não" },
    ],
  },
];

/** Limpa as respostas: só as perguntas da lista, no formato certo. Devolve null se ficou vazia. */
export function sanitizeInterview(input: Record<string, unknown>): Record<string, number | string> | null {
  const clean: Record<string, number | string> = {};
  for (const question of INTERVIEW_QUESTIONS) {
    const value = input[question.key];
    if (value === null || value === undefined || value === "") continue;
    if (question.kind === "texto") {
      if (typeof value === "string" && value.trim()) clean[question.key] = value.trim().slice(0, 4000);
    } else if (question.kind === "escala") {
      const number = Number(value);
      if (Number.isInteger(number) && number >= 1 && number <= 5) clean[question.key] = number;
    } else if (question.kind === "nps") {
      const number = Number(value);
      if (Number.isInteger(number) && number >= 0 && number <= 10) clean[question.key] = number;
    } else if (typeof value === "string" && question.options.some((option) => option.value === value)) {
      clean[question.key] = value;
    }
  }
  return Object.keys(clean).length ? clean : null;
}
