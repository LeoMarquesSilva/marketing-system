import { NextResponse } from "next/server";
import { plannerAuthError, requirePlannerUser } from "@/lib/content-bank/auth-server";
import { bankPriorityUpdateSchema, loadBankPriorityData, saveBankPriority } from "@/lib/content-bank/server";

export const dynamic = "force-dynamic";

/** Arte, legenda, matéria do Gerador, marcações e alcance para ordenar o banco. */
export async function GET() {
  try {
    const { db, profile } = await requirePlannerUser();
    if (!profile) return NextResponse.json({ error: "Sem permissão para o Planner." }, { status: 403 });
    return NextResponse.json(await loadBankPriorityData(db));
  } catch (err) {
    return plannerAuthError(err) ?? NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao carregar o banco." }, { status: 500 });
  }
}

/** Validade, data marcada e fixar/segurar de um post ou reel do banco. */
export async function PATCH(request: Request) {
  try {
    const { db, profile } = await requirePlannerUser();
    if (!profile) return NextResponse.json({ error: "Sem permissão para o Planner." }, { status: 403 });
    const parsed = bankPriorityUpdateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, { status: 400 });
    }
    const setting = await saveBankPriority(db, parsed.data, { id: profile.id, name: profile.name });
    return NextResponse.json({ setting });
  } catch (err) {
    return plannerAuthError(err) ?? NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao salvar." }, { status: 500 });
  }
}
