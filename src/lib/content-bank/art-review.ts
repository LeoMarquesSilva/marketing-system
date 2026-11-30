/**
 * Revisor de arte: tipos, selo do card e o texto do pedido de ajuste para a designer.
 * A revisão compara cada slide com o Word do post (ou o texto das telas do Estúdio).
 */

export const ISSUE_KINDS = {
  cortado: "Frase cortada",
  faltando: "Texto faltando",
  digitacao: "Erro de digitação",
  pontuacao: "Pontuação",
  dado: "Dado diferente",
  autor: "Autor ou tratamento",
  sobrando: "Texto fora do Word",
  outro: "Outro",
} as const;

export type IssueKind = keyof typeof ISSUE_KINDS;
export const ISSUE_KIND_VALUES = Object.keys(ISSUE_KINDS) as [IssueKind, ...IssueKind[]];

export type IssueSeverity = "corrigir" | "sugestao";
/** aberto: a resolver; ignorado: alarme falso; pedido: virou pedido de ajuste para a designer. */
export type IssueState = "aberto" | "ignorado" | "pedido";

export interface ArtIssue {
  id: string;
  /** Posição do slide na arte (capa = 1); `null` quando vale para o post todo. */
  slide: number | null;
  gravidade: IssueSeverity;
  tipo: IssueKind;
  /** Trecho como está na arte. */
  esta: string;
  /** Como deve ficar (igual ao Word, quando houver). */
  deveria: string | null;
  explicacao: string;
  estado: IssueState;
  /** Pedido antes e ainda não corrigido na arte nova. */
  repetido?: boolean;
  /** Pedido à designer e já corrigido na arte nova (conferido pelo revisor). */
  corrigido?: boolean;
}

export type ArtReviewStatus = "revisando" | "ok" | "com_erros" | "falhou";
export type ArtReference = "word" | "estudio" | "nenhuma";

export interface ArtReview {
  requestId: string;
  status: ArtReviewStatus;
  reference: ArtReference | null;
  filesKey: string | null;
  slides: number | null;
  issues: ArtIssue[];
  summary: string | null;
  error: string | null;
  reviewedAt: string | null;
  adjustmentRequestedAt: string | null;
  updatedByName: string | null;
  updatedAt: string;
}

export type ArtReviewRow = {
  request_id: string;
  status: ArtReviewStatus;
  reference: ArtReference | null;
  files_key: string | null;
  slides: number | null;
  issues: ArtIssue[] | null;
  summary: string | null;
  error: string | null;
  reviewed_at: string | null;
  adjustment_requested_at: string | null;
  updated_by_name: string | null;
  updated_at: string;
};

export const ART_REVIEW_COLUMNS =
  "request_id, status, reference, files_key, slides, issues, summary, error, reviewed_at, adjustment_requested_at, updated_by_name, updated_at";

export function toArtReview(row: ArtReviewRow): ArtReview {
  return {
    requestId: row.request_id,
    status: row.status,
    reference: row.reference,
    filesKey: row.files_key,
    slides: row.slides,
    issues: Array.isArray(row.issues) ? row.issues : [],
    summary: row.summary,
    error: row.error,
    reviewedAt: row.reviewed_at,
    adjustmentRequestedAt: row.adjustment_requested_at,
    updatedByName: row.updated_by_name,
    updatedAt: row.updated_at,
  };
}

function nameWords(text: string): string[] {
  return text
    .replace(/\|[\s\S]*$/, " ")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\bpor:|\bdra?\./g, " ")
    .split(/[^a-z]+/)
    .filter((word) => word.length > 2 && !["estagiario", "estagiaria", "advogado", "advogada", "area"].includes(word));
}

function titleOf(text: string): "dra" | "dr" | null {
  return /\bdra\./i.test(text) ? "dra" : /\bdr\./i.test(text) ? "dr" : null;
}

/**
 * O autor na arte é a mesma pessoa da linha de autoria, só com o nome encurtado
 * e o mesmo tratamento (ou sem tratamento quando não cabe): não é erro.
 */
export function isShortenedSameAuthor(artText: string, creditLine: string): boolean {
  const art = nameWords(artText);
  const reference = new Set(nameWords(creditLine));
  if (art.length < 2 || !art.every((word) => reference.has(word))) return false;
  const artTitle = titleOf(artText);
  return artTitle === null || artTitle === titleOf(creditLine);
}

/** Assinatura dos arquivos revisados: muda quando a designer sobe arte nova. */
export function filesKeyOf(files: { id: string }[]): string {
  return files
    .map((file) => file.id)
    .sort()
    .join(",");
}

/** Erros a resolver (os de "corrigir" ainda abertos). */
export function openErrors(review: Pick<ArtReview, "issues"> | null | undefined): ArtIssue[] {
  // Aberto + corrigir = erro a resolver (os pedidos já viraram ajuste e os ignorados saem da conta).
  return (review?.issues ?? []).filter((issue) => issue.estado === "aberto" && issue.gravidade === "corrigir");
}

export function openSuggestions(review: Pick<ArtReview, "issues"> | null | undefined): ArtIssue[] {
  return (review?.issues ?? []).filter((issue) => issue.estado === "aberto" && issue.gravidade === "sugestao");
}

export type ArtReviewBadge = { label: string; tone: "erro" | "ok" | "neutro" };

/** Selo do card no Kanban e na fila do banco. */
export function artReviewBadge(review: ArtReview | null | undefined): ArtReviewBadge | null {
  if (!review) return null;
  if (review.status === "revisando") return { label: "Revisando a arte…", tone: "neutro" };
  if (review.status === "falhou") return { label: "Revisão da arte falhou", tone: "neutro" };
  const errors = openErrors(review).length;
  if (errors > 0) return { label: `${errors} ${errors === 1 ? "erro" : "erros"} na arte`, tone: "erro" };
  if ((review.issues ?? []).some((issue) => issue.estado === "pedido" && !issue.corrigido)) return { label: "Ajuste pedido à designer", tone: "neutro" };
  return { label: "Arte conferida", tone: "ok" };
}

function quote(text: string): string {
  return `"${text.trim().replace(/^"|"$/g, "")}"`;
}

/** Texto do pedido de alteração (comentário do card) com os erros escolhidos. */
export function adjustmentText(issues: ArtIssue[]): string {
  const sorted = [...issues].sort((a, b) => (a.slide ?? 99) - (b.slide ?? 99));
  const lines = sorted.map((issue) => {
    const where = issue.slide ? `Slide ${issue.slide}` : "Post";
    const fix = issue.deveria?.trim() ? `\n  Deve ficar: ${quote(issue.deveria)}` : "";
    return `• ${where} (${ISSUE_KINDS[issue.tipo] ?? "Ajuste"}): ${issue.explicacao.trim()}\n  Está: ${quote(issue.esta)}${fix}`;
  });
  return [
    `Ajustes na arte (revisão automática, conferida pelo Marketing):`,
    "",
    ...lines,
    "",
    "Depois de corrigir, troque os arquivos no card (os slides e o PDF do carrossel).",
  ].join("\n");
}
