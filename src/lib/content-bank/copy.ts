/**
 * Textos de publicação do banco de conteúdo (Planner › Posts): tipos de post, a
 * linha de autoria e a conferência automática pelos dois guias do Marketing
 * (legenda e mensagem do grupo da equipe no WhatsApp).
 */

export const POST_TYPES = [
  { value: "carrossel_juridico", label: "Carrossel jurídico", juridico: true, reel: false },
  { value: "imagem_unica_juridica", label: "Imagem única jurídica", juridico: true, reel: false },
  { value: "institucional", label: "Institucional", juridico: false, reel: false },
  { value: "reconhecimento", label: "Reconhecimento ou ranking", juridico: false, reel: false },
  { value: "artigo", label: "Artigo ou produção acadêmica", juridico: false, reel: false },
  { value: "curso", label: "Curso ou corpo docente", juridico: false, reel: false },
  { value: "congresso_antes", label: "Congresso (antes do evento)", juridico: false, reel: false },
  { value: "congresso_depois", label: "Congresso (depois do evento)", juridico: false, reel: false },
  { value: "evento_interno", label: "Evento com a equipe", juridico: false, reel: false },
  { value: "cafe_com_cultura", label: "Café com Cultura", juridico: false, reel: false },
  { value: "projeto_social", label: "Projeto social", juridico: false, reel: false },
  { value: "data_comemorativa", label: "Data comemorativa", juridico: false, reel: false },
  { value: "cultura_pessoas", label: "Cultura e pessoas", juridico: false, reel: false },
  { value: "reels_juridico", label: "Reels jurídico", juridico: true, reel: true },
  { value: "reels_institucional", label: "Reels de evento ou institucional", juridico: false, reel: true },
] as const;

export type PostType = (typeof POST_TYPES)[number]["value"];

export const POST_TYPE_VALUES = POST_TYPES.map((type) => type.value) as [PostType, ...PostType[]];

export function postTypeInfo(value: string | null | undefined) {
  return POST_TYPES.find((type) => type.value === value) ?? null;
}

/** Estado da geração dos textos (tabela content_bank_copy). */
export interface BankCopyState {
  status: "gerando" | "pronto" | "falhou";
  postType: PostType | null;
  error: string | null;
  notes: string | null;
  captionGeneratedAt: string | null;
  messageGeneratedAt: string | null;
  updatedByName: string | null;
  updatedAt: string;
}

export const CAPTION_CHECKLIST_LABEL = "Legenda para publicação";
export const TEAM_MESSAGE_CHECKLIST_LABEL = "Mensagem para o grupo da equipe";
export const CTA_JURIDICO = "Ficou com alguma dúvida? Clique no link da bio e fale com nossa equipe.";
export const LINKS_BLOCK = "Instagram: [INSERIR LINK]\nLinkedIn: [INSERIR LINK]";

/** Item do checklist que guarda a legenda ("Legenda para publicação", "Criação Legenda"). */
export function isCaptionLabel(label: string): boolean {
  return /legenda/i.test(label);
}

export interface CreditPerson {
  name: string;
  gender: string | null;
  position: string | null;
  oab: string | null;
}

/**
 * "Dr./Dra." só para advogado (OAB ou cargo jurídico) com gênero no RH; sem
 * esse dado, só o nome (estagiário sai sem título). A IA nunca escolhe o tratamento.
 */
export function creditName(person: CreditPerson): string {
  const lawyer = Boolean(person.oab?.trim()) || /advogad|s[oó]ci[oa]/i.test(person.position ?? "");
  const gender = (person.gender ?? "").trim().toUpperCase();
  const title = lawyer && gender === "F" ? "Dra. " : lawyer && gender === "M" ? "Dr. " : "";
  return `${title}${person.name.trim().replace(/\s+/g, " ")}`;
}

/**
 * Papel da pessoa para o texto do post ("Nosso sócio Dr. ..."), a partir do cargo do RH
 * sem nível: "Sócio de Área" vira "sócio", "Advogado Pleno" vira "advogado". Outros cargos: null.
 */
export function publicRole(position: string | null | undefined, gender: string | null | undefined): string | null {
  const value = (position ?? "").trim();
  const female = (gender ?? "").trim().toUpperCase() === "F";
  if (/^s[óo]ci[oa]/i.test(value)) return female ? "sócia" : "sócio";
  if (/^advogad[oa]/i.test(value)) return female ? "advogada" : "advogado";
  if (/^estagi[áa]ri[oa]/i.test(value)) return female ? "estagiária" : "estagiário";
  if (/^coordenador/i.test(value)) return female ? "coordenadora" : "coordenador";
  return null;
}

/** "Por: Dr. Nome | BP - Área" (dois autores: "Dr. Nome e Dra. Nome"). */
export function creditLine(people: CreditPerson[], area: string): string {
  const names = people.map(creditName);
  const joined = names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : names[0] ?? "";
  return `Por: ${joined} | BP - ${area}`;
}

/** Remove travessões que escapem do modelo, sem mexer em hífens de palavras compostas. */
export function stripDashes(text: string): string {
  return text.replace(/\s*[—–]\s*/g, ", ").replace(/,\s*,/g, ",");
}

/** A mensagem do grupo sempre termina com as linhas do Instagram e do LinkedIn (você cola os links). */
export function ensureLinksBlock(message: string): string {
  const lines = message.trimEnd().split("\n");
  const lastTwo = lines.slice(-2).map((line) => line.trim().toLowerCase());
  if (lastTwo.length === 2 && lastTwo[0].startsWith("instagram:") && lastTwo[1].startsWith("linkedin:")) return message.trimEnd();
  const withoutLinks = lines.filter((line) => !/^\s*(instagram|linkedin)\s*:/i.test(line)).join("\n").trimEnd();
  return `${withoutLinks}\n\n${LINKS_BLOCK}`;
}

export interface CopyCheck {
  ok: boolean;
  label: string;
}

const CAPTION_FORBIDDEN = [
  "mais do que",
  "em um mundo cada vez mais",
  "em tempos de",
  "nunca foi tão importante",
  "um tema que merece atenção",
  "um assunto extremamente relevante",
  "inspirador",
  "inspiradora",
  "inspirar",
];

const MESSAGE_FORBIDDEN = [
  "conteúdo com foco em",
  "mais um conteúdo relevante",
  "mais do que",
  "um tema super importante",
  "imperdível",
  "confiram",
  "não deixem de conferir",
];

function found(text: string, list: string[]): string[] {
  const lower = text.toLowerCase();
  return list.filter((expression) => lower.includes(expression));
}

export function hashtagsOf(text: string): string[] {
  return text.match(/#[\p{L}\p{N}_]+/gu) ?? [];
}

function countEmojis(text: string): number {
  return (text.match(/\p{Extended_Pictographic}/gu) ?? []).length;
}

export function wordCount(text: string): number {
  return text
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word) && !/^\[?inserir/i.test(word)).length;
}

/** Conferência da legenda pelo "Guia de Legendas para Posts e Reels". */
export function checkCaption(caption: string, type: string | null): CopyCheck[] {
  const info = postTypeInfo(type);
  const text = caption.trim();
  const tags = hashtagsOf(text);
  const forbidden = found(text, CAPTION_FORBIDDEN);
  const hasReadingTime = /tempo de leitura/i.test(text);
  const checks: CopyCheck[] = [
    { ok: !/[—–]/.test(text), label: "Sem travessão" },
    { ok: text.length <= 2200, label: `${text.length.toLocaleString("pt-BR")} caracteres (limite 2.200)` },
    {
      ok: tags.length >= 8 && tags.length <= 13 && tags.every((tag) => tag === tag.toLowerCase()),
      label: `${tags.length} hashtags${tags.some((tag) => tag !== tag.toLowerCase()) ? ", alguma em maiúscula" : ""} (8 a 13, minúsculas)`,
    },
    { ok: /\n\.\s*\n\.\s*\n\.\s*\n/.test(text) && /hashtags:/i.test(text), label: 'Três pontos e "Hashtags:" antes das hashtags' },
    type === "carrossel_juridico"
      ? { ok: hasReadingTime, label: "Tempo de leitura (carrossel jurídico)" }
      : { ok: !hasReadingTime, label: "Sem tempo de leitura (só em carrossel jurídico)" },
    { ok: forbidden.length === 0, label: forbidden.length ? `Evitar: ${forbidden.map((f) => `"${f}"`).join(", ")}` : "Sem expressões que o guia evita" },
  ];
  // "Por:" só em conteúdo de autoria (jurídico). Post sobre a pessoa (podcast, artigo,
  // congresso, curso...) cita quem é no texto ("Nosso sócio Dr. ...") e não tem a linha.
  const hasAuthorLine = /^\s*por:\s+\S/im.test(text);
  if (info?.juridico) {
    checks.splice(3, 0, { ok: hasAuthorLine, label: 'Linha "Por: … | BP - Área"' });
    checks.splice(4, 0, { ok: text.includes(CTA_JURIDICO), label: "CTA jurídico padrão" });
  } else if (info) {
    checks.splice(3, 0, { ok: !hasAuthorLine, label: 'Sem linha "Por:" (só em conteúdo jurídico)' });
  }
  return checks;
}

/** Conferência da mensagem pelo "Guia de Mensagens para o Grupo da Equipe no WhatsApp". */
export function checkTeamMessage(message: string, type: string | null): CopyCheck[] {
  const info = postTypeInfo(type);
  const text = message.trim();
  const words = wordCount(text);
  const forbidden = found(text, MESSAGE_FORBIDDEN);
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const lastTwo = lines.slice(-2).map((line) => line.toLowerCase());
  const checks: CopyCheck[] = [
    { ok: !/[—–]/.test(text), label: "Sem travessão" },
    { ok: hashtagsOf(text).length === 0, label: "Sem hashtags" },
    { ok: words >= 60 && words <= 160, label: `${words} palavras (cerca de 70 a 140)` },
    { ok: countEmojis(text) <= 3, label: "Sem excesso de emojis" },
    { ok: /curtam|comentem|compartilhem/i.test(text), label: "Pede para curtir, comentar e compartilhar" },
    {
      ok: lastTwo.length === 2 && lastTwo[0].startsWith("instagram:") && lastTwo[1].startsWith("linkedin:"),
      label: "Instagram e LinkedIn no fim",
    },
    { ok: forbidden.length === 0, label: forbidden.length ? `Evitar: ${forbidden.map((f) => `"${f}"`).join(", ")}` : "Sem expressões que o guia evita" },
  ];
  if (info?.reel) {
    checks.splice(5, 0, { ok: !/conteúdo elaborado (por|pel[oa]s?)\b/i.test(text), label: 'Reels: "Vídeo apresentado por", não "Conteúdo elaborado"' });
  } else if (info && !info.juridico) {
    // Guia de mensagens: artigo, participação, congresso... não têm "Conteúdo elaborado".
    checks.splice(5, 0, { ok: !/conteúdo elaborado (por|pel[oa]s?)\b/i.test(text), label: 'Sem "Conteúdo elaborado" (só em conteúdo jurídico)' });
  }
  return checks;
}
