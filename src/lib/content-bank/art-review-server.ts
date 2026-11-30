/**
 * Revisor de arte: a IA lê cada slide e compara com o texto aprovado (Word do post,
 * ou o texto das telas do Estúdio). Aponta frase cortada, palavra faltando, erro de
 * digitação, pontuação, dado diferente e autor diferente do RH. Também confere se os
 * ajustes pedidos antes foram feitos na arte nova.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateObject, type FilePart, type ImagePart, type TextPart } from "ai";
import { z } from "zod";
import { logAiUsage } from "@/lib/ai-usage-server";
import { resolveCanonicalAreaLabel } from "@/lib/ferias/filters";
import { openAIGenerationOptions } from "@/lib/openai-models";
import { CONTENT_BANK_REQUEST_TYPES } from "@/lib/planner-posts";
import { signRequestArt } from "@/lib/request-files/art-server";
import {
  ART_REVIEW_COLUMNS,
  ISSUE_KIND_VALUES,
  adjustmentText,
  filesKeyOf,
  isShortenedSameAuthor,
  toArtReview,
  type ArtIssue,
  type ArtReference,
  type ArtReview,
  type ArtReviewRow,
} from "./art-review";
import { BankCopyError, MODEL_ID, creditFor, openai } from "./copy-server";

const LOCK_MS = 3 * 60 * 1000;
const MAX_IMAGES = 10;
/** Arte ainda em produção não é revisada sozinha (só pelo botão). */
const AUTO_STAGES = new Set(["revisao", "revisao_autor", "revisado", "concluido"]);

export const artReviewRequestSchema = z
  .object({
    requestId: z.string().uuid(),
    /** Revisa mesmo sem arte nova (botão "Revisar de novo"). */
    force: z.boolean().default(false),
  })
  .strict();

export const artReviewIssueSchema = z
  .object({
    requestId: z.string().uuid(),
    issueId: z.string().min(1).max(80),
    estado: z.enum(["aberto", "ignorado"]),
  })
  .strict();

export const artAdjustmentSchema = z
  .object({
    requestId: z.string().uuid(),
    issueIds: z.array(z.string().min(1).max(80)).min(1).max(30),
  })
  .strict();

const outputSchema = z.object({
  slides_lidos: z.number().int(),
  problemas: z.array(
    z.object({
      slide: z.number().int().nullable(),
      gravidade: z.enum(["corrigir", "sugestao"]),
      tipo: z.enum(ISSUE_KIND_VALUES),
      esta: z.string(),
      deveria: z.string().nullable(),
      explicacao: z.string(),
    }),
  ),
  ajustes_anteriores: z.array(z.object({ id: z.string(), corrigido: z.boolean() })),
  resumo: z.string(),
});

const SYSTEM = `Você é revisor(a) de texto do Marketing do Bismarchi | Pires Sociedade de Advogados. Confira a ARTE de um post (slides anexados na ordem; a capa é o slide 1) contra o TEXTO DE REFERÊNCIA aprovado (o Word do post).

Aponte só problemas reais de TEXTO na arte:
- cortado: frase interrompida ou cortada no slide.
- faltando: palavra, frase, item de lista ou slide do texto de referência que não aparece na arte.
- digitacao: erro de digitação, ortografia, acentuação, concordância, palavra repetida ou trocada.
- pontuacao: vírgula entre sujeito e verbo, pontuação faltando ou sobrando de forma inconsistente (use "sugestao" quando for discutível).
- dado: número, data, valor, nome de empresa, tribunal, órgão ou lei diferente do texto de referência.
- autor: só quando a pessoa na arte for outra, o nome estiver escrito errado ou o tratamento estiver errado (ex.: "Dr." para estagiário, "Dra." para homem). Nome encurtado (sem algum sobrenome) e a linha de cargo da capa ("Advogado da área de…", "Estagiário da área de…", "Coord. da área…") NÃO são erro.
- sobrando: texto relevante na arte que não está na referência (use "sugestao", a menos que mude o sentido).
- outro: erro de texto que não se encaixe acima.

NÃO aponte: caixa alta ou baixa, quebra de linha, hifenização de fim de linha, negrito ou destaque, ícones e elementos gráficos, "@bismarchipires", "Arraste para o lado", marcas de navegação, a ordem visual dos blocos, sinônimos leves que não mudam o sentido e qualquer escolha de design. Quando o erro já estiver no próprio texto de referência e repetido na arte (ex.: vírgula errada nos dois), aponte como "sugestao" e diga que está no Word também.
Sem texto de referência, revise só ortografia, gramática, frases cortadas e coerência.

Para cada problema: slide (número na ordem dos anexos; null se valer para o post todo), gravidade ("corrigir" para erro objetivo; "sugestao" para o discutível), tipo, "esta" (o trecho exatamente como está na arte), "deveria" (como deve ficar: igual à referência quando houver; null se não souber) e "explicacao" (curta, direta).
Se receber ajustes pedidos antes, diga em "ajustes_anteriores" se cada um (pelo id) foi corrigido na arte atual; senão, lista vazia.
"resumo": uma frase. Se estiver tudo certo, "problemas" vazio e resumo "A arte confere com o texto aprovado."`;

async function readReview(db: SupabaseClient, requestId: string): Promise<ArtReviewRow | null> {
  const { data } = await db.from("content_art_reviews").select(ART_REVIEW_COLUMNS).eq("request_id", requestId).maybeSingle();
  return (data as ArtReviewRow | null) ?? null;
}

async function writeReview(db: SupabaseClient, requestId: string, patch: Partial<Omit<ArtReviewRow, "request_id">>): Promise<ArtReviewRow> {
  const { data, error } = await db
    .from("content_art_reviews")
    .upsert({ request_id: requestId, updated_at: new Date().toISOString(), ...patch }, { onConflict: "request_id" })
    .select(ART_REVIEW_COLUMNS)
    .single();
  if (error || !data) throw new BankCopyError("Não foi possível salvar a revisão da arte.");
  return data as ArtReviewRow;
}

type RequestRow = {
  id: string;
  title: string;
  description: string | null;
  request_type: string | null;
  requesting_area: string | null;
  workflow_stage: string | null;
  solicitante_id: string | null;
  solicitante: string | null;
  nome_advogado: string | null;
  art_image_path: string | null;
};

/** Texto aprovado do post: Word do Gerador ou o texto das telas que o Estúdio pôs no checklist. */
async function referenceText(db: SupabaseClient, requestId: string): Promise<{ reference: ArtReference; text: string | null }> {
  const { data: roteiro } = await db.from("content_roteiros").select("post").eq("marketing_request_id", requestId).maybeSingle();
  if (roteiro?.post && String(roteiro.post).trim()) return { reference: "word", text: String(roteiro.post).trim() };
  const { data } = await db.from("marketing_request_checklist_items").select("label, content, sort_order").eq("request_id", requestId).order("sort_order");
  const slides = ((data ?? []) as { label: string; content: string | null }[])
    .filter((row) => /texto/i.test(row.label) && row.content?.trim())
    .map((row) => `${row.label}: ${row.content!.trim()}`);
  return slides.length ? { reference: "estudio", text: slides.join("\n\n") } : { reference: "nenhuma", text: null };
}

/**
 * Revisa a arte da tarefa. Sem `force`, não repete quando a arte é a mesma da última
 * revisão, e não revisa sozinho arte ainda em produção.
 */
export async function reviewArt(db: SupabaseClient, input: { requestId: string; force?: boolean }, actorName: string | null): Promise<ArtReview | null> {
  const { data } = await db
    .from("marketing_requests")
    .select("id, title, description, request_type, requesting_area, workflow_stage, solicitante_id, solicitante, nome_advogado, art_image_path")
    .eq("id", input.requestId)
    .maybeSingle();
  const request = data as RequestRow | null;
  if (!request) throw new BankCopyError("Tarefa não encontrada.", 404);
  if (!CONTENT_BANK_REQUEST_TYPES.includes(request.request_type as (typeof CONTENT_BANK_REQUEST_TYPES)[number])) {
    throw new BankCopyError("O revisor confere só posts e reels do Planner.", 400);
  }
  if (!input.force && !AUTO_STAGES.has(request.workflow_stage ?? "")) return null;

  const files = (await signRequestArt(db, [request])).get(request.id) ?? [];
  const images = files.filter((file) => file.contentType?.startsWith("image/")).slice(0, MAX_IMAGES);
  const pdf = images.length ? null : files.find((file) => file.contentType === "application/pdf");
  if (!images.length && !pdf) throw new BankCopyError("Sem arte no sistema: suba a arte no card para revisar.", 409);

  const filesKey = filesKeyOf(files);
  const current = await readReview(db, request.id);
  if (!input.force && current && current.files_key === filesKey && (current.status === "ok" || current.status === "com_erros")) {
    return toArtReview(current);
  }
  if (current?.status === "revisando" && Date.now() - new Date(current.updated_at).getTime() < LOCK_MS) {
    throw new BankCopyError("A arte já está sendo revisada. Aguarde um instante.", 409);
  }
  await writeReview(db, request.id, { status: "revisando", error: null, updated_by_name: actorName });

  try {
    const area = resolveCanonicalAreaLabel(request.requesting_area) ?? request.requesting_area ?? "Institucional";
    const { data: author } = request.solicitante_id
      ? await db.from("users").select("id, name").eq("id", request.solicitante_id).maybeSingle()
      : { data: null };
    const lawyer = request.nome_advogado?.trim();
    const credit = await creditFor(
      db,
      [lawyer && lawyer.toLowerCase() !== (author?.name ?? "").toLowerCase() ? { userId: null, name: lawyer } : { userId: author?.id ?? null, name: author?.name ?? request.solicitante ?? "Equipe" }],
      area,
    );
    const { reference, text } = await referenceText(db, request.id);
    const previous = (current?.issues ?? []).filter((issue) => issue.estado === "pedido");

    const context = [
      `Post: ${request.title}. Área: ${area}.`,
      `Linha de autoria do cadastro (RH): ${credit}`,
      text ? `TEXTO DE REFERÊNCIA (${reference === "word" ? "Word do post" : "texto das telas no card"}):\n${text.slice(0, 8000)}` : "Sem texto de referência: revise só ortografia, gramática, frases cortadas e coerência.",
      previous.length
        ? `AJUSTES PEDIDOS ANTES (confira se foram feitos):\n${previous.map((issue) => `id ${issue.id}: slide ${issue.slide ?? "-"}, estava ${JSON.stringify(issue.esta)}, deveria ${JSON.stringify(issue.deveria ?? "")}`).join("\n")}`
        : null,
      `Arte anexada: ${images.length ? `${images.length} slide(s), na ordem` : "PDF do post"}.`,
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

    const { object, usage } = await generateObject({
      model: openai()(MODEL_ID),
      schema: outputSchema,
      schemaName: "revisao_arte",
      system: SYSTEM,
      messages: [{ role: "user", content: parts }],
      ...openAIGenerationOptions(MODEL_ID, { reasoningEffort: "medium", temperature: 0.1 }),
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(110_000),
    });
    await logAiUsage({ feature: "revisor_arte", model: MODEL_ID, usage, refKind: "request", refId: request.id, actorName });

    // Pedidos de antes: corrigido fica registrado; não corrigido volta a ser erro aberto; sem resposta, segue pedido.
    const verdict = new Map(object.ajustes_anteriores.map((item) => [item.id, item.corrigido]));
    const stillOpen: ArtIssue[] = previous.map((issue) =>
      verdict.get(issue.id) === true
        ? { ...issue, corrigido: true }
        : verdict.get(issue.id) === false
          ? { ...issue, estado: "aberto", repetido: true }
          : issue,
    );
    const found: ArtIssue[] = object.problemas.map((problem) => ({
      id: randomUUID(),
      slide: problem.slide && problem.slide > 0 ? problem.slide : null,
      gravidade: problem.gravidade,
      tipo: problem.tipo,
      esta: problem.esta.trim(),
      deveria: problem.deveria?.trim() || null,
      explicacao: problem.explicacao.trim(),
      estado: "aberto",
    }));
    // Autor: nome só encurtado (mesma pessoa, mesmo tratamento) não é erro, mesmo que a IA aponte.
    const realFound = found.filter((issue) => !(issue.tipo === "autor" && isShortenedSameAuthor(issue.esta, credit)));
    // Pedido de antes que a IA também achou de novo: fica um só, marcado como repetido.
    const issues = [
      ...stillOpen,
      ...realFound.filter((issue) => !stillOpen.some((old) => !old.corrigido && old.slide === issue.slide && old.esta === issue.esta)),
    ];
    const hasErrors = issues.some((issue) => issue.estado === "aberto" && issue.gravidade === "corrigir");
    const row = await writeReview(db, request.id, {
      status: hasErrors ? "com_erros" : "ok",
      reference,
      files_key: filesKey,
      slides: object.slides_lidos || images.length || null,
      issues,
      summary: object.resumo.trim() || null,
      error: null,
      reviewed_at: new Date().toISOString(),
      updated_by_name: actorName,
    });
    return toArtReview(row);
  } catch (error) {
    const message = error instanceof BankCopyError ? error.message : "A IA não conseguiu revisar a arte agora.";
    console.error("[revisor] ", request.id, error);
    await writeReview(db, request.id, { status: "falhou", error: message, updated_by_name: actorName }).catch(() => undefined);
    throw error instanceof BankCopyError ? error : new BankCopyError(message, 502);
  }
}

/** Ignorar (alarme falso) ou reabrir um ponto da revisão. */
export async function setArtIssueState(db: SupabaseClient, input: z.infer<typeof artReviewIssueSchema>, actorName: string | null): Promise<ArtReview> {
  const current = await readReview(db, input.requestId);
  if (!current) throw new BankCopyError("Revisão não encontrada.", 404);
  const issues = (current.issues ?? []).map((issue) => (issue.id === input.issueId ? { ...issue, estado: input.estado } : issue));
  const hasErrors = issues.some((issue) => issue.estado === "aberto" && issue.gravidade === "corrigir");
  const row = await writeReview(db, input.requestId, {
    issues,
    status: current.status === "revisando" || current.status === "falhou" ? current.status : hasErrors ? "com_erros" : "ok",
    updated_by_name: actorName,
  });
  return toArtReview(row);
}

/**
 * Pedir ajuste: vira pedido de alteração no card (para a designer, com o texto de cada
 * erro) e o card vai para "Ajustes solicitados".
 */
export async function requestArtAdjustment(
  db: SupabaseClient,
  input: z.infer<typeof artAdjustmentSchema>,
  actor: { id: string; name: string | null },
): Promise<ArtReview> {
  const current = await readReview(db, input.requestId);
  if (!current) throw new BankCopyError("Revisão não encontrada.", 404);
  const chosen = (current.issues ?? []).filter((issue) => input.issueIds.includes(issue.id));
  if (chosen.length === 0) throw new BankCopyError("Escolha ao menos um ponto para pedir o ajuste.", 400);

  const { error: commentError } = await db
    .from("request_comments")
    .insert({ request_id: input.requestId, user_id: actor.id, body: adjustmentText(chosen), is_alteration: true });
  if (commentError) throw new BankCopyError("Não foi possível criar o pedido de ajuste no card.");

  const { data: request } = await db.from("marketing_requests").select("workflow_stage").eq("id", input.requestId).maybeSingle();
  if (request && request.workflow_stage !== "revisao_autor") {
    const { error: moveError } = await db
      .from("marketing_requests")
      .update({ workflow_stage: "revisao_autor", completion_type: null })
      .eq("id", input.requestId);
    if (moveError) throw new BankCopyError("O pedido foi criado, mas o card não mudou de coluna.");
  }

  const issues = (current.issues ?? []).map((issue) => (input.issueIds.includes(issue.id) ? { ...issue, estado: "pedido" as const } : issue));
  const hasErrors = issues.some((issue) => issue.estado === "aberto" && issue.gravidade === "corrigir");
  const row = await writeReview(db, input.requestId, {
    issues,
    status: hasErrors ? "com_erros" : "ok",
    adjustment_requested_at: new Date().toISOString(),
    updated_by_name: actor.name,
  });
  return toArtReview(row);
}
