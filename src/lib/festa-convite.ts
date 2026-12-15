/**
 * Convite pessoal dos clientes para a festa de 10 anos: link próprio (/convite/<token>),
 * sem login, enviado por um remetente do escritório pelo próprio WhatsApp.
 * Este arquivo é usado no navegador e no servidor.
 */
import { formatRsvpDeadline } from "@/lib/event-rsvp";
import { DIETARY_NEEDS_DETAIL, DIETARY_NONE, hasDietaryRestriction } from "@/lib/rh/registration/types";

export const CONVITE_PATH_PREFIX = "/convite";
/** Página de demonstração: mostra o convite sem cliente e sem gravar nada. */
export const CONVITE_SAMPLE_TOKEN = "exemplo";
export { CONVITES_FESTA_PATH } from "@/lib/festa-convite-menu";
/** Os links enviados aos clientes apontam sempre para o site publicado. */
export const CONVITE_PUBLIC_ORIGIN = "https://www.orqestrai.com.br";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16}$/;

export function isInviteToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

export function invitePath(token: string): string {
  return `${CONVITE_PATH_PREFIX}/${token}`;
}

export function inviteUrl(token: string): string {
  return `${CONVITE_PUBLIC_ORIGIN}${invitePath(token)}`;
}

/** Restrição alimentar de uma pessoa: as mesmas opções da ficha cadastral (Eventos lê do mesmo jeito). */
export interface DietaryChoice {
  restrictions: string[];
  notes: string | null;
}

export const DIETARY_NO_RESTRICTION: DietaryChoice = { restrictions: [DIETARY_NONE], notes: null };

/** Opções do convite, com rótulos curtos para caber em botões. */
export const GUEST_DIETARY_OPTIONS: { value: string; label: string }[] = [
  { value: DIETARY_NONE, label: "Nenhuma" },
  { value: "vegetariano", label: "Vegetariano" },
  { value: "vegano", label: "Vegano" },
  { value: "lactose", label: "Sem lactose" },
  { value: "gluten", label: "Sem glúten" },
  { value: "alergia", label: "Alergia alimentar" },
  { value: "religiosa", label: "Restrição religiosa" },
  { value: "outra", label: "Outra" },
];

export function dietaryNeedsDetail(choice: DietaryChoice): boolean {
  return choice.restrictions.some((item) => DIETARY_NEEDS_DETAIL.has(item));
}

/** Marca ou desmarca uma opção: "Nenhuma" e as demais se excluem; sem nada marcado, volta para "Nenhuma". */
export function toggleDietary(choice: DietaryChoice, value: string): DietaryChoice {
  if (value === DIETARY_NONE) return DIETARY_NO_RESTRICTION;
  const others = choice.restrictions.filter((item) => item !== DIETARY_NONE);
  const next = others.includes(value) ? others.filter((item) => item !== value) : [...others, value];
  if (next.length === 0) return DIETARY_NO_RESTRICTION;
  const choiceNext = { restrictions: next, notes: choice.notes };
  return dietaryNeedsDetail(choiceNext) ? choiceNext : { ...choiceNext, notes: null };
}

/** "Vegetariano, Alergia alimentar (camarão)", com os mesmos nomes dos botões; vazio quando não há restrição. */
export function dietaryText(choice: DietaryChoice | null | undefined): string {
  if (!choice || !hasDietaryRestriction(choice)) return "";
  const labels = choice.restrictions
    .filter((item) => item !== DIETARY_NONE)
    .map((item) => GUEST_DIETARY_OPTIONS.find((option) => option.value === item)?.label ?? item)
    .join(", ");
  return choice.notes ? `${labels} (${choice.notes})` : labels;
}

/** Resumo gravado no convite (o que a aba Convidados e o buffet leem). */
export function dietarySummary(guest: DietaryChoice | null, plusOne: DietaryChoice | null): string | null {
  const parts = [dietaryText(guest), dietaryText(plusOne) ? `Convidado: ${dietaryText(plusOne)}` : ""].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/** O que a página do convite mostra ao cliente. */
export interface GuestInviteView {
  firstName: string;
  /** Nome completo, para a plaquinha do convite. */
  name: string;
  /** Logo da empresa do convidado, quando temos uma. */
  logoUrl: string | null;
  closesAt: string | null;
  /** Ainda dá para responder ou mudar a resposta. */
  open: boolean;
  /** null = ainda não respondeu. */
  attending: boolean | null;
  plusOne: boolean | null;
  plusOneName: string | null;
  dietary: DietaryChoice | null;
  plusOneDietary: DietaryChoice | null;
  respondedAt: string | null;
  /** Pode levar 1 convidado (clientes). Consultor parceiro: convite individual. */
  plusOneAllowed: boolean;
  /** Demonstração (ou prévia de alguém do escritório): nada é gravado. */
  sample: boolean;
}

export interface GuestAnswer {
  attending: boolean;
  plusOne: boolean;
  plusOneName: string | null;
  dietary: DietaryChoice | null;
  plusOneDietary: DietaryChoice | null;
}

const MAX_NAME = 80;
const MAX_DIETARY_NOTES = 120;
const DIETARY_VALUES = new Set(GUEST_DIETARY_OPTIONS.map((option) => option.value));

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : null;
}

/** Restrição válida; ausente vale "Nenhuma". `undefined` = inválida (opção desconhecida ou sem o "qual"). */
export function parseDietaryChoice(value: unknown): DietaryChoice | undefined {
  if (value === null || value === undefined) return DIETARY_NO_RESTRICTION;
  if (typeof value !== "object") return undefined;
  const { restrictions, notes } = value as Record<string, unknown>;
  if (!Array.isArray(restrictions) || restrictions.some((item) => typeof item !== "string" || !DIETARY_VALUES.has(item))) {
    return undefined;
  }
  const picked = [...new Set(restrictions as string[])].filter((item) => item !== DIETARY_NONE);
  if (picked.length === 0) return DIETARY_NO_RESTRICTION;
  const choice: DietaryChoice = { restrictions: picked, notes: null };
  if (!dietaryNeedsDetail(choice)) return choice;
  const detail = cleanText(notes, MAX_DIETARY_NOTES);
  return detail && detail.length >= 2 ? { ...choice, notes: detail } : undefined;
}

/** Valida a resposta: quem vai diz se leva 1 convidado; se levar, o nome é obrigatório. */
export function parseGuestAnswer(body: unknown): GuestAnswer | null {
  if (!body || typeof body !== "object") return null;
  const { attending, plusOne, plusOneName, dietary, plusOneDietary } = body as Record<string, unknown>;
  if (typeof attending !== "boolean") return null;
  if (!attending) return { attending: false, plusOne: false, plusOneName: null, dietary: null, plusOneDietary: null };
  if (typeof plusOne !== "boolean") return null;
  const name = plusOne ? cleanText(plusOneName, MAX_NAME) : null;
  if (plusOne && (!name || name.length < 2)) return null;
  const own = parseDietaryChoice(dietary);
  const companion = plusOne ? parseDietaryChoice(plusOneDietary) : null;
  if (own === undefined || companion === undefined) return null;
  return { attending: true, plusOne, plusOneName: name, dietary: own, plusOneDietary: companion };
}

export type PhoneKind = "celular" | "fixo" | "revisar" | "sem";

export interface PhoneInfo {
  kind: PhoneKind;
  /** Número com DDI para o WhatsApp (só celular). */
  waNumber: string | null;
  display: string | null;
}

/** Classifica o telefone do cadastro: só celular (11 dígitos, começando em 9) abre conversa no WhatsApp. */
export function classifyPhone(raw: string | null | undefined): PhoneInfo {
  const text = (raw ?? "").trim();
  if (!text) return { kind: "sem", waNumber: null, display: null };
  let digits = text.replace(/\D/g, "");
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) digits = digits.slice(2);
  if (digits.length === 11 && digits[2] === "9") {
    return {
      kind: "celular",
      waNumber: `55${digits}`,
      display: `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`,
    };
  }
  if (digits.length === 10 && /[2-5]/.test(digits[2])) {
    return { kind: "fixo", waNumber: null, display: `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}` };
  }
  return { kind: "revisar", waNumber: null, display: text };
}

/** Mensagem que o remetente envia, já com o nome do cliente e o link pessoal. */
export function buildInviteMessage(input: {
  guestFirstName: string;
  senderFirstName: string;
  closesAt: string | null;
  link: string;
  /** false: convite individual (consultor parceiro). */
  plusOne?: boolean;
}): string {
  const greeting = input.guestFirstName ? `Olá, ${input.guestFirstName}!` : "Olá!";
  const sender = input.senderFirstName ? ` Aqui é ${input.senderFirstName}, do Bismarchi | Pires.` : "";
  const deadline = input.closesAt
    ? `. Pedimos a gentileza de confirmar até ${formatRsvpDeadline(input.closesAt)}`
    : "";
  return [
    `${greeting}${sender}`,
    "Neste ano, o escritório completa 10 anos. Essa trajetória foi construída com a confiança de quem caminhou ao nosso lado, e você faz parte dela. Será uma honra ter a sua presença na nossa celebração.",
    `A festa será no dia 17 de dezembro, às 18h, na Fazenda Santa Margarida, em Campinas. ${input.plusOne === false ? "O convite é individual." : "O convite vale para você e mais 1 convidado."}`,
    `Preparamos um convite em seu nome, com o dress code e a confirmação de presença${deadline}:\n${input.link}`,
  ].join("\n\n");
}

export function whatsappUrl(waNumber: string, message: string): string {
  return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
}

export type SentChannel = "whatsapp" | "copia" | "manual";
export type InviteStage = "sem_remetente" | "a_enviar" | "enviado" | "abriu" | "confirmado" | "recusado";

/** Linha da tela de envio. */
export interface BoardInvite {
  id: string;
  name: string;
  firstName: string;
  company: string | null;
  area: string | null;
  email: string | null;
  phone: PhoneInfo;
  senderUserId: string | null;
  token: string;
  /** Logo da empresa (ICP), quando existe, e se ela aparece no convite deste cliente. */
  logoUrl: string | null;
  showLogo: boolean;
  sentAt: string | null;
  sentChannel: SentChannel | null;
  openedAt: string | null;
  attending: boolean | null;
  plusOne: boolean;
  plusOneName: string | null;
  dietary: string | null;
  respondedAt: string | null;
  /** Consultor parceiro (não é cliente): aparece com a etiqueta "Consultor". */
  consultant: boolean;
  /** Pode levar 1 acompanhante (vale o que está marcado no convite; consultor parceiro, em geral, não). */
  plusOneAllowed: boolean;
}

/** Categorias do quadro de lugares. Cada pessoa ocupa um lugar; o acompanhante é uma pessoa à parte. */
export type HeadcountCategory = "equipe" | "consultores_internos" | "consultores" | "clientes" | "familia" | "convidados" | "acompanhantes";

export interface HeadcountGroup {
  key: HeadcountCategory;
  label: string;
  /** Pessoas previstas (quem não vai fica de fora) e confirmadas. */
  expected: number;
  confirmed: number;
}

export type HeadcountStatus = "confirmado" | "recusado" | "sem_resposta";

/** Convite da lista do evento, como entra na conta de lugares (todos os tipos de convidado). */
export interface HeadcountInvite {
  id: string;
  name: string;
  guestType: string;
  status: string;
  notes: string | null;
  plusOne: boolean | null;
  plusOneName: string | null;
  plusOneAllowed: boolean;
  /** Área (equipe), empresa (cliente) ou vínculo (família). */
  detail: string | null;
  /** Foto da pessoa (equipe) ou logo da empresa (cliente). */
  imageUrl: string | null;
  imageIsLogo: boolean;
}

/** Uma pessoa da festa (convidado ou acompanhante), para abrir o quadro de lugares (só para quem gerencia). */
export interface HeadcountPerson {
  id: string;
  name: string;
  group: HeadcountCategory;
  status: HeadcountStatus;
  detail: string | null;
  imageUrl: string | null;
  imageIsLogo: boolean;
  /** Acompanhante: nome de quem o leva. */
  companionOf: string | null;
  /** Acompanhante ainda sem nome: o lugar está reservado porque o convite permite levar alguém. */
  reserved: boolean;
  /** Convidado: o acompanhante dele ("com Fulano" ou "acompanhante reservado"). */
  companionLabel: string | null;
}

/** Lugares da festa: cada pessoa conta 1; quem não respondeu e pode levar alguém já reserva o acompanhante. */
export interface Headcount {
  capacity: number | null;
  expected: number;
  confirmed: number;
  groups: HeadcountGroup[];
  people: HeadcountPerson[];
}

export const HEADCOUNT_LABEL: Record<HeadcountCategory, string> = {
  equipe: "Equipe",
  consultores_internos: "Consultores internos",
  consultores: "Consultores parceiros",
  clientes: "Clientes",
  familia: "Família dos sócios",
  convidados: "Outros convidados",
  acompanhantes: "Acompanhantes",
};

export const HEADCOUNT_ORDER: HeadcountCategory[] = ["equipe", "consultores_internos", "consultores", "clientes", "familia", "convidados", "acompanhantes"];

const FAMILY_NOTE = /fam[ií]lia d[oa] |familiar de s[óo]cio|noiva do /i;

/**
 * Categoria de quem foi convidado. Consultor da casa (Zamboni, Camila, Marcos) e consultor parceiro ficam em
 * "Consultores"; família dos sócios vale também para quem entra pelo grupo de um cliente (os Serafim).
 */
export function headcountCategoryOf(guestType: string, notes: string | null): Exclude<HeadcountCategory, "acompanhantes"> {
  // Consultor do escritório (Camila, Zamboni, Marcos do Financeiro): entra como colaborador, sem ficha no RH.
  if (guestType === "colaborador") return /consultor/i.test(notes ?? "") ? "consultores_internos" : "equipe";
  if (guestType === "parceiro") return "consultores";
  if (FAMILY_NOTE.test(notes ?? "")) return "familia";
  if (guestType === "cliente") return "clientes";
  return "convidados";
}

export function headcountStatusOf(status: string): HeadcountStatus {
  return status === "confirmado" || status === "recusado" ? status : "sem_resposta";
}

/**
 * Pessoas da festa: cada convidado e, logo depois, o acompanhante dele quando existe. Quem confirmou leva o
 * acompanhante que informou; quem ainda não respondeu e pode levar alguém (cliente ou convite que libera; consultor
 * parceiro não leva) já tem o lugar do acompanhante reservado. Quem não vai não leva ninguém.
 */
export function buildHeadcountPeople(invites: HeadcountInvite[]): HeadcountPerson[] {
  const people: HeadcountPerson[] = [];
  for (const invite of invites) {
    const status = headcountStatusOf(invite.status);
    const named = invite.plusOne === true ? invite.plusOneName?.trim() || null : null;
    // Vale o que está marcado em cada convite (clientes, por padrão, podem; cada um pode ser individual).
    const reserves = status === "sem_resposta" && invite.plusOneAllowed;
    const hasCompanion = status !== "recusado" && (invite.plusOne === true || reserves);
    people.push({
      id: invite.id,
      name: invite.name,
      group: headcountCategoryOf(invite.guestType, invite.notes),
      status,
      detail: invite.detail,
      imageUrl: invite.imageUrl,
      imageIsLogo: invite.imageIsLogo,
      companionOf: null,
      reserved: false,
      companionLabel: !hasCompanion ? null : named ? `com ${named}` : invite.plusOne === true ? "com acompanhante (sem nome)" : "acompanhante reservado",
    });
    if (hasCompanion) {
      people.push({
        id: `${invite.id}:acompanhante`,
        name: named ?? (invite.plusOne === true ? "Acompanhante sem nome" : "Acompanhante reservado"),
        group: "acompanhantes",
        status,
        detail: `Acompanhante de ${invite.name}`,
        imageUrl: null,
        imageIsLogo: false,
        companionOf: invite.name,
        reserved: !named && invite.plusOne !== true,
        companionLabel: null,
      });
    }
  }
  return people;
}

export function computeHeadcount(people: HeadcountPerson[], capacity: number | null): Headcount {
  const groups: HeadcountGroup[] = HEADCOUNT_ORDER.map((key) => ({ key, label: HEADCOUNT_LABEL[key], expected: 0, confirmed: 0 }));
  for (const person of people) {
    if (person.status === "recusado") continue;
    const group = groups.find((item) => item.key === person.group) as HeadcountGroup;
    group.expected += 1;
    if (person.status === "confirmado") group.confirmed += 1;
  }
  return {
    capacity,
    expected: groups.reduce((sum, group) => sum + group.expected, 0),
    confirmed: groups.reduce((sum, group) => sum + group.confirmed, 0),
    groups: groups.filter((group) => group.expected > 0),
    people,
  };
}

export interface BoardPerson {
  userId: string;
  name: string;
  firstName: string;
  position: string | null;
  department: string | null;
  avatarUrl: string | null;
  /** Sócio de Área ou Sócio Patrimonial. */
  partner: boolean;
}

export interface ConvitesBoard {
  /** Vê todos os convites e define remetentes e prazo. */
  manager: boolean;
  viewer: { userId: string; firstName: string };
  closesAt: string | null;
  invites: BoardInvite[];
  /** Pessoas que podem ser remetentes (só para quem gerencia) e as que já são. */
  people: BoardPerson[];
  /** Lugares da festa inteira (só para quem gerencia). */
  headcount: Headcount | null;
  /** "Ver como": quem gerencia está vendo a tela exatamente como este remetente vê (nada é salvo). */
  preview: { userId: string; name: string } | null;
  /** Remetentes com convites, para o "Ver como" (só para quem gerencia). */
  senders: (BoardPerson & { invites: number })[];
}

export function stageOf(invite: BoardInvite): InviteStage {
  if (invite.attending === true) return "confirmado";
  if (invite.attending === false) return "recusado";
  if (invite.openedAt) return "abriu";
  if (invite.sentAt) return "enviado";
  return invite.senderUserId ? "a_enviar" : "sem_remetente";
}

export interface BoardCounts {
  total: number;
  sent: number;
  opened: number;
  confirmed: number;
  declined: number;
  /** Pessoas confirmadas contando os acompanhantes. */
  headcount: number;
  noSender: number;
}

export function countBoard(invites: BoardInvite[]): BoardCounts {
  const counts: BoardCounts = { total: invites.length, sent: 0, opened: 0, confirmed: 0, declined: 0, headcount: 0, noSender: 0 };
  for (const invite of invites) {
    if (invite.sentAt) counts.sent += 1;
    if (invite.openedAt) counts.opened += 1;
    if (invite.attending === true) {
      counts.confirmed += 1;
      counts.headcount += invite.plusOne ? 2 : 1;
    } else if (invite.attending === false) counts.declined += 1;
    if (!invite.senderUserId) counts.noSender += 1;
  }
  return counts;
}

/** Convidado incluído pela tela de convites (quem gerencia), sem passar pelo cadastro. */
export interface NewGuest {
  /** Cliente leva 1 acompanhante; consultor parceiro tem convite individual. */
  guestType: "cliente" | "parceiro";
  name: string;
  /** Grupo do cliente, como no cadastro (a logo vem por ele). */
  company: string | null;
  phone: string | null;
  email: string | null;
  /** Cargo (vai para as notas). */
  role: string | null;
  senderUserId: string | null;
  /** Pode levar 1 acompanhante (padrão: cliente sim, consultor parceiro não). */
  plusOneAllowed: boolean;
  /** Mostra a logo do grupo no convite (quando o grupo tem logo no ICP). */
  showLogo: boolean;
  /** Já respondeu por fora (WhatsApp, telefone): entra confirmado ou como "não vai". */
  answer: { attending: boolean; plusOneName: string | null } | null;
  /** Observação livre (ex.: "indicação do Gustavo"); vai para as notas. */
  note: string | null;
}

/**
 * Celular sem o 9 (formato antigo, comum no WhatsApp): devolve o número com o 9 para a pessoa conferir.
 * Só sugere; quem confirma é quem está incluindo.
 */
export function suggestMobile(raw: string | null | undefined): string | null {
  let digits = (raw ?? "").replace(/\D/g, "");
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) digits = digits.slice(2);
  if (digits.length !== 10 || !/[6-9]/.test(digits[2])) return null;
  return classifyPhone(`${digits.slice(0, 2)}9${digits.slice(2)}`).display;
}

/** Grupo do cadastro de clientes, para escolher ao incluir um convidado. */
export interface ClientGroupOption {
  name: string;
  logoUrl: string | null;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Confere o convidado novo; devolve o motivo quando falta algo (texto para a pessoa). */
export function newGuestProblem(guest: NewGuest): string | null {
  if (guest.name.trim().length < 2) return "Informe o nome do convidado.";
  if (guest.guestType === "cliente" && !guest.company?.trim()) return "Escolha o grupo do cliente.";
  if (guest.phone && classifyPhone(guest.phone).kind !== "celular") return "Informe o WhatsApp com DDD, como (19) 91234-5678.";
  if (guest.email && !EMAIL_PATTERN.test(guest.email)) return "Confira o e-mail.";
  if (guest.answer?.plusOneName && !guest.plusOneAllowed) return "Para informar o acompanhante, deixe marcado que ele pode levar um.";
  return null;
}

/** Correção dos dados de um convite (quem gerencia): ex.: reserva que virou pessoa, cliente que é consultor. */
export interface GuestEdit {
  guestType: "cliente" | "parceiro";
  name: string;
  company: string | null;
  email: string | null;
  /** null: sem celular; o número é conferido como no "Incluir convidado". */
  phone: string | null;
  /** Nome do acompanhante de quem já confirmou com convidado (undefined: não mexe). */
  plusOneName?: string | null;
}

export function guestEditProblem(edit: GuestEdit): string | null {
  if (edit.name.trim().length < 2) return "Informe o nome do convidado.";
  if (edit.guestType === "cliente" && !edit.company?.trim()) return "Escolha o grupo do cliente.";
  if (edit.phone && classifyPhone(edit.phone).kind !== "celular") return "Informe o WhatsApp com DDD, como (19) 91234-5678.";
  if (edit.email && !EMAIL_PATTERN.test(edit.email)) return "Confira o e-mail.";
  return null;
}

export type BoardAction =
  | { action: "add_guest"; guest: NewGuest }
  | { action: "edit_guest"; inviteId: string; edit: GuestEdit }
  /** Libera ou tira o acompanhante de um convite (só quem gerencia). */
  | { action: "set_plus_one_allowed"; inviteId: string; allowed: boolean }
  | { action: "mark_sent"; inviteId: string; channel: SentChannel }
  | { action: "unmark_sent"; inviteId: string }
  | { action: "set_phone"; inviteId: string; phone: string }
  | { action: "set_logo"; inviteId: string; show: boolean }
  | { action: "set_sender"; inviteIds: string[]; senderUserId: string | null }
  | { action: "set_deadline"; closesAt: string | null }
  /** Resposta que chegou fora do convite (WhatsApp, telefone): vai, não vai ou desfazer (null). */
  | { action: "set_answer"; inviteId: string; attending: boolean | null; plusOneName: string | null };
