import { NextResponse } from "next/server";
import { canAccessPath } from "@/lib/access-control";
import { requireAuthenticatedUser } from "@/lib/api-auth";
import { bankPriorityUpdateSchema, loadBankPriorityData, saveBankPriority } from "@/lib/content-bank/server";
import { getServerDb } from "@/lib/users-server";

export const dynamic = "force-dynamic";

/** Quem vê o Planner vê e organiza o banco de conteúdo. */
async function requirePlannerUser() {
  const user = await requireAuthenticatedUser();
  const db = await getServerDb();
  const { data: profile, error } = await db
    .from("users")
    .select("id, name, role, permissions, department")
    .eq("auth_id", user.id)
    .maybeSingle();
  if (error) throw new Error("Falha ao verificar permissões.");
  if (!profile || !canAccessPath(profile, "/planner")) return { db, profile: null };
  return { db, profile: profile as { id: string; name: string | null } };
}

function authError(err: unknown) {
  const message = err instanceof Error ? err.message : "";
  if (message === "Não autenticado." || message === "Usuário inativo.") {
    return NextResponse.json({ error: message }, { status: 401 });
  }
  return null;
}

/** Arte, legenda, matéria do Gerador, marcações e alcance para ordenar o banco. */
export async function GET() {
  try {
    const { db, profile } = await requirePlannerUser();
    if (!profile) return NextResponse.json({ error: "Sem permissão para o Planner." }, { status: 403 });
    return NextResponse.json(await loadBankPriorityData(db));
  } catch (err) {
    return authError(err) ?? NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao carregar o banco." }, { status: 500 });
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
    return authError(err) ?? NextResponse.json({ error: err instanceof Error ? err.message : "Erro ao salvar." }, { status: 500 });
  }
}
