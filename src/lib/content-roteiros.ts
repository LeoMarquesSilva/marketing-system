import Parser from "rss-parser";
import { createClient } from "@supabase/supabase-js";
import { generateText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { OPENAI_DEFAULT_MODEL, openAIGenerationOptions } from "./openai-models";
import { openAIKey } from "./openai-keys";
import { logAiUsage } from "./ai-usage-server";
import type { ContentTopic } from "./content-topics";
import {
  CONTENT_MAX_AGE_DAYS,
  getContentCutoffDate,
  getRoteiroDate,
} from "./content-utils";
import {
  buildClassifyPrompt,
  isIrrelevantResponse,
  isPressReleaseNoise,
  mapTopicAreaToLegalArea,
  parseClassifiedArea,
  shouldSkipAsIrrelevant,
  validateClassifiedArea,
} from "./content-classification";
import { buildRssQueryWithRecency } from "./content-rss";
import { BROWSER_UA, fetchArticleContent } from "./content-extraction";
import { getDepartmentsForLegalArea, LEGAL_AREAS } from "./content-areas";
import {
  buildAreaPerformanceContext,
  fetchPerformancePostsWindow,
  type AreaPerformanceContext,
} from "./content-performance";
import type { InstagramPost } from "./instagram-posts";
import { contentRoteiroWordPublicUrl } from "./content-word";
import { settingsFromRow, type GeneratorSettings } from "./content-generator/settings";
import { fetchAllPages } from "./supabase-pages";
import { collaboratorHintForArea, isLearningStale } from "./content-generator/learning";
import {
  createFollowupAlerts,
  getGeneratorSettings,
  loadGenerationContext,
  loadRelatedCandidates,
  refreshLearning,
  scoreNewsRelevance,
  writeCarousel,
} from "./content-generator/server";
import { isSameStory, rankRelatedCandidates, relatedCarouselGuidance, storyTerms } from "./content-generator/related";

/** Janela da regra "mesma notícia por outro veículo" (as manchetes repetem por umas duas semanas). */
const SAME_STORY_WINDOW_DAYS = 21;

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://placeholder.supabase.co";
const supabaseServiceKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

const RSS_BASE =
  "https://news.google.com/rss/search?hl=pt-BR&gl=BR&ceid=BR:pt-419&q=";

export function getSupabaseAdmin() {
  if (!supabaseServiceKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada.");
  }
  return createClient(supabaseUrl, supabaseServiceKey);
}

export interface RssItem {
  title: string;
  link?: string;
  contentSnippet?: string;
  isoDate?: string;
  pubDate?: string;
}

function buildRssUrl(rssQuery: string): string {
  return `${RSS_BASE}${encodeURIComponent(rssQuery)}`;
}

/** Um `rss_query` que já é uma URL http(s) é tratado como feed direto do veículo. */
export function isDirectFeedUrl(rssQuery: string): boolean {
  return /^https?:\/\//i.test(rssQuery.trim());
}

/**
 * Busca itens de um feed. Se `rssQuery` for uma URL, usa o feed direto do
 * veículo (ex.: Conjur, JOTA); caso contrário monta uma busca no Google News a
 * partir das palavras-chave. Feeds diretos ignoram o operador de recência
 * (não suportado fora do Google News).
 */
export async function fetchRssItems(
  rssQuery: string,
  monthsBack?: number
): Promise<RssItem[]> {
  const direct = isDirectFeedUrl(rssQuery);
  const url = direct
    ? rssQuery.trim()
    : buildRssUrl(buildRssQueryWithRecency(rssQuery, monthsBack));

  const parser = new Parser({
    headers: { "User-Agent": BROWSER_UA },
    timeout: 10000,
  });
  const feed = await parser.parseURL(url);
  return (feed.items ?? []).map((item) => ({
    title: item.title ?? "",
    link: item.link ?? undefined,
    contentSnippet: item.contentSnippet ?? item.content ?? undefined,
    isoDate: item.isoDate ?? undefined,
    pubDate: item.pubDate ?? undefined,
  }));
}

export function filterItems(items: RssItem[], monthsBack = 4): RssItem[] {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - monthsBack, 1);

  return items.filter((item) => {
    const title = item.title ?? "";
    const snippet = item.contentSnippet ?? "";
    const dateStr = item.isoDate ?? item.pubDate;
    if (!dateStr) return false;

    const date = new Date(dateStr);
    if (Number.isNaN(date.getTime())) return false;

    const validTitle = title.length > 10;
    const validSnippet = snippet.length > 20;
    const inRange = date >= start && date <= now;

    return validTitle && validSnippet && inRange;
  });
}

export async function resolveNewsArea(
  openai: ReturnType<typeof createOpenAI>,
  title: string,
  snippet: string,
  topicLegalArea?: string | null
): Promise<{ area: string; skip: boolean }> {
  const prompt = buildClassifyPrompt(title, snippet, topicLegalArea);

  const { text, usage } = await generateText({
    model: openai(OPENAI_DEFAULT_MODEL),
    prompt,
    ...openAIGenerationOptions(OPENAI_DEFAULT_MODEL, { reasoningEffort: "none", temperature: 0.1 }),
  });
  await logAiUsage({ feature: "gerador_area", model: OPENAI_DEFAULT_MODEL, usage });

  const rawText = text?.trim() ?? "";
  if (isIrrelevantResponse(rawText)) {
    return { area: LEGAL_AREAS[0], skip: true };
  }

  const aiArea = parseClassifiedArea(rawText);
  const topicMapped = topicLegalArea ? mapTopicAreaToLegalArea(topicLegalArea) : null;

  let finalArea = aiArea;

  if (topicMapped && topicMapped !== "Operações Legais") {
    const reestruturacaoCluster = [
      "Reestruturação",
      "Societário e Contratos",
    ] as const;

    if (
      topicMapped === "Reestruturação" &&
      reestruturacaoCluster.includes(aiArea as (typeof reestruturacaoCluster)[number])
    ) {
      finalArea = aiArea;
    } else if (topicMapped !== "Reestruturação") {
      finalArea = aiArea;
    } else {
      finalArea = topicMapped;
    }
  }

  return validateClassifiedArea(finalArea, title, snippet);
}

/**
 * Escreve o carrossel com as regras das Configurações (tom, nº de slides, CTA,
 * o que evitar) e o bloco de aprendizado da área (Instagram + equipe).
 */
export async function generateCarousel(
  openai: ReturnType<typeof createOpenAI>,
  title: string,
  snippet: string,
  link: string,
  area: string,
  learningBlock?: string,
  articleText?: string,
  settings?: GeneratorSettings,
  relatedGuidance?: string
): Promise<string> {
  return writeCarousel(openai, {
    title,
    snippet,
    link,
    area,
    articleText,
    learningBlock,
    relatedGuidance,
    settings: settings ?? (await getGeneratorSettings().catch(() => settingsFromRow(null))),
  });
}

export interface ContentRoteiro {
  id: string;
  topic_id: string;
  title: string;
  link: string | null;
  content_snippet: string | null;
  area: string;
  post: string;
  status: string;
  published_at: string | null;
  created_at: string;
  approved_by_id?: string | null;
  approved_by_name?: string | null;
  approved_at?: string | null;
  has_alterations?: boolean | null;
  alterations_notes?: string | null;
  sent_for_manager_review?: boolean | null;
  performance_hint?: string | null;
  image_url?: string | null;
  original_post?: string | null;
  edited_by_id?: string | null;
  edited_by_name?: string | null;
  edited_at?: string | null;
  reviewer_approved_at?: string | null;
  sent_to_mkt_at?: string | null;
  sent_to_mkt_by_name?: string | null;
  marketing_request_id?: string | null;
  vios_task_id?: string | null;
  /** Nota 1–5 de relevância para o boletim; null = ainda sem avaliação. */
  boletim_score?: number | null;
  boletim_scored_by_name?: string | null;
  boletim_scored_at?: string | null;
  created_by_id?: string | null;
  created_by_name?: string | null;
  source?: string | null;
  /** Quem descartou a matéria (null enquanto ela está na lista). */
  rejected_by_id?: string | null;
  rejected_by_name?: string | null;
  rejected_at?: string | null;
}

export interface UserViosTaskOption {
  id: string;
  vios_id: string;
  tarefa: string;
  area_processo: string | null;
  data_limite: string | null;
  status: string;
  already_linked: boolean;
}

/** Colunas de acompanhamento (quem escolheu, editou, descartou, enviou), sem os textos longos. */
const ROTEIRO_TRACKING_COLUMNS =
  "id, topic_id, title, link, content_snippet, area, status, published_at, created_at, approved_by_id, approved_by_name, approved_at, has_alterations, alterations_notes, sent_for_manager_review, performance_hint, image_url, edited_by_id, edited_by_name, edited_at, reviewer_approved_at, sent_to_mkt_at, sent_to_mkt_by_name, marketing_request_id, vios_task_id, boletim_score, boletim_scored_by_name, boletim_scored_at, created_by_id, created_by_name, source, rejected_by_id, rejected_by_name, rejected_at, relevance_score, relevance_reason, related_kind, related_note, related_ref";

const ROTEIRO_LIST_SELECT = `${ROTEIRO_TRACKING_COLUMNS}, post, original_post`;

/**
 * Lista leve da tela de Posts: sem `post` e `original_post` (≈1,7 MB em 60 dias).
 * O texto completo vem ao abrir o detalhe (`?contentId=`).
 */
const ROTEIRO_LITE_SELECT = ROTEIRO_TRACKING_COLUMNS;

function mergeRoteirosById(rows: ContentRoteiro[]): ContentRoteiro[] {
  const seen = new Set<string>();
  const merged: ContentRoteiro[] = [];
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    merged.push(row);
  }
  return merged;
}

export async function fetchContentRoteiros(options?: {
  status?: string;
  topic_id?: string;
  area?: string;
  areas?: string[];
  createdById?: string;
  max_age_days?: number;
  /** Sem os textos longos do post (a tela carrega o texto ao abrir o detalhe). */
  lite?: boolean;
}): Promise<ContentRoteiro[]> {
  const maxAgeDays = options?.max_age_days ?? CONTENT_MAX_AGE_DAYS;
  const since = getContentCutoffDate(maxAgeDays);

  const supabase = getSupabaseAdmin();

  const applyCommonFilters = (query: ReturnType<typeof supabase.from>) => {
    let next = query
      .select(options?.lite ? ROTEIRO_LITE_SELECT : ROTEIRO_LIST_SELECT)
      .gte("created_at", since.toISOString())
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      // Desempate estável para a paginação não pular nem repetir linhas.
      .order("id", { ascending: true });

    if (options?.status) {
      next = next.eq("status", options.status);
    }
    if (options?.topic_id) {
      next = next.eq("topic_id", options.topic_id);
    }
    return next;
  };

  // A lista passa de 1.000 linhas em 60 dias: lê em páginas (o Supabase corta em 1.000).
  type ListQuery = ReturnType<typeof applyCommonFilters>;
  const readAll = (build: () => ListQuery) =>
    fetchAllPages<ContentRoteiro>((from, to) =>
      build().range(from, to) as unknown as PromiseLike<{ data: ContentRoteiro[] | null; error: { message: string } | null }>
    );

  if (options?.area) {
    const rows = await readAll(() => applyCommonFilters(supabase.from("content_roteiros")).eq("area", options.area!));
    return rows.filter((r) => getRoteiroDate(r) >= since);
  }

  if (options?.areas && options.areas.length === 0 && !options.createdById) {
    return [];
  }

  const batches: ContentRoteiro[] = [];

  if (!options?.areas || options.areas.length > 0) {
    const areas = options?.areas;
    batches.push(
      ...(await readAll(() => {
        const query = applyCommonFilters(supabase.from("content_roteiros"));
        return areas && areas.length > 0 ? query.in("area", areas) : query;
      }))
    );
  }

  if (options?.createdById) {
    const createdById = options.createdById;
    batches.push(...(await readAll(() => applyCommonFilters(supabase.from("content_roteiros")).eq("created_by_id", createdById))));
  }

  return mergeRoteirosById(batches).filter((r) => getRoteiroDate(r) >= since);
}

export async function fetchRoteiroById(id: string): Promise<ContentRoteiro | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("content_roteiros")
    .select("id, topic_id, title, link, content_snippet, area, post, status, published_at, created_at, approved_by_id, approved_by_name, approved_at, has_alterations, alterations_notes, sent_for_manager_review, performance_hint, image_url, original_post, edited_by_id, edited_by_name, edited_at, reviewer_approved_at, sent_to_mkt_at, sent_to_mkt_by_name, marketing_request_id, vios_task_id, boletim_score, boletim_scored_by_name, boletim_scored_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data ?? null) as ContentRoteiro | null;
}

/** Nota de relevância para o boletim (1–5) ou null para limpar. */
export async function updateRoteiroBoletimScore(
  id: string,
  score: number | null,
  actor: { name: string | null }
): Promise<{ boletim_score: number | null; boletim_scored_by_name: string | null; boletim_scored_at: string | null }> {
  if (score !== null && (!Number.isInteger(score) || score < 1 || score > 5)) {
    throw new Error("A nota da newsletter deve ser um número inteiro de 1 a 5.");
  }

  const supabase = getSupabaseAdmin();
  const updates =
    score === null
      ? {
          boletim_score: null,
          boletim_scored_by_name: null,
          boletim_scored_at: null,
        }
      : {
          boletim_score: score,
          boletim_scored_by_name: actor.name,
          boletim_scored_at: new Date().toISOString(),
        };

  const { data, error } = await supabase
    .from("content_roteiros")
    .update(updates)
    .eq("id", id)
    .select("boletim_score, boletim_scored_by_name, boletim_scored_at")
    .single();
  if (error || !data) throw new Error(error?.message ?? "Não foi possível salvar a nota.");
  return data as {
    boletim_score: number | null;
    boletim_scored_by_name: string | null;
    boletim_scored_at: string | null;
  };
}

/**
 * Extrai um resumo longo da matéria para o sócio avaliar no boletim.
 * Preferimos o texto raspado da página; se o veículo bloquear, caímos no snippet.
 */
export async function fetchRoteiroArticlePreview(id: string): Promise<{
  id: string;
  title: string;
  link: string | null;
  snippet: string | null;
  excerpt: string;
  source: "article" | "snippet" | "empty";
}> {
  const roteiro = await fetchRoteiroById(id);
  if (!roteiro) throw new Error("Notícia não encontrada.");

  let excerpt = "";
  let source: "article" | "snippet" | "empty" = "empty";

  if (roteiro.link) {
    try {
      const article = await fetchArticleContent(roteiro.link);
      if (article.text.trim().length > 80) {
        excerpt = article.text.trim().slice(0, 3500);
        source = "article";
      }
    } catch {
      // Veículo pode bloquear; seguimos com o snippet.
    }
  }

  if (!excerpt && roteiro.content_snippet?.trim()) {
    excerpt = roteiro.content_snippet.trim();
    source = "snippet";
  }

  return {
    id: roteiro.id,
    title: roteiro.title,
    link: roteiro.link,
    snippet: roteiro.content_snippet,
    excerpt,
    source,
  };
}

/** Tarefas do VIOS atribuídas ao usuário (para vincular ao post). */
export async function fetchUserViosTasks(userId: string): Promise<UserViosTaskOption[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("vios_tasks")
    .select("id, vios_id, tarefa, area_processo, data_limite, status, marketing_request_id")
    .eq("assignee_id", userId)
    .eq("is_cancelled", false)
    .in("status", ["pendente", "em_andamento"])
    .order("data_limite", { ascending: true, nullsFirst: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((t) => ({
    id: t.id as string,
    vios_id: t.vios_id as string,
    tarefa: t.tarefa as string,
    area_processo: (t.area_processo as string | null) ?? null,
    data_limite: (t.data_limite as string | null) ?? null,
    status: t.status as string,
    already_linked: t.marketing_request_id != null,
  }));
}

/** Vincula (ou desvincula, com null) o post a uma tarefa do VIOS. */
export async function linkRoteiroViosTask(
  id: string,
  viosTaskId: string | null
): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("content_roteiros")
    .update({ vios_task_id: viosTaskId })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export interface ApprovalData {
  approved_by_id: string;
  approved_by_name: string;
  has_alterations?: boolean;
  alterations_notes?: string | null;
  sent_for_manager_review?: boolean;
  post?: string;
}

export interface PersistedRoteiroApproval {
  approved_by_id: string;
  approved_by_name: string;
  approved_at: string;
}

export type RoteiroStatus =
  | "aguardando_aprovacao"
  | "em_revisao"
  | "aprovado_revisor"
  | "enviado_mkt"
  | "aprovado"
  | "rejeitado";

export async function updateRoteiroStatus(
  id: string,
  status: RoteiroStatus,
  approvalData?: ApprovalData,
  postOverride?: string
): Promise<PersistedRoteiroApproval | null> {
  const supabase = getSupabaseAdmin();
  const updates: Record<string, unknown> = { status };

  if (status === "aprovado" && approvalData) {
    updates.has_alterations = approvalData.has_alterations ?? false;
    updates.alterations_notes = approvalData.alterations_notes ?? null;
    updates.sent_for_manager_review = approvalData.sent_for_manager_review ?? false;
    if (approvalData.post !== undefined) {
      updates.post = approvalData.post;
    }
  }

  // Colaborador validou e enviou ao revisor (VIOS): registra quem validou.
  if (status === "em_revisao" && approvalData) {
    // A identidade/data são reivindicadas atomicamente abaixo.
  }

  // Colaborador marcou que o revisor aprovou.
  if (status === "aprovado_revisor") {
    updates.reviewer_approved_at = new Date().toISOString();
  }

  // Matéria volta para a lista: some o registro de quem tinha descartado.
  if (status === "aguardando_aprovacao") {
    updates.rejected_by_id = null;
    updates.rejected_by_name = null;
    updates.rejected_at = null;
  }

  // Edição avulsa do texto (ex.: colaborador ajustando no modal de detalhe).
  if (postOverride !== undefined) {
    updates.post = postOverride;
  }

  const { error } = await supabase
    .from("content_roteiros")
    .update(updates)
    .eq("id", id);

  if (error) throw new Error(error.message);

  if ((status === "aprovado" || status === "em_revisao") && approvalData) {
    // Primeiro aprovador vence. Reaprovações e chamadas concorrentes nunca
    // substituem a pessoa/data que originaram a produção e o slot.
    const { error: claimError } = await supabase
      .from("content_roteiros")
      .update({
        approved_by_id: approvalData.approved_by_id,
        approved_by_name: approvalData.approved_by_name,
        approved_at: new Date().toISOString(),
      })
      .eq("id", id)
      .is("approved_by_id", null);
    if (claimError) throw new Error(claimError.message);

    const { data: persisted, error: persistedError } = await supabase
      .from("content_roteiros")
      .select("approved_by_id, approved_by_name, approved_at")
      .eq("id", id)
      .single();
    if (persistedError) throw new Error(persistedError.message);
    if (!persisted?.approved_by_id || !persisted.approved_by_name || !persisted.approved_at) {
      throw new Error("Não foi possível confirmar os dados da aprovação.");
    }
    return persisted as PersistedRoteiroApproval;
  }

  return null;
}

/** Descarta a matéria registrando quem descartou e quando (aparece em Escolhas da equipe). */
export async function rejectRoteiro(
  id: string,
  actor: { id: string; name: string | null },
): Promise<{ rejected_by_id: string; rejected_by_name: string | null; rejected_at: string }> {
  const supabase = getSupabaseAdmin();
  const rejected = {
    rejected_by_id: actor.id,
    rejected_by_name: actor.name,
    rejected_at: new Date().toISOString(),
  };
  const { error } = await supabase
    .from("content_roteiros")
    .update({ status: "rejeitado", ...rejected })
    .eq("id", id);
  if (error) throw new Error(error.message);
  return rejected;
}

/**
 * Envia o post aprovado ao marketing: cria um card no Planner
 * (marketing_requests, tipo "Post Redes Sociais") e marca o roteiro como enviado.
 */
/** Designer padrão atribuída aos posts enviados ao marketing. */
const DEFAULT_DESIGNER_NAME = "Valentina Iacovacci";

/** Soma N dias úteis (pula sábado/domingo) a uma data. */
function addBusinessDays(from: Date, days: number): Date {
  const result = new Date(from);
  let added = 0;
  while (added < days) {
    result.setDate(result.getDate() + 1);
    const dow = result.getDay();
    if (dow !== 0 && dow !== 6) added++;
  }
  return result;
}

function formatDateYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function sendRoteiroToMarketing(
  id: string,
  sender: { id?: string | null; name?: string | null },
): Promise<{ marketing_request_id: string }> {
  const supabase = getSupabaseAdmin();

  const { data: r, error: fetchErr } = await supabase
    .from("content_roteiros")
    .select("title, area, post, link, content_snippet, vios_task_id")
    .eq("id", id)
    .single();
  if (fetchErr) throw new Error(fetchErr.message);
  if (!r) throw new Error("Conteúdo de post não encontrado.");

  const description = [
    r.content_snippet ? `Notícia: ${r.content_snippet}` : null,
    r.link ? `Link da notícia: ${r.link}` : null,
    "",
    "--- Texto do post (carrossel) ---",
    r.post,
  ]
    .filter((l) => l !== null)
    .join("\n");

  // Mapeia a área jurídica para o nome de departamento usado no Planner.
  const requestingArea = getDepartmentsForLegalArea(r.area)[0] ?? r.area;

  // Designer padrão (Valentina): busca o id pelo nome, se existir.
  const { data: designer } = await supabase
    .from("users")
    .select("id, name")
    .ilike("name", DEFAULT_DESIGNER_NAME)
    .maybeSingle();

  // Prazo: 2 dias úteis às 14:00.
  const deadline = formatDateYMD(addBusinessDays(new Date(), 2));

  // Sempre o domínio público: Origin/Host da requisição pode ser o host da
  // Vercel, e o cookie de login em orqestrai.com.br não acompanha esse link.
  const wordLink = contentRoteiroWordPublicUrl(id);

  const { data: created, error: insertErr } = await supabase
    .from("marketing_requests")
    .insert({
      title: r.title,
      description,
      requesting_area: requestingArea,
      request_type: "Post Redes Sociais",
      status: "pending",
      workflow_stage: "tarefas",
      priority: "normal",
      link: wordLink,
      deadline,
      deadline_time: "14:00",
      assignee: designer?.name ?? DEFAULT_DESIGNER_NAME,
      assignee_id: designer?.id ?? null,
      solicitante: sender.name ?? null,
      solicitante_id: sender.id ?? null,
      created_by: sender.name ?? null,
      created_by_id: sender.id ?? null,
      nome_advogado: sender.name ?? null,
    })
    .select("id")
    .single();
  if (insertErr) throw new Error(insertErr.message);

  const { error: updateErr } = await supabase
    .from("content_roteiros")
    .update({
      status: "enviado_mkt",
      sent_to_mkt_at: new Date().toISOString(),
      sent_to_mkt_by_name: sender.name ?? null,
      marketing_request_id: created.id,
    })
    .eq("id", id);
  if (updateErr) throw new Error(updateErr.message);

  // Vincula a tarefa do VIOS ao card do Planner (se houver vínculo).
  if (r.vios_task_id) {
    await supabase
      .from("vios_tasks")
      .update({ marketing_request_id: created.id })
      .eq("id", r.vios_task_id as string);
  }

  return { marketing_request_id: created.id as string };
}

/**
 * Salva a edição do colaborador ("ficar com este texto"). Preserva o texto
 * original da IA e marca has_alterations quando o texto final difere do original.
 */
export async function saveRoteiroEdit(
  id: string,
  post: string,
  editor: { id?: string | null; name?: string | null }
): Promise<{ has_alterations: boolean }> {
  const supabase = getSupabaseAdmin();

  const { data: current, error: fetchErr } = await supabase
    .from("content_roteiros")
    .select("post, original_post")
    .eq("id", id)
    .single();
  if (fetchErr) throw new Error(fetchErr.message);

  // Texto da IA: o que já estava salvo como original, ou o post atual (antes desta edição).
  const aiOriginal = current?.original_post ?? current?.post ?? "";
  const hasAlterations = post.trim() !== aiOriginal.trim();

  const { error } = await supabase
    .from("content_roteiros")
    .update({
      post,
      original_post: current?.original_post ?? current?.post ?? null,
      edited_by_id: editor.id ?? null,
      edited_by_name: editor.name ?? null,
      edited_at: new Date().toISOString(),
      has_alterations: hasAlterations,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);

  return { has_alterations: hasAlterations };
}

export interface FetchPipelineOptions {
  monthsBack?: number;
  limit?: number;
  /**
   * Busca o conteúdo real da matéria (texto + capa) para cada post gerado.
   * Padrão true. Desligue para execuções mais rápidas (só título+snippet).
   */
  fetchArticle?: boolean;
  /** Para após criar N roteiros (evita execuções longas demais). */
  maxCreated?: number;
  /** Origem da execução, para o log (`cron`, `manual`, etc.). */
  trigger?: string;
}

/** Chave normalizada de título para detectar notícias repetidas (ignora veículo, acentos, pontuação). */
export function normalizeTitleKey(title: string): string {
  return (title || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+[-–|]\s+[^-–|]+$/, "") // remove sufixo " - Veículo"
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .slice(0, 12)
    .join(" ");
}

/** Embaralha (Fisher–Yates) — distribui a cota entre as fontes a cada execução. */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export async function runFetchPipeline(
  topicIds?: string[],
  topics?: ContentTopic[],
  options?: FetchPipelineOptions
): Promise<{ created: number; errors: string[]; skipped: number }> {
  const apiKey = openAIKey("conteudo");
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY_CONTEUDO não configurada.");
  }

  const openai = createOpenAI({ apiKey });
  const supabase = getSupabaseAdmin();

  const monthsBack = options?.monthsBack ?? 4;
  const limit = options?.limit ?? 20;
  const fetchArticle = options?.fetchArticle ?? true;
  const trigger = options?.trigger ?? "manual";
  const startedAt = new Date();

  // Regras das Configurações + aprendizado; o aprendizado velho é refeito antes de buscar.
  let generation = await loadGenerationContext();
  if (generation.settings.useLearning && isLearningStale(generation.learning)) {
    try {
      await refreshLearning({ trigger: "automatico" });
      generation = await loadGenerationContext();
    } catch (err) {
      console.error("[content-roteiros] não foi possível atualizar o aprendizado", err);
    }
  }
  const maxCreated = options?.maxCreated ?? generation.settings.maxPerRun;
  const minRelevance = generation.settings.minRelevance;
  let lowScore = 0;
  // "Já falamos disso?": posts do Instagram e matérias escolhidas, para comparar com cada notícia.
  const relatedCandidates = await loadRelatedCandidates().catch((err) => {
    console.error("[content-roteiros] sem histórico para comparar assuntos", err);
    return [];
  });

  let topicsToProcess: ContentTopic[];
  if (topics && topics.length > 0) {
    topicsToProcess = topics;
  } else {
    const { data } = await supabase
      .from("content_topics")
      .select("id, name, rss_query, legal_area, is_active, months_back, item_limit")
      .eq("is_active", true);
    topicsToProcess = (data ?? []) as ContentTopic[];
    if (topicIds && topicIds.length > 0) {
      topicsToProcess = topicsToProcess.filter((t) => topicIds.includes(t.id));
    }
  }

  if (topicsToProcess.length === 0) {
    throw new Error("Nenhum tema ativo para processar.");
  }

  let created = 0;
  let skipped = 0;
  const errors: string[] = [];

  // Dedupe: carrega links/títulos já existentes (janela recente) para não repetir.
  // Paginado: até 18/11/2026 lia só as primeiras 1.000 de ~2.100 linhas e a mesma
  // notícia virava carrossel de novo todo dia (373 cópias em 60 dias).
  const dedupeSince = getContentCutoffDate(120);
  const existing = await fetchAllPages<{ link: string | null; title: string | null; created_at: string }>((from, to) =>
    supabase
      .from("content_roteiros")
      .select("link, title, created_at")
      .gte("created_at", dedupeSince.toISOString())
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)
  );
  const seenLinks = new Set<string>(
    (existing ?? []).map((r) => (r.link as string | null) ?? "").filter(Boolean)
  );
  const seenTitles = new Set<string>(
    (existing ?? []).map((r) => normalizeTitleKey((r.title as string) ?? "")).filter(Boolean)
  );
  // Mesma notícia por outro veículo (título diferente): compara com as das últimas 3 semanas
  // e com as que entram nesta rodada. Ex.: a decisão da Xuxa veio pelo Migalhas e pelo Jurinews.
  const storySince = getContentCutoffDate(SAME_STORY_WINDOW_DAYS).toISOString();
  const recentStories = existing
    .filter((r) => r.created_at >= storySince && r.title)
    .map((r) => storyTerms(r.title as string));

  // Carrega o histórico de performance do Instagram uma vez e memoiza por área.
  let performancePosts: InstagramPost[] = [];
  try {
    performancePosts = await fetchPerformancePostsWindow();
  } catch {
    performancePosts = [];
  }
  const performanceCache = new Map<string, AreaPerformanceContext | null>();
  const getPerformance = (area: string): AreaPerformanceContext | null => {
    if (performancePosts.length === 0) return null;
    if (!performanceCache.has(area)) {
      performanceCache.set(area, buildAreaPerformanceContext(performancePosts, area));
    }
    return performanceCache.get(area) ?? null;
  };

  // Distribui a cota entre as fontes: embaralha a ordem e limita quantos posts
  // cada tema pode criar por execução, para um único feed não esgotar o maxCreated
  // e as fontes novas sempre serem amostradas.
  const orderedTopics = shuffle(topicsToProcess);
  const perTopicMax =
    maxCreated != null
      ? Math.max(2, Math.ceil(maxCreated / orderedTopics.length))
      : Infinity;

  topicLoop: for (const topic of orderedTopics) {
    try {
      const topicMonths = "months_back" in topic ? topic.months_back : monthsBack;
      const topicLimit = "item_limit" in topic ? topic.item_limit : limit;
      const items = await fetchRssItems(topic.rss_query, topicMonths);
      const filtered = filterItems(items, topicMonths);
      const limited = filtered.slice(0, topicLimit);

      let createdThisTopic = 0;
      for (const item of limited) {
        if (maxCreated != null && created >= maxCreated) break topicLoop;
        if (createdThisTopic >= perTopicMax) break; // próxima fonte

        try {
          const title = item.title;
          const snippet = item.contentSnippet ?? "";

          // Dedupe: pula notícia já transformada em post (mesmo link ou título).
          const titleKey = normalizeTitleKey(title);
          const linkKey = item.link ?? "";
          if ((linkKey && seenLinks.has(linkKey)) || (titleKey && seenTitles.has(titleKey))) {
            skipped++;
            continue;
          }
          const itemStory = storyTerms(title);
          if (recentStories.some((story) => isSameStory(story, itemStory))) {
            skipped++;
            continue;
          }

          // Pré-filtro barato: descarta lixo óbvio (polícia/crime/etc.) ANTES de
          // gastar chamadas de IA. Importante para feeds diretos mais amplos.
          if (shouldSkipAsIrrelevant(title, snippet)) {
            skipped++;
            continue;
          }

          // Tema de Operações Legais: descarta ruído de release corporativo (captação de
          // investimento, troca de sede, nomeação de executivo, prêmio) ANTES da
          // IA — são notícias que citam "legaltech"/"departamento jurídico" sem
          // conteúdo educativo aproveitável para o carrossel.
          if (
            mapTopicAreaToLegalArea(topic.legal_area) === "Operações Legais" &&
            isPressReleaseNoise(title, snippet)
          ) {
            skipped++;
            continue;
          }

          const rawArea = await resolveNewsArea(
            openai,
            title,
            snippet,
            topic.legal_area
          );
          if (rawArea.skip) continue;
          const area = rawArea.area;

          // Sem aprendizado ainda, cai na dica antiga (temas das legendas da área).
          const performance = getPerformance(area);
          const learningBlock = generation.learningFor(area) || performance?.promptBlock || "";

          // Nota de potencial antes de gastar IA no carrossel: abaixo da mínima, nem escreve.
          // Junto, a IA diz se já falamos disso (repetido) ou se é um desdobramento com fato novo.
          const related = rankRelatedCandidates({ title, snippet }, relatedCandidates);
          const relevance = await scoreNewsRelevance(
            openai,
            { title, snippet, area, sourceName: topic.name, learningBlock, areaGuideline: generation.settings.areaGuidelines[area] },
            related
          ).catch(() => null);
          if (relevance && relevance.score < minRelevance) {
            lowScore++;
            if (linkKey) seenLinks.add(linkKey);
            if (titleKey) seenTitles.add(titleKey);
            recentStories.push(itemStory);
            continue;
          }

          // Só agora (item aprovado) buscamos o conteúdo real — texto + capa numa
          // única requisição. Limita as buscas HTTP aos itens que viram post.
          const article = fetchArticle
            ? await fetchArticleContent(item.link)
            : { text: "", imageUrl: null };

          const imageUrl = article.imageUrl;

          const post = await generateCarousel(
            openai,
            title,
            snippet,
            item.link ?? "",
            area,
            learningBlock,
            article.text,
            generation.settings,
            relatedCarouselGuidance(relevance?.related.kind, relevance?.related.ref, relevance?.related.note)
          );

          const publishedAt = item.isoDate ?? item.pubDate;
          const { data: inserted, error: insertErr } = await supabase.from("content_roteiros").insert({
            topic_id: topic.id,
            title,
            link: item.link ?? null,
            content_snippet: snippet || null,
            area,
            post,
            status: "aguardando_aprovacao",
            published_at: publishedAt ? new Date(publishedAt).toISOString() : null,
            performance_hint: collaboratorHintForArea(generation.learning, area) ?? performance?.collaboratorHint ?? null,
            image_url: imageUrl,
            relevance_score: relevance?.score ?? null,
            relevance_reason: relevance?.reason ?? null,
            related_kind: relevance?.related.kind ?? null,
            related_ref: relevance?.related.ref ?? null,
            related_note: relevance?.related.note ?? null,
          }).select("id").single();

          if (insertErr) {
            errors.push(`${item.title}: ${insertErr.message}`);
          } else {
            created++;
            createdThisTopic++;
            // Desdobramento de assunto nosso: avisa quem fez o post original para fazer a continuação.
            if (relevance?.related.kind === "desdobramento" && inserted?.id) {
              await createFollowupAlerts({
                roteiroId: inserted.id as string,
                ref: relevance.related.ref,
                note: relevance.related.note,
              }).catch((err) => console.error("[content-roteiros] aviso de desdobramento não criado", err));
            }
            // Registra para não repetir dentro da mesma execução.
            if (linkKey) seenLinks.add(linkKey);
            if (titleKey) seenTitles.add(titleKey);
            recentStories.push(itemStory);
          }
        } catch (err) {
          errors.push(
            `${item.title}: ${err instanceof Error ? err.message : "Erro desconhecido"}`
          );
        }
      }
    } catch (err) {
      errors.push(
        `${topic.name}: ${err instanceof Error ? err.message : "Erro desconhecido"}`
      );
    }
  }

  await logFetchRun(supabase, {
    trigger,
    startedAt,
    lowScore,
    topicsProcessed: topicsToProcess.length,
    created,
    skipped,
    errors,
  });

  return { created, errors, skipped };
}

/** Registra o resultado de uma execução do pipeline (observabilidade). Best-effort. */
async function logFetchRun(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  run: {
    trigger: string;
    startedAt: Date;
    /** Matérias que ficaram abaixo da nota mínima (sem carrossel). */
    lowScore: number;
    topicsProcessed: number;
    created: number;
    skipped: number;
    errors: string[];
  }
): Promise<void> {
  try {
    await supabase.from("content_fetch_runs").insert({
      trigger: run.trigger,
      started_at: run.startedAt.toISOString(),
      finished_at: new Date().toISOString(),
      topics_processed: run.topicsProcessed,
      created: run.created,
      skipped: run.skipped,
      low_score: run.lowScore,
      error_count: run.errors.length,
      errors: run.errors.slice(0, 20),
    });
  } catch {
    // Tabela de log é opcional — nunca derruba o pipeline.
  }
}

export interface ContentFetchRun {
  id: string;
  trigger: string;
  started_at: string;
  finished_at: string | null;
  topics_processed: number;
  created: number;
  skipped: number;
  /** Abaixo da nota mínima: a IA não escreveu o carrossel. */
  low_score?: number;
  error_count: number;
  errors: string[] | null;
}

/** Últimas execuções do pipeline, para a tela de admin/diagnóstico. */
export async function fetchRecentFetchRuns(limit = 10): Promise<ContentFetchRun[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("content_fetch_runs")
    .select("id, trigger, started_at, finished_at, topics_processed, created, skipped, low_score, error_count, errors")
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data ?? []) as ContentFetchRun[];
}
