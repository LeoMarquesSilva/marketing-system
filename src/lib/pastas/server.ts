import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { canRequestPastas, hasPastasAccess, isAdminRole } from "@/lib/access-control";
import { requireSessionUser } from "@/lib/api-auth";
import { VistagemError } from "@/lib/vistagem/errors";
import type { AtorPastas } from "./tipos";

/** Erro com status HTTP, como o da Pauta e o da Vistagem. */
export class PastasError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    /** Erro de cada campo do formulário, para a tela destacar. */
    readonly erros?: Record<string, string>
  ) {
    super(message);
    this.name = "PastasError";
  }
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
let cliente: SupabaseClient | null = null;

/** Service role: as tabelas pastas_* não têm policy; todo acesso passa por aqui depois do gate. */
export function db(): SupabaseClient {
  if (!supabaseUrl || !serviceKey) throw new PastasError("Supabase não configurado no servidor.", 500);
  cliente ??= createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  return cliente;
}

export function falhou(contexto: string, erro: { message: string; code?: string } | null): never {
  console.error(`[pastas] ${contexto}:`, erro?.message);
  // Tabela que ainda não existe: a migração não rodou neste banco.
  if (erro?.code === "42P01" || /pastas_\w+.*(does not exist|schema cache)/i.test(erro?.message ?? "")) {
    throw new PastasError("As tabelas da Central de Solicitações ainda não existem neste banco (migração 20261201130000).", 503);
  }
  throw new PastasError(`Não foi possível ${contexto}.`, 500);
}

export interface AtorDaSessao extends AtorPastas {
  authUserId: string;
  email: string | null;
}

/** Quem pode pedir (áreas jurídicas) ou tratar (chave em Usuários ou admin). */
export async function exigirAtor(): Promise<AtorDaSessao> {
  const user = await requireSessionUser();
  const { data, error } = await db()
    .from("users")
    .select("id, name, email, role, permissions, department, is_active")
    .eq("auth_id", user.id)
    .maybeSingle();
  if (error) falhou("ler o seu usuário", error);
  if (!data || data.is_active === false) throw new PastasError("Usuário inativo.", 403);
  const perfil = {
    role: data.role as string | null,
    permissions: (data.permissions as string[] | null) ?? null,
    department: data.department as string | null,
  };
  const trata = hasPastasAccess(perfil);
  if (!trata && !canRequestPastas(perfil)) throw new PastasError("Sem permissão para a Central de Solicitações.", 403);
  return {
    authUserId: user.id,
    userId: String(data.id),
    nome: (data.name as string | null)?.trim() || user.email || "Usuário",
    email: (data.email as string | null) ?? user.email ?? null,
    trata,
    admin: isAdminRole(perfil),
  };
}

export function exigirQueTrata(ator: AtorPastas): void {
  if (!ator.trata) throw new PastasError("Só a controladoria (chave da Central de Solicitações em Usuários) faz isso.", 403);
}

export function respostaDeErro(error: unknown): NextResponse {
  if (error instanceof PastasError) return NextResponse.json({ error: error.message, erros: error.erros }, { status: error.status });
  // As tarefas e a capa são validadas pelas regras da Vistagem: a mensagem dela vai como está.
  if (error instanceof VistagemError) return NextResponse.json({ error: error.message }, { status: error.status });
  const message = error instanceof Error ? error.message : "";
  if (/não autenticado/i.test(message)) return NextResponse.json({ error: message }, { status: 401 });
  if (/sem permissão|inativo/i.test(message)) return NextResponse.json({ error: message }, { status: 403 });
  console.error("[pastas]", message);
  return NextResponse.json({ error: "Não foi possível concluir a operação." }, { status: 500 });
}

export async function comAtor<T>(acao: (ator: AtorDaSessao) => Promise<T>): Promise<NextResponse> {
  try {
    return NextResponse.json(await acao(await exigirAtor()));
  } catch (error) {
    return respostaDeErro(error);
  }
}

/** Para o `after()`: a leitura ou a gravação na Central depois da resposta; a falha fica numa linha do log. */
export function emSegundoPlano(tarefa: () => Promise<unknown>): () => Promise<void> {
  return () =>
    tarefa().then(
      () => undefined,
      (erro: unknown) => console.error("[pastas] em segundo plano:", erro instanceof Error ? erro.message : erro)
    );
}

export async function lerJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const corpo = await request.json();
    if (corpo && typeof corpo === "object" && !Array.isArray(corpo)) return corpo as Record<string, unknown>;
  } catch {
    // cai no erro abaixo
  }
  throw new PastasError("Corpo da requisição inválido.", 400);
}
