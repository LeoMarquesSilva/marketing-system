/**
 * Planner › Posts: ordem do banco de conteúdo ("Próximos a postar").
 *
 * Cada item ganha pontos por motivos visíveis (etiquetas no card), nesta ordem
 * de peso: data marcada > validade da notícia > vez da área > continuação de
 * caso / assunto repetido > tempo de espera > nota da IA e alcance (desempate).
 * A fila é montada em sequência: depois de escolher um item, a área dele vai
 * para o fim do rodízio e o assunto dele perde pontos, para não sair repetido.
 * Fixar e segurar (decisão do Marketing) valem mais que a regra.
 */
import { addDays, differenceInCalendarDays, format, isWeekend, parseISO } from "date-fns";
import { isSameStory, storyTerms, type StoryTerms } from "@/lib/content-generator/related";

/** Notícia é novidade até 7 dias; de 8 a 21 está "vencendo"; depois de 21, vencida. */
export const NEWS_FRESH_DAYS = 7;
export const NEWS_EXPIRES_DAYS = 21;
/** Posts publicados nos últimos dias que contam para "assunto repetido". */
export const RECENT_POST_WINDOW_DAYS = 21;

export type BankValidity = "atemporal" | "data";
export type PublishDateMode = "no_dia" | "ate";
export type BankManual = "fixado" | "segurado";

/** O que o Marketing marcou no item (tabela content_bank_priorities). */
export interface BankPrioritySetting {
  validity: BankValidity | null;
  /** `yyyy-MM-dd`. */
  publishDate: string | null;
  publishDateMode: PublishDateMode | null;
  manual: BankManual | null;
  manualAt: string | null;
}

/** O que o Gerador de conteúdo sabe do post (matéria que virou o post). */
export interface BankNewsInfo {
  /** Data da notícia (ISO). */
  newsDate: string | null;
  newsTitle: string | null;
  relevanceScore: number | null;
  relatedKind: "novo" | "repetido" | "desdobramento" | null;
  relatedTitle: string | null;
  relatedDate: string | null;
}

/** Alcance mediano no Instagram (últimos 6 meses) para o desempate. */
export interface BankPerformance {
  overallReach: number | null;
  reelReach: number | null;
  postReach: number | null;
  /** Por área do rodízio (nome oficial). */
  areaReach: Record<string, number>;
}

export interface BankRankInput {
  id: string;
  isReel: boolean;
  /** Área do rodízio (nome oficial) ou `null` para institucional/fora do rodízio. */
  area: string | null;
  /** Desde quando está no banco (ISO). */
  bankSince: string;
  title: string;
  setting: BankPrioritySetting | null;
  news: BankNewsInfo | null;
}

export interface BankRecentPost {
  title: string;
  /** `yyyy-MM-dd` (pode ser futuro, se já agendado). */
  day: string;
}

export interface BankRankContext {
  /** Hoje, `yyyy-MM-dd`. */
  today: string;
  /** Áreas do rodízio da que está há mais tempo sem post para a mais recente. */
  areaOrder: string[];
  /** Área do post mais recente do calendário. */
  lastPostedArea: string | null;
  /** Posts e reels do calendário (para assunto repetido e dias livres). */
  recentPosts: BankRecentPost[];
  performance: BankPerformance | null;
}

export type ValidityState =
  | "fresca"
  | "vencendo"
  | "vencida"
  | "atemporal"
  | "data_no_dia"
  | "data_ate"
  | "data_passou"
  | "nao_informada";

export type ReasonTone = "urgent" | "good" | "warn" | "neutral";

export interface PriorityReason {
  key: string;
  label: string;
  tone: ReasonTone;
  points: number;
  /** Conta na ordem, mas só aparece no detalhe ("Por que nesta posição"), não nas etiquetas do card. */
  minor?: boolean;
}

export type BankGroup = "fila" | "agendar_no_dia" | "vencido" | "segurado";

export interface RankedBankItem {
  id: string;
  group: BankGroup;
  /** Posição na fila (1 = próximo a postar); `null` fora da fila. */
  position: number | null;
  score: number;
  validity: ValidityState;
  /** Dias até vencer a notícia ou até a data marcada. */
  daysLeft: number | null;
  reasons: PriorityReason[];
  /** Dia sugerido para agendar (`yyyy-MM-dd`). */
  suggestedDay: string | null;
}

function dayOf(iso: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : format(new Date(iso), "yyyy-MM-dd");
}

function daysBetween(fromDay: string, toDay: string): number {
  return differenceInCalendarDays(parseISO(toDay), parseISO(fromDay));
}

function shortDay(day: string): string {
  return format(parseISO(day), "dd/MM");
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Tira o "Notícia:" da frente e o "Link da notícia: https://…" que o Gerador põe no card. */
export function cleanBankTitle(title: string): string {
  return title
    .replace(/^\s*not[íi]cia\s*:\s*/i, "")
    .replace(/\s*link da not[íi]cia\s*:[\s\S]*$/i, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

interface ValidityResult {
  state: ValidityState;
  daysLeft: number | null;
  /** Fora da fila por validade (vencido / data que ainda não chegou). */
  outGroup: BankGroup | null;
  reasons: PriorityReason[];
}

/** Validade do item: data marcada, atemporal, notícia (fresca/vencendo/vencida) ou não informada. */
export function validityOf(item: BankRankInput, today: string): ValidityResult {
  const setting = item.setting;
  if (setting?.validity === "data" && setting.publishDate) {
    const date = setting.publishDate;
    const left = daysBetween(today, date);
    if (setting.publishDateMode === "no_dia") {
      if (left < 0) {
        return { state: "data_passou", daysLeft: left, outGroup: "vencido", reasons: [{ key: "data", label: `Era para ${shortDay(date)}: a data passou`, tone: "warn", points: 0 }] };
      }
      if (left === 0) {
        return { state: "data_no_dia", daysLeft: 0, outGroup: null, reasons: [{ key: "data", label: "Data marcada: hoje", tone: "urgent", points: 100 }] };
      }
      return { state: "data_no_dia", daysLeft: left, outGroup: "agendar_no_dia", reasons: [{ key: "data", label: `Sai no dia ${shortDay(date)}`, tone: "neutral", points: 0 }] };
    }
    if (left < 0) {
      return { state: "data_passou", daysLeft: left, outGroup: "vencido", reasons: [{ key: "data", label: `Era até ${shortDay(date)}: a data passou`, tone: "warn", points: 0 }] };
    }
    const points = left <= 1 ? 70 : left <= 3 ? 50 : left <= 7 ? 35 : 12;
    const when = left === 0 ? "hoje" : left === 1 ? "amanhã" : `em ${plural(left, "dia", "dias")}`;
    return {
      state: "data_ate",
      daysLeft: left,
      outGroup: null,
      reasons: [{ key: "data", label: `Publicar até ${shortDay(date)} (${when})`, tone: left <= 3 ? "urgent" : "good", points }],
    };
  }
  if (setting?.validity === "atemporal") {
    return { state: "atemporal", daysLeft: null, outGroup: null, reasons: [{ key: "validade", label: "Atemporal: pode esperar", tone: "neutral", points: 0 }] };
  }
  if (item.news?.newsDate) {
    const newsDay = dayOf(item.news.newsDate);
    const age = Math.max(0, daysBetween(newsDay, today));
    if (age <= NEWS_FRESH_DAYS) {
      const left = NEWS_FRESH_DAYS - age;
      const reasons: PriorityReason[] = [
        { key: "validade", label: `Notícia de ${shortDay(newsDay)}: ainda é novidade`, tone: "good", points: 30 },
      ];
      if (left <= 2) {
        reasons.push({
          key: "validade-fim",
          label: left === 0 ? "Deixa de ser novidade amanhã" : `Deixa de ser novidade em ${plural(left + 1, "dia", "dias")}`,
          tone: "urgent",
          points: 8,
        });
      }
      return { state: "fresca", daysLeft: left, outGroup: null, reasons };
    }
    if (age <= NEWS_EXPIRES_DAYS) {
      const left = NEWS_EXPIRES_DAYS - age;
      return {
        state: "vencendo",
        daysLeft: left,
        outGroup: null,
        reasons: [
          {
            key: "validade",
            label: `Notícia de ${plural(age, "dia", "dias")}: vence ${left === 0 ? "hoje" : `em ${plural(left, "dia", "dias")}`}`,
            tone: "warn",
            points: 22,
          },
        ],
      };
    }
    return {
      state: "vencida",
      daysLeft: NEWS_EXPIRES_DAYS - age,
      outGroup: "vencido",
      reasons: [{ key: "validade", label: `Notícia de ${shortDay(newsDay)}: passou de ${NEWS_EXPIRES_DAYS} dias`, tone: "warn", points: 0 }],
    };
  }
  return { state: "nao_informada", daysLeft: null, outGroup: null, reasons: [{ key: "validade", label: "Validade não informada", tone: "neutral", points: 0 }] };
}

/** Pontos que não dependem da ordem da fila: continuação, assunto recente, espera, nota e alcance. */
function staticReasons(
  item: BankRankInput,
  context: BankRankContext,
  recentStories: { story: StoryTerms; day: string }[],
  story: StoryTerms,
): PriorityReason[] {
  const reasons: PriorityReason[] = [];
  const continuation = item.news?.relatedKind === "desdobramento";
  if (continuation) {
    const ref = item.news?.relatedTitle ? cleanBankTitle(item.news.relatedTitle) : null;
    const shortRef = ref && ref.length > 48 ? `${ref.slice(0, 47).trimEnd()}…` : ref;
    const date = item.news?.relatedDate ? ` (${shortDay(dayOf(item.news.relatedDate))})` : "";
    reasons.push({ key: "continuacao", label: shortRef ? `Continuação de "${shortRef}"${date}` : "Continuação de caso já postado", tone: "good", points: 12 });
  } else {
    const similar = recentStories.find((recent) => isSameStory(story, recent.story));
    if (similar) {
      reasons.push({ key: "assunto-recente", label: `Assunto parecido com o post de ${shortDay(similar.day)}`, tone: "warn", points: -20 });
    }
  }

  const waiting = Math.max(0, daysBetween(dayOf(item.bankSince), context.today));
  const waitPoints = Math.round(Math.min(waiting, 30) * 0.4 * 10) / 10;
  if (waitPoints > 0) {
    reasons.push({ key: "espera", label: `Há ${plural(waiting, "dia", "dias")} no banco`, tone: "neutral", points: waitPoints, minor: waiting < 14 });
  }

  const score = item.news?.relevanceScore;
  if (typeof score === "number") {
    reasons.push({
      key: "nota",
      label: `Nota da IA ${score}/10`,
      tone: score >= 8 ? "good" : "neutral",
      points: Math.round((score - 5) * 0.8 * 10) / 10,
      minor: score < 8,
    });
  }

  const perf = context.performance;
  if (perf?.overallReach) {
    const formatReach = item.isReel ? perf.reelReach : perf.postReach;
    if (formatReach) {
      const lift = formatReach / perf.overallReach - 1;
      const points = Math.max(-4, Math.min(4, Math.round(lift * 8 * 10) / 10));
      if (points !== 0) {
        const pct = Math.round(Math.abs(lift) * 100);
        reasons.push({
          key: "alcance-formato",
          label: `${item.isReel ? "Reels" : "Posts"} alcançam ${pct}% ${lift > 0 ? "mais" : "menos"} que a média`,
          tone: lift > 0.1 ? "good" : "neutral",
          points,
          minor: lift < 0.2,
        });
      }
    }
    const areaReach = item.area ? perf.areaReach[item.area] : undefined;
    if (areaReach) {
      const lift = areaReach / perf.overallReach - 1;
      const points = Math.max(-4, Math.min(4, Math.round(lift * 8 * 10) / 10));
      if (Math.abs(lift) >= 0.1) {
        reasons.push({
          key: "alcance-area",
          label: `${item.area} alcança ${Math.round(Math.abs(lift) * 100)}% ${lift > 0 ? "mais" : "menos"} que a média`,
          tone: lift > 0 ? "good" : "neutral",
          points,
          minor: lift < 0.2,
        });
      }
    }
  }
  return reasons;
}

const sum = (reasons: PriorityReason[]) => reasons.reduce((total, reason) => total + reason.points, 0);

/**
 * Dias livres para postar a partir de hoje: dia útil sem post e, de preferência,
 * sem post no dia anterior nem no seguinte (ritmo de ~2 a 3 por semana).
 */
export function suggestPostingDays(today: string, takenDays: Iterable<string>, count: number, horizonDays = 28): string[] {
  const taken = new Set(takenDays);
  const candidates: string[] = [];
  for (let offset = 0; offset < horizonDays; offset += 1) {
    const date = addDays(parseISO(today), offset);
    if (isWeekend(date)) continue;
    const key = format(date, "yyyy-MM-dd");
    if (!taken.has(key)) candidates.push(key);
  }
  const spaced: string[] = [];
  const chosen = new Set<string>();
  const neighbourTaken = (key: string) => {
    const date = parseISO(key);
    const before = format(addDays(date, -1), "yyyy-MM-dd");
    const after = format(addDays(date, 1), "yyyy-MM-dd");
    return taken.has(before) || taken.has(after) || chosen.has(before) || chosen.has(after);
  };
  for (const key of candidates) {
    if (spaced.length >= count) break;
    if (!neighbourTaken(key)) {
      spaced.push(key);
      chosen.add(key);
    }
  }
  if (spaced.length < count) {
    for (const key of candidates) {
      if (spaced.length >= count) break;
      if (!chosen.has(key)) {
        spaced.push(key);
        chosen.add(key);
      }
    }
  }
  return spaced.sort();
}

/** Monta a fila do banco: grupos, posição, motivos e dia sugerido. */
export function rankContentBank(items: BankRankInput[], context: BankRankContext): RankedBankItem[] {
  const recentStories = context.recentPosts
    .filter((post) => {
      const age = daysBetween(post.day, context.today);
      return age <= RECENT_POST_WINDOW_DAYS;
    })
    .map((post) => ({ story: storyTerms(cleanBankTitle(post.title)), day: post.day }));

  const prepared = items.map((item) => {
    const story = storyTerms(cleanBankTitle(item.news?.newsTitle || item.title));
    const validity = validityOf(item, context.today);
    const manual = item.setting?.manual ?? null;
    const group: BankGroup =
      manual === "segurado" ? "segurado" : manual === "fixado" ? "fila" : (validity.outGroup ?? "fila");
    const base = [...validity.reasons, ...staticReasons(item, context, recentStories, story)];
    if (manual === "fixado") base.unshift({ key: "fixado", label: "Fixado no topo pelo Marketing", tone: "urgent", points: 1000 });
    if (manual === "segurado") base.unshift({ key: "segurado", label: "Segurado pelo Marketing", tone: "neutral", points: 0 });
    return { item, story, validity, group, base };
  });

  // Fila em sequência: a cada escolha, a área vai para o fim do rodízio e o assunto perde pontos.
  const queue = prepared.filter((entry) => entry.group === "fila");
  const order = [...context.areaOrder];
  let previousArea = context.lastPostedArea;
  const pickedStories: StoryTerms[] = [];
  const ranked = new Map<string, { position: number; reasons: PriorityReason[]; score: number }>();
  const remaining = [...queue];
  let position = 1;
  while (remaining.length > 0) {
    const areasWithItems = order.filter((area) => remaining.some((entry) => entry.item.area === area));
    let best: { entry: (typeof remaining)[number]; reasons: PriorityReason[]; score: number } | null = null;
    for (const entry of remaining) {
      const reasons = [...entry.base];
      const area = entry.item.area;
      if (area) {
        const index = areasWithItems.indexOf(area);
        if (index === 0) {
          reasons.push({ key: "rodizio", label: position === 1 ? `Vez da área: ${area}` : `Próxima área do rodízio: ${area}`, tone: "good", points: 25 });
        } else if (index > 0) {
          const points = Math.max(0, 14 - 4 * (index - 1));
          if (points > 0) reasons.push({ key: "rodizio", label: `${area} é a ${index + 1}ª do rodízio`, tone: "neutral", points, minor: true });
        }
        if (area === previousArea && areasWithItems.length > 1) {
          reasons.push({
            key: "mesma-area",
            label: position === 1 ? "Mesma área do último post" : "Mesma área do item anterior na fila",
            tone: "warn",
            points: -15,
          });
        }
      }
      if (pickedStories.some((story) => isSameStory(entry.story, story))) {
        reasons.push({ key: "assunto-fila", label: "Mesmo assunto de um item antes na fila", tone: "warn", points: -20 });
      }
      const score = Math.round(sum(reasons) * 10) / 10;
      const tieBreak = (candidate: typeof entry) => new Date(candidate.item.bankSince).getTime();
      if (!best || score > best.score || (score === best.score && tieBreak(entry) < tieBreak(best.entry))) {
        best = { entry, reasons, score };
      }
    }
    if (!best) break;
    ranked.set(best.entry.item.id, { position, reasons: best.reasons, score: best.score });
    remaining.splice(remaining.indexOf(best.entry), 1);
    pickedStories.push(best.entry.story);
    const area = best.entry.item.area;
    if (area) {
      const at = order.indexOf(area);
      if (at >= 0) order.splice(at, 1);
      order.push(area);
    }
    previousArea = area ?? previousArea;
    position += 1;
  }

  // Dias sugeridos: em ordem da fila, nos dias livres; "até" não passa da data; "no dia" é a própria data.
  const taken = new Set(context.recentPosts.map((post) => post.day));
  for (const entry of prepared) {
    if (entry.item.setting?.validity === "data" && entry.item.setting.publishDate && entry.group !== "vencido") {
      if (entry.item.setting.publishDateMode === "no_dia") taken.add(entry.item.setting.publishDate);
    }
  }
  const queueOrder = [...ranked.entries()].sort((a, b) => a[1].position - b[1].position).map(([id]) => id);
  const freeDays = suggestPostingDays(context.today, taken, queueOrder.length);
  const suggested = new Map<string, string>();
  const used = new Set<string>();
  for (const id of queueOrder) {
    const entry = prepared.find((candidate) => candidate.item.id === id)!;
    const setting = entry.item.setting;
    if (setting?.validity === "data" && setting.publishDate && setting.publishDateMode === "no_dia") {
      suggested.set(id, setting.publishDate);
      continue;
    }
    const free = freeDays.find((day) => !used.has(day));
    let day = free ?? null;
    if (setting?.validity === "data" && setting.publishDate && setting.publishDateMode === "ate" && (!day || day > setting.publishDate)) {
      day = setting.publishDate < context.today ? context.today : setting.publishDate;
    }
    if (day) {
      used.add(day);
      suggested.set(id, day);
    }
  }

  return prepared
    .map((entry): RankedBankItem => {
      const queued = ranked.get(entry.item.id);
      const setting = entry.item.setting;
      return {
        id: entry.item.id,
        group: entry.group,
        position: queued?.position ?? null,
        score: queued?.score ?? Math.round(sum(entry.base) * 10) / 10,
        validity: entry.validity.state,
        daysLeft: entry.validity.daysLeft,
        reasons: (queued?.reasons ?? entry.base).filter(
          (reason) => reason.points !== 0 || ["validade", "data", "segurado"].includes(reason.key),
        ),
        suggestedDay:
          suggested.get(entry.item.id) ??
          (entry.group === "agendar_no_dia" && setting?.publishDate ? setting.publishDate : null),
      };
    })
    .sort((a, b) => {
      const groupOrder: Record<BankGroup, number> = { fila: 0, agendar_no_dia: 1, vencido: 2, segurado: 3 };
      if (a.group !== b.group) return groupOrder[a.group] - groupOrder[b.group];
      if (a.position !== null && b.position !== null) return a.position - b.position;
      if (a.group === "agendar_no_dia") return (a.suggestedDay ?? "").localeCompare(b.suggestedDay ?? "");
      return b.score - a.score;
    });
}

/** Etiqueta curta da validade para chips e filtros. */
export const VALIDITY_LABELS: Record<ValidityState, string> = {
  fresca: "Notícia fresca",
  vencendo: "Vencendo",
  vencida: "Notícia vencida",
  atemporal: "Atemporal",
  data_no_dia: "Data marcada",
  data_ate: "Data marcada",
  data_passou: "Data passou",
  nao_informada: "Validade não informada",
};
