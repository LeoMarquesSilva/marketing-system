import "server-only";

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { CELEB_HR_ONLY, FEEDBACK_HR_ONLY } from "@/lib/access-control";
import { artKey, signedArtUrls } from "@/lib/inicio/birthday-arts-server";
import { CELEBRATION_PRAISE_KEYS, type CelebrationPraiseKey } from "@/lib/inicio/celebrations";
import { todayInBrasilia } from "@/lib/inicio/dates";
import { awardPhotoUrl } from "@/lib/rh/bp-awards/format";
import type { DirectoryPerson } from "@/lib/rh/people-directory";
import { loadPeopleDirectory } from "@/lib/rh/people-directory";
import { RhHttpError } from "@/lib/rh/qualifications/server";
import { resolveTeamContext, type TeamContext } from "@/lib/rh/team-context";
import { notifyCommentMentions, notifyDueDates, notifyPostPeople } from "./notify";
import { addDays, dateCandidates, publishAt } from "./rules";
import {
  CelebrationError,
  POST_COLUMNS,
  addComment,
  deleteComment,
  fail,
  loadPost,
  postStats,
  socialDetail,
  toggleCommentLike,
  toggleLike,
  togglePraise,
  type PostRow,
  type Viewer,
} from "./social";
import {
  CELEB_BUCKET,
  CELEB_IMAGE_MAX_BYTES,
  CELEB_IMAGE_TYPES,
  postSchema,
  settingsSchema,
  type CelebSettings,
  type ManageData,
  type MuralData,
  type MuralItem,
  type MuralPerson,
  type PostDetail,
} from "./types";

/** Mural de celebrações: datas automáticas, conquistas, avisos e reconhecimentos públicos do Feedback. */

const TAG = "celebracoes";
const IMAGE_URL_SECONDS = 60 * 60;
const EXTENSION: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
const DEFAULT_SETTINGS: CelebSettings = {
  birthday_enabled: true,
  tenure_enabled: true,
  welcome_enabled: true,
  digest_enabled: true,
  birthday_message: "",
  tenure_message: "",
  welcome_message: "",
};

/* ================================================================ acesso */

interface CelebContext extends TeamContext, Viewer {
  canManage: boolean;
}

async function celebContext(): Promise<CelebContext> {
  const ctx = await resolveTeamContext(TAG, ({ isAdmin, isHr }) => {
    if (CELEB_HR_ONLY && !isAdmin && !isHr) {
      throw new RhHttpError("O mural de celebrações está em teste: por enquanto só o RH e os administradores abrem.", 403, "FORBIDDEN");
    }
  });
  return { ...ctx, canManage: ctx.isAdmin || ctx.isHr };
}

function requireManager(ctx: CelebContext): void {
  if (!ctx.canManage) throw new RhHttpError("Só o RH e os administradores mexem nisso.", 403, "FORBIDDEN");
}

/** Erros das interações (curtir, comentar…) no formato das rotas do RH. */
async function guard<T>(task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } catch (error) {
    if (error instanceof CelebrationError) throw new RhHttpError(error.message, error.status, "CELEBRATION");
    throw error;
  }
}

/* ================================================================ configurações */

async function loadSettings(db: SupabaseClient): Promise<CelebSettings> {
  const { data, error } = await db
    .from("hr_celebration_settings")
    .select("birthday_enabled, tenure_enabled, welcome_enabled, digest_enabled, birthday_message, tenure_message, welcome_message")
    .eq("id", true)
    .maybeSingle();
  if (error) fail("configurações", error);
  return { ...DEFAULT_SETTINGS, ...((data ?? {}) as Partial<CelebSettings>) };
}

/* ================================================================ datas automáticas */

let lastSync = "";

/**
 * Cria os posts das datas que já chegaram (sem cron: roda quando alguém abre o mural) e manda os
 * avisos do dia. Uma vez a cada 10 minutos por servidor basta.
 */
async function syncDatePosts(db: SupabaseClient, settings: CelebSettings, now: Date = new Date()): Promise<void> {
  const key = `${now.toISOString().slice(0, 15)}`;
  if (key === lastSync) return;
  lastSync = key;
  const today = todayInBrasilia(now);
  const { data, error } = await db.from("hr_employees").select("id, birth_date, admission_date, is_automation").eq("is_active", true);
  if (error) {
    console.error(`[${TAG}] datas:`, error);
    return;
  }
  const candidates = dateCandidates(
    ((data ?? []) as Array<{ id: string; birth_date: string | null; admission_date: string | null; is_automation: boolean | null }>).filter((row) => !row.is_automation),
    today,
    { aniversario: settings.birthday_enabled, empresa: settings.tenure_enabled, boas_vindas: settings.welcome_enabled },
  );
  if (candidates.length) {
    const { data: existing } = await db
      .from("hr_celebration_posts")
      .select("kind, employee_id, year")
      .neq("kind", "post")
      .in("employee_id", [...new Set(candidates.map((item) => item.employeeId))]);
    const known = new Set((existing ?? []).map((row) => `${row.kind}:${row.employee_id}:${row.year}`));
    const rows = candidates
      .filter((item) => !known.has(`${item.kind}:${item.employeeId}:${item.year}`))
      .map((item) => ({ kind: item.kind, employee_id: item.employeeId, year: item.year, celebrated_on: item.celebratedOn, publish_at: publishAt(item.publishDay) }));
    for (const row of rows) {
      const { error: insertError } = await db.from("hr_celebration_posts").insert(row);
      if (insertError && insertError.code !== "23505") console.error(`[${TAG}] criar data:`, insertError);
    }
  }
  await notifyDueDates(db, now);
}

/* ================================================================ montagem do mural */

function toPerson(person: DirectoryPerson | undefined, id: string): MuralPerson {
  return {
    id,
    name: person?.short_name ?? "Colaborador removido",
    department: person?.department ?? null,
    position: person?.position ?? null,
    avatarUrl: awardPhotoUrl(person?.avatar_url ?? null, 96),
  };
}

const CIVIL = new Set<string>(CELEBRATION_PRAISE_KEYS);
const civilOf = (values: string[] | null | undefined) => (values ?? []).filter((value): value is CelebrationPraiseKey => CIVIL.has(value));

async function signImages(db: SupabaseClient, paths: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const unique = [...new Set(paths.filter(Boolean))];
  for (let index = 0; index < unique.length; index += 100) {
    const { data, error } = await db.storage.from(CELEB_BUCKET).createSignedUrls(unique.slice(index, index + 100), IMAGE_URL_SECONDS);
    if (error) {
      console.error(`[${TAG}] links das fotos:`, error);
      continue;
    }
    for (const row of data ?? []) if (row.path && row.signedUrl) result.set(row.path, row.signedUrl);
  }
  return result;
}

interface Assembly {
  directory: Map<string, DirectoryPerson>;
  myEmployeeId: string | null;
  userId: string;
  canManage: boolean;
}

async function toItems(db: SupabaseClient, rows: PostRow[], assembly: Assembly): Promise<MuralItem[]> {
  const dateRows = rows.filter((row) => (row.kind === "aniversario" || row.kind === "empresa") && row.employee_id && row.year);
  const [stats, arts, images] = await Promise.all([
    postStats(db, rows.map((row) => row.id), assembly.userId),
    signedArtUrls(
      db,
      dateRows.map((row) => ({ employeeId: row.employee_id as string, kind: row.kind as "aniversario" | "empresa", year: row.year as number })),
    ),
    signImages(db, rows.flatMap((row) => (row.image_path ? [row.image_path] : []))),
  ]);
  return rows.map((row) => {
    const count = stats.get(row.id) ?? { likes: row.feedz_likes ?? 0, comments: 0, praises: 0, liked: false };
    const isDate = row.kind !== "post";
    const own = assembly.myEmployeeId !== null && row.author_employee_id === assembly.myEmployeeId;
    return {
      id: row.id,
      type: row.kind,
      topic: row.topic,
      publishAt: row.publish_at,
      author: row.author_employee_id ? toPerson(assembly.directory.get(row.author_employee_id), row.author_employee_id) : null,
      celebrated: isDate
        ? row.employee_id
          ? [toPerson(assembly.directory.get(row.employee_id), row.employee_id)]
          : []
        : (row.people ?? []).map((id) => toPerson(assembly.directory.get(id), id)),
      audience: isDate ? "pessoas" : row.audience,
      department: row.department,
      body: row.body ?? "",
      imageUrl: row.image_path
        ? (images.get(row.image_path) ?? null)
        : isDate && row.employee_id && row.year
          ? (arts.get(artKey(row.employee_id, row.kind as "aniversario" | "empresa", row.year)) ?? null)
          : null,
      imageWidth: row.image_width,
      imageHeight: row.image_height,
      civilValues: civilOf(row.civil_values),
      celebratedOn: row.celebrated_on,
      year: row.year,
      years: null,
      likes: count.likes,
      liked: count.liked,
      comments: count.comments,
      praises: count.praises,
      source: row.source,
      canEdit: !isDate && row.source === "orqestrai" && (own || assembly.canManage),
      canDelete: !isDate && (own || assembly.canManage),
    } satisfies MuralItem;
  });
}

/** Tempo de casa de cada post "empresa" (ano da comemoração − ano da admissão). */
async function fillTenure(db: SupabaseClient, items: MuralItem[]): Promise<void> {
  const ids = [...new Set(items.filter((item) => item.type === "empresa").map((item) => item.celebrated[0]?.id).filter(Boolean))] as string[];
  if (!ids.length) return;
  const { data } = await db.from("hr_employees").select("id, admission_date").in("id", ids);
  const start = new Map((data ?? []).map((row) => [row.id as string, Number(String(row.admission_date ?? "").slice(0, 4)) || null]));
  for (const item of items) {
    if (item.type !== "empresa" || !item.year) continue;
    const first = start.get(item.celebrated[0]?.id ?? "");
    item.years = first ? item.year - first : null;
  }
}

/** Reconhecimentos públicos do Feedback (decisão 1: o mural mostra; continuam sendo criados no Feedback). */
async function feedbackItems(db: SupabaseClient, ctx: CelebContext, directory: Map<string, DirectoryPerson>): Promise<MuralItem[]> {
  if (FEEDBACK_HR_ONLY && !ctx.canManage) return [];
  const { data: settings } = await db.from("hr_feedback_settings").select("mural_enabled").eq("id", true).maybeSingle();
  if (settings && settings.mural_enabled === false) return [];
  const { data, error } = await db
    .from("hr_feedbacks")
    .select("id, from_employee_id, to_employee_id, civil_values, message, created_at")
    .eq("visibility", "publico")
    .eq("kind", "reconhecimento")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    console.error(`[${TAG}] reconhecimentos:`, error);
    return [];
  }
  return ((data ?? []) as Array<{ id: string; from_employee_id: string | null; to_employee_id: string; civil_values: string[] | null; message: string; created_at: string }>).map((row) => ({
    id: `fb:${row.id}`,
    type: "reconhecimento",
    topic: null,
    publishAt: row.created_at,
    author: row.from_employee_id ? toPerson(directory.get(row.from_employee_id), row.from_employee_id) : null,
    celebrated: [toPerson(directory.get(row.to_employee_id), row.to_employee_id)],
    audience: "pessoas",
    department: null,
    body: row.message ?? "",
    imageUrl: null,
    imageWidth: null,
    imageHeight: null,
    civilValues: civilOf(row.civil_values),
    celebratedOn: null,
    year: null,
    years: null,
    likes: 0,
    liked: false,
    comments: 0,
    praises: 0,
    source: "orqestrai",
    canEdit: false,
    canDelete: false,
  }));
}

/**
 * Até o último post importado do Feedz, aniversário e tempo de casa já estão no histórico (a Andressa
 * postava a arte à mão). As datas automáticas desse período ficam fora do mural para não repetir;
 * continuam valendo no bloco da tela inicial. Rodar a importação de novo move o corte.
 */
async function feedzHistoryUntil(db: SupabaseClient): Promise<string | null> {
  const { data, error } = await db
    .from("hr_celebration_posts")
    .select("publish_at")
    .eq("source", "feedz")
    .is("deleted_at", null)
    .order("publish_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) fail("corte do histórico", error);
  return data?.publish_at ? todayInBrasilia(new Date(data.publish_at as string)) : null;
}

const beforeCut = (row: { kind: string; celebrated_on?: string | null }, cut: string | null) =>
  Boolean(cut && row.kind !== "post" && row.celebrated_on && row.celebrated_on <= cut);

export async function getMural(): Promise<MuralData> {
  const ctx = await celebContext();
  const settings = await loadSettings(ctx.db);
  await syncDatePosts(ctx.db, settings);
  const now = new Date().toISOString();
  const [posts, directoryList] = await Promise.all([
    ctx.db.from("hr_celebration_posts").select(POST_COLUMNS).is("deleted_at", null).lte("publish_at", now).order("publish_at", { ascending: false }).limit(800),
    loadPeopleDirectory(ctx.db, TAG),
  ]);
  if (posts.error) fail("mural", posts.error);
  const directory = new Map(directoryList.map((person) => [person.id, person]));
  const enabledKinds = new Set(["post", ...(settings.birthday_enabled ? ["aniversario"] : []), ...(settings.tenure_enabled ? ["empresa"] : []), ...(settings.welcome_enabled ? ["boas_vindas"] : [])]);
  const cut = await feedzHistoryUntil(ctx.db);
  const rows = ((posts.data ?? []) as PostRow[]).filter((row) => enabledKinds.has(row.kind) && !beforeCut(row, cut));
  const [items, feedback] = await Promise.all([
    toItems(ctx.db, rows, { directory, myEmployeeId: ctx.employeeId, userId: ctx.userId, canManage: ctx.canManage }),
    feedbackItems(ctx.db, ctx, directory),
  ]);
  await fillTenure(ctx.db, items);
  fillDateMessages(items, settings);
  const all = [...items, ...feedback].sort((a, b) => b.publishAt.localeCompare(a.publishAt));
  const active = directoryList.filter((person) => person.is_active);
  const today = todayInBrasilia();
  const { data: dates } = await ctx.db.from("hr_employees").select("id, birth_date, admission_date, is_automation").eq("is_active", true);
  const upcoming = dateCandidates(
    ((dates ?? []) as Array<{ id: string; birth_date: string | null; admission_date: string | null; is_automation: boolean | null }>).filter((row) => !row.is_automation),
    addDays(today, 7),
    { aniversario: settings.birthday_enabled, empresa: settings.tenure_enabled, boas_vindas: settings.welcome_enabled },
    6,
  )
    .filter((item) => item.publishDay > today)
    .sort((a, b) => a.celebratedOn.localeCompare(b.celebratedOn))
    .map((item) => ({ kind: item.kind, person: toPerson(directory.get(item.employeeId), item.employeeId), celebratedOn: item.celebratedOn, publishDay: item.publishDay, years: item.years }));
  return {
    items: all,
    upcoming,
    today,
    me: ctx.employeeId,
    canPost: Boolean(ctx.employeeId) || ctx.canManage,
    canManage: ctx.canManage,
    departments: [...new Set(active.map((person) => person.department).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    people: active.map((person) => toPerson(person, person.id)).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
  };
}

function fillDateMessages(items: MuralItem[], settings: CelebSettings): void {
  const message = { aniversario: settings.birthday_message, empresa: settings.tenure_message, boas_vindas: settings.welcome_message };
  for (const item of items) {
    if (item.type === "aniversario" || item.type === "empresa" || item.type === "boas_vindas") item.body = item.body || message[item.type];
  }
}

async function itemOf(ctx: CelebContext, post: PostRow): Promise<MuralItem> {
  const directoryList = await loadPeopleDirectory(ctx.db, TAG);
  const [item] = await toItems(ctx.db, [post], {
    directory: new Map(directoryList.map((person) => [person.id, person])),
    myEmployeeId: ctx.employeeId,
    userId: ctx.userId,
    canManage: ctx.canManage,
  });
  await fillTenure(ctx.db, [item]);
  fillDateMessages([item], await loadSettings(ctx.db));
  return item;
}

export async function getPost(id: string): Promise<PostDetail> {
  const ctx = await celebContext();
  return guard(async () => {
    const post = await loadPost(ctx.db, id);
    if (Date.parse(post.publish_at) > Date.now() && !ctx.canManage) throw new CelebrationError("Celebração não encontrada.", 404);
    const [detail, item] = await Promise.all([socialDetail(ctx, post), itemOf(ctx, post)]);
    return { ...detail, item };
  });
}

/* ================================================================ interações */

export async function likePost(id: string) {
  const ctx = await celebContext();
  return guard(async () => toggleLike(ctx, await loadPost(ctx.db, id)));
}

export async function praisePost(id: string, input: unknown) {
  const ctx = await celebContext();
  const parsed = z.object({ praise: z.enum(CELEBRATION_PRAISE_KEYS, { message: "Elogio inválido." }) }).safeParse(input);
  if (!parsed.success) throw new RhHttpError("Elogio inválido.", 400, "INVALID");
  return guard(async () => togglePraise(ctx, await loadPost(ctx.db, id), parsed.data.praise));
}

export async function commentPost(id: string, input: unknown) {
  const ctx = await celebContext();
  const parsed = z.object({ body: z.string(), mentions: z.array(z.string().uuid()).default([]) }).safeParse(input);
  if (!parsed.success) throw new RhHttpError("Confira a mensagem.", 400, "INVALID");
  return guard(async () => {
    const post = await loadPost(ctx.db, id);
    const result = await addComment(ctx, post, parsed.data.body, parsed.data.mentions);
    await notifyCommentMentions(ctx.db, post, result.mentions, ctx.userId);
    return { id: result.id };
  });
}

export async function removeComment(commentId: string) {
  const ctx = await celebContext();
  await guard(() => deleteComment(ctx, commentId));
  return { ok: true };
}

export async function likeComment(commentId: string) {
  const ctx = await celebContext();
  return guard(() => toggleCommentLike(ctx, commentId));
}

/* ================================================================ publicar */

async function validPeople(db: SupabaseClient, ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const { data, error } = await db.from("hr_employees").select("id").in("id", ids).eq("is_active", true);
  if (error) fail("pessoas", error);
  const valid = new Set((data ?? []).map((row) => row.id as string));
  return ids.filter((id) => valid.has(id));
}

function parsePost(input: unknown) {
  const parsed = postSchema.safeParse(input);
  if (!parsed.success) throw new RhHttpError(parsed.error.issues[0]?.message ?? "Confira a celebração.", 400, "INVALID");
  if (parsed.data.image_path && !parsed.data.image_path.startsWith("posts/")) throw new RhHttpError("Foto inválida.", 400, "INVALID_IMAGE");
  return parsed.data;
}

export async function createPost(input: unknown): Promise<{ id: string }> {
  const ctx = await celebContext();
  const value = parsePost(input);
  const people = value.audience === "pessoas" ? await validPeople(ctx.db, [...new Set(value.people)]) : [];
  if (value.audience === "pessoas" && !people.length) throw new RhHttpError("Escolha com quem você está celebrando.", 400, "INVALID");
  const { data, error } = await ctx.db
    .from("hr_celebration_posts")
    .insert({
      kind: "post",
      topic: value.topic,
      author_employee_id: ctx.employeeId,
      author_user_id: ctx.userId,
      body: value.body,
      image_path: value.image_path,
      image_width: value.image_width,
      image_height: value.image_height,
      audience: value.audience,
      people,
      department: value.audience === "area" ? value.department : null,
      civil_values: value.civil_values,
      publish_at: new Date().toISOString(),
    })
    .select(POST_COLUMNS)
    .single();
  if (error || !data) fail("publicar", error);
  await notifyPostPeople(ctx.db, data as PostRow, ctx.employeeId);
  return { id: (data as PostRow).id };
}

async function editablePost(ctx: CelebContext, id: string): Promise<PostRow> {
  const post = await guard(() => loadPost(ctx.db, id));
  if (post.kind !== "post") throw new RhHttpError("As datas automáticas não se editam por aqui.", 400, "INVALID");
  const own = ctx.employeeId !== null && post.author_employee_id === ctx.employeeId;
  if (!own && !ctx.canManage) throw new RhHttpError("Só quem publicou ou o RH mexe nesta celebração.", 403, "FORBIDDEN");
  return post;
}

export async function updatePost(id: string, input: unknown): Promise<{ id: string }> {
  const ctx = await celebContext();
  const post = await editablePost(ctx, id);
  if (post.source === "feedz") throw new RhHttpError("Celebração vinda do Feedz não se edita; dá para apagar.", 400, "INVALID");
  // Foto mantida: o navegador só tem o link assinado; o caminho continua o de antes.
  const raw = (input ?? {}) as Record<string, unknown>;
  const value = parsePost(
    raw.keep_image === true ? { ...raw, image_path: post.image_path, image_width: post.image_width, image_height: post.image_height } : raw,
  );
  const people = value.audience === "pessoas" ? await validPeople(ctx.db, [...new Set(value.people)]) : [];
  const { error } = await ctx.db
    .from("hr_celebration_posts")
    .update({
      topic: value.topic,
      body: value.body,
      image_path: value.image_path,
      image_width: value.image_width,
      image_height: value.image_height,
      audience: value.audience,
      people,
      department: value.audience === "area" ? value.department : null,
      civil_values: value.civil_values,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) fail("salvar", error);
  if (post.image_path && post.image_path !== value.image_path) await ctx.db.storage.from(CELEB_BUCKET).remove([post.image_path]);
  return { id };
}

export async function deletePost(id: string): Promise<{ ok: true }> {
  const ctx = await celebContext();
  const post = await guard(() => loadPost(ctx.db, id));
  const own = ctx.employeeId !== null && post.author_employee_id === ctx.employeeId;
  // Data automática: só o RH tira do mural (a pessoa celebrada continua no bloco da tela inicial).
  if (post.kind !== "post" ? !ctx.canManage : !own && !ctx.canManage) {
    throw new RhHttpError("Só quem publicou ou o RH apaga esta celebração.", 403, "FORBIDDEN");
  }
  const { error } = await ctx.db.from("hr_celebration_posts").update({ deleted_at: new Date().toISOString(), deleted_by: ctx.userId }).eq("id", id);
  if (error) fail("apagar", error);
  return { ok: true };
}

export async function createImageUpload(input: unknown): Promise<{ path: string; token: string }> {
  const ctx = await celebContext();
  const value = input as { content_type?: string; size_bytes?: number } | null;
  const type = value?.content_type ?? "";
  if (!(CELEB_IMAGE_TYPES as readonly string[]).includes(type)) throw new RhHttpError("Envie a foto em PNG, JPG, WebP ou GIF.", 400, "INVALID_TYPE");
  if (!value?.size_bytes || value.size_bytes > CELEB_IMAGE_MAX_BYTES) throw new RhHttpError("A foto passa de 10 MB.", 400, "TOO_LARGE");
  const path = `posts/${new Date().getFullYear()}/${randomUUID()}.${EXTENSION[type]}`;
  const { data, error } = await ctx.db.storage.from(CELEB_BUCKET).createSignedUploadUrl(path);
  if (error || !data) fail("link de envio", error);
  return { path: data.path, token: data.token };
}

export async function signImage(path: string): Promise<{ url: string | null }> {
  const ctx = await celebContext();
  if (!path.startsWith("posts/")) throw new RhHttpError("Foto inválida.", 400, "INVALID_IMAGE");
  const images = await signImages(ctx.db, [path]);
  return { url: images.get(path) ?? null };
}

/* ================================================================ gestão */

export async function getManage(): Promise<ManageData> {
  const ctx = await celebContext();
  requireManager(ctx);
  const settings = await loadSettings(ctx.db);
  const today = todayInBrasilia();
  const since90 = `${addDays(today, -90)}T03:00:00.000Z`;
  const since12 = `${addDays(today.slice(0, 8) + "01", -334).slice(0, 8)}01T03:00:00.000Z`;
  const [posts, feedback, directoryList] = await Promise.all([
    ctx.db
      .from("hr_celebration_posts")
      .select("id, kind, topic, employee_id, people, publish_at, celebrated_on")
      .is("deleted_at", null)
      .gte("publish_at", since12)
      .lte("publish_at", new Date().toISOString())
      .limit(5000),
    ctx.db.from("hr_feedbacks").select("to_employee_id, created_at").eq("visibility", "publico").eq("kind", "reconhecimento").is("deleted_at", null).gte("created_at", since12),
    loadPeopleDirectory(ctx.db, TAG),
  ]);
  if (posts.error) fail("números", posts.error);
  const cut = await feedzHistoryUntil(ctx.db);
  const allRows = (posts.data ?? []) as Array<{ id: string; kind: string; topic: string | null; employee_id: string | null; people: string[] | null; publish_at: string; celebrated_on: string | null }>;
  // Números sem as datas repetidas do histórico; "quem foi celebrado" conta todas (a pessoa foi celebrada no Feedz).
  const rows = allRows.filter((row) => !beforeCut(row, cut));
  const fbRows = (feedback.data ?? []) as Array<{ to_employee_id: string; created_at: string }>;

  const monthOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(new Date(iso));
  const months = new Map<string, ManageData["months"][number]>();
  for (let index = 11; index >= 0; index -= 1) {
    const date = new Date(`${today.slice(0, 8)}15T12:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - index);
    const key = date.toISOString().slice(0, 7);
    months.set(key, { month: key, datas: 0, conquista: 0, aviso: 0, outro: 0, reconhecimento: 0 });
  }
  const lastCelebrated = new Map<string, string>();
  const mark = (id: string | null, iso: string) => {
    if (!id) return;
    if ((lastCelebrated.get(id) ?? "") < iso) lastCelebrated.set(id, iso);
  };
  for (const row of allRows) {
    if (row.kind !== "post") mark(row.employee_id, row.publish_at);
    for (const id of row.people ?? []) mark(id, row.publish_at);
  }
  for (const row of rows) {
    const month = months.get(monthOf(row.publish_at));
    if (month) {
      if (row.kind !== "post") month.datas += 1;
      else month[(row.topic ?? "outro") as "conquista" | "aviso" | "outro"] += 1;
    }
  }
  for (const row of fbRows) {
    const month = months.get(monthOf(row.created_at));
    if (month) month.reconhecimento += 1;
    mark(row.to_employee_id, row.created_at);
  }

  const recentIds = rows.filter((row) => row.publish_at >= since90).map((row) => row.id);
  const stats = recentIds.length ? await postStats(ctx.db, recentIds, ctx.userId) : new Map();
  let likes90 = 0;
  let comments90 = 0;
  for (const value of stats.values()) {
    likes90 += value.likes;
    comments90 += value.comments;
  }
  const active = directoryList.filter((person) => person.is_active);
  const celebrated90 = new Set([...lastCelebrated.entries()].filter(([, iso]) => iso >= since90).map(([id]) => id));
  return {
    settings,
    locked: CELEB_HR_ONLY,
    months: [...months.values()],
    uncelebrated: active
      .filter((person) => !celebrated90.has(person.id))
      .map((person) => ({ ...toPerson(person, person.id), lastCelebrated: lastCelebrated.get(person.id) ?? null }))
      .sort((a, b) => (a.lastCelebrated ?? "").localeCompare(b.lastCelebrated ?? "") || a.name.localeCompare(b.name, "pt-BR")),
    totals: { posts90: recentIds.length, people90: [...celebrated90].filter((id) => active.some((person) => person.id === id)).length, likes90, comments90 },
  };
}

export async function saveSettings(input: unknown): Promise<CelebSettings> {
  const ctx = await celebContext();
  requireManager(ctx);
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) throw new RhHttpError(parsed.error.issues[0]?.message ?? "Confira as configurações.", 400, "INVALID");
  const { error } = await ctx.db
    .from("hr_celebration_settings")
    .upsert({ id: true, ...parsed.data, updated_at: new Date().toISOString(), updated_by: ctx.userId });
  if (error) fail("configurações", error);
  return loadSettings(ctx.db);
}
