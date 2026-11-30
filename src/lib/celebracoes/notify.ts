import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { CELEB_HR_ONLY, canSeeCelebrations } from "@/lib/access-control";
import { notifyEmployees } from "@/lib/notifications/server";
import type { PostRow } from "./social";

/**
 * Avisos do mural no sino (decisão 6 de 24/11/2026): quem foi celebrado ou marcado. Nenhum e-mail
 * para a empresa. Com a trava de lançamento ligada, só avisa quem já enxerga o mural (RH e admin),
 * para o teste não chegar a ninguém de fora.
 */

const LINK = (postId: string) => `/celebracoes?p=${postId}`;

async function visibleRecipients(db: SupabaseClient, employeeIds: string[]): Promise<string[]> {
  const ids = [...new Set(employeeIds.filter(Boolean))];
  if (!ids.length || !CELEB_HR_ONLY) return ids;
  const { data, error } = await db.from("hr_employees").select("id, user_id").in("id", ids);
  if (error) {
    console.error("[celebracoes] avisos:", error);
    return [];
  }
  const userIds = (data ?? []).flatMap((row) => (row.user_id ? [row.user_id as string] : []));
  if (!userIds.length) return [];
  const { data: users } = await db.from("users").select("id, role, permissions").in("id", userIds);
  const allowed = new Set(((users ?? []) as Array<{ id: string; role: string | null; permissions: string[] | null }>).filter((user) => canSeeCelebrations(user)).map((user) => user.id));
  return (data ?? []).filter((row) => row.user_id && allowed.has(row.user_id as string)).map((row) => row.id as string);
}

async function employeeOfUser(db: SupabaseClient, userId: string): Promise<string | null> {
  const { data } = await db.from("hr_employees").select("id").eq("user_id", userId).maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

/** Marcaram você numa mensagem. */
export async function notifyCommentMentions(db: SupabaseClient, post: PostRow, mentions: string[], actorUserId: string): Promise<void> {
  if (!mentions.length) return;
  const actor = await employeeOfUser(db, actorUserId);
  const recipients = await visibleRecipients(db, mentions.filter((id) => id !== actor));
  await notifyEmployees(db, recipients, {
    kind: "celebracao_mencao",
    title: "Marcaram você numa celebração",
    body: "Abra o mural para ver a mensagem.",
    link: LINK(post.id),
    actorEmployeeId: actor,
  });
}

/** Alguém celebrou com você (conquista ou aviso para pessoas escolhidas). */
export async function notifyPostPeople(db: SupabaseClient, post: PostRow, actorEmployeeId: string | null): Promise<void> {
  if (post.audience !== "pessoas") return;
  const recipients = await visibleRecipients(db, (post.people ?? []).filter((id) => id !== actorEmployeeId));
  await notifyEmployees(db, recipients, {
    kind: "celebracao",
    title: post.topic === "aviso" ? "Um aviso no mural fala de você" : "Celebraram com você no mural",
    body: post.body ? post.body.replace(/\s+/g, " ").slice(0, 160) : null,
    link: LINK(post.id),
    actorEmployeeId,
  });
}

const DATE_TITLES: Record<"aniversario" | "empresa" | "boas_vindas", string> = {
  aniversario: "Feliz aniversário!",
  empresa: "Parabéns pelo seu tempo de casa!",
  boas_vindas: "Boas-vindas ao time!",
};

/**
 * Datas que já entraram no mural e ainda não avisaram a pessoa celebrada. Marca antes de avisar
 * (atualização condicional), para duas leituras ao mesmo tempo não mandarem dois avisos.
 */
export async function notifyDueDates(db: SupabaseClient, now: Date = new Date()): Promise<void> {
  // Em teste, as datas não avisam ninguém (nem o RH): o aviso de aniversário de verdade começa no lançamento.
  if (CELEB_HR_ONLY) return;
  const since = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await db
    .from("hr_celebration_posts")
    .select("id, kind, employee_id")
    .neq("kind", "post")
    .is("notified_at", null)
    .is("deleted_at", null)
    .lte("publish_at", now.toISOString())
    .gte("publish_at", since);
  if (error) {
    console.error("[celebracoes] datas a avisar:", error);
    return;
  }
  for (const row of (data ?? []) as Array<{ id: string; kind: "aniversario" | "empresa" | "boas_vindas"; employee_id: string }>) {
    const recipients = await visibleRecipients(db, [row.employee_id]);
    if (!recipients.length) continue;
    const { data: claimed } = await db
      .from("hr_celebration_posts")
      .update({ notified_at: now.toISOString() })
      .eq("id", row.id)
      .is("notified_at", null)
      .select("id");
    if (!claimed?.length) continue;
    await notifyEmployees(db, recipients, {
      kind: "celebracao",
      title: DATE_TITLES[row.kind],
      body: "A equipe pode te parabenizar no mural de celebrações.",
      link: LINK(row.id),
    });
  }
}
