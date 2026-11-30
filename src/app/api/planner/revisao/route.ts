import { NextResponse } from "next/server";
import { plannerAuthError, requirePlannerUser } from "@/lib/content-bank/auth-server";
import { BankCopyError } from "@/lib/content-bank/copy-server";
import {
  artAdjustmentSchema,
  artReviewIssueSchema,
  artReviewRequestSchema,
  requestArtAdjustment,
  reviewArt,
  setArtIssueState,
} from "@/lib/content-bank/art-review-server";

export const dynamic = "force-dynamic";
// A IA lê todos os slides e compara com o Word antes de responder.
export const maxDuration = 120;

function errorResponse(err: unknown, fallback: string) {
  if (err instanceof BankCopyError) return NextResponse.json({ error: err.message }, { status: err.status });
  return plannerAuthError(err) ?? NextResponse.json({ error: err instanceof Error ? err.message : fallback }, { status: 500 });
}

/** action "revisar": revisa a arte (arte × Word). action "ajuste": vira pedido de alteração para a designer. */
export async function POST(request: Request) {
  try {
    const { db, profile } = await requirePlannerUser();
    if (!profile) return NextResponse.json({ error: "Sem permissão para o Planner." }, { status: 403 });
    const body = (await request.json().catch(() => null)) as { action?: string } & Record<string, unknown> | null;
    const { action, ...rest } = body ?? {};
    if (action === "ajuste") {
      const parsed = artAdjustmentSchema.safeParse(rest);
      if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, { status: 400 });
      return NextResponse.json({ review: await requestArtAdjustment(db, parsed.data, { id: profile.id, name: profile.name }) });
    }
    const parsed = artReviewRequestSchema.safeParse(rest);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, { status: 400 });
    return NextResponse.json({ review: await reviewArt(db, parsed.data, profile.name) });
  } catch (err) {
    return errorResponse(err, "Erro ao revisar a arte.");
  }
}

/** Ignorar (alarme falso) ou reabrir um ponto. */
export async function PATCH(request: Request) {
  try {
    const { db, profile } = await requirePlannerUser();
    if (!profile) return NextResponse.json({ error: "Sem permissão para o Planner." }, { status: 403 });
    const parsed = artReviewIssueSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, { status: 400 });
    return NextResponse.json({ review: await setArtIssueState(db, parsed.data, profile.name) });
  } catch (err) {
    return errorResponse(err, "Erro ao salvar.");
  }
}
