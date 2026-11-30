import { NextResponse } from "next/server";
import { plannerAuthError, requirePlannerUser } from "@/lib/content-bank/auth-server";
import {
  BankCopyError,
  bankCopyRequestSchema,
  bankCopyUpdateSchema,
  generateBankCopy,
  saveBankCopy,
} from "@/lib/content-bank/copy-server";

export const dynamic = "force-dynamic";
// A IA lê todos os slides da arte antes de escrever.
export const maxDuration = 120;

function errorResponse(err: unknown, fallback: string) {
  if (err instanceof BankCopyError) return NextResponse.json({ error: err.message }, { status: err.status });
  return plannerAuthError(err) ?? NextResponse.json({ error: err instanceof Error ? err.message : fallback }, { status: 500 });
}

/** Gera legenda e mensagem do grupo (mode "auto" só preenche o que falta). */
export async function POST(request: Request) {
  try {
    const { db, profile } = await requirePlannerUser();
    if (!profile) return NextResponse.json({ error: "Sem permissão para o Planner." }, { status: 403 });
    const parsed = bankCopyRequestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, { status: 400 });
    return NextResponse.json(await generateBankCopy(db, parsed.data, profile.name));
  } catch (err) {
    return errorResponse(err, "Erro ao gerar os textos.");
  }
}

/** Grava a legenda, a mensagem ou o tipo editados à mão. */
export async function PATCH(request: Request) {
  try {
    const { db, profile } = await requirePlannerUser();
    if (!profile) return NextResponse.json({ error: "Sem permissão para o Planner." }, { status: 403 });
    const parsed = bankCopyUpdateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, { status: 400 });
    return NextResponse.json(await saveBankCopy(db, parsed.data, profile.name));
  } catch (err) {
    return errorResponse(err, "Erro ao salvar os textos.");
  }
}
