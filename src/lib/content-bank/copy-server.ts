/**
 * Legenda e mensagem do grupo da equipe para o banco de conteúdo (Planner › Posts).
 * A IA lê a arte (slides na ordem, capa primeiro) e escreve pelos dois guias do
 * Marketing. Post: os textos ficam no checklist da tarefa. Reel: a legenda vem da
 * Aprovação de Reels e aqui sai só a mensagem (reel_deliveries.team_message).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createOpenAI } from "@ai-sdk/openai";
import { generateObject, type FilePart, type ImagePart, type TextPart } from "ai";
import { z } from "zod";
import { resolveCanonicalAreaLabel } from "@/lib/ferias/filters";
import { openAIKey } from "@/lib/openai-keys";
import { openAIGenerationOptions } from "@/lib/openai-models";
import { CONTENT_BANK_REQUEST_TYPES, REEL_REQUEST_TYPE } from "@/lib/planner-posts";
import { signRequestArt } from "@/lib/request-files/art-server";
import { REEL_DELIVERIES_BUCKET, reelCreditLine } from "@/lib/reel-deliveries/domain";
import {
  CAPTION_CHECKLIST_LABEL,
  POST_TYPE_VALUES,
  TEAM_MESSAGE_CHECKLIST_LABEL,
  creditLine,
  ensureLinksBlock,
  isCaptionLabel,
  postTypeInfo,
  publicRole,
  stripDashes,
  type BankCopyState,
  type CreditPerson,
  type PostType,
} from "./copy";
import { GUIA_LEGENDAS, GUIA_MENSAGEM_GRUPO } from "./copy-guides";
import { approvedCaptionsBlock } from "./copy-examples";
import { logAiUsage } from "@/lib/ai-usage-server";
import type { BankItemKind } from "./types";

export class BankCopyError extends Error {
  constructor(
    message: string,
    public status = 500,
  ) {
    super(message);
  }
}

export const MODEL_ID = process.env.OPENAI_POSTS_MODEL?.trim() || process.env.OPENAI_REELS_MODEL?.trim() || "gpt-5.6-terra";
const LOCK_MS = 3 * 60 * 1000;
const MAX_IMAGES = 10;

export const bankCopyRequestSchema = z
  .object({
    kind: z.enum(["request", "reel"]),
    id: z.string().uuid(),
    /** auto: só o que falta; legenda / mensagem / tudo: refaz. */
    mode: z.enum(["auto", "legenda", "mensagem", "tudo"]).default("auto"),
    instruction: z.string().trim().max(500).optional(),
    postType: z.enum(POST_TYPE_VALUES).optional(),
  })
  .strict();

export const bankCopyUpdateSchema = z
  .object({
    kind: z.enum(["request", "reel"]),
    id: z.string().uuid(),
    caption: z.string().max(4000).optional(),
    message: z.string().max(3000).optional(),
    postType: z.enum(POST_TYPE_VALUES).optional(),
  })
  .strict();

export type BankCopyRequest = z.infer<typeof bankCopyRequestSchema>;
export type BankCopyUpdate = z.infer<typeof bankCopyUpdateSchema>;

export type { BankCopyState } from "./copy";

export interface BankCopyResult {
  state: BankCopyState | null;
  caption: string | null;
  message: string | null;
}

type CopyRow = {
  item_kind: BankItemKind;
  item_id: string;
  post_type: string | null;
  status: BankCopyState["status"];
  error: string | null;
  notes: string | null;
  caption_generated_at: string | null;
  message_generated_at: string | null;
  updated_by_name: string | null;
  updated_at: string;
};

export const COPY_COLUMNS =
  "item_kind, item_id, post_type, status, error, notes, caption_generated_at, message_generated_at, updated_by_name, updated_at";

export function toCopyState(row: CopyRow): BankCopyState {
  return {
    status: row.status,
    postType: (postTypeInfo(row.post_type)?.value ?? null) as PostType | null,
    error: row.error,
    notes: row.notes,
    captionGeneratedAt: row.caption_generated_at,
    messageGeneratedAt: row.message_generated_at,
    updatedByName: row.updated_by_name,
    updatedAt: row.updated_at,
  };
}

async function readCopyRow(db: SupabaseClient, kind: BankItemKind, id: string): Promise<CopyRow | null> {
  const { data } = await db.from("content_bank_copy").select(COPY_COLUMNS).eq("item_kind", kind).eq("item_id", id).maybeSingle();
  return (data as CopyRow | null) ?? null;
}

async function writeCopyRow(db: SupabaseClient, kind: BankItemKind, id: string, patch: Partial<Omit<CopyRow, "item_kind" | "item_id">>): Promise<CopyRow> {
  const { data, error } = await db
    .from("content_bank_copy")
    .upsert({ item_kind: kind, item_id: id, updated_at: new Date().toISOString(), ...patch }, { onConflict: "item_kind,item_id" })
    .select(COPY_COLUMNS)
    .single();
  if (error || !data) throw new BankCopyError("Não foi possível salvar o estado dos textos.");
  return data as CopyRow;
}

/** Marca "gerando"; se outra pessoa começou há menos de 3 min, não gera de novo. */
async function claim(db: SupabaseClient, kind: BankItemKind, id: string, actorName: string | null): Promise<void> {
  const current = await readCopyRow(db, kind, id);
  if (current?.status === "gerando" && Date.now() - new Date(current.updated_at).getTime() < LOCK_MS) {
    throw new BankCopyError("Os textos deste item já estão sendo gerados. Aguarde um instante.", 409);
  }
  await writeCopyRow(db, kind, id, { status: "gerando", error: null, updated_by_name: actorName });
}

export function openai() {
  const key = openAIKey("conteudo");
  if (!key) throw new BankCopyError("A chave de IA não está configurada.", 503);
  return createOpenAI({ apiKey: key });
}

const outputSchema = z.object({
  tipo: z.enum(POST_TYPE_VALUES),
  legenda: z.string().nullable(),
  mensagem_grupo: z.string().nullable(),
  observacoes: z.string(),
});

const TYPES_HELP = [
  "carrossel_juridico: carrossel que explica tema, decisão ou lei",
  "imagem_unica_juridica: uma imagem só com conteúdo jurídico",
  "institucional: anúncio, lançamento ou recado do escritório",
  "reconhecimento: ranking, premiação, selo",
  "artigo: artigo, livro ou produção acadêmica de alguém do escritório, inclusive podcast, entrevista ou live em que a pessoa comenta esse trabalho",
  "curso: curso, aula ou corpo docente",
  "congresso_antes / congresso_depois: congresso ou evento externo que ainda vai acontecer / que já aconteceu",
  "evento_interno: evento em que a equipe esteve (PE27, festa, workshop)",
  "cafe_com_cultura: edição do Café com Cultura",
  "projeto_social: ação social",
  "data_comemorativa: Dia do Advogado, Dia do Professor, aniversário etc.",
  "cultura_pessoas: promoção, aniversário de empresa, comitê, RH",
  "reels_juridico / reels_institucional: Reels com explicação jurídica / Reels de evento, bastidores ou melhores momentos",
].join("\n");

function systemPrompt(): string {
  return `Você escreve os textos de publicação do Bismarchi | Pires Sociedade de Advogados para o Marketing.

A ARTE ANEXADA É A FONTE PRINCIPAL: leia todos os slides na ordem (a capa vem primeiro) e entenda o que o post diz. Use também o contexto do pedido. Não invente fatos, números, datas, decisões, nomes ou cargos que não estejam na arte, na fala ou no contexto.

1. Campo "tipo": classifique a publicação pelo que a arte mostra. Opções:
${TYPES_HELP}
Se o Marketing já informou o tipo, use esse.

2. Campo "legenda": só se pedirem; senão devolva null. Siga o GUIA DE LEGENDAS abaixo no formato do tipo e o estilo das LEGENDAS APROVADAS PELO MARKETING (no fim). Regras que não podem falhar: a linha de autoria ("Por: ...", exatamente como fornecida) SÓ em conteúdo jurídico (carrossel jurídico, imagem única jurídica); nos outros tipos (artigo, podcast, entrevista, congresso, curso, reconhecimento, institucional, eventos, cultura) NÃO existe linha "Por:": a pessoa aparece no texto com o papel no escritório e o nome como está na arte (ex.: "Nosso sócio Dr. Wagner Armani", "nossa advogada Dra. ..."); "🕑 Tempo de leitura" só em carrossel jurídico; o CTA "Ficou com alguma dúvida? Clique no link da bio e fale com nossa equipe." só em conteúdo jurídico; antes das hashtags, três linhas só com "." e a linha "Hashtags:", depois de 8 a 13 hashtags em minúsculas numa linha (#bismarchipires primeiro e #campinas #sp no fim); sem travessões; parágrafos curtos; abaixo de 2.200 caracteres. A legenda complementa a arte: não copie os slides.
Como escrever bem (o Marketing reescreveu legendas que saíram secas):
- A primeira frase é o gancho e fala do TEMA (o assunto, o problema, a decisão), não começa pelo nome da pessoa nem por "Temos orgulho".
- Desenvolva: depois de apresentar o fato e quem participa, escreva um parágrafo sobre o que o conteúdo aborda e outro sobre por que isso importa na prática (empresas, mercado, gestão). Pode falar em termos gerais do tema; não invente fatos, números, decisões ou cargos.
- Post sobre episódio, vídeo ou live: feche com a disponibilidade ("O episódio está disponível no YouTube e Spotify.") e, em outra linha, "Confira pelos links disponíveis na bio."
- Hashtags do tema, da área e, quando o post é sobre uma pessoa, o nome dela sem espaços (ex.: #wagnerarmani). Não use hashtag de plataforma ou formato genérico (#youtube, #spotify, #instagram, #podcast, #video).

3. Campo "mensagem_grupo": só se pedirem; senão devolva null. Siga o GUIA DE MENSAGENS PARA O GRUPO abaixo: abertura do tipo, no máximo duas frases sobre o tema, crédito só quando o guia pede ("Conteúdo elaborado pelo/pela ..." em post jurídico, "Vídeo apresentado pelo/pela ..." em Reels, com o tratamento, o nome e a área exatamente como na linha de autoria, sem "Por:"; em artigo, podcast, participação, congresso, curso e eventos NÃO há linha de crédito: a pessoa já aparece no texto, como nos exemplos do guia), o pedido para curtir, comentar e compartilhar, e terminar EXATAMENTE com as duas linhas "Instagram: [INSERIR LINK]" e "LinkedIn: [INSERIR LINK]" (o Marketing cola os links). Sem hashtags, sem travessões, de 70 a 140 palavras.

4. Campo "observacoes": só se houver algo para o Marketing conferir antes de publicar; senão, string vazia. Quando o contexto trouxer o texto do carrossel (o Word do post), compare slide a slide com a arte e aponte, citando o slide, erro de digitação, palavra trocada, frase cortada ou dado divergente (nome, número, data). Aponte também nome na arte diferente da linha de autoria ou dúvida de tempo verbal (evento que já aconteceu ou não). Seja curto e concreto.

=== GUIA DE LEGENDAS ===
${GUIA_LEGENDAS}

=== GUIA DE MENSAGENS PARA O GRUPO ===
${GUIA_MENSAGEM_GRUPO}

=== LEGENDAS APROVADAS PELO MARKETING (siga o estilo e a estrutura; os fatos de cada post vêm da arte) ===
${approvedCaptionsBlock()}`;
}

type Instructions = { wantCaption: boolean; wantMessage: boolean; postType?: PostType; instruction?: string };

function instructionsBlock({ wantCaption, wantMessage, postType, instruction }: Instructions): string {
  return [
    `Escrever agora: legenda = ${wantCaption ? "SIM" : "NÃO (devolva null)"}; mensagem do grupo = ${wantMessage ? "SIM" : "NÃO (devolva null)"}.`,
    postType ? `Tipo informado pelo Marketing: ${postType}.` : null,
    instruction ? `Pedido de quem revisa (siga sem quebrar os guias): ${instruction}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

async function runModel(parts: Array<TextPart | ImagePart | FilePart>, log: { refKind: BankItemKind; refId: string; actorName: string | null }) {
  const { object, usage } = await generateObject({
    model: openai()(MODEL_ID),
    schema: outputSchema,
    schemaName: "textos_publicacao",
    system: systemPrompt(),
    messages: [{ role: "user", content: parts }],
    ...openAIGenerationOptions(MODEL_ID, { reasoningEffort: "medium", temperature: 0.4 }),
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(110_000),
  });
  await logAiUsage({ feature: "textos_publicacao", model: MODEL_ID, usage, refKind: log.refKind, refId: log.refId, actorName: log.actorName });
  return object;
}

/**
 * Autor(es) com o tratamento do RH (gênero, cargo, OAB). Post usa o nome completo
 * (como na assinatura da arte); reel usa o nome curto, igual à legenda da Aprovação de Reels.
 */
export async function creditFor(
  db: SupabaseClient,
  people: { userId: string | null; name: string }[],
  area: string,
  options: { short?: boolean } = {},
): Promise<string> {
  const ids = people.map((person) => person.userId).filter((id): id is string => Boolean(id));
  const { data } = ids.length
    ? await db.from("hr_employees").select("user_id, full_name, gender, position, oab_number").in("user_id", ids)
    : { data: [] };
  const byUser = new Map(((data ?? []) as { user_id: string; full_name: string | null; gender: string | null; position: string | null; oab_number: string | null }[]).map((row) => [row.user_id, row]));
  const credit: CreditPerson[] = people.map((person) => {
    const employee = person.userId ? byUser.get(person.userId) : undefined;
    return {
      name: person.name,
      gender: employee?.gender ?? null,
      position: employee?.position ?? null,
      oab: employee?.oab_number ?? null,
    };
  });
  return options.short ? reelCreditLine(credit, area) : creditLine(credit, area);
}

/** A linha "Por: …" de uma legenda já aprovada: a mensagem credita igual à legenda. */
export function creditFromCaption(caption: string | null | undefined): string | null {
  const match = caption?.match(/^\s*Por:\s*(.+\|\s*BP\s*-\s*.+?)\s*$/im);
  return match ? `Por: ${match[1].trim()}` : null;
}

function areaLabel(area: string | null | undefined): string {
  return resolveCanonicalAreaLabel(area) ?? area?.trim() ?? "Institucional";
}

function cleanText(text: string | null): string | null {
  const value = text?.trim();
  return value ? stripDashes(value) : null;
}

type ChecklistRow = { id: string; label: string; content: string | null; sort_order: number };

async function saveChecklistText(db: SupabaseClient, requestId: string, rows: ChecklistRow[], existing: ChecklistRow | undefined, label: string, text: string) {
  if (existing) {
    const { error } = await db.from("marketing_request_checklist_items").update({ content: text }).eq("id", existing.id);
    if (error) throw new BankCopyError("Não foi possível salvar o texto no card.");
    return;
  }
  const sortOrder = rows.reduce((max, row) => Math.max(max, row.sort_order), -1) + 1;
  const { error } = await db
    .from("marketing_request_checklist_items")
    .insert({ request_id: requestId, label, content: text, sort_order: sortOrder, completed_at: new Date().toISOString() });
  if (error) throw new BankCopyError("Não foi possível salvar o texto no card.");
}

// ── Post (tarefa do Planner) ─────────────────────────────────────────────────

type RequestRow = {
  id: string;
  title: string;
  description: string | null;
  request_type: string | null;
  requesting_area: string | null;
  solicitante_id: string | null;
  solicitante: string | null;
  nome_advogado: string | null;
  art_image_path: string | null;
};

async function loadRequestTexts(db: SupabaseClient, id: string) {
  const { data } = await db.from("marketing_request_checklist_items").select("id, label, content, sort_order").eq("request_id", id).order("sort_order");
  const rows = (data ?? []) as ChecklistRow[];
  const captionRow = rows.find((row) => isCaptionLabel(row.label));
  const messageRow = rows.find((row) => row.label === TEAM_MESSAGE_CHECKLIST_LABEL);
  return { rows, captionRow, messageRow };
}

async function generateForRequest(db: SupabaseClient, input: BankCopyRequest, actorName: string | null): Promise<BankCopyResult> {
  const { data } = await db
    .from("marketing_requests")
    .select("id, title, description, request_type, requesting_area, solicitante_id, solicitante, nome_advogado, art_image_path")
    .eq("id", input.id)
    .maybeSingle();
  const request = data as RequestRow | null;
  if (!request) throw new BankCopyError("Tarefa não encontrada.", 404);
  if (!CONTENT_BANK_REQUEST_TYPES.includes(request.request_type as (typeof CONTENT_BANK_REQUEST_TYPES)[number])) {
    throw new BankCopyError("Os textos são gerados só para posts e reels do Planner.", 400);
  }

  const { rows, captionRow, messageRow } = await loadRequestTexts(db, request.id);
  const hasCaption = Boolean(captionRow?.content?.trim());
  const hasMessage = Boolean(messageRow?.content?.trim());
  const wantCaption = input.mode === "legenda" || input.mode === "tudo" || (input.mode === "auto" && !hasCaption);
  const wantMessage = input.mode === "mensagem" || input.mode === "tudo" || (input.mode === "auto" && !hasMessage);
  if (!wantCaption && !wantMessage) {
    const current = await readCopyRow(db, "request", request.id);
    const row = current ?? (await writeCopyRow(db, "request", request.id, { status: "pronto", updated_by_name: actorName }));
    return { state: toCopyState(row), caption: captionRow?.content ?? null, message: messageRow?.content ?? null };
  }

  const files = (await signRequestArt(db, [request])).get(request.id) ?? [];
  const images = files.filter((file) => file.contentType?.startsWith("image/")).slice(0, MAX_IMAGES);
  const pdf = images.length ? null : files.find((file) => file.contentType === "application/pdf");
  if (!images.length && !pdf) {
    throw new BankCopyError("Sem arte no sistema: suba a arte no card para gerar os textos.", 409);
  }

  await claim(db, "request", request.id, actorName);
  try {
    const area = areaLabel(request.requesting_area);
    const { data: author } = request.solicitante_id
      ? await db.from("users").select("id, name").eq("id", request.solicitante_id).maybeSingle()
      : { data: null };
    const lawyerName = request.nome_advogado?.trim();
    const sameAsRequester = !lawyerName || lawyerName.toLowerCase() === (author?.name ?? "").toLowerCase();
    // Cargo do RH: post sobre a pessoa a apresenta pelo papel ("Nosso sócio ...") em vez da linha "Por:".
    const { data: personHr } =
      sameAsRequester && author?.id
        ? await db.from("hr_employees").select("position, gender").eq("user_id", author.id).maybeSingle()
        : { data: null };
    const hr = personHr as { position: string | null; gender: string | null } | null;
    const personRole = publicRole(hr?.position, hr?.gender);
    // Legenda já aprovada manda no crédito; sem ela, o tratamento e o nome vêm do RH.
    const credit =
      (!wantCaption && creditFromCaption(captionRow?.content)) ||
      (await creditFor(
        db,
        [sameAsRequester ? { userId: author?.id ?? null, name: author?.name ?? request.solicitante ?? "Equipe Bismarchi | Pires" } : { userId: null, name: lawyerName! }],
        area,
      ));

    const { data: roteiro } = await db
      .from("content_roteiros")
      .select("title, link, published_at, post")
      .eq("marketing_request_id", request.id)
      .maybeSingle();
    const slideTexts = rows
      .filter((row) => /texto/i.test(row.label) && row.content?.trim())
      .map((row) => `${row.label}: ${row.content!.trim()}`)
      .join("\n");
    const current = await readCopyRow(db, "request", request.id);
    const postType = input.postType ?? (input.mode === "auto" ? undefined : ((current?.post_type as PostType | null) ?? undefined));

    const context = [
      `Pedido no Planner: ${request.request_type}. Área: ${area}.`,
      `Linha de autoria (use exatamente, só em conteúdo jurídico; o tratamento vem do cadastro do RH): ${credit}`,
      personRole ? `Papel da pessoa no escritório (para apresentá-la no texto dos outros tipos, ex.: "Nosso ${personRole}"): ${personRole}` : null,
      `Título do pedido: ${request.title}`,
      request.description?.trim() ? `Descrição do pedido: ${request.description.trim().slice(0, 1500)}` : null,
      roteiro ? `Notícia de origem (Gerador de conteúdo): ${roteiro.title}${roteiro.published_at ? ` (${String(roteiro.published_at).slice(0, 10)})` : ""}${roteiro.link ? `, ${roteiro.link}` : ""}` : null,
      roteiro?.post ? `Texto do carrossel escrito no Gerador (pode ter mudado na arte final, que manda):\n${String(roteiro.post).slice(0, 4000)}` : null,
      slideTexts ? `Texto das telas no card:\n${slideTexts.slice(0, 4000)}` : null,
      hasCaption && !wantCaption ? `Legenda já aprovada (não reescreva; use como base para a mensagem):\n${captionRow!.content!.trim()}` : null,
      `Arte anexada: ${images.length ? `${images.length} imagem(ns), na ordem do post` : "PDF do post"}.`,
      instructionsBlock({ wantCaption, wantMessage, postType, instruction: input.instruction }),
    ]
      .filter(Boolean)
      .join("\n\n");

    const parts: Array<TextPart | ImagePart | FilePart> = [{ type: "text", text: context }];
    for (const image of images) parts.push({ type: "image", image: new URL(image.url) });
    if (pdf) {
      const response = await fetch(pdf.url);
      if (!response.ok) throw new BankCopyError("Não foi possível ler o PDF da arte.");
      parts.push({ type: "file", data: new Uint8Array(await response.arrayBuffer()), mediaType: "application/pdf", filename: pdf.name });
    }

    const output = await runModel(parts, { refKind: "request", refId: request.id, actorName });
    const caption = wantCaption ? cleanText(output.legenda) : null;
    const message = wantMessage ? (cleanText(output.mensagem_grupo) ? ensureLinksBlock(cleanText(output.mensagem_grupo)!) : null) : null;
    if (wantCaption && !caption) throw new BankCopyError("A IA não devolveu a legenda. Tente de novo.");
    if (wantMessage && !message) throw new BankCopyError("A IA não devolveu a mensagem do grupo. Tente de novo.");

    if (caption) await saveChecklistText(db, request.id, rows, captionRow, CAPTION_CHECKLIST_LABEL, caption);
    if (message) {
      const fresh = caption && !captionRow ? (await loadRequestTexts(db, request.id)).rows : rows;
      await saveChecklistText(db, request.id, fresh, messageRow, TEAM_MESSAGE_CHECKLIST_LABEL, message);
    }
    const now = new Date().toISOString();
    const row = await writeCopyRow(db, "request", request.id, {
      status: "pronto",
      error: null,
      post_type: postType ?? output.tipo,
      notes: output.observacoes.trim() || null,
      ...(caption ? { caption_generated_at: now } : {}),
      ...(message ? { message_generated_at: now } : {}),
      updated_by_name: actorName,
    });
    return { state: toCopyState(row), caption: caption ?? captionRow?.content ?? null, message: message ?? messageRow?.content ?? null };
  } catch (error) {
    const message = error instanceof BankCopyError ? error.message : "A IA não conseguiu gerar os textos agora.";
    console.error("[banco/textos] post", request.id, error);
    await writeCopyRow(db, "request", request.id, { status: "falhou", error: message, updated_by_name: actorName }).catch(() => undefined);
    throw error instanceof BankCopyError ? error : new BankCopyError(message, 502);
  }
}

// ── Reel (Aprovação de Reels) ────────────────────────────────────────────────

type ReelRow = {
  id: string;
  area: string;
  cover_title: string | null;
  cover_subtitle: string | null;
  caption: string | null;
  transcript: string | null;
  team_message: string | null;
  cover_path: string | null;
};

async function generateForReel(db: SupabaseClient, input: BankCopyRequest, actorName: string | null): Promise<BankCopyResult> {
  if (input.mode === "legenda") throw new BankCopyError("A legenda do reel é escrita na Aprovação de Reels.", 400);
  const { data } = await db
    .from("reel_deliveries")
    .select("id, area, cover_title, cover_subtitle, caption, transcript, team_message, cover_path")
    .eq("id", input.id)
    .maybeSingle();
  const reel = data as ReelRow | null;
  if (!reel) throw new BankCopyError("Reel não encontrado.", 404);

  const wantMessage = input.mode !== "auto" || !reel.team_message?.trim();
  if (!wantMessage) {
    const current = await readCopyRow(db, "reel", reel.id);
    const row = current ?? (await writeCopyRow(db, "reel", reel.id, { status: "pronto", updated_by_name: actorName }));
    return { state: toCopyState(row), caption: reel.caption, message: reel.team_message };
  }
  if (!reel.transcript?.trim() && !reel.caption?.trim()) {
    throw new BankCopyError("O reel ainda não tem legenda nem transcrição para a IA ler.", 409);
  }

  await claim(db, "reel", reel.id, actorName);
  try {
    const area = areaLabel(reel.area);
    const { data: participants } = await db
      .from("reel_delivery_participants")
      .select("user_id, user_name")
      .eq("delivery_id", reel.id)
      .order("created_at");
    const credit =
      creditFromCaption(reel.caption) ??
      (await creditFor(
        db,
        ((participants ?? []) as { user_id: string; user_name: string }[]).map((p) => ({ userId: p.user_id, name: p.user_name })),
        area,
        { short: true },
      ));
    const current = await readCopyRow(db, "reel", reel.id);
    const postType = input.postType ?? ((current?.post_type as PostType | null) ?? undefined);
    const context = [
      `Reels da área ${area}. Quem aparece (use exatamente o tratamento, o nome e a área desta linha): ${credit}`,
      reel.cover_title ? `Capa: ${reel.cover_title}${reel.cover_subtitle ? ` / ${reel.cover_subtitle}` : ""}` : null,
      reel.caption?.trim() ? `Legenda já escrita (não reescreva; use como base):\n${reel.caption.trim()}` : null,
      reel.transcript?.trim() ? `Transcrição da fala:\n${reel.transcript.trim().slice(0, 6000)}` : "O vídeo não tem fala transcrita: trate como registro visual.",
      "O tipo deve ser reels_juridico ou reels_institucional.",
      instructionsBlock({ wantCaption: false, wantMessage: true, postType, instruction: input.instruction }),
    ]
      .filter(Boolean)
      .join("\n\n");
    const parts: Array<TextPart | ImagePart | FilePart> = [{ type: "text", text: context }];
    if (reel.cover_path) {
      const { data: signed } = await db.storage.from(REEL_DELIVERIES_BUCKET).createSignedUrl(reel.cover_path, 60 * 60);
      if (signed?.signedUrl) parts.push({ type: "image", image: new URL(signed.signedUrl) });
    }

    const output = await runModel(parts, { refKind: "reel", refId: reel.id, actorName });
    const message = cleanText(output.mensagem_grupo) ? ensureLinksBlock(cleanText(output.mensagem_grupo)!) : null;
    if (!message) throw new BankCopyError("A IA não devolveu a mensagem do grupo. Tente de novo.");
    const { error } = await db.from("reel_deliveries").update({ team_message: message }).eq("id", reel.id);
    if (error) throw new BankCopyError("Não foi possível salvar a mensagem do reel.");
    const tipo = postTypeInfo(output.tipo)?.reel ? output.tipo : "reels_juridico";
    const row = await writeCopyRow(db, "reel", reel.id, {
      status: "pronto",
      error: null,
      post_type: postType ?? tipo,
      notes: output.observacoes.trim() || null,
      message_generated_at: new Date().toISOString(),
      updated_by_name: actorName,
    });
    return { state: toCopyState(row), caption: reel.caption, message };
  } catch (error) {
    const message = error instanceof BankCopyError ? error.message : "A IA não conseguiu gerar a mensagem agora.";
    console.error("[banco/textos] reel", reel.id, error);
    await writeCopyRow(db, "reel", reel.id, { status: "falhou", error: message, updated_by_name: actorName }).catch(() => undefined);
    throw error instanceof BankCopyError ? error : new BankCopyError(message, 502);
  }
}

export async function generateBankCopy(db: SupabaseClient, input: BankCopyRequest, actorName: string | null): Promise<BankCopyResult> {
  return input.kind === "reel" ? generateForReel(db, input, actorName) : generateForRequest(db, input, actorName);
}

/** Edição à mão no detalhe: grava no card (post) ou no reel e guarda o tipo escolhido. */
export async function saveBankCopy(db: SupabaseClient, input: BankCopyUpdate, actorName: string | null): Promise<BankCopyResult> {
  let caption: string | null = null;
  let message: string | null = null;
  if (input.kind === "request") {
    const { data } = await db.from("marketing_requests").select("id, request_type").eq("id", input.id).maybeSingle();
    if (!data || !CONTENT_BANK_REQUEST_TYPES.includes(data.request_type as (typeof CONTENT_BANK_REQUEST_TYPES)[number])) {
      throw new BankCopyError("Tarefa não encontrada.", 404);
    }
    let texts = await loadRequestTexts(db, input.id);
    if (input.caption !== undefined) {
      await saveChecklistText(db, input.id, texts.rows, texts.captionRow, data.request_type === REEL_REQUEST_TYPE ? "Criação Legenda" : CAPTION_CHECKLIST_LABEL, input.caption.trim());
      texts = await loadRequestTexts(db, input.id);
    }
    if (input.message !== undefined) {
      await saveChecklistText(db, input.id, texts.rows, texts.messageRow, TEAM_MESSAGE_CHECKLIST_LABEL, input.message.trim());
      texts = await loadRequestTexts(db, input.id);
    }
    caption = texts.captionRow?.content ?? null;
    message = texts.messageRow?.content ?? null;
  } else {
    if (input.caption !== undefined) throw new BankCopyError("A legenda do reel é editada na Aprovação de Reels.", 400);
    if (input.message !== undefined) {
      const { error } = await db.from("reel_deliveries").update({ team_message: input.message.trim() || null }).eq("id", input.id);
      if (error) throw new BankCopyError("Não foi possível salvar a mensagem do reel.");
    }
    const { data } = await db.from("reel_deliveries").select("caption, team_message").eq("id", input.id).maybeSingle();
    caption = (data?.caption as string | null) ?? null;
    message = (data?.team_message as string | null) ?? null;
  }
  const current = await readCopyRow(db, input.kind, input.id);
  const row = await writeCopyRow(db, input.kind, input.id, {
    status: current?.status === "gerando" ? "gerando" : "pronto",
    ...(input.postType ? { post_type: input.postType } : {}),
    updated_by_name: actorName,
  });
  return { state: toCopyState(row), caption, message };
}
