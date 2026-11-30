import { NextResponse } from "next/server";
import { canAccessPath } from "@/lib/access-control";
import { requireAuthenticatedUser } from "@/lib/api-auth";
import { getServerDb } from "@/lib/users-server";

/** Quem vê o Planner vê e organiza o banco de conteúdo (fila e textos). */
export async function requirePlannerUser() {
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

/** 401 para sessão ausente ou usuário inativo; `null` para os demais erros. */
export function plannerAuthError(err: unknown) {
  const message = err instanceof Error ? err.message : "";
  if (message === "Não autenticado." || message === "Usuário inativo.") {
    return NextResponse.json({ error: message }, { status: 401 });
  }
  return null;
}
