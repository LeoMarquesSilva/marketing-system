/**
 * Gasto de IA por recurso: preço efetivo por milhão de tokens (custo ÷ tokens no
 * relatório de custos da OpenAI, chave de conteúdo, nov/2026) e o cálculo por chamada.
 * Entrada nova é cobrada como "cache write" nesses modelos.
 */

export interface ModelPrice {
  /** US$ por milhão de tokens de entrada nova. */
  input: number;
  /** US$ por milhão de tokens de entrada lidos do cache. */
  cachedInput: number;
  /** US$ por milhão de tokens de saída (inclui raciocínio). */
  output: number;
}

export const MODEL_PRICES: Record<string, ModelPrice> = {
  "gpt-5.6-terra": { input: 2.5, cachedInput: 0.2, output: 12 },
  "gpt-6-luna": { input: 0.12, cachedInput: 0.01, output: 0.5 },
};

export const AI_FEATURES = {
  textos_publicacao: "Legenda e mensagem do grupo",
  revisor_arte: "Revisor de arte",
  gerador_area: "Gerador: área da notícia",
  gerador_relevancia: "Gerador: nota das notícias",
  gerador_carrossel: "Gerador: texto do carrossel",
  gerador_refazer: "Gerador: refazer com IA",
  gerador_aprendizado: "Gerador: aprendizado do Instagram",
  gerador_link: "Gerador: matéria por link",
  reels_texto: "Reels: capa e legenda",
} as const;

export type AiFeature = keyof typeof AI_FEATURES;

export interface UsageTokens {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
}

/** Tokens de uma resposta da biblioteca de IA (campos novos e antigos). */
export function usageTokens(usage: unknown): UsageTokens {
  const u = (usage ?? {}) as {
    inputTokens?: number;
    outputTokens?: number;
    cachedInputTokens?: number;
    reasoningTokens?: number;
    inputTokenDetails?: { cacheReadTokens?: number };
    outputTokenDetails?: { reasoningTokens?: number };
  };
  return {
    inputTokens: u.inputTokens ?? 0,
    cachedInputTokens: u.inputTokenDetails?.cacheReadTokens ?? u.cachedInputTokens ?? 0,
    outputTokens: u.outputTokens ?? 0,
    reasoningTokens: u.outputTokenDetails?.reasoningTokens ?? u.reasoningTokens ?? 0,
  };
}

/** Preço do modelo (aceita sufixos de data, ex.: gpt-6-luna-2026-10-01); `null` sem tabela. */
export function priceFor(model: string): ModelPrice | null {
  const key = Object.keys(MODEL_PRICES).find((name) => model === name || model.startsWith(`${name}-`));
  return key ? MODEL_PRICES[key] : null;
}

/** Custo estimado em US$ da chamada; `null` quando o modelo não tem preço na tabela. */
export function usageCost(model: string, tokens: UsageTokens): number | null {
  const price = priceFor(model);
  if (!price) return null;
  const fresh = Math.max(0, tokens.inputTokens - tokens.cachedInputTokens);
  return (fresh * price.input + tokens.cachedInputTokens * price.cachedInput + tokens.outputTokens * price.output) / 1_000_000;
}
