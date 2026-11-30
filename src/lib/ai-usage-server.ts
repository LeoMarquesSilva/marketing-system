/** Registra o gasto de cada chamada de IA (tokens e custo estimado) em ai_usage_log. */
import { getServerDb } from "@/lib/users-server";
import { usageCost, usageTokens, type AiFeature } from "./ai-usage";

export async function logAiUsage(input: {
  feature: AiFeature;
  model: string;
  usage: unknown;
  refKind?: string;
  refId?: string | null;
  actorName?: string | null;
}): Promise<void> {
  try {
    const tokens = usageTokens(input.usage);
    const db = await getServerDb();
    await db.from("ai_usage_log").insert({
      feature: input.feature,
      model: input.model,
      input_tokens: tokens.inputTokens,
      cached_input_tokens: tokens.cachedInputTokens,
      output_tokens: tokens.outputTokens,
      reasoning_tokens: tokens.reasoningTokens,
      cost_usd: usageCost(input.model, tokens),
      ref_kind: input.refKind ?? null,
      ref_id: input.refId ?? null,
      actor_name: input.actorName ?? null,
    });
  } catch (error) {
    // O registro do gasto nunca derruba a função que usou a IA.
    console.error("[ai-usage]", error);
  }
}
