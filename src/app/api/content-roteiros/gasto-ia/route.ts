import { NextResponse } from "next/server";
import { getAuthenticatedContentUser, isContentManager } from "@/lib/content-access";
import { getServerDb } from "@/lib/users-server";
import { AI_FEATURES, type AiFeature } from "@/lib/ai-usage";
import { fetchAllPages } from "@/lib/supabase-pages";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  created_at: string;
  feature: string;
  model: string;
  input_tokens: number | null;
  cached_input_tokens: number | null;
  output_tokens: number | null;
  cost_usd: number | null;
};

/** Gasto de IA do conteúdo por recurso (últimos 30 dias), registrado a cada chamada. */
export async function GET() {
  const auth = await getAuthenticatedContentUser();
  if (!auth?.profile) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (!isContentManager(auth.profile)) {
    return NextResponse.json({ error: "Só a equipe de Marketing vê o gasto de IA." }, { status: 403 });
  }
  try {
    const db = await getServerDb();
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const rows = await fetchAllPages<Row>((from, to) =>
      db
        .from("ai_usage_log")
        .select("id, created_at, feature, model, input_tokens, cached_input_tokens, output_tokens, cost_usd")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to),
    );
    const byFeature = new Map<string, { feature: string; label: string; calls: number; tokens: number; cost: number }>();
    const byDay = new Map<string, number>();
    let since30 = 0;
    for (const row of rows) {
      const cost = Number(row.cost_usd ?? 0);
      since30 += cost;
      const label = AI_FEATURES[row.feature as AiFeature] ?? row.feature;
      const entry = byFeature.get(row.feature) ?? { feature: row.feature, label, calls: 0, tokens: 0, cost: 0 };
      entry.calls += 1;
      entry.tokens += (row.input_tokens ?? 0) + (row.output_tokens ?? 0);
      entry.cost += cost;
      byFeature.set(row.feature, entry);
      const day = row.created_at.slice(0, 10);
      byDay.set(day, (byDay.get(day) ?? 0) + cost);
    }
    return NextResponse.json({
      since,
      firstLoggedAt: rows.length ? rows[rows.length - 1].created_at : null,
      total: since30,
      features: [...byFeature.values()].sort((a, b) => b.cost - a.cost),
      days: [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, cost]) => ({ day, cost })),
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao carregar o gasto." }, { status: 500 });
  }
}
