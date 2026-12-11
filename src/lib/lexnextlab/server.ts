import "server-only";

import { randomBytes, randomUUID } from "node:crypto";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { createClient as createSsrClient } from "@/utils/supabase/server";
import { LEXNEXTLAB_KEY, hasLexNextLabAccess } from "@/lib/access-control";
import { BRIEFING_TEMPLATE_INFO, briefingTemplateSections, isBriefingTemplate } from "./briefing-templates";
import {
  LAB_BUCKET,
  MAX_FILE_BYTES,
  MAX_FILES,
  briefingProgress,
  safeFileName,
  sanitizeAnswers,
  type BriefingAnswers,
  type BriefingSection,
  type BriefingStatus,
  type ClientInput,
  type FilesAnswer,
  type LabBriefingDetail,
  type LabBriefingSummary,
  type LabClient,
  type LabClientListItem,
  type LabProposal,
  type ProposalInput,
  type PublicBriefing,
} from "./types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://placeholder.supabase.co";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

export class LabHttpError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string
  ) {
    super(message);
  }
}

export function toLabApiError(error: unknown): { status: number; body: { error: string; code: string } } {
  if (error instanceof LabHttpError) return { status: error.status, body: { error: error.message, code: error.code } };
  console.error("[lexnextlab]", error);
  return { status: 500, body: { error: "Não foi possível concluir. Tente de novo.", code: "INTERNAL" } };
}

function adminClient(): SupabaseClient {
  if (!serviceKey) throw new LabHttpError("SUPABASE_SERVICE_ROLE_KEY não configurada.", 503, "SERVICE_UNAVAILABLE");
  return createSupabaseClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

interface LabContext {
  db: SupabaseClient;
  userId: string;
}

/** Usuário logado com a chave /lexnextlab (admin sem a chave não entra). */
export async function requireLab(): Promise<LabContext> {
  const ssr = await createSsrClient();
  const {
    data: { user },
  } = await ssr.auth.getUser();
  if (!user) throw new LabHttpError("Não autenticado.", 401, "UNAUTHENTICATED");
  const db = adminClient();
  const { data, error } = await db
    .from("users")
    .select("id, role, permissions, is_active")
    .eq("auth_id", user.id)
    .maybeSingle();
  if (error || !data) throw new LabHttpError("Não foi possível validar o acesso.", 500, "ACCESS_LOOKUP_FAILED");
  if (data.is_active === false) throw new LabHttpError("Usuário inativo.", 403, "FORBIDDEN");
  const profile = { role: data.role as string | null, permissions: (data.permissions as string[] | null) ?? null };
  if (!hasLexNextLabAccess(profile)) throw new LabHttpError("Você não tem acesso ao LexNext Lab.", 403, "FORBIDDEN");
  return { db, userId: data.id as string };
}

/* ------------------------------------------------------------------ utilidades */

async function userNames(db: SupabaseClient, ids: Array<string | null | undefined>): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!unique.length) return new Map();
  const { data } = await db.from("users").select("id, name").in("id", unique);
  return new Map((data ?? []).map((row) => [row.id as string, shortName((row.name as string) ?? "")]));
}

/** "Leonardo Marques Silva" → "Leonardo Marques". */
function shortName(full: string): string {
  const parts = full.trim().split(/\s+/);
  if (parts.length <= 2) return full.trim();
  return `${parts[0]} ${parts[1].length <= 3 ? parts[2] : parts[1]}`;
}

async function signedUrls(db: SupabaseClient, paths: Array<string | null>): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  if (!unique.length) return new Map();
  const { data } = await db.storage.from(LAB_BUCKET).createSignedUrls(unique, 3600);
  return new Map((data ?? []).filter((item) => item.signedUrl && item.path).map((item) => [item.path as string, item.signedUrl]));
}

function newToken(): string {
  return randomBytes(18).toString("base64url");
}

const CLIENT_SELECT =
  "id, name, segment, stage, contact_name, contact_role, contact_email, contact_phone, city, website, instagram, notes, logo_path, created_at, updated_at, created_by";

function toClient(row: Record<string, unknown>, names: Map<string, string>, logos: Map<string, string>): LabClient {
  return {
    id: row.id as string,
    name: row.name as string,
    segment: (row.segment as string | null) ?? null,
    stage: row.stage as LabClient["stage"],
    contact_name: (row.contact_name as string | null) ?? null,
    contact_role: (row.contact_role as string | null) ?? null,
    contact_email: (row.contact_email as string | null) ?? null,
    contact_phone: (row.contact_phone as string | null) ?? null,
    city: (row.city as string | null) ?? null,
    website: (row.website as string | null) ?? null,
    instagram: (row.instagram as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    logo_path: (row.logo_path as string | null) ?? null,
    logo_url: row.logo_path ? (logos.get(row.logo_path as string) ?? null) : null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    created_by_name: row.created_by ? (names.get(row.created_by as string) ?? null) : null,
  };
}

const BRIEFING_SUMMARY_SELECT =
  "id, client_id, token, title, template, status, question_count, answered_count, first_opened_at, last_opened_at, last_saved_at, submitted_at, created_at, created_by, lab_clients(name)";

function toBriefingSummary(row: Record<string, unknown>, names: Map<string, string>): LabBriefingSummary {
  const client = row.lab_clients as { name?: string } | null;
  return {
    id: row.id as string,
    client_id: row.client_id as string,
    client_name: client?.name ?? "",
    token: row.token as string,
    title: row.title as string,
    template: row.template as string,
    status: row.status as BriefingStatus,
    question_count: Number(row.question_count ?? 0),
    answered_count: Number(row.answered_count ?? 0),
    first_opened_at: (row.first_opened_at as string | null) ?? null,
    last_opened_at: (row.last_opened_at as string | null) ?? null,
    last_saved_at: (row.last_saved_at as string | null) ?? null,
    submitted_at: (row.submitted_at as string | null) ?? null,
    created_at: row.created_at as string,
    created_by_name: row.created_by ? (names.get(row.created_by as string) ?? null) : null,
  };
}

const PROPOSAL_SELECT =
  "id, client_id, title, status, summary, setup_value, monthly_value, conditions, sent_on, valid_until, decided_on, file_path, file_name, file_size, notes, created_at, updated_at, created_by, lab_clients(name)";

function toProposal(row: Record<string, unknown>, names: Map<string, string>): LabProposal {
  const client = row.lab_clients as { name?: string } | null;
  const money = (value: unknown) => (value === null || value === undefined ? null : Number(value));
  return {
    id: row.id as string,
    client_id: row.client_id as string,
    client_name: client?.name ?? "",
    title: row.title as string,
    status: row.status as LabProposal["status"],
    summary: (row.summary as string | null) ?? null,
    setup_value: money(row.setup_value),
    monthly_value: money(row.monthly_value),
    conditions: (row.conditions as string | null) ?? null,
    sent_on: (row.sent_on as string | null) ?? null,
    valid_until: (row.valid_until as string | null) ?? null,
    decided_on: (row.decided_on as string | null) ?? null,
    file_path: (row.file_path as string | null) ?? null,
    file_name: (row.file_name as string | null) ?? null,
    file_size: row.file_size === null || row.file_size === undefined ? null : Number(row.file_size),
    notes: (row.notes as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    created_by_name: row.created_by ? (names.get(row.created_by as string) ?? null) : null,
  };
}

function rows(data: unknown): Record<string, unknown>[] {
  return (data ?? []) as Record<string, unknown>[];
}

/* ------------------------------------------------------------------ clientes */

export async function listClients(): Promise<LabClientListItem[]> {
  const { db } = await requireLab();
  const [clientsRes, briefingsRes, proposalsRes] = await Promise.all([
    db.from("lab_clients").select(CLIENT_SELECT).order("updated_at", { ascending: false }),
    db.from("lab_briefings").select(BRIEFING_SUMMARY_SELECT).order("created_at", { ascending: false }),
    db.from("lab_proposals").select(PROPOSAL_SELECT).order("created_at", { ascending: false }),
  ]);
  if (clientsRes.error) throw new LabHttpError(clientsRes.error.message, 500, "DB_ERROR");
  if (briefingsRes.error) throw new LabHttpError(briefingsRes.error.message, 500, "DB_ERROR");
  if (proposalsRes.error) throw new LabHttpError(proposalsRes.error.message, 500, "DB_ERROR");
  const clientRows = rows(clientsRes.data);
  const briefingRows = rows(briefingsRes.data);
  const proposalRows = rows(proposalsRes.data);
  const [names, logos] = await Promise.all([
    userNames(db, [...clientRows, ...briefingRows, ...proposalRows].map((row) => row.created_by as string | null)),
    signedUrls(db, clientRows.map((row) => (row.logo_path as string | null) ?? null)),
  ]);
  const briefings = briefingRows.map((row) => toBriefingSummary(row, names));
  const proposals = proposalRows.map((row) => toProposal(row, names));
  return clientRows.map((row) => ({
    ...toClient(row, names, logos),
    briefings: briefings.filter((b) => b.client_id === row.id),
    proposals: proposals.filter((p) => p.client_id === row.id),
  }));
}

async function assertLogoPath(path: string | null) {
  if (path && !path.startsWith("clientes/")) throw new LabHttpError("Logo inválido.", 400, "INVALID_INPUT");
}

export async function createLabClient(input: ClientInput): Promise<{ id: string }> {
  const { db, userId } = await requireLab();
  await assertLogoPath(input.logo_path);
  const { data, error } = await db
    .from("lab_clients")
    .insert({ ...input, created_by: userId, updated_by: userId })
    .select("id")
    .single();
  if (error) throw new LabHttpError(error.message, 500, "DB_ERROR");
  return { id: data.id as string };
}

export async function updateLabClient(id: string, input: ClientInput): Promise<void> {
  const { db, userId } = await requireLab();
  await assertLogoPath(input.logo_path);
  const { data, error } = await db
    .from("lab_clients")
    .update({ ...input, updated_by: userId })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) throw new LabHttpError(error.message, 500, "DB_ERROR");
  if (!data) throw new LabHttpError("Cliente não encontrado.", 404, "NOT_FOUND");
}

/** Exclui o cliente com os briefings e as propostas (e os arquivos deles). */
export async function deleteLabClient(id: string): Promise<void> {
  const { db } = await requireLab();
  const [{ data: client }, { data: briefings }, { data: proposals }] = await Promise.all([
    db.from("lab_clients").select("logo_path").eq("id", id).maybeSingle(),
    db.from("lab_briefings").select("id, answers").eq("client_id", id),
    db.from("lab_proposals").select("file_path").eq("client_id", id),
  ]);
  if (!client) throw new LabHttpError("Cliente não encontrado.", 404, "NOT_FOUND");
  const { error } = await db.from("lab_clients").delete().eq("id", id);
  if (error) throw new LabHttpError(error.message, 500, "DB_ERROR");
  const files = [
    client.logo_path as string | null,
    ...rows(proposals).map((row) => row.file_path as string | null),
    ...rows(briefings).flatMap((row) => attachmentPaths((row.answers ?? {}) as BriefingAnswers)),
  ].filter((path): path is string => Boolean(path));
  if (files.length) await db.storage.from(LAB_BUCKET).remove(files);
}

function attachmentPaths(answers: BriefingAnswers): string[] {
  return Object.values(answers).flatMap((value) =>
    value && typeof value === "object" && "files" in value ? (value as FilesAnswer).files.map((file) => file.path) : []
  );
}

/* ------------------------------------------------------------------ briefings */

export async function listBriefings(): Promise<LabBriefingSummary[]> {
  const { db } = await requireLab();
  const { data, error } = await db.from("lab_briefings").select(BRIEFING_SUMMARY_SELECT).order("created_at", { ascending: false });
  if (error) throw new LabHttpError(error.message, 500, "DB_ERROR");
  const names = await userNames(db, rows(data).map((row) => row.created_by as string | null));
  return rows(data).map((row) => toBriefingSummary(row, names));
}

export async function getBriefing(id: string): Promise<LabBriefingDetail> {
  const { db } = await requireLab();
  const { data, error } = await db
    .from("lab_briefings")
    .select(`${BRIEFING_SUMMARY_SELECT}, intro, sections, answers`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new LabHttpError(error.message, 500, "DB_ERROR");
  if (!data) throw new LabHttpError("Briefing não encontrado.", 404, "NOT_FOUND");
  const row = data as Record<string, unknown>;
  const { data: clientRow } = await db.from("lab_clients").select(CLIENT_SELECT).eq("id", row.client_id as string).single();
  const [names, logos] = await Promise.all([
    userNames(db, [row.created_by as string | null, (clientRow?.created_by as string | null) ?? null]),
    signedUrls(db, [(clientRow?.logo_path as string | null) ?? null]),
  ]);
  return {
    ...toBriefingSummary(row, names),
    intro: (row.intro as string) ?? "",
    sections: (row.sections as BriefingSection[]) ?? [],
    answers: (row.answers as BriefingAnswers) ?? {},
    client: toClient(clientRow as Record<string, unknown>, names, logos),
  };
}

export async function createBriefing(input: {
  client_id: string;
  template: string;
  title: string;
  intro: string;
}): Promise<{ id: string }> {
  const { db, userId } = await requireLab();
  if (!isBriefingTemplate(input.template)) throw new LabHttpError("Modelo de briefing desconhecido.", 400, "INVALID_INPUT");
  const { data: client } = await db.from("lab_clients").select("id, name, stage").eq("id", input.client_id).maybeSingle();
  if (!client) throw new LabHttpError("Cliente não encontrado.", 404, "NOT_FOUND");
  const sections = briefingTemplateSections(input.template, client.name as string);
  const progress = briefingProgress(sections, {});
  const { data, error } = await db
    .from("lab_briefings")
    .insert({
      client_id: input.client_id,
      token: newToken(),
      title: input.title,
      intro: input.intro,
      template: input.template,
      sections,
      answers: {},
      question_count: progress.total,
      answered_count: 0,
      created_by: userId,
      updated_by: userId,
    })
    .select("id")
    .single();
  if (error) throw new LabHttpError(error.message, 500, "DB_ERROR");
  // Cliente no primeiro contato passa para "Em briefing".
  if (client.stage === "prospeccao") {
    await db.from("lab_clients").update({ stage: "briefing", updated_by: userId }).eq("id", input.client_id);
  }
  return { id: data.id as string };
}

export async function updateBriefing(
  id: string,
  patch: { title?: string; intro?: string; status?: BriefingStatus }
): Promise<void> {
  const { db, userId } = await requireLab();
  const { data, error } = await db
    .from("lab_briefings")
    .update({ ...patch, updated_by: userId })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) throw new LabHttpError(error.message, 500, "DB_ERROR");
  if (!data) throw new LabHttpError("Briefing não encontrado.", 404, "NOT_FOUND");
}

export async function deleteBriefing(id: string): Promise<void> {
  const { db } = await requireLab();
  const { data } = await db.from("lab_briefings").select("answers").eq("id", id).maybeSingle();
  if (!data) throw new LabHttpError("Briefing não encontrado.", 404, "NOT_FOUND");
  const { error } = await db.from("lab_briefings").delete().eq("id", id);
  if (error) throw new LabHttpError(error.message, 500, "DB_ERROR");
  const files = attachmentPaths((data.answers ?? {}) as BriefingAnswers);
  if (files.length) await db.storage.from(LAB_BUCKET).remove(files);
}

export function briefingTemplateOptions() {
  return Object.entries(BRIEFING_TEMPLATE_INFO).map(([id, info]) => ({
    id,
    label: info.label,
    description: info.description,
    defaultTitle: info.defaultTitle,
  }));
}

export function defaultBriefingIntro(template: string, contactName: string | null): string {
  if (!isBriefingTemplate(template)) return "";
  return BRIEFING_TEMPLATE_INFO[template].defaultIntro(contactName ? contactName.trim().split(/\s+/)[0] : null);
}

/* ------------------------------------------------------------------ propostas */

export async function listProposals(): Promise<LabProposal[]> {
  const { db } = await requireLab();
  const { data, error } = await db.from("lab_proposals").select(PROPOSAL_SELECT).order("created_at", { ascending: false });
  if (error) throw new LabHttpError(error.message, 500, "DB_ERROR");
  const names = await userNames(db, rows(data).map((row) => row.created_by as string | null));
  return rows(data).map((row) => toProposal(row, names));
}

function assertProposalFile(path: string | null) {
  if (path && !path.startsWith("propostas/")) throw new LabHttpError("Arquivo inválido.", 400, "INVALID_INPUT");
}

export async function createProposal(input: ProposalInput): Promise<{ id: string }> {
  const { db, userId } = await requireLab();
  assertProposalFile(input.file_path);
  const { data, error } = await db
    .from("lab_proposals")
    .insert({ ...input, created_by: userId, updated_by: userId })
    .select("id")
    .single();
  if (error) throw new LabHttpError(error.message, 500, "DB_ERROR");
  return { id: data.id as string };
}

export async function updateProposal(id: string, input: ProposalInput): Promise<void> {
  const { db, userId } = await requireLab();
  assertProposalFile(input.file_path);
  const { data: before } = await db.from("lab_proposals").select("file_path").eq("id", id).maybeSingle();
  if (!before) throw new LabHttpError("Proposta não encontrada.", 404, "NOT_FOUND");
  const { error } = await db.from("lab_proposals").update({ ...input, updated_by: userId }).eq("id", id);
  if (error) throw new LabHttpError(error.message, 500, "DB_ERROR");
  if (before.file_path && before.file_path !== input.file_path) {
    await db.storage.from(LAB_BUCKET).remove([before.file_path as string]);
  }
}

export async function deleteProposal(id: string): Promise<void> {
  const { db } = await requireLab();
  const { data } = await db.from("lab_proposals").select("file_path").eq("id", id).maybeSingle();
  if (!data) throw new LabHttpError("Proposta não encontrada.", 404, "NOT_FOUND");
  const { error } = await db.from("lab_proposals").delete().eq("id", id);
  if (error) throw new LabHttpError(error.message, 500, "DB_ERROR");
  if (data.file_path) await db.storage.from(LAB_BUCKET).remove([data.file_path as string]);
}

/* ------------------------------------------------------------------ arquivos da equipe */

const TEAM_UPLOAD_KINDS = {
  logo: { prefix: "clientes", types: ["image/png", "image/jpeg", "image/webp", "image/svg+xml"], max: 5 * 1024 * 1024 },
  proposta: { prefix: "propostas", types: ["application/pdf"], max: MAX_FILE_BYTES },
} as const;

export type TeamUploadKind = keyof typeof TEAM_UPLOAD_KINDS;

export async function teamUploadUrl(kind: TeamUploadKind, name: string, type: string, size: number) {
  const { db } = await requireLab();
  const rule = TEAM_UPLOAD_KINDS[kind];
  if (!(rule.types as readonly string[]).includes(type)) {
    throw new LabHttpError(kind === "logo" ? "Envie o logo em PNG, JPG, WebP ou SVG." : "Envie a proposta em PDF.", 400, "INVALID_INPUT");
  }
  if (size > rule.max) throw new LabHttpError(`O arquivo passa de ${Math.round(rule.max / 1024 / 1024)} MB.`, 400, "INVALID_INPUT");
  const path = `${rule.prefix}/${randomUUID().slice(0, 8)}-${safeFileName(name)}`;
  const { data, error } = await db.storage.from(LAB_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new LabHttpError("Não foi possível preparar o envio.", 500, "STORAGE_ERROR");
  return { path, token: data.token };
}

/** Link temporário para abrir um arquivo do Lab (logo, proposta ou anexo de briefing). */
export async function teamFileUrl(path: string, download: string | null): Promise<string> {
  const { db } = await requireLab();
  if (!/^(clientes|propostas|briefings)\//.test(path)) throw new LabHttpError("Arquivo inválido.", 400, "INVALID_INPUT");
  const { data, error } = await db.storage
    .from(LAB_BUCKET)
    .createSignedUrl(path, 600, download ? { download } : undefined);
  if (error || !data) throw new LabHttpError("Arquivo não encontrado.", 404, "NOT_FOUND");
  return data.signedUrl;
}

/* ------------------------------------------------------------------ link público */

const PUBLIC_SELECT =
  "id, client_id, title, intro, status, sections, answers, last_saved_at, submitted_at, first_opened_at, lab_clients(name, contact_name, logo_path)";

async function briefingByToken(db: SupabaseClient, token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw new LabHttpError("Link inválido.", 404, "NOT_FOUND");
  const { data, error } = await db.from("lab_briefings").select(PUBLIC_SELECT).eq("token", token).maybeSingle();
  if (error) throw new LabHttpError(error.message, 500, "DB_ERROR");
  if (!data) throw new LabHttpError("Este link não existe mais. Fale com quem enviou.", 404, "NOT_FOUND");
  return data as Record<string, unknown>;
}

/** Quem tem a chave do Lab, com foto: aparece no briefing como "quem vai ler". */
async function labTeam(db: SupabaseClient): Promise<PublicBriefing["team"]> {
  const { data } = await db
    .from("users")
    .select("name, avatar_url, photo_onedrive_url")
    .contains("permissions", [LEXNEXTLAB_KEY])
    .eq("is_active", true)
    .order("name");
  return rows(data).map((row) => ({
    name: shortName((row.name as string) ?? ""),
    photo_url: ((row.avatar_url as string | null) || (row.photo_onedrive_url as string | null)) ?? null,
  }));
}

export async function getPublicBriefing(token: string, preview: boolean): Promise<PublicBriefing> {
  const db = adminClient();
  const row = await briefingByToken(db, token);
  const client = row.lab_clients as { name?: string; contact_name?: string | null; logo_path?: string | null } | null;
  const [team, logos] = await Promise.all([labTeam(db), signedUrls(db, [client?.logo_path ?? null])]);
  if (!preview) {
    const now = new Date().toISOString();
    await db
      .from("lab_briefings")
      .update({ last_opened_at: now, ...(row.first_opened_at ? {} : { first_opened_at: now }) })
      .eq("id", row.id as string);
  }
  return {
    title: row.title as string,
    intro: (row.intro as string) ?? "",
    status: row.status as BriefingStatus,
    client_name: client?.name ?? "",
    contact_name: client?.contact_name ?? null,
    client_logo_url: client?.logo_path ? (logos.get(client.logo_path) ?? null) : null,
    sections: (row.sections as BriefingSection[]) ?? [],
    answers: (row.answers as BriefingAnswers) ?? {},
    last_saved_at: (row.last_saved_at as string | null) ?? null,
    submitted_at: (row.submitted_at as string | null) ?? null,
    team,
  };
}

/**
 * Grava as respostas que mudaram (por pergunta) sobre as que já estão no banco.
 * Anexo só vale se o arquivo estiver na pasta deste briefing.
 */
export async function savePublicAnswers(
  token: string,
  patch: unknown,
  submit: boolean
): Promise<{ last_saved_at: string; submitted_at: string | null; status: BriefingStatus }> {
  const db = adminClient();
  const row = await briefingByToken(db, token);
  if (row.status === "encerrado") {
    throw new LabHttpError("Este briefing foi encerrado e não recebe mais respostas.", 409, "CLOSED");
  }
  const sections = (row.sections as BriefingSection[]) ?? [];
  const incoming = sanitizeAnswers(sections, patch);
  const prefix = `briefings/${row.id as string}/`;
  for (const value of Object.values(incoming)) {
    if (value && typeof value === "object" && "files" in value) {
      (value as FilesAnswer).files = (value as FilesAnswer).files.filter((file) => file.path.startsWith(prefix));
    }
  }
  const answers = { ...((row.answers as BriefingAnswers) ?? {}), ...incoming };
  const progress = briefingProgress(sections, answers);
  const now = new Date().toISOString();
  const status: BriefingStatus = submit ? "respondido" : (row.status as BriefingStatus);
  const submittedAt = submit ? now : ((row.submitted_at as string | null) ?? null);
  const { error } = await db
    .from("lab_briefings")
    .update({
      answers,
      answered_count: progress.answered,
      question_count: progress.total,
      last_saved_at: now,
      status,
      submitted_at: submittedAt,
    })
    .eq("id", row.id as string);
  if (error) throw new LabHttpError("Não foi possível salvar. Tente de novo.", 500, "DB_ERROR");
  return { last_saved_at: now, submitted_at: submittedAt, status };
}

export async function publicUploadUrl(token: string, name: string, size: number) {
  const db = adminClient();
  const row = await briefingByToken(db, token);
  if (row.status === "encerrado") throw new LabHttpError("Este briefing foi encerrado.", 409, "CLOSED");
  if (size > MAX_FILE_BYTES) throw new LabHttpError("O arquivo passa de 30 MB.", 400, "INVALID_INPUT");
  const current = attachmentPaths((row.answers as BriefingAnswers) ?? {});
  if (current.length >= MAX_FILES * 2) throw new LabHttpError("Limite de anexos atingido.", 400, "INVALID_INPUT");
  const path = `briefings/${row.id as string}/${randomUUID().slice(0, 8)}-${safeFileName(name)}`;
  const { data, error } = await db.storage.from(LAB_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new LabHttpError("Não foi possível preparar o envio.", 500, "STORAGE_ERROR");
  return { path, token: data.token };
}

export async function publicFileUrl(token: string, path: string): Promise<string> {
  const db = adminClient();
  const row = await briefingByToken(db, token);
  if (!path.startsWith(`briefings/${row.id as string}/`)) throw new LabHttpError("Arquivo inválido.", 400, "INVALID_INPUT");
  const { data, error } = await db.storage.from(LAB_BUCKET).createSignedUrl(path, 600);
  if (error || !data) throw new LabHttpError("Arquivo não encontrado.", 404, "NOT_FOUND");
  return data.signedUrl;
}
