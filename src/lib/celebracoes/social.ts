import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveEmployeeAvatarUrl } from "@/lib/ferias/filters";
import { awardPhotoUrl } from "@/lib/rh/bp-awards/format";
import { loadPeopleDirectory, type DirectoryPerson } from "@/lib/rh/people-directory";
import {
  CELEBRATION_COMMENT_MAX,
  CELEBRATION_MENTIONS_MAX,
  CELEBRATION_PRAISES,
  type CelebrationComment,
  type CelebrationDetail,
  type CelebrationPraiseKey,
} from "@/lib/inicio/celebrations";
import { todayInBrasilia } from "@/lib/inicio/dates";
import { anniversaryIn, canInteractWithDate, publishAt, publishDay } from "./rules";
import type { DateKind } from "./types";

/**
 * Curtidas, elogios CIVIL e mensagens de um post do mural. Serve ao mural (/celebracoes) e ao bloco
 * de aniversários da tela inicial, que identifica a comemoração por pessoa + tipo + ano.
 * Quem chama confere o acesso; aqui só entram as regras do post.
 */

const LOG = "celebracoes";

export class CelebrationError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "CelebrationError";
  }
}

export interface Viewer {
  db: SupabaseClient;
  userId: string;
  isAdmin: boolean;
}

export interface PostRow {
  id: string;
  kind: DateKind | "post";
  employee_id: string | null;
  year: number | null;
  celebrated_on: string | null;
  publish_at: string;
  topic: "conquista" | "aviso" | "outro" | null;
  author_employee_id: string | null;
  author_user_id: string | null;
  body: string;
  image_path: string | null;
  image_width: number | null;
  image_height: number | null;
  audience: "pessoas" | "area" | "todos";
  people: string[] | null;
  department: string | null;
  civil_values: string[] | null;
  source: "orqestrai" | "feedz";
  feedz_likes: number;
  notified_at: string | null;
  created_at: string;
  deleted_at: string | null;
}

export const POST_COLUMNS =
  "id, kind, employee_id, year, celebrated_on, publish_at, topic, author_employee_id, author_user_id, body, image_path, image_width, image_height, audience, people, department, civil_values, source, feedz_likes, notified_at, created_at, deleted_at";

export function fail(where: string, error: unknown): never {
  console.error(`[${LOG}] ${where}:`, error);
  throw new CelebrationError("Não foi possível concluir. Tente de novo.", 500);
}

export async function loadPost(db: SupabaseClient, id: string): Promise<PostRow> {
  const { data, error } = await db.from("hr_celebration_posts").select(POST_COLUMNS).eq("id", id).maybeSingle();
  if (error) fail("post", error);
  if (!data || (data as PostRow).deleted_at) throw new CelebrationError("Celebração não encontrada.", 404);
  return data as PostRow;
}

/**
 * Post de uma data (aniversário, tempo de casa ou boas-vindas), criado na primeira vez que alguém
 * abre ou felicita. Devolve null quando a pessoa não tem a data no cadastro.
 */
export async function ensureDatePost(db: SupabaseClient, target: { employeeId: string; kind: DateKind; year: number }): Promise<PostRow | null> {
  const existing = await db
    .from("hr_celebration_posts")
    .select(POST_COLUMNS)
    .eq("kind", target.kind)
    .eq("employee_id", target.employeeId)
    .eq("year", target.year)
    .maybeSingle();
  if (existing.error) fail("data", existing.error);
  if (existing.data) return existing.data as PostRow;

  const { data: person, error } = await db.from("hr_employees").select("birth_date, admission_date, is_active").eq("id", target.employeeId).maybeSingle();
  if (error) fail("pessoa", error);
  if (!person || person.is_active === false) throw new CelebrationError("Pessoa não encontrada.", 404);
  const base = (target.kind === "aniversario" ? person.birth_date : person.admission_date) as string | null;
  if (!base) return null;
  // Tempo de casa só a partir de 1 ano; boas-vindas só no ano da admissão.
  if (target.kind === "empresa" && target.year - Number(base.slice(0, 4)) < 1) return null;
  if (target.kind === "boas_vindas" && target.year !== Number(base.slice(0, 4))) return null;
  const celebratedOn = target.kind === "boas_vindas" ? base : anniversaryIn(base, target.year);
  const { error: insertError } = await db
    .from("hr_celebration_posts")
    .insert({ kind: target.kind, employee_id: target.employeeId, year: target.year, celebrated_on: celebratedOn, publish_at: publishAt(publishDay(celebratedOn)) });
  // Duas pessoas abrindo ao mesmo tempo: o índice único segura, e a leitura abaixo pega o que ficou.
  if (insertError && insertError.code !== "23505") fail("criar data", insertError);
  const { data: created, error: readError } = await db
    .from("hr_celebration_posts")
    .select(POST_COLUMNS)
    .eq("kind", target.kind)
    .eq("employee_id", target.employeeId)
    .eq("year", target.year)
    .maybeSingle();
  if (readError || !created) fail("ler data", readError);
  return created as PostRow;
}

/** Dá para curtir, elogiar e comentar? Data: do dia do post até uma semana depois. Post: sempre. */
export function canInteract(post: PostRow, now: Date = new Date()): boolean {
  if (post.deleted_at) return false;
  if (post.kind === "post") return Date.parse(post.publish_at) <= now.getTime();
  return post.celebrated_on ? canInteractWithDate(post.celebrated_on, todayInBrasilia(now)) : false;
}

function assertCanInteract(post: PostRow, verb: string): void {
  if (canInteract(post)) return;
  if (post.kind === "post") throw new CelebrationError("Esta celebração ainda não foi publicada.", 409);
  throw new CelebrationError(`Dá para ${verb} no dia e na semana seguinte.`, 409);
}

function shortName(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? "Alguém";
  return `${parts[0]} ${parts[parts.length - 1]}`;
}

type UserRow = { id: string; name: string | null; department: string | null; avatar_url: string | null; photo_onedrive_url: string | null };

async function loadUsers(db: SupabaseClient, ids: string[]): Promise<Map<string, UserRow>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await db.from("users").select("id, name, department, avatar_url, photo_onedrive_url").in("id", ids);
  if (error) console.error(`[${LOG}] autores:`, error.message);
  return new Map(((data ?? []) as UserRow[]).map((row) => [row.id, row]));
}

/** Curtidas, elogios, mensagens e a equipe para marcar, de um post. */
export async function socialDetail(viewer: Viewer, post: PostRow, directory?: DirectoryPerson[]): Promise<CelebrationDetail> {
  const { db, userId, isAdmin } = viewer;
  const [likes, comments, praises, people, ownEmployee] = await Promise.all([
    db.from("hr_celebration_post_likes").select("user_id, created_at").eq("post_id", post.id).order("created_at"),
    db.from("hr_celebration_post_comments").select("id, user_id, author_employee_id, body, mentions, created_at").eq("post_id", post.id).order("created_at", { ascending: false }),
    db.from("hr_celebration_post_praises").select("praise, user_id").eq("post_id", post.id),
    directory ? Promise.resolve(directory) : loadPeopleDirectory(db, LOG),
    db.from("hr_employees").select("id").eq("user_id", userId).maybeSingle(),
  ]);
  if (likes.error || comments.error || praises.error) fail("detalhe", likes.error ?? comments.error ?? praises.error);

  const likeRows = (likes.data ?? []) as Array<{ user_id: string }>;
  const commentRows = (comments.data ?? []) as Array<{ id: string; user_id: string | null; author_employee_id: string | null; body: string; mentions: string[] | null; created_at: string }>;
  const praiseRows = (praises.data ?? []) as Array<{ praise: CelebrationPraiseKey; user_id: string }>;
  const [users, commentLikes] = await Promise.all([
    loadUsers(db, [...new Set([...likeRows.map((row) => row.user_id), ...commentRows.flatMap((row) => (row.user_id ? [row.user_id] : [])), ...praiseRows.map((row) => row.user_id)])]),
    commentRows.length
      ? db.from("hr_celebration_post_comment_likes").select("comment_id, user_id").in("comment_id", commentRows.map((row) => row.id))
      : Promise.resolve({ data: [] as Array<{ comment_id: string; user_id: string }>, error: null }),
  ]);
  const byEmployee = new Map(people.map((person) => [person.id, person]));
  const active = people.filter((person) => person.is_active);
  const faceOf = (id: string) => {
    const user = users.get(id);
    return { name: shortName(user?.name).split(" ")[0], avatarUrl: awardPhotoUrl(resolveEmployeeAvatarUrl(user?.avatar_url, user?.photo_onedrive_url), 96) };
  };
  const myEmployeeId = (ownEmployee.data?.id as string | undefined) ?? null;
  const isOwn = post.kind === "post" ? Boolean(myEmployeeId && (post.people ?? []).includes(myEmployeeId)) : post.employee_id === myEmployeeId;
  const likedRows = (commentLikes.data ?? []) as Array<{ comment_id: string; user_id: string }>;

  return {
    likes: likeRows.length + (post.feedz_likes ?? 0),
    liked: likeRows.some((row) => row.user_id === userId),
    likedBy: likeRows.map((row) => shortName(users.get(row.user_id)?.name).split(" ")[0]),
    praises: CELEBRATION_PRAISES.map(({ key }) => ({
      key,
      count: praiseRows.filter((row) => row.praise === key).length,
      mine: praiseRows.some((row) => row.praise === key && row.user_id === userId),
      people: praiseRows.filter((row) => row.praise === key).slice(0, 6).map((row) => faceOf(row.user_id)),
    })),
    comments: commentRows.map<CelebrationComment>((row) => {
      const user = row.user_id ? users.get(row.user_id) : undefined;
      const employee = row.author_employee_id ? byEmployee.get(row.author_employee_id) : undefined;
      return {
        id: row.id,
        author: {
          name: user ? shortName(user.name) : (employee?.short_name ?? "Alguém"),
          department: user?.department ?? employee?.department ?? null,
          avatarUrl: user
            ? awardPhotoUrl(resolveEmployeeAvatarUrl(user.avatar_url, user.photo_onedrive_url), 96)
            : awardPhotoUrl(employee?.avatar_url ?? null, 96),
        },
        body: row.body,
        mentions: (row.mentions ?? []).flatMap((id) => {
          const person = byEmployee.get(id);
          return person ? [{ id, name: person.short_name }] : [];
        }),
        createdAt: row.created_at,
        likes: likedRows.filter((like) => like.comment_id === row.id).length,
        liked: likedRows.some((like) => like.comment_id === row.id && like.user_id === userId),
        canDelete: isAdmin || (row.user_id !== null && row.user_id === userId),
      };
    }),
    canInteract: canInteract(post),
    isOwn,
    // O cartão para as redes é das datas de aniversário e tempo de casa.
    canShare: (post.kind === "aniversario" || post.kind === "empresa") && (isOwn || isAdmin),
    people: active.map((person) => ({ id: person.id, name: person.short_name, department: person.department, avatarUrl: awardPhotoUrl(person.avatar_url, 96) })),
  };
}

export async function toggleLike(viewer: Viewer, post: PostRow): Promise<{ likes: number; liked: boolean }> {
  assertCanInteract(post, "parabenizar");
  const match = { post_id: post.id, user_id: viewer.userId };
  const { data: removed, error } = await viewer.db.from("hr_celebration_post_likes").delete().match(match).select("user_id");
  if (error) fail("curtida", error);
  const liked = (removed ?? []).length === 0;
  if (liked) {
    const { error: insertError } = await viewer.db.from("hr_celebration_post_likes").insert(match);
    if (insertError) fail("curtida", insertError);
  }
  const { count } = await viewer.db.from("hr_celebration_post_likes").select("user_id", { count: "exact", head: true }).eq("post_id", post.id);
  return { likes: (count ?? 0) + (post.feedz_likes ?? 0), liked };
}

export async function togglePraise(viewer: Viewer, post: PostRow, praise: CelebrationPraiseKey): Promise<{ mine: boolean }> {
  assertCanInteract(post, "elogiar");
  const match = { post_id: post.id, user_id: viewer.userId, praise };
  const { data: removed, error } = await viewer.db.from("hr_celebration_post_praises").delete().match(match).select("user_id");
  if (error) fail("elogio", error);
  const mine = (removed ?? []).length === 0;
  if (mine) {
    const { error: insertError } = await viewer.db.from("hr_celebration_post_praises").insert(match);
    if (insertError) fail("elogio", insertError);
  }
  return { mine };
}

/** Publica a mensagem e devolve as pessoas marcadas que existem (para o aviso no sino). */
export async function addComment(viewer: Viewer, post: PostRow, body: string, mentions: string[]): Promise<{ id: string; mentions: string[] }> {
  assertCanInteract(post, "comentar");
  const text = body.trim();
  if (!text) throw new CelebrationError("Escreva a mensagem.", 400);
  if (text.length > CELEBRATION_COMMENT_MAX) throw new CelebrationError(`A mensagem passa de ${CELEBRATION_COMMENT_MAX} caracteres.`, 400);
  let marked = [...new Set(mentions)].slice(0, CELEBRATION_MENTIONS_MAX);
  if (marked.length) {
    const { data } = await viewer.db.from("hr_employees").select("id").in("id", marked).eq("is_active", true);
    const valid = new Set((data ?? []).map((row) => row.id as string));
    marked = marked.filter((id) => valid.has(id));
  }
  const { data: me } = await viewer.db.from("hr_employees").select("id").eq("user_id", viewer.userId).maybeSingle();
  const { data, error } = await viewer.db
    .from("hr_celebration_post_comments")
    .insert({ post_id: post.id, user_id: viewer.userId, author_employee_id: (me?.id as string | undefined) ?? null, body: text, mentions: marked })
    .select("id")
    .single();
  if (error || !data) fail("comentário", error);
  return { id: data.id as string, mentions: marked };
}

export async function deleteComment(viewer: Viewer, commentId: string): Promise<void> {
  const { data, error } = await viewer.db.from("hr_celebration_post_comments").select("user_id").eq("id", commentId).maybeSingle();
  if (error) fail("comentário", error);
  if (!data) throw new CelebrationError("Mensagem não encontrada.", 404);
  if (!viewer.isAdmin && data.user_id !== viewer.userId) throw new CelebrationError("Só quem escreveu pode apagar.", 403);
  const { error: deleteError } = await viewer.db.from("hr_celebration_post_comments").delete().eq("id", commentId);
  if (deleteError) fail("apagar comentário", deleteError);
}

export async function toggleCommentLike(viewer: Viewer, commentId: string): Promise<{ liked: boolean }> {
  const { data: comment } = await viewer.db.from("hr_celebration_post_comments").select("id").eq("id", commentId).maybeSingle();
  if (!comment) throw new CelebrationError("Mensagem não encontrada.", 404);
  const match = { comment_id: commentId, user_id: viewer.userId };
  const { data: removed, error } = await viewer.db.from("hr_celebration_post_comment_likes").delete().match(match).select("user_id");
  if (error) fail("curtida", error);
  const liked = (removed ?? []).length === 0;
  if (liked) {
    const { error: insertError } = await viewer.db.from("hr_celebration_post_comment_likes").insert(match);
    if (insertError) fail("curtida", insertError);
  }
  return { liked };
}

/** Totais (curtidas, mensagens, elogios) de vários posts, e quais o usuário curtiu. */
export async function postStats(
  db: SupabaseClient,
  ids: string[],
  userId: string,
): Promise<Map<string, { likes: number; comments: number; praises: number; liked: boolean }>> {
  const result = new Map<string, { likes: number; comments: number; praises: number; liked: boolean }>();
  for (let index = 0; index < ids.length; index += 150) {
    const chunk = ids.slice(index, index + 150);
    const [stats, mine] = await Promise.all([
      db.from("hr_celebration_post_stats").select("post_id, likes, comments, praises").in("post_id", chunk),
      db.from("hr_celebration_post_likes").select("post_id").eq("user_id", userId).in("post_id", chunk),
    ]);
    if (stats.error || mine.error) fail("totais", stats.error ?? mine.error);
    const liked = new Set((mine.data ?? []).map((row) => row.post_id as string));
    for (const row of stats.data ?? []) {
      result.set(row.post_id as string, {
        likes: Number(row.likes ?? 0),
        comments: Number(row.comments ?? 0),
        praises: Number(row.praises ?? 0),
        liked: liked.has(row.post_id as string),
      });
    }
  }
  return result;
}
