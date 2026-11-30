/**
 * Dados do banco de conteúdo (Planner › Posts) para a fila "Próximos a postar":
 * arte assinada, legenda, a matéria do Gerador (data da notícia, nota, continuação),
 * o que o Marketing marcou (validade, data, fixar/segurar) e o alcance no Instagram.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { resolveCanonicalAreaLabel } from "@/lib/ferias/filters";
import { CONTENT_BANK_REQUEST_TYPES } from "@/lib/planner-posts";
import { signRequestArt } from "@/lib/request-files/art-server";
import type { BankNewsInfo, BankPerformance, BankPrioritySetting } from "./priority";
import { bankSettingKey, type BankItemKind, type BankPriorityData, type BankRequestMeta } from "./types";
import { TEAM_MESSAGE_CHECKLIST_LABEL, isCaptionLabel, type BankCopyState } from "./copy";
import { COPY_COLUMNS, toCopyState } from "./copy-server";

type SettingRow = {
  item_kind: BankItemKind;
  item_id: string;
  validity: BankPrioritySetting["validity"];
  publish_date: string | null;
  publish_date_mode: BankPrioritySetting["publishDateMode"];
  manual: BankPrioritySetting["manual"];
  manual_at: string | null;
};

const SETTING_COLUMNS = "item_kind, item_id, validity, publish_date, publish_date_mode, manual, manual_at";

function toSetting(row: SettingRow): BankPrioritySetting {
  return {
    validity: row.validity,
    publishDate: row.publish_date,
    publishDateMode: row.publish_date_mode,
    manual: row.manual,
    manualAt: row.manual_at,
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Alcance mediano dos últimos 6 meses: geral, por formato e por área (com 3+ posts). */
async function loadPerformance(db: SupabaseClient): Promise<BankPerformance | null> {
  const since = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await db
    .from("instagram_posts")
    .select("reach, media_product_type, area")
    .gte("published_at", since)
    .not("reach", "is", null)
    .limit(1000);
  if (error || !data?.length) return null;
  const rows = data as { reach: number; media_product_type: string | null; area: string | null }[];
  const byArea = new Map<string, number[]>();
  for (const row of rows) {
    const area = resolveCanonicalAreaLabel(row.area);
    if (!area) continue;
    byArea.set(area, [...(byArea.get(area) ?? []), row.reach]);
  }
  const areaReach: Record<string, number> = {};
  for (const [area, values] of byArea) {
    const value = median(values);
    if (values.length >= 3 && value) areaReach[area] = value;
  }
  return {
    overallReach: median(rows.map((row) => row.reach)),
    reelReach: median(rows.filter((row) => row.media_product_type === "REELS").map((row) => row.reach)),
    postReach: median(rows.filter((row) => row.media_product_type !== "REELS").map((row) => row.reach)),
    areaReach,
  };
}

/** Tudo o que a aba Posts precisa para ordenar e mostrar o banco. */
export async function loadBankPriorityData(db: SupabaseClient): Promise<BankPriorityData> {
  const { data: requestData, error } = await db
    .from("marketing_requests")
    .select("id, art_image_path")
    .in("request_type", [...CONTENT_BANK_REQUEST_TYPES])
    .eq("workflow_stage", "concluido")
    .or("completion_type.is.null,completion_type.eq.design_concluido")
    .limit(300);
  if (error) throw new Error("Não foi possível carregar o banco de conteúdo.");
  const requests = (requestData ?? []) as { id: string; art_image_path: string | null }[];
  const ids = requests.map((request) => request.id);

  const [
    { data: settingData },
    { data: roteiroData },
    { data: checklistData },
    filesByRequest,
    performance,
    { data: copyData },
    { data: reelData },
  ] = await Promise.all([
    db.from("content_bank_priorities").select(SETTING_COLUMNS).limit(2000),
    ids.length
      ? db
          .from("content_roteiros")
          .select("id, marketing_request_id, title, published_at, relevance_score, related_kind, related_ref")
          .in("marketing_request_id", ids)
      : Promise.resolve({ data: [] }),
    ids.length
      ? db.from("marketing_request_checklist_items").select("request_id, label, content").in("request_id", ids).order("sort_order")
      : Promise.resolve({ data: [] }),
    signRequestArt(db, requests),
    loadPerformance(db).catch(() => null),
    db.from("content_bank_copy").select(COPY_COLUMNS).limit(2000),
    db.from("reel_deliveries").select("id, team_message").eq("status", "ready").limit(300),
  ]);

  const copy: Record<string, BankCopyState> = {};
  for (const row of (copyData ?? []) as Parameters<typeof toCopyState>[0][]) copy[bankSettingKey(row.item_kind, row.item_id)] = toCopyState(row);
  const reels: Record<string, { teamMessage: string | null }> = {};
  for (const row of (reelData ?? []) as { id: string; team_message: string | null }[]) reels[row.id] = { teamMessage: row.team_message?.trim() || null };

  const settings: Record<string, BankPrioritySetting> = {};
  for (const row of (settingData ?? []) as SettingRow[]) settings[bankSettingKey(row.item_kind, row.item_id)] = toSetting(row);

  const newsByRequest = new Map<string, BankNewsInfo>();
  const roteiroByRequest = new Map<string, string>();
  for (const row of (roteiroData ?? []) as {
    id: string;
    marketing_request_id: string;
    title: string | null;
    published_at: string | null;
    relevance_score: number | null;
    related_kind: BankNewsInfo["relatedKind"];
    related_ref: { title?: string | null; date?: string | null } | null;
  }[]) {
    roteiroByRequest.set(row.marketing_request_id, row.id);
    newsByRequest.set(row.marketing_request_id, {
      newsDate: row.published_at,
      newsTitle: row.title,
      relevanceScore: row.relevance_score,
      relatedKind: row.related_kind,
      relatedTitle: row.related_ref?.title ?? null,
      relatedDate: row.related_ref?.date ?? null,
    });
  }

  const captions = new Map<string, string>();
  const teamMessages = new Map<string, string>();
  for (const item of (checklistData ?? []) as { request_id: string; label: string; content: string | null }[]) {
    const content = item.content?.trim();
    if (!content) continue;
    if (isCaptionLabel(item.label) && !captions.has(item.request_id)) captions.set(item.request_id, content);
    if (item.label === TEAM_MESSAGE_CHECKLIST_LABEL && !teamMessages.has(item.request_id)) teamMessages.set(item.request_id, content);
  }

  const requestMeta: Record<string, BankRequestMeta> = {};
  for (const id of ids) {
    requestMeta[id] = {
      news: newsByRequest.get(id) ?? null,
      roteiroId: roteiroByRequest.get(id) ?? null,
      caption: captions.get(id) ?? null,
      teamMessage: teamMessages.get(id) ?? null,
      files: filesByRequest.get(id) ?? [],
    };
  }
  return { settings, requests: requestMeta, reels, copy, performance };
}

export const bankPriorityUpdateSchema = z
  .object({
    kind: z.enum(["request", "reel"]),
    id: z.string().uuid(),
    validity: z.enum(["atemporal", "data"]).nullable().optional(),
    publishDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
      .nullable()
      .optional(),
    publishDateMode: z.enum(["no_dia", "ate"]).nullable().optional(),
    manual: z.enum(["fixado", "segurado"]).nullable().optional(),
  })
  .strict();

export type BankPriorityUpdate = z.infer<typeof bankPriorityUpdateSchema>;

/** Grava o que o Marketing marcou; campo ausente fica como estava. Devolve a marcação final. */
export async function saveBankPriority(
  db: SupabaseClient,
  input: BankPriorityUpdate,
  actor: { id: string | null; name: string | null },
): Promise<BankPrioritySetting> {
  const { data: current } = await db
    .from("content_bank_priorities")
    .select(SETTING_COLUMNS)
    .eq("item_kind", input.kind)
    .eq("item_id", input.id)
    .maybeSingle();
  const before = current ? toSetting(current as SettingRow) : null;

  const validity = input.validity !== undefined ? input.validity : (before?.validity ?? null);
  const keepDate = validity === "data";
  const publishDate = keepDate ? (input.publishDate !== undefined ? input.publishDate : (before?.publishDate ?? null)) : null;
  const publishDateMode = keepDate
    ? input.publishDateMode !== undefined
      ? input.publishDateMode
      : (before?.publishDateMode ?? null)
    : null;
  if (validity === "data" && (!publishDate || !publishDateMode)) {
    throw new Error("Escolha a data e se o post sai no dia ou até o dia.");
  }
  const manual = input.manual !== undefined ? input.manual : (before?.manual ?? null);
  const manualAt = manual ? (manual === before?.manual ? before.manualAt : new Date().toISOString()) : null;

  const { data, error } = await db
    .from("content_bank_priorities")
    .upsert(
      {
        item_kind: input.kind,
        item_id: input.id,
        validity,
        publish_date: publishDate,
        publish_date_mode: publishDateMode,
        manual,
        manual_at: manualAt,
        updated_by_id: actor.id,
        updated_by_name: actor.name,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "item_kind,item_id" },
    )
    .select(SETTING_COLUMNS)
    .single();
  if (error || !data) throw new Error("Não foi possível salvar a prioridade.");
  return toSetting(data as SettingRow);
}
