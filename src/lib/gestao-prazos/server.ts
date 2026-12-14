import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { acompanhaGestaoPrazos, hasGestaoPrazosAccess } from "@/lib/access-control";
import { requireSessionUser } from "@/lib/api-auth";

/** Erro com status HTTP, como o da Mala Direta. */
export class GestaoPrazosError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
    this.name = "GestaoPrazosError";
  }
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
let cliente: SupabaseClient | null = null;

/** Service role: o navegador só lê gestao_prazos (tempo real); toda gravação passa por aqui depois do gate. */
export function db(): SupabaseClient {
  if (!supabaseUrl || !serviceKey) throw new GestaoPrazosError("Supabase não configurado no servidor.", 500);
  cliente ??= createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  return cliente;
}

export function falhou(contexto: string, erro: { message: string; code?: string } | null): never {
  console.error(`[gestao-prazos] ${contexto}:`, erro?.message);
  if (erro?.code === "42P01" || erro?.code === "PGRST205" || /gestao_\w+.*(does not exist|schema cache)/i.test(erro?.message ?? "")) {
    throw new GestaoPrazosError("As tabelas da Gestão de Prazos ainda não existem neste banco (migrações 20261214160000 e 20261214210000).", 503);
  }
  throw new GestaoPrazosError(`Não foi possível ${contexto}.`, 500);
}

export interface Ator {
  nome: string;
  acompanha: boolean;
}

export async function exigirAtor(): Promise<Ator> {
  const user = await requireSessionUser();
  const { data, error } = await db().from("users").select("name, role, permissions, department, is_active").eq("auth_id", user.id).maybeSingle();
  if (error) falhou("ler o seu usuário", error);
  if (!data || data.is_active === false) throw new GestaoPrazosError("Usuário inativo.", 403);
  const perfil = { role: data.role as string | null, permissions: (data.permissions as string[] | null) ?? null, department: data.department as string | null };
  if (!hasGestaoPrazosAccess(perfil)) throw new GestaoPrazosError("Sem permissão para a Gestão de Prazos.", 403);
  return { nome: (data.name as string | null)?.trim() || user.email || "Usuário", acompanha: acompanhaGestaoPrazos(perfil) };
}

export function exigirQueAcompanha(ator: Ator): void {
  if (!ator.acompanha) throw new GestaoPrazosError("Só quem acompanha a Gestão de Prazos (chave em Usuários) faz isso.", 403);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function idDaRota(params: Promise<{ id: string }>): Promise<string> {
  const { id } = await params;
  if (!UUID.test(id)) throw new GestaoPrazosError("Endereço inválido.");
  return id;
}

export async function corpoDe(request: Request): Promise<Record<string, unknown>> {
  const corpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!corpo || typeof corpo !== "object") throw new GestaoPrazosError("Corpo da requisição inválido.");
  return corpo;
}

export async function comAtor<T>(acao: (ator: Ator) => Promise<T>): Promise<NextResponse> {
  try {
    return NextResponse.json(await acao(await exigirAtor()));
  } catch (error) {
    if (error instanceof GestaoPrazosError) return NextResponse.json({ error: error.message }, { status: error.status });
    const message = error instanceof Error ? error.message : "";
    if (/não autenticado/i.test(message)) return NextResponse.json({ error: message }, { status: 401 });
    console.error("[gestao-prazos]", message);
    return NextResponse.json({ error: "Não foi possível concluir a operação." }, { status: 500 });
  }
}
