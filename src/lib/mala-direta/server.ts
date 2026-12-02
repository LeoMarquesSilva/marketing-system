import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { canRequestMalaDireta, hasMalaDiretaAccess, isAdminRole } from "@/lib/access-control";
import { requireSessionUser } from "@/lib/api-auth";
import type { Ator } from "./tipos";

/** Erro com status HTTP, como o da Central de Solicitações. */
export class MalaDiretaError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
    this.name = "MalaDiretaError";
  }
}

export const BUCKET = "mala-direta";

/** As peças viram PDF pelo SharePoint (Microsoft Graph do aplicativo): sem as credenciais, só o .docx. */
export function conversorConfigurado(): boolean {
  return ["MICROSOFT_TENANT_ID", "MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET"].every((k) => Boolean(process.env[k]?.trim()));
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
let cliente: SupabaseClient | null = null;

/** Service role: as tabelas mala_direta_* não têm policy; todo acesso passa por aqui depois do gate. */
export function db(): SupabaseClient {
  if (!supabaseUrl || !serviceKey) throw new MalaDiretaError("Supabase não configurado no servidor.", 500);
  cliente ??= createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  return cliente;
}

export function falhou(contexto: string, erro: { message: string; code?: string } | null): never {
  console.error(`[mala-direta] ${contexto}:`, erro?.message);
  if (erro?.code === "42P01" || /mala_direta_\w+.*(does not exist|schema cache)/i.test(erro?.message ?? "")) {
    throw new MalaDiretaError("As tabelas da Mala Direta ainda não existem neste banco (migração 20261203120000).", 503);
  }
  throw new MalaDiretaError(`Não foi possível ${contexto}.`, 500);
}

/** Quem pode pedir e conferir (áreas jurídicas) ou tratar (chave da Mala Direta em Usuários ou admin). */
export async function exigirAtor(): Promise<Ator> {
  const user = await requireSessionUser();
  const { data, error } = await db()
    .from("users")
    .select("id, name, email, role, permissions, department, is_active")
    .eq("auth_id", user.id)
    .maybeSingle();
  if (error) falhou("ler o seu usuário", error);
  if (!data || data.is_active === false) throw new MalaDiretaError("Usuário inativo.", 403);
  const perfil = {
    role: data.role as string | null,
    permissions: (data.permissions as string[] | null) ?? null,
    department: data.department as string | null,
  };
  if (!canRequestMalaDireta(perfil)) throw new MalaDiretaError("Sem permissão para a Mala Direta.", 403);
  return {
    userId: String(data.id),
    nome: (data.name as string | null)?.trim() || user.email || "Usuário",
    email: (data.email as string | null) ?? user.email ?? null,
    trata: hasMalaDiretaAccess(perfil),
    admin: isAdminRole(perfil),
  };
}

export function exigirQueTrata(ator: Ator): void {
  if (!ator.trata) throw new MalaDiretaError("Só a controladoria (chave da Mala Direta em Usuários) faz isso.", 403);
}

export function respostaDeErro(error: unknown): NextResponse {
  if (error instanceof MalaDiretaError) return NextResponse.json({ error: error.message }, { status: error.status });
  const message = error instanceof Error ? error.message : "";
  if (/não autenticado/i.test(message)) return NextResponse.json({ error: message }, { status: 401 });
  if (/sem permissão|inativo/i.test(message)) return NextResponse.json({ error: message }, { status: 403 });
  console.error("[mala-direta]", message);
  return NextResponse.json({ error: "Não foi possível concluir a operação." }, { status: 500 });
}

export async function comAtor<T>(acao: (ator: Ator) => Promise<T>): Promise<NextResponse> {
  try {
    return NextResponse.json(await acao(await exigirAtor()));
  } catch (error) {
    return respostaDeErro(error);
  }
}

export async function lerJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const corpo = await request.json();
    if (corpo && typeof corpo === "object" && !Array.isArray(corpo)) return corpo as Record<string, unknown>;
  } catch {
    // cai no erro abaixo
  }
  throw new MalaDiretaError("Corpo da requisição inválido.", 400);
}

export function texto(valor: unknown, limite = 500): string {
  return typeof valor === "string" ? valor.trim().slice(0, limite) : "";
}

export async function registrar(loteId: string, por: string, acao: string, detalhe?: string, itemId?: string | null): Promise<void> {
  const { error } = await db()
    .from("mala_direta_historico")
    .insert({ lote_id: loteId, item_id: itemId ?? null, por, acao, detalhe: detalhe ?? null });
  if (error) console.error("[mala-direta] histórico:", error.message);
}

/** URL assinada (10 min) para baixar um arquivo do bucket. */
export async function urlAssinada(caminho: string, nomeParaBaixar?: string): Promise<string> {
  const { data, error } = await db().storage.from(BUCKET).createSignedUrl(caminho, 600, nomeParaBaixar ? { download: nomeParaBaixar } : undefined);
  if (error || !data) throw new MalaDiretaError("Não foi possível abrir o arquivo.", 500);
  return data.signedUrl;
}

export async function baixarDoBucket(caminho: string): Promise<Uint8Array> {
  const { data, error } = await db().storage.from(BUCKET).download(caminho);
  if (error || !data) throw new MalaDiretaError(`Não foi possível ler ${caminho.split("/").pop()} no armazenamento.`, 500);
  return new Uint8Array(await data.arrayBuffer());
}

export async function subirNoBucket(caminho: string, bytes: Uint8Array, tipo: string): Promise<void> {
  const { error } = await db().storage.from(BUCKET).upload(caminho, bytes, { contentType: tipo, upsert: true });
  if (error) throw new MalaDiretaError(`Não foi possível guardar ${caminho.split("/").pop()}: ${error.message}`, 500);
}

/** Para o upload direto do navegador (anexos de até 50 MB passam do limite do corpo da Vercel). */
export async function urlDeEnvio(caminho: string): Promise<{ path: string; token: string }> {
  const { data, error } = await db().storage.from(BUCKET).createSignedUploadUrl(caminho, { upsert: true });
  if (error || !data) throw new MalaDiretaError("Não foi possível preparar o envio do arquivo.", 500);
  return { path: data.path, token: data.token };
}
