import type { Audience, CommsState, CommsStatus, FeedItem } from "./types";
import { AUDIENCE_LABELS } from "./types";

/** Regras puras dos Comunicados (testadas em rules.test.ts). */

/** Intervalo mínimo entre dois "Lembrar quem não leu" do mesmo comunicado. */
export const REMIND_COOLDOWN_HOURS = 20;

export function stateOf(row: { status: CommsStatus; expires_at: string | null }, now: Date = new Date()): CommsState {
  if (row.status === "publicado") {
    return row.expires_at && new Date(row.expires_at).getTime() <= now.getTime() ? "expirado" : "no_ar";
  }
  return row.status;
}

export function isExpired(expiresAt: string | null, now: Date = new Date()): boolean {
  return Boolean(expiresAt && new Date(expiresAt).getTime() <= now.getTime());
}

/* ------------------------------------------------------------- texto */

export type Inline =
  | { type: "text"; text: string; bold: boolean }
  | { type: "link"; text: string; href: string; bold: boolean }
  | { type: "br" };

export type Block = { type: "p"; inline: Inline[] } | { type: "ul" | "ol"; items: Inline[][] };

/** Só links web, e-mail e caminhos do próprio sistema. */
export function isSafeHref(href: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(href) || /^mailto:[^\s]+$/i.test(href) || /^\/(?!\/)[^\s]*$/.test(href);
}

const LIST_ITEM = /^\s*(?:[-*•])\s+(.*)$/;
const ORDERED_ITEM = /^\s*\d{1,3}[.)]\s+(.*)$/;

/**
 * Texto com formatação simples, sem HTML: **negrito**, [texto](link), links soltos,
 * listas com "- " ou "1. " e parágrafos separados por linha em branco.
 */
export function parseBody(text: string): Block[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { type: "ul" | "ol"; items: string[] } | null = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      const inline: Inline[] = [];
      paragraph.forEach((line, index) => {
        if (index > 0) inline.push({ type: "br" });
        inline.push(...parseInline(line));
      });
      blocks.push({ type: "p", inline });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      blocks.push({ type: list.type, items: list.items.map((item) => parseInline(item)) });
      list = null;
    }
  };

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    const bullet = LIST_ITEM.exec(line);
    const ordered = bullet ? null : ORDERED_ITEM.exec(line);
    if (bullet || ordered) {
      flushParagraph();
      const type = bullet ? "ul" : "ol";
      const current = list as { type: "ul" | "ol"; items: string[] } | null;
      if (!current || current.type !== type) {
        flushList();
        list = { type, items: [] };
      }
      (list as unknown as { items: string[] }).items.push((bullet ?? ordered)![1]);
      continue;
    }
    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  return blocks;
}

const INLINE_TOKEN = /\*\*([^*]+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

export function parseInline(line: string, bold = false): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const match of line.matchAll(INLINE_TOKEN)) {
    const index = match.index ?? 0;
    if (index > last) out.push({ type: "text", text: line.slice(last, index), bold });
    if (match[1] !== undefined) {
      // Negrito pode ter link dentro.
      out.push(...parseInline(match[1], true));
    } else if (match[2] !== undefined) {
      const href = match[3];
      out.push(isSafeHref(href) ? { type: "link", text: match[2], href, bold } : { type: "text", text: match[2], bold });
    } else if (match[4] !== undefined) {
      out.push({ type: "link", text: match[4], href: match[4], bold });
    }
    last = index + match[0].length;
  }
  if (last < line.length) out.push({ type: "text", text: line.slice(last), bold });
  return out;
}

/** Texto corrido, sem marcações (busca, resumo e e-mail). */
export function bodyToPlain(text: string): string {
  return text
    .replace(/\*\*([^*]+?)\*\*/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1")
    .replace(/^\s*(?:[-*•]|\d{1,3}[.)])\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function excerpt(text: string, max = 180): string {
  const plain = bodyToPlain(text);
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–-]+$/, "")}…`;
}

/* ------------------------------------------------------------- botão de ação */

const ORQESTRAI_URL = /^https?:\/\/(?:www\.)?orqestrai\.com\.br(\/[^\s]*)?$/i;

/**
 * Destino do botão: tela do ORQESTRAI vira caminho ("/bp-awards"), mesmo quando colaram o link
 * completo do site; link de fora fica como veio (só http ou https). Inválido devolve null.
 */
export function normalizeCtaUrl(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  const own = ORQESTRAI_URL.exec(value);
  if (own) return own[1] && own[1] !== "/" ? own[1] : "/";
  if (/^\/(?!\/)[^\s]*$/.test(value)) return value;
  if (/^https?:\/\/[^\s]+\.[^\s]+$/i.test(value)) return value;
  return null;
}

export function isInternalHref(url: string): boolean {
  return url.startsWith("/") && !url.startsWith("//");
}

export function ctaError(label: string | null | undefined, url: string | null | undefined): string | null {
  const hasLabel = Boolean(label?.trim());
  const hasUrl = Boolean(url?.trim());
  if (!hasLabel && !hasUrl) return null;
  if (!hasLabel) return "Escreva o texto do botão.";
  if (!hasUrl) return "Escolha para onde o botão leva.";
  return normalizeCtaUrl(url) ? null : "O destino do botão precisa ser uma tela do ORQESTRAI ou um link que comece com https://.";
}

/* ------------------------------------------------------------- nova ciência */

/**
 * O que muda o que a pessoa confirmou: assunto, texto e arte. Etiqueta, expiração, comentários,
 * e-mail e botão não mudam o conteúdo e não pedem nova confirmação.
 */
export function contentChanged(
  before: { subject: string; body: string; image_path: string | null },
  after: { subject: string; body: string; image_path: string | null },
): boolean {
  return before.subject.trim() !== after.subject.trim() || before.body.trim() !== after.body.trim() || (before.image_path ?? null) !== (after.image_path ?? null);
}

/* ------------------------------------------------------------- público */

export interface AudienceCandidate {
  id: string;
  department: string | null;
  position: string | null;
  /** Lidera alguém (gestor direto) ou tem liderança por área. */
  is_leader: boolean;
}

function norm(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

export function isPartner(candidate: Pick<AudienceCandidate, "department" | "position">): boolean {
  return norm(candidate.position).startsWith("socio") || norm(candidate.department) === "socio";
}

/**
 * Quem recebe. `candidates` já vem só com quem tem acesso ao sistema; `team` é a equipe de quem
 * publica (usada no público "Minha equipe").
 */
export function resolveAudience(audience: Audience, candidates: AudienceCandidate[], team: Set<string> = new Set()): string[] {
  const areas = new Set((audience.areas ?? []).map(norm));
  const people = new Set(audience.people ?? []);
  const picked = candidates.filter((candidate) => {
    switch (audience.type) {
      case "todos":
        return true;
      case "areas":
        return areas.has(norm(candidate.department));
      case "gestores":
        return candidate.is_leader;
      case "socios":
        return isPartner(candidate);
      case "pessoas":
        return people.has(candidate.id);
      case "equipe":
        return team.has(candidate.id);
      default:
        return false;
    }
  });
  return [...new Set(picked.map((candidate) => candidate.id))];
}

export function audienceLabel(audience: Audience): string {
  if (audience.type === "areas") {
    const areas = audience.areas ?? [];
    if (!areas.length) return "Áreas";
    return areas.length <= 2 ? areas.join(" e ") : `${areas.slice(0, 2).join(", ")} e mais ${areas.length - 2}`;
  }
  if (audience.type === "pessoas") {
    const count = audience.people?.length ?? 0;
    return count === 1 ? "1 pessoa" : `${count} pessoas`;
  }
  return AUDIENCE_LABELS[audience.type];
}

/** Líder (sem permissão para todos) só publica para a própria equipe ou para pessoas dela. */
export function leaderAudienceError(audience: Audience, team: Set<string>): string | null {
  if (audience.type === "equipe") return team.size ? null : "Você não tem equipe para mandar o comunicado.";
  if (audience.type === "pessoas") {
    const outside = (audience.people ?? []).filter((id) => !team.has(id));
    return outside.length ? "Escolha só pessoas da sua equipe." : null;
  }
  return "Você pode mandar comunicados só para a sua equipe.";
}

export function audienceError(audience: Audience): string | null {
  if (audience.type === "areas" && !(audience.areas ?? []).length) return "Escolha pelo menos uma área.";
  if (audience.type === "pessoas" && !(audience.people ?? []).length) return "Escolha pelo menos uma pessoa.";
  return null;
}

/* ------------------------------------------------------------- datas */

/** Confere agendamento e expiração antes de salvar. */
export function scheduleError(
  input: { action: "rascunho" | "agora" | "agendar"; publish_at: string | null; expires_at: string | null },
  now: Date = new Date()
): string | null {
  if (input.action === "agendar") {
    if (!input.publish_at) return "Escolha o dia e a hora da publicação.";
    if (new Date(input.publish_at).getTime() <= now.getTime() + 60_000) return "O agendamento precisa ser no futuro.";
  }
  if (input.expires_at) {
    const start = input.action === "agendar" && input.publish_at ? new Date(input.publish_at) : now;
    if (new Date(input.expires_at).getTime() <= start.getTime()) return "A expiração precisa ser depois da publicação.";
  }
  return null;
}

export function canRemind(lastReminderAt: string | null, now: Date = new Date()): boolean {
  if (!lastReminderAt) return true;
  return now.getTime() - new Date(lastReminderAt).getTime() >= REMIND_COOLDOWN_HOURS * 3_600_000;
}

/* ------------------------------------------------------------- ordem */

/** Leitura obrigatória no ar que a pessoa recebeu e ainda não confirmou. */
export function isPendingAck(item: Pick<FeedItem, "kind" | "acknowledged_at" | "expired" | "is_recipient">): boolean {
  return item.kind === "obrigatorio" && item.is_recipient && !item.acknowledged_at && !item.expired;
}

/** Leitura obrigatória ainda sem ciência (e no ar) primeiro; depois, do mais novo para o mais antigo. */
export function sortFeed<T extends Pick<FeedItem, "kind" | "acknowledged_at" | "expired" | "published_at" | "is_recipient">>(items: T[]): T[] {
  const pending = (item: T) => isPendingAck(item);
  return [...items].sort((a, b) => {
    const pa = pending(a) ? 0 : 1;
    const pb = pending(b) ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return b.published_at.localeCompare(a.published_at);
  });
}

/** Leu? No informativo basta abrir; na leitura obrigatória vale o "Li e estou ciente". */
export function hasRead(kind: "informativo" | "obrigatorio", row: { seen_at: string | null; acknowledged_at: string | null }): boolean {
  return kind === "obrigatorio" ? Boolean(row.acknowledged_at) : Boolean(row.seen_at || row.acknowledged_at);
}

export function readRate(read: number, total: number): number | null {
  return total > 0 ? Math.round((read / total) * 100) : null;
}
