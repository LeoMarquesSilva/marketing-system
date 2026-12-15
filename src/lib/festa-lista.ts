/**
 * Lista de confirmados da festa de 10 anos para quem organiza de fora (Marcele, da M. Tetti): página pública,
 * só de leitura, por um link próprio. Aqui fica o filtro do que pode sair do escritório: nome, grupo ou área,
 * categoria, o que o buffet precisa saber e quem usa o micro-ônibus. Telefone, e-mail, observações, código do
 * convite, responsável, quem recusou e quem não respondeu nunca entram.
 * Este arquivo é usado no navegador e no servidor.
 */
import { isRsvpTransport, usesOutbound, usesReturn } from "@/lib/event-rsvp";
import { headcountCategoryOf } from "@/lib/festa-convite";
import { DIETARY_NONE } from "@/lib/rh/registration/types";

export const LISTA_PATH_PREFIX = "/convite/lista";
/** Enquanto a aba está aberta e visível, a página relê a lista neste intervalo. */
export const LISTA_REFRESH_MS = 60_000;
export const LISTA_UNAVAILABLE = "Este link não está disponível. Fale com o Bismarchi | Pires para receber o link atual.";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,64}$/;

export function isListaToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

/** Link guardado em app_settings: trocar o código, desligar ou pôr validade não exige publicar de novo. */
export interface ListaLink {
  token: string;
  active: boolean;
  expiresAt: string | null;
}

/** Lê a configuração do link; qualquer coisa fora do esperado vale como desligado. */
export function parseListaLink(value: unknown): ListaLink | null {
  if (!value || typeof value !== "object") return null;
  const { token, active, expiresAt } = value as Record<string, unknown>;
  if (!isListaToken(token)) return null;
  const expires = typeof expiresAt === "string" && expiresAt.trim() ? expiresAt : null;
  // Validade escrita errada desliga o link, em vez de deixá-lo aberto para sempre.
  if (expires && Number.isNaN(Date.parse(expires))) return null;
  return { token, active: active === true, expiresAt: expires };
}

export function isListaLinkOpen(link: ListaLink | null, now: Date = new Date()): boolean {
  return Boolean(link && link.active && (!link.expiresAt || now.getTime() < Date.parse(link.expiresAt)));
}

/* ───────────────────────── Restrição alimentar ───────────────────────── */

export type ListaDietaryStatus = "informada" | "nenhuma" | "nao_informada";

export interface ListaDietary {
  status: ListaDietaryStatus;
  /** Só o que o buffet precisa saber ("Sem glúten", "Não come carne suína"). */
  text: string | null;
}

const NOT_INFORMED: ListaDietary = { status: "nao_informada", text: null };
const NO_RESTRICTION: ListaDietary = { status: "nenhuma", text: null };
const ASK_OFFICE: ListaDietary = { status: "informada", text: "Restrição a detalhar com o escritório" };

/** Nomes para a cozinha. "Religiosa" e "Outra" ficam de fora: delas, só interessa o que a pessoa não come. */
const FOOD_LABEL: Record<string, string> = {
  vegetariano: "Vegetariano",
  vegano: "Vegano",
  lactose: "Sem lactose",
  gluten: "Sem glúten",
  alergia: "Alergia alimentar",
};

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Palavras que revelam a religião de alguém (texto sem acento e em minúsculas). */
const RELIGION =
  /relig|crenca|\bfe\b|igreja|templo|bibli|\bdeus\b|jesus|jude[uias]|judai|[kc]as?her|[kc]osher|muculman|islam|\bisla\b|halal|ramada|hindu|budis|advent|evangel|catolic|\bcrist(a|ao|aos|as)\b|protestant|testemunha|espirit|umband|candombl|orixa|quaresma|jejum|sab+ath?|shab+at|\bsanta\b|promessa/;

/**
 * Nome de doença ou condição de saúde: é o motivo, não a restrição. Alergia, intolerância e doença celíaca
 * continuam saindo, porque mudam o preparo.
 */
const HEALTH =
  /diabet|glicemi|insulin|hipertens|pressao alta|colesterol|triglicer|\bgota\b|\brena(l|is)\b|\brins?\b|cardiac|coracao|gastrit|refluxo|ulcera|crohn|colite|bariatric|cirurgi|cancer|quimio|\bhiv\b|gravid|gestant|gestacao|lactante|amament|anorexi|bulimi|medicament|remedio|tratamento/;

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Detalhe escrito pela pessoa; se contar a religião ou uma doença, não sai (o buffet confirma com o escritório). */
function safeDetail(notes: unknown): string | null {
  if (typeof notes !== "string") return null;
  const text = notes.replace(/\s+/g, " ").trim();
  return text && !RELIGION.test(plain(text)) && !HEALTH.test(plain(text)) ? text : null;
}

/** Restrição marcada no convite ou na ficha cadastral, só com o que serve para a cozinha. */
export function listaDietaryOf(choice: unknown): ListaDietary {
  if (!choice || typeof choice !== "object") return NOT_INFORMED;
  const { restrictions, notes } = choice as Record<string, unknown>;
  if (!Array.isArray(restrictions) || restrictions.length === 0) return NOT_INFORMED;
  const picked = restrictions.filter((item): item is string => typeof item === "string" && item !== DIETARY_NONE);
  if (picked.length === 0) return NO_RESTRICTION;
  // A alergia vai por último, para o detalhe ("camarão") ficar ao lado dela.
  const labels = [...picked]
    .sort((a, b) => Number(a === "alergia") - Number(b === "alergia"))
    .map((item) => FOOD_LABEL[item])
    .filter(Boolean);
  const detail = safeDetail(notes);
  if (labels.length === 0) return detail ? { status: "informada", text: capitalize(detail) } : ASK_OFFICE;
  // Marcou algo que pede explicação e o texto não pode sair (ou não existe): avisa que falta um detalhe.
  const missing = !detail && picked.some((item) => !FOOD_LABEL[item] || item === "alergia");
  const complement = detail ?? (missing ? "detalhar com o escritório" : null);
  return { status: "informada", text: complement ? `${labels.join(", ")} (${complement})` : labels.join(", ") };
}

/** Resposta antiga, gravada só em texto: "Vegano · Convidado: Restrição religiosa (não come porco)". */
function listaDietaryFromText(text: string | null | undefined, companion: boolean): ListaDietary {
  const parts = (text ?? "").split(" · ").map((part) => part.trim()).filter(Boolean);
  const mine = parts.filter((part) => /^convidad[oa]:/i.test(part) === companion).map((part) => part.replace(/^convidad[oa]:\s*/i, ""));
  const raw = mine.join(", ").trim();
  if (!raw) return NOT_INFORMED;
  if (/^(nenhuma|nao|sem restric(ao|oes)|nenhuma restricao)\.?$/.test(plain(raw))) return NO_RESTRICTION;
  const cleaned = raw
    .replace(/restri[cç](?:[aã]o|[oõ]es) religiosas?/gi, "")
    .replace(/,\s*\(/g, " (")
    .replace(/^[\s,;:]+|[\s,;:]+$/g, "")
    .replace(/^\((.*)\)$/, "$1");
  const detail = safeDetail(cleaned);
  return detail ? { status: "informada", text: capitalize(detail) } : ASK_OFFICE;
}

/* ───────────────────────── Pessoas ───────────────────────── */

export type ListaCategory = "equipe" | "clientes" | "consultores" | "familia";

export const LISTA_CATEGORY_LABEL: Record<ListaCategory, string> = {
  equipe: "Equipe",
  clientes: "Clientes",
  consultores: "Consultores",
  familia: "Família dos sócios e convidados",
};

export const LISTA_CATEGORIES: ListaCategory[] = ["equipe", "clientes", "consultores", "familia"];

/** O que o servidor lê de cada convite para montar a lista. As observações só servem para achar a categoria. */
export interface ListaRow {
  name: string;
  guest_type: string;
  confirmation_status: string;
  company: string | null;
  notes: string | null;
  plus_one: boolean | null;
  plus_one_name: string | null;
  transport: string | null;
  dietary_info: unknown;
  dietary_restrictions: string | null;
  /** Equipe: área e restrição da ficha cadastral. */
  department?: string | null;
  registrationDietary?: unknown;
}

/** Uma pessoa da festa, como sai para a organizadora. Só estes campos. */
export interface ListaPerson {
  name: string;
  category: ListaCategory;
  /** Empresa ou grupo (clientes e consultores) ou área (equipe). */
  group: string | null;
  /** Acompanhante: nome de quem o leva. */
  companionOf: string | null;
  /** Acompanhante ainda sem nome. */
  nameMissing: boolean;
  dietary: ListaDietary;
  outbound: boolean;
  returning: boolean;
}

export interface ListaConfirmados {
  updatedAt: string;
  total: number;
  guests: number;
  companions: number;
  categories: { key: ListaCategory; label: string; total: number }[];
  bus: { outbound: number; returning: number };
  /** Convidado e, logo depois, o acompanhante dele. */
  people: ListaPerson[];
}

function listaCategoryOf(row: Pick<ListaRow, "guest_type" | "notes">): ListaCategory {
  const category = headcountCategoryOf(row.guest_type, row.notes);
  if (category === "equipe" || category === "clientes") return category;
  return category === "consultores" || category === "consultores_internos" ? "consultores" : "familia";
}

/** Como aparece o acompanhante confirmado que ainda não tem nome. */
export const COMPANION_PENDING = "1 acompanhante (aguardando nome)";

/** "Acompanhante", "Esposa" ou o nome do próprio convidado não dizem quem vem. */
const GENERIC_NAME =
  /^(acompanhante|convidad[oa]|a definir|sem nome|nao (sei|informad[oa]|definid[oa])|espos[oa]|marido|mulher|namorad[oa]|noiv[oa]|filh[oa])( \d+)?[.?]?$/;

function companionNameOf(row: Pick<ListaRow, "name" | "plus_one_name">): string | null {
  const name = row.plus_one_name?.replace(/\s+/g, " ").trim();
  if (!name || GENERIC_NAME.test(plain(name)) || plain(name) === plain(row.name)) return null;
  return name;
}

const asInfo = (value: unknown) => (value && typeof value === "object" ? (value as { guest?: unknown; plusOne?: unknown }) : null);

/** Lista pública: só quem confirmou, com o acompanhante logo depois de quem o leva. */
export function buildLista(rows: ListaRow[], updatedAt: string): ListaConfirmados {
  const confirmed = rows
    .filter((row) => row.confirmation_status === "confirmado")
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const people: ListaPerson[] = [];
  for (const row of confirmed) {
    const guestName = row.name.replace(/\s+/g, " ").trim();
    const category = listaCategoryOf(row);
    const info = asInfo(row.dietary_info);
    const transport = isRsvpTransport(row.transport) ? row.transport : null;
    // O acompanhante segue o transporte de quem o leva, como na planilha do micro-ônibus.
    const trips = { outbound: usesOutbound(transport), returning: usesReturn(transport) };
    const registration = listaDietaryOf(row.registrationDietary);
    const own = registration.status !== "nao_informada" ? registration : info ? listaDietaryOf(info.guest) : listaDietaryFromText(row.dietary_restrictions, false);
    people.push({
      name: guestName,
      category,
      group: (row.guest_type === "colaborador" ? row.department : row.company)?.trim() || null,
      companionOf: null,
      nameMissing: false,
      dietary: own,
      ...trips,
    });
    if (row.plus_one !== true) continue;
    const companion = companionNameOf(row);
    people.push({
      name: companion ?? COMPANION_PENDING,
      category,
      group: null,
      companionOf: guestName,
      nameMissing: !companion,
      dietary: info ? listaDietaryOf(info.plusOne) : listaDietaryFromText(row.dietary_restrictions, true),
      ...trips,
    });
  }
  const companions = people.filter((person) => person.companionOf !== null).length;
  return {
    updatedAt,
    total: people.length,
    guests: people.length - companions,
    companions,
    categories: LISTA_CATEGORIES.map((key) => ({
      key,
      label: LISTA_CATEGORY_LABEL[key],
      total: people.filter((person) => person.category === key).length,
    })).filter((item) => item.total > 0),
    bus: { outbound: people.filter((person) => person.outbound).length, returning: people.filter((person) => person.returning).length },
    people,
  };
}

/* ───────────────────────── Busca e visões ───────────────────────── */

/** Convidado e acompanhante andam juntos: achar um mostra os dois. */
export interface ListaParty {
  guest: ListaPerson;
  companion: ListaPerson | null;
}

export function listaParties(people: ListaPerson[]): ListaParty[] {
  const parties: ListaParty[] = [];
  for (const person of people) {
    if (person.companionOf === null) parties.push({ guest: person, companion: null });
    else if (parties.length) parties[parties.length - 1].companion = person;
  }
  return parties;
}

/** Busca por nome (sem ligar para acento, em qualquer ordem) ou pela empresa, e filtro por categoria. */
export function filterParties(parties: ListaParty[], query: string, category: ListaCategory | null): ListaParty[] {
  const words = plain(query).split(" ").filter(Boolean);
  return parties.filter(({ guest, companion }) => {
    if (category && guest.category !== category) return false;
    if (words.length === 0) return true;
    return [guest, companion].some((person) => {
      if (!person) return false;
      const text = plain(`${person.name} ${person.group ?? ""}`);
      return words.every((word) => text.includes(word));
    });
  });
}

/** Pessoas por restrição, da mais comum para a menos comum, para a cozinha. */
export function dietaryGroups(people: ListaPerson[]): { text: string; people: ListaPerson[] }[] {
  const groups = new Map<string, { text: string; people: ListaPerson[] }>();
  for (const person of people) {
    if (person.dietary.status !== "informada" || !person.dietary.text) continue;
    const key = plain(person.dietary.text);
    const group = groups.get(key) ?? { text: person.dietary.text, people: [] };
    group.people.push(person);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.people.length - a.people.length || a.text.localeCompare(b.text, "pt-BR"));
}

/** "14:32", no horário de Brasília. */
export function listaTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
}

/** "15/12", no horário de Brasília. */
export function listaDay(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
}
