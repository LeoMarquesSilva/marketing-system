import "server-only";

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { COMMS_HR_ONLY, COMMS_PUBLISH_KEY } from "@/lib/access-control";
import { resolveFeriasAccess, type FeriasAccessMode } from "@/lib/ferias/access";
import { notifyEmployees } from "@/lib/notifications/server";
import { RhHttpError } from "@/lib/rh/qualifications/server";
import type { PdiPerson } from "@/lib/rh/pdi/types";
import { personOf, resolveTeamContext, type TeamContext } from "@/lib/rh/team-context";
import {
  audienceError,
  audienceLabel,
  canRemind,
  contentChanged,
  ctaError,
  excerpt,
  hasRead,
  isExpired,
  isPartner,
  isPendingAck,
  leaderAudienceError,
  normalizeCtaUrl,
  readRate,
  resolveAudience,
  scheduleError,
  sortFeed,
  stateOf,
  type AudienceCandidate,
} from "./rules";
import {
  announcementSchema,
  commentSchema,
  COMMS_BUCKET,
  COMMS_IMAGE_MAX_BYTES,
  COMMS_IMAGE_TYPES,
  tagSchema,
  type AnnouncementDraft,
  type AnnouncementView,
  type Audience,
  type CommsComment,
  type CommsKind,
  type CommsStatus,
  type CommsTag,
  type FeedItem,
  type FeedResponse,
  type ManageOverview,
  type ManageRow,
  type MuralResponse,
  type ReadReport,
  type ReadReportPerson,
  type TagColor,
} from "./types";

const TAG = "comunicados";
const IMAGE_URL_SECONDS = 60 * 60;
/** O mural mostra o que saiu nos últimos dias (mais a leitura obrigatória pendente). */
const MURAL_DAYS = 45;
const MURAL_SIZE = 4;

/* ================================================================ contexto */

interface CommsContext extends TeamContext {
  /** RH, admin, Marketing ou chave: qualquer público e gerencia todos os comunicados. */
  canPublishAll: boolean;
  /** Publica alguma coisa (para todos ou para a própria equipe). */
  canPublish: boolean;
}

async function commsContext(): Promise<CommsContext> {
  const ctx = await resolveTeamContext(TAG, ({ isAdmin, isHr }) => {
    if (COMMS_HR_ONLY && !isAdmin && !isHr) {
      throw new RhHttpError("Os comunicados estão em teste: por enquanto só o RH e os administradores abrem.", 403, "FORBIDDEN");
    }
  });
  let canPublishAll = ctx.isAdmin || ctx.isHr;
  if (!canPublishAll && !COMMS_HR_ONLY) {
    const { data } = await ctx.db.from("users").select("department, permissions").eq("id", ctx.userId).maybeSingle();
    const permissions = (data?.permissions as string[] | null) ?? [];
    canPublishAll = data?.department === "Marketing" || permissions.includes(COMMS_PUBLISH_KEY);
  }
  return { ...ctx, canPublishAll, canPublish: canPublishAll || ctx.team.size > 0 };
}

function forbid(message = "Você não tem acesso a este comunicado."): never {
  throw new RhHttpError(message, 403, "FORBIDDEN");
}

function failQuery(where: string, error: unknown): never {
  console.error(`[${TAG}] ${where}:`, error);
  throw new RhHttpError("Não foi possível concluir. Tente de novo.", 500, "QUERY_FAILED");
}

/* ================================================================ linhas */

interface AnnouncementRow {
  id: string;
  subject: string;
  body: string;
  tag_id: string | null;
  kind: CommsKind;
  image_path: string | null;
  image_width: number | null;
  image_height: number | null;
  audience: Audience;
  audience_label: string | null;
  status: CommsStatus;
  publish_at: string | null;
  expires_at: string | null;
  comments_enabled: boolean;
  email_enabled: boolean;
  author_user_id: string | null;
  author_employee_id: string | null;
  published_at: string | null;
  notified_at: string | null;
  last_reminder_at: string | null;
  source: "orqestrai" | "feedz";
  feedz_read_count: number | null;
  feedz_unread_count: number | null;
  cta_label: string | null;
  cta_url: string | null;
  content_updated_at: string | null;
  reconfirm_requested_at: string | null;
  created_at: string;
  updated_at: string;
}

interface RecipientRow {
  announcement_id: string;
  employee_id: string;
  seen_at: string | null;
  acknowledged_at: string | null;
  reminded_at: string | null;
  clicked_at: string | null;
}

const ANNOUNCEMENT_COLUMNS =
  "id, subject, body, tag_id, kind, image_path, image_width, image_height, audience, audience_label, status, publish_at, expires_at, comments_enabled, email_enabled, author_user_id, author_employee_id, published_at, notified_at, last_reminder_at, source, feedz_read_count, feedz_unread_count, cta_label, cta_url, content_updated_at, reconfirm_requested_at, created_at, updated_at";
const RECIPIENT_COLUMNS = "announcement_id, employee_id, seen_at, acknowledged_at, reminded_at, clicked_at";

async function loadTags(db: SupabaseClient): Promise<CommsTag[]> {
  const { data, error } = await db.from("comms_tags").select("id, name, color, sort_order, is_active").order("sort_order").order("name");
  if (error) failQuery("etiquetas", error);
  return (data ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    color: row.color as TagColor,
    sort_order: row.sort_order as number,
    is_active: Boolean(row.is_active),
  }));
}

async function signImages(db: SupabaseClient, paths: Array<string | null>): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  const result = new Map<string, string>();
  if (!unique.length) return result;
  const { data, error } = await db.storage.from(COMMS_BUCKET).createSignedUrls(unique, IMAGE_URL_SECONDS);
  if (error) {
    console.error(`[${TAG}] links das artes:`, error.message);
    return result;
  }
  for (const item of data ?? []) if (item.path && item.signedUrl) result.set(item.path, item.signedUrl);
  return result;
}

interface Stats {
  recipients: number;
  read: number;
  clicks: number;
  likes: number;
  comments: number;
}
const NO_STATS: Stats = { recipients: 0, read: 0, clicks: 0, likes: 0, comments: 0 };

/** Ids em lotes: o "in" com centenas de ids estoura o tamanho do endereço. */
function chunks<T>(list: T[], size = 150): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < list.length; index += size) out.push(list.slice(index, index + size));
  return out;
}

/**
 * Totais por comunicado pela visão comms_announcement_stats (uma linha por comunicado), em vez de
 * trazer cada destinatário: o PostgREST corta em 1.000 linhas e o histórico já passa de 4 mil.
 */
async function loadStats(db: SupabaseClient, ids: string[]): Promise<Map<string, Stats>> {
  const result = new Map<string, Stats>();
  for (const part of chunks(ids)) {
    const { data, error } = await db.from("comms_announcement_stats").select("announcement_id, recipients, read, clicks, likes, comments").in("announcement_id", part);
    if (error) failQuery("totais", error);
    for (const row of data ?? []) {
      result.set(row.announcement_id as string, {
        recipients: Number(row.recipients ?? 0),
        read: Number(row.read ?? 0),
        clicks: Number(row.clicks ?? 0),
        likes: Number(row.likes ?? 0),
        comments: Number(row.comments ?? 0),
      });
    }
  }
  return result;
}

/** Quais destes comunicados a pessoa curtiu. */
async function myLikes(db: SupabaseClient, employeeId: string | null, ids: string[]): Promise<Set<string>> {
  const liked = new Set<string>();
  if (!employeeId) return liked;
  for (const part of chunks(ids)) {
    const { data, error } = await db.from("comms_likes").select("announcement_id").eq("employee_id", employeeId).in("announcement_id", part);
    if (error) failQuery("curtidas", error);
    for (const row of data ?? []) liked.add(row.announcement_id as string);
  }
  return liked;
}

/* ================================================================ público */

/** Quem pode receber: ativo, com acesso ao sistema e fora dos robôs. */
async function loadCandidates(db: SupabaseClient): Promise<AudienceCandidate[]> {
  const { data: employees, error } = await db
    .from("hr_employees")
    .select("id, user_id, department, position, manager_employee_id, is_active, is_automation")
    .eq("is_active", true);
  if (error) failQuery("destinatários", error);
  const active = (employees ?? []).filter((row) => !row.is_automation && row.user_id);
  const userIds = [...new Set(active.map((row) => row.user_id as string))];
  const { data: users, error: usersError } = userIds.length
    ? await db.from("users").select("id, is_active, ferias_access_mode, ferias_area_scope").in("id", userIds)
    : { data: [], error: null };
  if (usersError) failQuery("contas", usersError);
  const userById = new Map((users ?? []).map((row) => [row.id as string, row]));
  const managers = new Set(active.map((row) => row.manager_employee_id as string | null).filter(Boolean) as string[]);
  return active
    .filter((row) => userById.get(row.user_id as string)?.is_active !== false)
    .map((row) => {
      const user = userById.get(row.user_id as string);
      const area = resolveFeriasAccess({
        role: null,
        permissions: [],
        accessMode: (user?.ferias_access_mode as FeriasAccessMode | null) ?? null,
        areaScope: (user?.ferias_area_scope as string[] | null) ?? null,
        position: row.position as string | null,
        department: row.department as string | null,
      });
      return {
        id: row.id as string,
        department: (row.department as string | null) ?? null,
        position: (row.position as string | null) ?? null,
        is_leader: managers.has(row.id as string) || area.level === "viewer",
      };
    });
}

/**
 * Grava (de novo) quem recebe. Quem publicou só entra quando se escolheu pelo nome em
 * "Pessoas escolhidas" (ex.: para ver como o comunicado chega).
 */
async function freezeRecipients(ctx: CommsContext, row: AnnouncementRow): Promise<string[]> {
  const candidates = await loadCandidates(ctx.db);
  const explicit = row.audience.type === "pessoas";
  const ids = resolveAudience(row.audience, candidates, ctx.team).filter((id) => explicit || id !== row.author_employee_id);
  if (!ids.length) throw new RhHttpError("Ninguém recebe com esse público. Escolha outro.", 400, "EMPTY_AUDIENCE");
  const { error: deleteError } = await ctx.db.from("comms_recipients").delete().eq("announcement_id", row.id);
  if (deleteError) failQuery("limpar destinatários", deleteError);
  const { error } = await ctx.db.from("comms_recipients").insert(ids.map((employee_id) => ({ announcement_id: row.id, employee_id })));
  if (error) failQuery("destinatários", error);
  return ids;
}

/** Aviso no sino (e e-mail, se o comunicado pedir) para quem recebe. */
async function announce(db: SupabaseClient, row: AnnouncementRow, recipientIds: string[], tagName: string | null): Promise<void> {
  const mandatory = row.kind === "obrigatorio";
  await notifyEmployees(db, recipientIds, {
    kind: mandatory ? "comunicado_obrigatorio" : "comunicado",
    title: row.subject,
    body: mandatory ? "Leitura obrigatória: abra e confirme que leu." : (tagName ?? "Novo comunicado"),
    link: `/comunicados?c=${row.id}`,
    actorEmployeeId: row.author_employee_id,
    email: row.email_enabled
      ? {
          intro: mandatory
            ? "Saiu um comunicado de leitura obrigatória para você. Abra no ORQESTRAI e confirme que leu."
            : "Saiu um comunicado novo para você no ORQESTRAI.",
          button: "Ler o comunicado",
        }
      : null,
  });
  await db.from("comms_announcements").update({ notified_at: new Date().toISOString() }).eq("id", row.id);
}

async function tagNameOf(db: SupabaseClient, tagId: string | null): Promise<string | null> {
  if (!tagId) return null;
  const { data } = await db.from("comms_tags").select("name").eq("id", tagId).maybeSingle();
  return (data?.name as string | undefined) ?? null;
}

/**
 * Agendados que já passaram da hora entram no ar na primeira leitura de alguém (sem cron).
 * O update condicional garante um aviso só, mesmo com duas leituras ao mesmo tempo.
 */
async function activateDue(db: SupabaseClient): Promise<void> {
  const nowIso = new Date().toISOString();
  const { data, error } = await db.from("comms_announcements").select(ANNOUNCEMENT_COLUMNS).eq("status", "agendado").lte("publish_at", nowIso).limit(10);
  if (error) {
    console.error(`[${TAG}] agendados:`, error);
    return;
  }
  for (const row of (data ?? []) as AnnouncementRow[]) {
    const { data: claimed } = await db
      .from("comms_announcements")
      .update({ status: "publicado", published_at: row.publish_at, updated_at: nowIso })
      .eq("id", row.id)
      .eq("status", "agendado")
      .select("id");
    if (!claimed?.length) continue;
    const { data: recipients } = await db.from("comms_recipients").select("employee_id").eq("announcement_id", row.id);
    await announce(db, row, (recipients ?? []).map((item) => item.employee_id as string), await tagNameOf(db, row.tag_id));
  }
}

/* ================================================================ leitura */

function toFeedItem(
  ctx: CommsContext,
  row: AnnouncementRow,
  recipient: RecipientRow | null,
  tags: Map<string, CommsTag>,
  images: Map<string, string>,
  stats: Map<string, Stats>,
  liked: Set<string>,
): FeedItem {
  const totals = stats.get(row.id) ?? NO_STATS;
  const imported = row.source === "feedz";
  return {
    id: row.id,
    subject: row.subject,
    body: row.body,
    excerpt: excerpt(row.body),
    kind: row.kind,
    tag: row.tag_id ? (tags.get(row.tag_id) ?? null) : null,
    image_url: row.image_path ? (images.get(row.image_path) ?? null) : null,
    image_width: row.image_width,
    image_height: row.image_height,
    author: personOf(ctx, row.author_employee_id),
    published_at: row.published_at ?? row.publish_at ?? row.created_at,
    expires_at: row.expires_at,
    expired: isExpired(row.expires_at),
    // O histórico do Feedz não conta como "não lido" aqui.
    seen: imported || !recipient || Boolean(recipient.seen_at || recipient.acknowledged_at),
    acknowledged_at: recipient?.acknowledged_at ?? null,
    likes: totals.likes,
    liked: liked.has(row.id),
    comments: totals.comments,
    comments_enabled: row.comments_enabled,
    cta_label: row.cta_url ? row.cta_label : null,
    cta_url: row.cta_label ? row.cta_url : null,
    is_recipient: Boolean(recipient),
    content_updated_at: row.content_updated_at,
    reconfirm_requested_at: row.reconfirm_requested_at,
  };
}

/** O que chegou para a pessoa (mais o que ela mesma publicou), já no ar. */
async function loadMyItems(ctx: CommsContext): Promise<FeedItem[]> {
  if (!ctx.employeeId) return [];
  const { data: recipientRows, error } = await ctx.db
    .from("comms_recipients")
    .select(RECIPIENT_COLUMNS)
    .eq("employee_id", ctx.employeeId);
  if (error) failQuery("meus comunicados", error);
  const byId = new Map(((recipientRows ?? []) as RecipientRow[]).map((row) => [row.announcement_id, row]));
  const [received, authored] = await Promise.all([
    Promise.all(chunks([...byId.keys()]).map((part) => ctx.db.from("comms_announcements").select(ANNOUNCEMENT_COLUMNS).eq("status", "publicado").in("id", part))),
    ctx.db.from("comms_announcements").select(ANNOUNCEMENT_COLUMNS).eq("status", "publicado").eq("author_employee_id", ctx.employeeId),
  ]);
  const receivedError = received.find((result) => result.error)?.error;
  if (receivedError) failQuery("comunicados recebidos", receivedError);
  if (authored.error) failQuery("comunicados publicados", authored.error);
  const rows = new Map<string, AnnouncementRow>();
  for (const row of [...received.flatMap((result) => (result.data ?? []) as AnnouncementRow[]), ...((authored.data ?? []) as AnnouncementRow[])]) rows.set(row.id, row);
  const list = [...rows.values()];
  const ids = list.map((row) => row.id);
  const [tags, images, stats, liked] = await Promise.all([
    loadTags(ctx.db),
    signImages(ctx.db, list.map((row) => row.image_path)),
    loadStats(ctx.db, ids),
    myLikes(ctx.db, ctx.employeeId, ids),
  ]);
  const tagMap = new Map(tags.map((tag) => [tag.id, tag]));
  return sortFeed(list.map((row) => toFeedItem(ctx, row, byId.get(row.id) ?? null, tagMap, images, stats, liked)));
}

export async function getFeed(): Promise<FeedResponse> {
  const ctx = await commsContext();
  await activateDue(ctx.db);
  const [items, tags] = await Promise.all([loadMyItems(ctx), loadTags(ctx.db)]);
  return { items, tags: tags.filter((tag) => tag.is_active), can_publish: ctx.canPublish, has_employee: Boolean(ctx.employeeId) };
}

export async function getMural(): Promise<MuralResponse> {
  const ctx = await commsContext();
  await activateDue(ctx.db);
  const items = await loadMyItems(ctx);
  const since = Date.now() - MURAL_DAYS * 86_400_000;
  const live = items.filter((item) => !item.expired && (new Date(item.published_at).getTime() >= since || isPendingAck(item)));
  return { items: live.slice(0, MURAL_SIZE), unread: live.filter((item) => !item.seen).length };
}

/** Leitura obrigatória no ar sem ciência: abre na janela da entrada. */
export async function getPending(): Promise<{ items: FeedItem[] }> {
  const ctx = await commsContext();
  await activateDue(ctx.db);
  if (!ctx.employeeId) return { items: [] };
  const items = await loadMyItems(ctx);
  return { items: items.filter((item) => isPendingAck(item)) };
}

async function loadRow(db: SupabaseClient, id: string): Promise<AnnouncementRow> {
  const { data, error } = await db.from("comms_announcements").select(ANNOUNCEMENT_COLUMNS).eq("id", id).maybeSingle();
  if (error) failQuery("comunicado", error);
  if (!data) throw new RhHttpError("Comunicado não encontrado.", 404, "NOT_FOUND");
  return data as AnnouncementRow;
}

async function loadRecipient(ctx: CommsContext, id: string): Promise<RecipientRow | null> {
  if (!ctx.employeeId) return null;
  const { data, error } = await ctx.db
    .from("comms_recipients")
    .select(RECIPIENT_COLUMNS)
    .eq("announcement_id", id)
    .eq("employee_id", ctx.employeeId)
    .maybeSingle();
  if (error) failQuery("destinatário", error);
  return (data as RecipientRow | null) ?? null;
}

function canEditRow(ctx: CommsContext, row: AnnouncementRow): boolean {
  return ctx.canPublishAll || (row.author_user_id === ctx.userId && ctx.canPublish);
}

/** Quem pode abrir: destinatário (no ar), autor ou quem gerencia. */
async function viewAccess(ctx: CommsContext, id: string): Promise<{ row: AnnouncementRow; recipient: RecipientRow | null }> {
  const row = await loadRow(ctx.db, id);
  const recipient = await loadRecipient(ctx, id);
  const manages = canEditRow(ctx, row);
  if (manages) return { row, recipient };
  if (!recipient || row.status !== "publicado") forbid();
  return { row, recipient };
}

async function loadComments(ctx: CommsContext, row: AnnouncementRow): Promise<CommsComment[]> {
  const { data, error } = await ctx.db
    .from("comms_comments")
    .select("id, employee_id, body, created_at")
    .eq("announcement_id", row.id)
    .is("deleted_at", null)
    .order("created_at");
  if (error) failQuery("comentários", error);
  const manages = canEditRow(ctx, row);
  return (data ?? []).map((comment) => {
    const mine = Boolean(ctx.employeeId && comment.employee_id === ctx.employeeId);
    return {
      id: comment.id as string,
      author: personOf(ctx, comment.employee_id as string | null),
      body: comment.body as string,
      created_at: comment.created_at as string,
      mine,
      can_delete: mine || manages,
    };
  });
}

async function loadLikers(ctx: CommsContext, id: string, limit = 12): Promise<PdiPerson[]> {
  const { data, error } = await ctx.db.from("comms_likes").select("employee_id").eq("announcement_id", id).order("created_at", { ascending: false }).limit(limit);
  if (error) failQuery("curtidas", error);
  return (data ?? []).map((like) => personOf(ctx, like.employee_id as string)).filter((person): person is PdiPerson => Boolean(person));
}

export async function getAnnouncement(id: string): Promise<AnnouncementView> {
  const ctx = await commsContext();
  const { row, recipient } = await viewAccess(ctx, id);
  // Abrir já conta como visto (no informativo, é a leitura).
  if (recipient && !recipient.seen_at && row.status === "publicado") {
    const seenAt = new Date().toISOString();
    await ctx.db.from("comms_recipients").update({ seen_at: seenAt }).eq("announcement_id", id).eq("employee_id", recipient.employee_id);
    recipient.seen_at = seenAt;
  }
  const [tags, images, stats, liked, comment_list, likers] = await Promise.all([
    loadTags(ctx.db),
    signImages(ctx.db, [row.image_path]),
    loadStats(ctx.db, [id]),
    myLikes(ctx.db, ctx.employeeId, [id]),
    loadComments(ctx, row),
    loadLikers(ctx, id),
  ]);
  const item = toFeedItem(ctx, row, recipient, new Map(tags.map((tag) => [tag.id, tag])), images, stats, liked);
  return { ...item, comment_list, likers };
}

export async function acknowledge(id: string): Promise<{ acknowledged_at: string }> {
  const ctx = await commsContext();
  const { row, recipient } = await viewAccess(ctx, id);
  if (!recipient) throw new RhHttpError("Só quem recebeu o comunicado confirma a leitura.", 400, "NOT_RECIPIENT");
  if (row.status !== "publicado") throw new RhHttpError("O comunicado não está no ar.", 400, "NOT_LIVE");
  const at = recipient.acknowledged_at ?? new Date().toISOString();
  const { error } = await ctx.db
    .from("comms_recipients")
    .update({ acknowledged_at: at, seen_at: recipient.seen_at ?? at })
    .eq("announcement_id", id)
    .eq("employee_id", recipient.employee_id);
  if (error) failQuery("ciência", error);
  return { acknowledged_at: at };
}

/** Primeiro clique de cada destinatário no botão de ação (quem publicou não conta). */
export async function registerClick(id: string): Promise<{ ok: true }> {
  const ctx = await commsContext();
  const { row, recipient } = await viewAccess(ctx, id);
  if (recipient && row.cta_url && !recipient.clicked_at) {
    const at = new Date().toISOString();
    await ctx.db
      .from("comms_recipients")
      .update({ clicked_at: at, seen_at: recipient.seen_at ?? at })
      .eq("announcement_id", id)
      .eq("employee_id", recipient.employee_id)
      .is("clicked_at", null);
  }
  return { ok: true };
}

export async function toggleLike(id: string): Promise<{ liked: boolean; likes: number }> {
  const ctx = await commsContext();
  await viewAccess(ctx, id);
  if (!ctx.employeeId) throw new RhHttpError("Seu acesso não está ligado ao cadastro de colaboradores.", 400, "NO_EMPLOYEE");
  const { data: existing } = await ctx.db.from("comms_likes").select("employee_id").eq("announcement_id", id).eq("employee_id", ctx.employeeId).maybeSingle();
  const { error } = existing
    ? await ctx.db.from("comms_likes").delete().eq("announcement_id", id).eq("employee_id", ctx.employeeId)
    : await ctx.db.from("comms_likes").insert({ announcement_id: id, employee_id: ctx.employeeId });
  if (error) failQuery("curtir", error);
  const { count } = await ctx.db.from("comms_likes").select("employee_id", { count: "exact", head: true }).eq("announcement_id", id);
  return { liked: !existing, likes: count ?? 0 };
}

export async function addComment(id: string, input: unknown): Promise<CommsComment[]> {
  const ctx = await commsContext();
  const { row } = await viewAccess(ctx, id);
  if (!row.comments_enabled) throw new RhHttpError("Este comunicado não recebe comentários.", 400, "COMMENTS_OFF");
  if (!ctx.employeeId) throw new RhHttpError("Seu acesso não está ligado ao cadastro de colaboradores.", 400, "NO_EMPLOYEE");
  const parsed = commentSchema.safeParse(input);
  if (!parsed.success) throw new RhHttpError(parsed.error.issues[0]?.message ?? "Comentário inválido.", 400, "INVALID");
  const { error } = await ctx.db.from("comms_comments").insert({ announcement_id: id, employee_id: ctx.employeeId, body: parsed.data.body });
  if (error) failQuery("comentar", error);
  return loadComments(ctx, row);
}

export async function deleteComment(id: string, commentId: string): Promise<CommsComment[]> {
  const ctx = await commsContext();
  const { row } = await viewAccess(ctx, id);
  const { data: comment } = await ctx.db.from("comms_comments").select("id, employee_id").eq("id", commentId).eq("announcement_id", id).maybeSingle();
  if (!comment) throw new RhHttpError("Comentário não encontrado.", 404, "NOT_FOUND");
  const mine = Boolean(ctx.employeeId && comment.employee_id === ctx.employeeId);
  if (!mine && !canEditRow(ctx, row)) forbid("Só quem escreveu ou quem publica apaga o comentário.");
  const { error } = await ctx.db.from("comms_comments").update({ deleted_at: new Date().toISOString(), deleted_by: ctx.userId }).eq("id", commentId);
  if (error) failQuery("apagar comentário", error);
  return loadComments(ctx, row);
}

/* ================================================================ gestão */

function requirePublisher(ctx: CommsContext): void {
  if (!ctx.canPublish) forbid("Só o RH, o Marketing e os líderes (para a própria equipe) publicam comunicados.");
}

export async function getManageOverview(): Promise<ManageOverview> {
  const ctx = await commsContext();
  requirePublisher(ctx);
  await activateDue(ctx.db);
  let query = ctx.db.from("comms_announcements").select(ANNOUNCEMENT_COLUMNS).order("created_at", { ascending: false });
  if (!ctx.canPublishAll) query = query.eq("author_user_id", ctx.userId);
  const [{ data, error }, tags, candidates] = await Promise.all([query, loadTags(ctx.db), loadCandidates(ctx.db)]);
  if (error) failQuery("gestão", error);
  const rows = (data ?? []) as AnnouncementRow[];
  const ids = rows.map((row) => row.id);

  const [images, stats] = await Promise.all([signImages(ctx.db, rows.map((row) => row.image_path)), loadStats(ctx.db, ids)]);
  const tagMap = new Map(tags.map((tag) => [tag.id, tag]));
  const now = new Date();

  const manageRows: ManageRow[] = rows.map((row) => {
    const totals = stats.get(row.id) ?? NO_STATS;
    return {
      id: row.id,
      subject: row.subject,
      kind: row.kind,
      state: stateOf(row, now),
      tag: row.tag_id ? (tagMap.get(row.tag_id) ?? null) : null,
      image_url: row.image_path ? (images.get(row.image_path) ?? null) : null,
      audience: row.audience,
      audience_label: row.audience_label ?? audienceLabel(row.audience),
      author: personOf(ctx, row.author_employee_id),
      publish_at: row.publish_at,
      published_at: row.published_at,
      expires_at: row.expires_at,
      recipients: totals.recipients,
      read: totals.read,
      clicks: totals.clicks,
      cta_label: row.cta_url ? row.cta_label : null,
      likes: totals.likes,
      comments: totals.comments,
      comments_enabled: row.comments_enabled,
      email_enabled: row.email_enabled,
      source: row.source,
      feedz_read: row.feedz_read_count,
      feedz_unread: row.feedz_unread_count,
      can_edit: canEditRow(ctx, row),
      updated_at: row.updated_at,
    };
  });

  const counts = new Map<string, number>();
  for (const row of rows) if (row.tag_id) counts.set(row.tag_id, (counts.get(row.tag_id) ?? 0) + 1);

  // Leitura dos últimos 90 dias, só do que saiu daqui (o histórico do Feedz tem a conta dele).
  const since = now.getTime() - 90 * 86_400_000;
  const recent = manageRows.filter((row) => row.source === "orqestrai" && row.published_at && new Date(row.published_at).getTime() >= since);
  const totals = recent.reduce((acc, row) => ({ read: acc.read + row.read, total: acc.total + row.recipients }), { read: 0, total: 0 });

  const eligible = new Set(candidates.map((candidate) => candidate.id));
  const people = [...ctx.people.values()]
    .filter((person) => eligible.has(person.id) && (ctx.canPublishAll || ctx.team.has(person.id)))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "pt-BR"));
  const areas = [...new Set(candidates.map((candidate) => candidate.department).filter((area): area is string => Boolean(area)))].sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );

  const others = candidates.filter((candidate) => candidate.id !== ctx.employeeId);
  const areaCounts: Record<string, number> = {};
  for (const candidate of others) if (candidate.department) areaCounts[candidate.department] = (areaCounts[candidate.department] ?? 0) + 1;

  return {
    rows: manageRows,
    tags: tags.map((tag) => ({ ...tag, count: counts.get(tag.id) ?? 0 })),
    can_publish_all: ctx.canPublishAll,
    areas,
    people,
    team: [...ctx.team].filter((id) => eligible.has(id)),
    audience_counts: {
      todos: others.length,
      gestores: others.filter((candidate) => candidate.is_leader).length,
      socios: others.filter((candidate) => isPartner(candidate)).length,
      areas: areaCounts,
    },
    stats: {
      live: manageRows.filter((row) => row.state === "no_ar").length,
      scheduled: manageRows.filter((row) => row.state === "agendado").length,
      drafts: manageRows.filter((row) => row.state === "rascunho").length,
      read_rate_90d: readRate(totals.read, totals.total),
      pending_mandatory: manageRows
        .filter((row) => row.kind === "obrigatorio" && row.state === "no_ar")
        .reduce((sum, row) => sum + (row.recipients - row.read), 0),
    },
  };
}

async function editableRow(ctx: CommsContext, id: string): Promise<AnnouncementRow> {
  requirePublisher(ctx);
  const row = await loadRow(ctx.db, id);
  if (!canEditRow(ctx, row)) forbid("Só quem publicou ou o RH mexe neste comunicado.");
  return row;
}

export async function getDraft(id: string): Promise<AnnouncementDraft> {
  const ctx = await commsContext();
  const row = await editableRow(ctx, id);
  const images = await signImages(ctx.db, [row.image_path]);
  return {
    id: row.id,
    status: row.status,
    subject: row.subject,
    body: row.body,
    tag_id: row.tag_id,
    kind: row.kind,
    image_path: row.image_path,
    image_url: row.image_path ? (images.get(row.image_path) ?? null) : null,
    image_width: row.image_width,
    image_height: row.image_height,
    audience: row.audience,
    comments_enabled: row.comments_enabled,
    email_enabled: row.email_enabled,
    cta_label: row.cta_label,
    cta_url: row.cta_url,
    action: row.status === "agendado" ? "agendar" : row.status === "rascunho" ? "rascunho" : "agora",
    publish_at: row.publish_at,
    expires_at: row.expires_at,
  };
}

/** Cria ou atualiza. Publicado não muda público nem tipo (quem recebe já foi gravado). */
export async function saveAnnouncement(input: unknown, id?: string): Promise<{ id: string; status: CommsStatus; reconfirmed?: number }> {
  const ctx = await commsContext();
  requirePublisher(ctx);
  const parsed = announcementSchema.safeParse(input);
  if (!parsed.success) throw new RhHttpError(parsed.error.issues[0]?.message ?? "Confira os campos.", 400, "INVALID");
  const form = parsed.data;
  const existing = id ? await editableRow(ctx, id) : null;
  const live = existing && (existing.status === "publicado" || existing.status === "arquivado");

  if (!live) {
    const problem = audienceError(form.audience) ?? (ctx.canPublishAll ? null : leaderAudienceError(form.audience, ctx.team));
    if (problem) throw new RhHttpError(problem, 400, "INVALID_AUDIENCE");
    const scheduleProblem = scheduleError(form);
    if (scheduleProblem) throw new RhHttpError(scheduleProblem, 400, "INVALID_SCHEDULE");
  } else if (form.expires_at && existing.published_at && new Date(form.expires_at) <= new Date(existing.published_at)) {
    throw new RhHttpError("A expiração precisa ser depois da publicação.", 400, "INVALID_SCHEDULE");
  }
  if (form.image_path && !form.image_path.startsWith("arte/")) throw new RhHttpError("Arte inválida.", 400, "INVALID_IMAGE");
  const ctaProblem = ctaError(form.cta_label, form.cta_url);
  if (ctaProblem) throw new RhHttpError(ctaProblem, 400, "INVALID_CTA");
  const ctaUrl = normalizeCtaUrl(form.cta_url);

  const nowIso = new Date().toISOString();
  const content = {
    subject: form.subject,
    body: form.body.trim(),
    tag_id: form.tag_id,
    image_path: form.image_path,
    image_width: form.image_path ? form.image_width : null,
    image_height: form.image_path ? form.image_height : null,
    expires_at: form.expires_at,
    comments_enabled: form.comments_enabled,
    email_enabled: form.email_enabled,
    cta_label: ctaUrl ? form.cta_label?.trim() || null : null,
    cta_url: ctaUrl,
    updated_at: nowIso,
  };

  if (existing && live) {
    // Assunto, texto ou arte mudaram: fica a data da versão (aparece para quem lê).
    const changed = contentChanged(existing, { subject: content.subject, body: content.body, image_path: content.image_path });
    const reconfirm = changed && form.reconfirm && existing.kind === "obrigatorio" && existing.status === "publicado";
    const { error } = await ctx.db
      .from("comms_announcements")
      .update({
        ...content,
        ...(changed ? { content_updated_at: nowIso } : {}),
        ...(reconfirm ? { reconfirm_requested_at: nowIso, last_reminder_at: null } : {}),
      })
      .eq("id", existing.id);
    if (error) failQuery("salvar", error);
    await removeImageIfUnused(ctx.db, existing.image_path, form.image_path);
    if (!reconfirm) return { id: existing.id, status: existing.status };
    const reconfirmed = await requestNewAcknowledgment(ctx, { ...existing, ...content, content_updated_at: nowIso, reconfirm_requested_at: nowIso });
    return { id: existing.id, status: existing.status, reconfirmed };
  }

  const status: CommsStatus = form.action === "agora" ? "publicado" : form.action === "agendar" ? "agendado" : "rascunho";
  const record = {
    ...content,
    kind: form.kind,
    audience: form.audience,
    audience_label: audienceLabel(form.audience),
    status,
    publish_at: form.action === "agora" ? nowIso : form.action === "agendar" ? form.publish_at : null,
    published_at: form.action === "agora" ? nowIso : null,
  };

  let row: AnnouncementRow;
  if (existing) {
    const { data, error } = await ctx.db.from("comms_announcements").update(record).eq("id", existing.id).select(ANNOUNCEMENT_COLUMNS).single();
    if (error) failQuery("salvar", error);
    row = data as AnnouncementRow;
    await removeImageIfUnused(ctx.db, existing.image_path, form.image_path);
  } else {
    const { data, error } = await ctx.db
      .from("comms_announcements")
      .insert({ ...record, author_user_id: ctx.userId, author_employee_id: ctx.employeeId })
      .select(ANNOUNCEMENT_COLUMNS)
      .single();
    if (error) failQuery("criar", error);
    row = data as AnnouncementRow;
  }

  if (status === "rascunho") {
    await ctx.db.from("comms_recipients").delete().eq("announcement_id", row.id);
    return { id: row.id, status };
  }
  let recipients: string[];
  try {
    recipients = await freezeRecipients(ctx, row);
  } catch (error) {
    // Sem destinatário, volta a rascunho para não ficar no ar vazio.
    await ctx.db.from("comms_announcements").update({ status: "rascunho", publish_at: null, published_at: null }).eq("id", row.id);
    throw error;
  }
  if (status === "publicado") await announce(ctx.db, row, recipients, await tagNameOf(ctx.db, row.tag_id));
  return { id: row.id, status };
}

/**
 * Nova ciência: as confirmações da versão anterior vão para o histórico (prova de quem confirmou o quê e
 * quando) e zeram; todo destinatário volta a ver o comunicado como não lido, com aviso no sino (e e-mail,
 * se o comunicado usa). Devolve quantas confirmações foram para o histórico.
 */
async function requestNewAcknowledgment(ctx: CommsContext, row: AnnouncementRow): Promise<number> {
  const { data, error } = await ctx.db.from("comms_recipients").select(RECIPIENT_COLUMNS).eq("announcement_id", row.id);
  if (error) failQuery("nova confirmação", error);
  const recipients = (data ?? []) as RecipientRow[];
  const confirmed = recipients.filter((item) => item.acknowledged_at);
  if (confirmed.length) {
    const { error: historyError } = await ctx.db.from("comms_ack_history").insert(
      confirmed.map((item) => ({
        announcement_id: row.id,
        employee_id: item.employee_id,
        acknowledged_at: item.acknowledged_at,
        superseded_at: row.reconfirm_requested_at,
        superseded_by: ctx.userId,
      })),
    );
    if (historyError) failQuery("histórico de confirmação", historyError);
  }
  const { error: resetError } = await ctx.db
    .from("comms_recipients")
    .update({ acknowledged_at: null, seen_at: null, reminded_at: null })
    .eq("announcement_id", row.id);
  if (resetError) failQuery("zerar confirmações", resetError);
  await notifyEmployees(
    ctx.db,
    recipients.map((item) => item.employee_id),
    {
      kind: "comunicado_obrigatorio",
      title: row.subject,
      body: "Comunicado atualizado: leia de novo e confirme a leitura.",
      link: `/comunicados?c=${row.id}`,
      actorEmployeeId: ctx.employeeId,
      email: row.email_enabled
        ? {
            intro: "Um comunicado de leitura obrigatória que você já tinha confirmado mudou. Abra no ORQESTRAI, leia a nova versão e confirme de novo.",
            button: "Ler a nova versão",
          }
        : null,
    },
  );
  return confirmed.length;
}

export async function runAction(id: string, action: unknown): Promise<{ id: string }> {
  const ctx = await commsContext();
  const row = await editableRow(ctx, id);
  const nowIso = new Date().toISOString();
  if (action === "arquivar") {
    if (row.status !== "publicado") throw new RhHttpError("Só comunicado publicado vai para o arquivo.", 400, "INVALID_STATE");
    const { error } = await ctx.db.from("comms_announcements").update({ status: "arquivado", updated_at: nowIso }).eq("id", id);
    if (error) failQuery("arquivar", error);
    return { id };
  }
  if (action === "desarquivar") {
    if (row.status !== "arquivado") throw new RhHttpError("O comunicado não está no arquivo.", 400, "INVALID_STATE");
    const { error } = await ctx.db.from("comms_announcements").update({ status: "publicado", updated_at: nowIso }).eq("id", id);
    if (error) failQuery("desarquivar", error);
    return { id };
  }
  if (action === "duplicar") {
    const { data, error } = await ctx.db
      .from("comms_announcements")
      .insert({
        subject: `${row.subject} (cópia)`.slice(0, 160),
        body: row.body,
        tag_id: row.tag_id,
        kind: row.kind,
        image_path: row.image_path,
        image_width: row.image_width,
        image_height: row.image_height,
        audience: row.audience,
        audience_label: row.audience_label,
        status: "rascunho",
        comments_enabled: row.comments_enabled,
        email_enabled: row.email_enabled,
        cta_label: row.cta_label,
        cta_url: row.cta_url,
        author_user_id: ctx.userId,
        author_employee_id: ctx.employeeId,
      })
      .select("id")
      .single();
    if (error) failQuery("duplicar", error);
    return { id: data.id as string };
  }
  throw new RhHttpError("Ação desconhecida.", 400, "INVALID");
}

/** A arte só sai do Storage quando nenhum outro comunicado usa (duplicar reaproveita a mesma). */
async function removeImageIfUnused(db: SupabaseClient, oldPath: string | null, newPath: string | null): Promise<void> {
  if (!oldPath || oldPath === newPath) return;
  const { count } = await db.from("comms_announcements").select("id", { count: "exact", head: true }).eq("image_path", oldPath);
  if ((count ?? 0) > 0) return;
  const { error } = await db.storage.from(COMMS_BUCKET).remove([oldPath]);
  if (error) console.error(`[${TAG}] apagar arte:`, error.message);
}

export async function deleteAnnouncement(id: string): Promise<{ ok: true }> {
  const ctx = await commsContext();
  const row = await editableRow(ctx, id);
  const { error } = await ctx.db.from("comms_announcements").delete().eq("id", id);
  if (error) failQuery("apagar", error);
  await removeImageIfUnused(ctx.db, row.image_path, null);
  return { ok: true };
}

export async function getReadReport(id: string): Promise<ReadReport> {
  const ctx = await commsContext();
  const row = await editableRow(ctx, id);
  const { data, error } = await ctx.db
    .from("comms_recipients")
    .select(RECIPIENT_COLUMNS)
    .eq("announcement_id", id);
  if (error) failQuery("leitura", error);
  const recipients = (data ?? []) as RecipientRow[];
  const read: ReadReportPerson[] = [];
  const unread: ReadReportPerson[] = [];
  const clicked: ReadReportPerson[] = [];
  const areas = new Map<string, { total: number; read: number }>();
  for (const item of recipients) {
    const person = personOf(ctx, item.employee_id);
    if (!person) continue;
    const done = hasRead(row.kind, item);
    const at = row.kind === "obrigatorio" ? item.acknowledged_at : (item.seen_at ?? item.acknowledged_at);
    (done ? read : unread).push({ person, at: done ? at : null, reminded_at: item.reminded_at, opened_at: done ? null : item.seen_at });
    if (item.clicked_at) clicked.push({ person, at: item.clicked_at, reminded_at: null });
    const area = person.department ?? "Sem área";
    const current = areas.get(area) ?? { total: 0, read: 0 };
    areas.set(area, { total: current.total + 1, read: current.read + (done ? 1 : 0) });
  }
  read.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
  unread.sort((a, b) => a.person.full_name.localeCompare(b.person.full_name, "pt-BR"));
  clicked.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
  const state = stateOf(row);
  const [comments, likers, history] = await Promise.all([
    loadComments(ctx, row),
    loadLikers(ctx, id, 60),
    row.reconfirm_requested_at
      ? ctx.db.from("comms_ack_history").select("id", { count: "exact", head: true }).eq("announcement_id", id)
      : Promise.resolve({ count: 0 }),
  ]);
  return {
    id: row.id,
    subject: row.subject,
    kind: row.kind,
    state,
    source: row.source,
    recipients: recipients.length,
    read,
    unread,
    by_area: [...areas.entries()].map(([area, value]) => ({ area, ...value })).sort((a, b) => b.total - a.total),
    last_reminder_at: row.last_reminder_at,
    can_remind: row.source === "orqestrai" && state === "no_ar" && unread.length > 0 && canRemind(row.last_reminder_at),
    feedz: row.source === "feedz" && row.feedz_read_count !== null ? { read: row.feedz_read_count, unread: row.feedz_unread_count ?? 0 } : null,
    reconfirm: row.reconfirm_requested_at ? { at: row.reconfirm_requested_at, previous: history.count ?? 0 } : null,
    cta: row.cta_label && row.cta_url ? { label: row.cta_label, url: row.cta_url } : null,
    clicked,
    comments,
    likers,
  };
}

export async function remindUnread(id: string): Promise<{ reminded: number }> {
  const ctx = await commsContext();
  const row = await editableRow(ctx, id);
  if (row.source !== "orqestrai" || stateOf(row) !== "no_ar") throw new RhHttpError("Só dá para lembrar comunicado no ar.", 400, "INVALID_STATE");
  if (!canRemind(row.last_reminder_at)) throw new RhHttpError("O último lembrete foi há pouco. Espere até amanhã para lembrar de novo.", 400, "TOO_SOON");
  const { data, error } = await ctx.db.from("comms_recipients").select(RECIPIENT_COLUMNS).eq("announcement_id", id);
  if (error) failQuery("lembrar", error);
  const pending = ((data ?? []) as RecipientRow[]).filter((item) => !hasRead(row.kind, item)).map((item) => item.employee_id);
  if (!pending.length) return { reminded: 0 };
  const mandatory = row.kind === "obrigatorio";
  await notifyEmployees(ctx.db, pending, {
    kind: "comunicado_lembrete",
    title: row.subject,
    body: mandatory ? "Lembrete: leitura obrigatória. Abra e confirme que leu." : "Lembrete: tem um comunicado esperando sua leitura.",
    link: `/comunicados?c=${row.id}`,
    actorEmployeeId: ctx.employeeId,
    email: row.email_enabled
      ? { intro: mandatory ? "Lembrete: falta você confirmar a leitura deste comunicado no ORQESTRAI." : "Lembrete: este comunicado ainda está esperando sua leitura no ORQESTRAI.", button: "Ler o comunicado" }
      : null,
  });
  const nowIso = new Date().toISOString();
  await ctx.db.from("comms_recipients").update({ reminded_at: nowIso }).eq("announcement_id", id).in("employee_id", pending);
  await ctx.db.from("comms_announcements").update({ last_reminder_at: nowIso }).eq("id", id);
  return { reminded: pending.length };
}

/* ================================================================ arte */

const EXTENSION: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

export async function createImageUpload(input: unknown): Promise<{ path: string; token: string }> {
  const ctx = await commsContext();
  requirePublisher(ctx);
  const value = input as { content_type?: string; size_bytes?: number } | null;
  const type = value?.content_type ?? "";
  if (!(COMMS_IMAGE_TYPES as readonly string[]).includes(type)) throw new RhHttpError("Envie a arte em PNG, JPG, WebP ou GIF.", 400, "INVALID_TYPE");
  if (!value?.size_bytes || value.size_bytes > COMMS_IMAGE_MAX_BYTES) throw new RhHttpError("A arte passa de 10 MB.", 400, "TOO_LARGE");
  const path = `arte/${new Date().getFullYear()}/${randomUUID()}.${EXTENSION[type]}`;
  const { data, error } = await ctx.db.storage.from(COMMS_BUCKET).createSignedUploadUrl(path);
  if (error || !data) failQuery("link de envio", error);
  return { path: data.path, token: data.token };
}

export async function signImage(path: string): Promise<{ url: string | null }> {
  const ctx = await commsContext();
  requirePublisher(ctx);
  if (!path.startsWith("arte/")) throw new RhHttpError("Arte inválida.", 400, "INVALID_IMAGE");
  const images = await signImages(ctx.db, [path]);
  return { url: images.get(path) ?? null };
}

/* ================================================================ etiquetas */

function requireAll(ctx: CommsContext): void {
  if (!ctx.canPublishAll) forbid("Só o RH e quem publica para toda a empresa mexe nas etiquetas.");
}

export async function createTag(input: unknown): Promise<CommsTag[]> {
  const ctx = await commsContext();
  requireAll(ctx);
  const parsed = tagSchema.safeParse(input);
  if (!parsed.success) throw new RhHttpError(parsed.error.issues[0]?.message ?? "Confira a etiqueta.", 400, "INVALID");
  const tags = await loadTags(ctx.db);
  const { error } = await ctx.db
    .from("comms_tags")
    .insert({ ...parsed.data, sort_order: (tags.at(-1)?.sort_order ?? 0) + 10 });
  if (error) {
    if ((error as { code?: string }).code === "23505") throw new RhHttpError("Já existe uma etiqueta com esse nome.", 400, "DUPLICATE");
    failQuery("criar etiqueta", error);
  }
  return loadTags(ctx.db);
}

export async function updateTag(id: string, input: unknown): Promise<CommsTag[]> {
  const ctx = await commsContext();
  requireAll(ctx);
  const parsed = tagSchema.safeParse(input);
  if (!parsed.success) throw new RhHttpError(parsed.error.issues[0]?.message ?? "Confira a etiqueta.", 400, "INVALID");
  const { error } = await ctx.db.from("comms_tags").update(parsed.data).eq("id", id);
  if (error) {
    if ((error as { code?: string }).code === "23505") throw new RhHttpError("Já existe uma etiqueta com esse nome.", 400, "DUPLICATE");
    failQuery("salvar etiqueta", error);
  }
  return loadTags(ctx.db);
}

export async function deleteTag(id: string): Promise<CommsTag[]> {
  const ctx = await commsContext();
  requireAll(ctx);
  const { error } = await ctx.db.from("comms_tags").delete().eq("id", id);
  if (error) failQuery("apagar etiqueta", error);
  return loadTags(ctx.db);
}
