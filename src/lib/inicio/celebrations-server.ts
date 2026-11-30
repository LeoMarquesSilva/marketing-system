import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient as createSsrClient } from "@/utils/supabase/server";
import { getServerDb } from "@/lib/users-server";
import { canSeeHome, isAdminRole } from "@/lib/access-control";
import {
  CelebrationError,
  addComment,
  deleteComment,
  ensureDatePost,
  postStats,
  socialDetail,
  toggleCommentLike as toggleCommentLikeOnPost,
  toggleLike,
  togglePraise,
  type Viewer,
} from "@/lib/celebracoes/social";
import { notifyCommentMentions } from "@/lib/celebracoes/notify";
import { BIRTHDAY_ART_KINDS, type BirthdayArtKind } from "./birthday-arts";
import {
  CELEBRATION_COMMENT_MAX,
  CELEBRATION_MENTIONS_MAX,
  CELEBRATION_PRAISE_KEYS,
  CELEBRATION_WINDOW_DAYS,
  celebrationKey,
  type CelebrationDetail,
  type CelebrationTarget,
} from "./celebrations";
import { daysUntilAnniversary } from "./dates";

/**
 * Felicitações da tela inicial (aniversário e tempo de casa). Desde 24/11/2026 cada comemoração é um
 * post do mural de celebrações (`hr_celebration_posts`); aqui a tela continua falando em pessoa + tipo
 * + ano, e o post é criado na primeira vez que alguém abre ou felicita.
 */

/** Mantido com o nome antigo: as rotas da tela inicial testam `instanceof CelebrationHttpError`. */
export { CelebrationError as CelebrationHttpError };

/** Quem está logado e enxerga a tela inicial. */
async function requireViewer(): Promise<Viewer> {
  const ssr = await createSsrClient();
  const {
    data: { user },
  } = await ssr.auth.getUser();
  if (!user) throw new CelebrationError("Não autenticado.", 401);
  const db = (await getServerDb()) as SupabaseClient;
  const { data } = await db.from("users").select("id, role, permissions, is_active").eq("auth_id", user.id).maybeSingle();
  if (!data || data.is_active === false) throw new CelebrationError("Usuário não encontrado.", 404);
  const profile = data as { id: string; role: string | null; permissions: string[] | null };
  if (!canSeeHome(profile)) throw new CelebrationError("Sem acesso às felicitações.", 403);
  return { db, userId: profile.id, isAdmin: isAdminRole(profile) };
}

const targetSchema = z.object({
  employeeId: z.string().uuid("Pessoa inválida."),
  kind: z.enum(BIRTHDAY_ART_KINDS as [BirthdayArtKind, ...BirthdayArtKind[]], { message: "Tipo de comemoração inválido." }),
  year: z.number().int().min(2020).max(2100),
});
const commentSchema = targetSchema.extend({
  body: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(1, "Escreva o comentário.").max(CELEBRATION_COMMENT_MAX, `O comentário passa de ${CELEBRATION_COMMENT_MAX} caracteres.`)),
  mentions: z.array(z.string().uuid()).max(CELEBRATION_MENTIONS_MAX, `Marque até ${CELEBRATION_MENTIONS_MAX} pessoas.`).default([]),
});

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new CelebrationError(result.error.issues[0]?.message ?? "Dados inválidos.", 400);
  return result.data;
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Há quantos dias a data (aniversário ou admissão) foi comemorada, dentro da
 * janela de felicitações: 0 = hoje. Fora da janela devolve null.
 */
export function daysSinceCelebration(date: string, today: string): { daysAgo: number; year: number } | null {
  for (let daysAgo = 0; daysAgo <= CELEBRATION_WINDOW_DAYS; daysAgo += 1) {
    const day = addDays(today, -daysAgo);
    if (daysUntilAnniversary(date, day) === 0) return { daysAgo, year: Number(day.slice(0, 4)) };
  }
  return null;
}

async function postOf(viewer: Viewer, target: CelebrationTarget) {
  const post = await ensureDatePost(viewer.db, target);
  if (!post) throw new CelebrationError("A pessoa não tem essa data no cadastro.", 404);
  return post;
}

export type CelebrationCounts = { likes: number; liked: boolean; comments: number; praises: number };

/** Curtidas e comentários de várias comemorações de uma vez (chave: `celebrationKey`). */
export async function celebrationCounts(
  db: SupabaseClient,
  targets: CelebrationTarget[],
  userId: string,
): Promise<Map<string, CelebrationCounts>> {
  const result = new Map<string, CelebrationCounts>();
  if (targets.length === 0) return result;
  const { data, error } = await db
    .from("hr_celebration_posts")
    .select("id, kind, employee_id, year")
    .in("kind", [...new Set(targets.map((target) => target.kind))])
    .in("employee_id", [...new Set(targets.map((target) => target.employeeId))])
    .in("year", [...new Set(targets.map((target) => target.year))])
    .is("deleted_at", null);
  if (error) {
    console.error("[comemoracoes] contagem:", error.message);
    return result;
  }
  const posts = (data ?? []) as Array<{ id: string; kind: BirthdayArtKind; employee_id: string; year: number }>;
  if (posts.length === 0) return result;
  try {
    const stats = await postStats(db, posts.map((post) => post.id), userId);
    for (const post of posts) {
      const count = stats.get(post.id);
      if (count) result.set(celebrationKey({ employeeId: post.employee_id, kind: post.kind, year: post.year }), count);
    }
  } catch (failure) {
    console.error("[comemoracoes] contagem:", failure instanceof Error ? failure.message : failure);
  }
  return result;
}

/** Curtidas, comentários e a equipe para marcar, de uma comemoração. */
export async function getCelebration(input: unknown): Promise<CelebrationDetail> {
  const viewer = await requireViewer();
  const post = await postOf(viewer, parse(targetSchema, input));
  return socialDetail(viewer, post);
}

/** Curte ou descurte; devolve como ficou. */
export async function toggleCelebrationLike(input: unknown): Promise<{ likes: number; liked: boolean }> {
  const viewer = await requireViewer();
  return toggleLike(viewer, await postOf(viewer, parse(targetSchema, input)));
}

/** Dá ou tira um elogio (valor CIVIL) na comemoração. */
export async function toggleCelebrationPraise(input: unknown): Promise<{ mine: boolean }> {
  const viewer = await requireViewer();
  const value = parse(targetSchema.extend({ praise: z.enum(CELEBRATION_PRAISE_KEYS, { message: "Elogio inválido." }) }), input);
  return togglePraise(viewer, await postOf(viewer, value), value.praise);
}

/** Curte ou descurte uma mensagem. */
export async function toggleCommentLike(input: unknown): Promise<{ liked: boolean }> {
  const viewer = await requireViewer();
  const { id } = parse(z.object({ id: z.string().uuid("Mensagem inválida.") }), input);
  return toggleCommentLikeOnPost(viewer, id);
}

/** Publica um comentário (com as pessoas marcadas). */
export async function addCelebrationComment(input: unknown): Promise<{ id: string }> {
  const viewer = await requireViewer();
  const value = parse(commentSchema, input);
  const post = await postOf(viewer, value);
  const result = await addComment(viewer, post, value.body, value.mentions);
  await notifyCommentMentions(viewer.db, post, result.mentions, viewer.userId);
  return { id: result.id };
}

/** Apaga um comentário: o autor ou um admin. */
export async function deleteCelebrationComment(input: unknown): Promise<void> {
  const viewer = await requireViewer();
  const { id } = parse(z.object({ id: z.string().uuid("Comentário inválido.") }), input);
  await deleteComment(viewer, id);
}
