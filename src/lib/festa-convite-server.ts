import "server-only";

import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isAdminRole } from "@/lib/access-control";
import { FESTA_10_ANOS_EVENT_ID, firstNameOf, formatRsvpDeadline } from "@/lib/event-rsvp";
import { resolveRsvpViewer, rsvpAdminClient, type RsvpViewer } from "@/lib/event-rsvp-server";
import { loadPeopleDirectory } from "@/lib/rh/people-directory";
import { RhHttpError } from "@/lib/rh/qualifications/server";
import { openLinkOrigin } from "@/lib/festa-convite-links-server";
import { awaitingSend, type ConvitesResumo } from "@/lib/festa-convite-menu";
import {
  CONVITE_SAMPLE_TOKEN,
  classifyPhone,
  buildHeadcountPeople,
  computeHeadcount,
  dietarySummary,
  guestEditProblem,
  isInviteToken,
  newGuestProblem,
  parseDietaryChoice,
  type BoardAction,
  type ClientGroupOption,
  type GuestEdit,
  type NewGuest,
  type BoardInvite,
  type BoardPerson,
  type ConvitesBoard,
  type DietaryChoice,
  type GuestAnswer,
  type GuestInviteView,
  type Headcount,
  type HeadcountInvite,
  type SentChannel,
} from "@/lib/festa-convite";

const LOG = "festa-convite";
const EVENT_ID = FESTA_10_ANOS_EVENT_ID;
const SENT_CHANNELS: SentChannel[] = ["whatsapp", "copia", "manual"];
/** Quem recebe o convite pelo link pessoal: clientes e consultores parceiros. */
const INVITE_GUEST_TYPES = ["cliente", "parceiro"];
const INVITE_SELECT =
  "id, name, guest_type, email, phone, company, notes, invite_token, sender_user_id, sent_at, sent_channel, opened_at, open_count, confirmation_status, plus_one, plus_one_name, dietary_restrictions, dietary_info, show_company_logo, responded_at, plus_one_allowed";

interface InviteRow {
  id: string;
  name: string;
  guest_type: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  notes: string | null;
  invite_token: string | null;
  sender_user_id: string | null;
  sent_at: string | null;
  sent_channel: string | null;
  opened_at: string | null;
  open_count: number | null;
  confirmation_status: string;
  plus_one: boolean | null;
  plus_one_name: string | null;
  dietary_restrictions: string | null;
  dietary_info: unknown;
  show_company_logo: boolean | null;
  responded_at: string | null;
  plus_one_allowed: boolean | null;
}

function fail(message: string, status: number, code: string): never {
  throw new RhHttpError(message, status, code);
}

async function loadDeadline(db: SupabaseClient): Promise<string | null> {
  const { data, error } = await db.from("events").select("guest_rsvp_closes_at").eq("id", EVENT_ID).maybeSingle();
  if (error) {
    console.error(`[${LOG}] evento:`, error);
    fail("Não foi possível carregar o evento.", 500, "QUERY_FAILED");
  }
  return (data?.guest_rsvp_closes_at as string | null) ?? null;
}

function isOpen(closesAt: string | null): boolean {
  return !closesAt || Date.now() <= new Date(closesAt).getTime();
}

function attendingOf(status: string): boolean | null {
  if (status === "confirmado") return true;
  if (status === "recusado") return false;
  return null;
}

const LOGO_BUCKET = "MARKETING-SYSTEM-PROJETOS";

/** Logo do grupo do cliente (a mesma do ICP, em icp_group_profiles), pelo nome do grupo gravado no convite. */
async function loadLogos(db: SupabaseClient, companies: (string | null)[]): Promise<Map<string, string>> {
  const names = [...new Set(companies.map((name) => name?.trim()).filter(Boolean))] as string[];
  const logos = new Map<string, string>();
  if (names.length === 0) return logos;
  const { data, error } = await db.from("icp_group_profiles").select("grupo, logo_path, updated_at").in("grupo", names).not("logo_path", "is", null);
  if (error) {
    console.error(`[${LOG}] logos:`, error);
    return logos;
  }
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  for (const row of data ?? []) {
    // O arquivo é regravado no mesmo caminho: a data evita a logo antiga no cache.
    logos.set(row.grupo as string, `${base}/storage/v1/object/public/${LOGO_BUCKET}/${row.logo_path}?v=${Date.parse(row.updated_at as string)}`);
  }
  return logos;
}

/** Restrição gravada pelo convite; resposta antiga (só texto) volta como "Outra". */
function storedDietary(row: InviteRow): { guest: DietaryChoice | null; plusOne: DietaryChoice | null } {
  const info = (row.dietary_info ?? null) as { guest?: unknown; plusOne?: unknown } | null;
  if (info && typeof info === "object") {
    return { guest: info.guest ? (parseDietaryChoice(info.guest) ?? null) : null, plusOne: info.plusOne ? (parseDietaryChoice(info.plusOne) ?? null) : null };
  }
  const legacy = row.dietary_restrictions?.trim();
  return { guest: legacy ? { restrictions: ["outra"], notes: legacy.slice(0, 120) } : null, plusOne: null };
}

/* ───────────────────────── Página do cliente (sem login) ───────────────────────── */

async function findByToken(db: SupabaseClient, token: string): Promise<InviteRow> {
  if (!isInviteToken(token)) fail("Convite não encontrado. Confira o link que você recebeu.", 404, "NOT_FOUND");
  const { data, error } = await db
    .from("event_invites")
    .select(INVITE_SELECT)
    .eq("event_id", EVENT_ID)
    .in("guest_type", INVITE_GUEST_TYPES)
    .eq("invite_token", token)
    .maybeSingle();
  if (error) {
    console.error(`[${LOG}] convite:`, error);
    fail("Não foi possível carregar o convite. Tente de novo.", 500, "QUERY_FAILED");
  }
  if (!data) fail("Convite não encontrado. Confira o link que você recebeu.", 404, "NOT_FOUND");
  return data as InviteRow;
}

function toGuestView(row: InviteRow, closesAt: string | null, sample: boolean, logoUrl: string | null): GuestInviteView {
  const answered = Boolean(row.responded_at);
  const dietary = storedDietary(row);
  return {
    firstName: firstNameOf(row.name),
    name: row.name.trim(),
    logoUrl: row.show_company_logo === false ? null : logoUrl,
    closesAt,
    open: isOpen(closesAt),
    attending: row.responded_at ? attendingOf(row.confirmation_status) : null,
    plusOne: row.responded_at ? row.plus_one : null,
    plusOneName: row.plus_one_name,
    dietary: answered ? dietary.guest : null,
    plusOneDietary: answered ? dietary.plusOne : null,
    respondedAt: row.responded_at,
    plusOneAllowed: row.plus_one_allowed === true,
    sample,
  };
}

/**
 * Convite pelo link pessoal. `track`: conta a abertura (só visita de cliente; quem está
 * logado no ORQESTRAI ou abre a prévia não conta).
 */
export async function getGuestInviteView(token: string, options: { track: boolean; preview: boolean }): Promise<GuestInviteView> {
  const db = rsvpAdminClient();
  const closesAt = await loadDeadline(db);
  if (token === CONVITE_SAMPLE_TOKEN) {
    return { firstName: "", name: "", logoUrl: null, closesAt, open: true, attending: null, plusOne: null, plusOneName: null, dietary: null, plusOneDietary: null, respondedAt: null, plusOneAllowed: true, sample: true };
  }
  const row = await findByToken(db, token);
  if (options.track && !options.preview) {
    const { error } = await db
      .from("event_invites")
      .update({ opened_at: row.opened_at ?? new Date().toISOString(), open_count: (row.open_count ?? 0) + 1 })
      .eq("id", row.id);
    if (error) console.error(`[${LOG}] abertura:`, error);
  }
  const logos = await loadLogos(db, [row.company]);
  return toGuestView(row, closesAt, options.preview, logos.get(row.company?.trim() ?? "") ?? null);
}

export async function saveGuestAnswer(token: string, answer: GuestAnswer): Promise<GuestInviteView> {
  const db = rsvpAdminClient();
  if (token === CONVITE_SAMPLE_TOKEN) fail("Esta é uma página de demonstração: nada é gravado.", 409, "SAMPLE");
  const closesAt = await loadDeadline(db);
  const row = await findByToken(db, token);
  // Convite individual (consultor parceiro ou cliente sem acompanhante): ignora convidado que venha na resposta.
  if (row.plus_one_allowed !== true) answer = { ...answer, plusOne: false, plusOneName: null, plusOneDietary: null };
  if (!isOpen(closesAt)) {
    const when = closesAt ? ` em ${formatRsvpDeadline(closesAt)}` : "";
    fail(`O prazo para responder terminou${when}. Fale com o seu contato no escritório.`, 409, "CLOSED");
  }
  const now = new Date().toISOString();
  const { data, error } = await db
    .from("event_invites")
    .update({
      confirmation_status: answer.attending ? "confirmado" : "recusado",
      plus_one: answer.attending ? answer.plusOne : false,
      plus_one_name: answer.attending && answer.plusOne ? answer.plusOneName : null,
      dietary_restrictions: answer.attending ? dietarySummary(answer.dietary, answer.plusOneDietary) : null,
      dietary_info: answer.attending ? { guest: answer.dietary, plusOne: answer.plusOneDietary } : null,
      responded_at: now,
      updated_at: now,
    })
    .eq("id", row.id)
    .select(INVITE_SELECT)
    .single();
  if (error || !data) {
    console.error(`[${LOG}] gravar resposta:`, error);
    fail("Não foi possível registrar a sua resposta. Tente de novo.", 500, "SAVE_FAILED");
  }
  const logos = await loadLogos(db, [row.company]);
  return toGuestView(data as InviteRow, closesAt, false, logos.get(row.company?.trim() ?? "") ?? null);
}

/* ───────────────────────── Tela de envio (com login) ───────────────────────── */

/** Gerencia os convites: admin ou acesso a Eventos liberado em Usuários. */
function isManager(viewer: RsvpViewer): boolean {
  return isAdminRole({ role: viewer.role, permissions: viewer.permissions }) || Boolean(viewer.permissions?.includes("/eventos"));
}

async function loadInvites(db: SupabaseClient): Promise<InviteRow[]> {
  const { data, error } = await db
    .from("event_invites")
    .select(INVITE_SELECT)
    .eq("event_id", EVENT_ID)
    .in("guest_type", INVITE_GUEST_TYPES)
    .order("name");
  if (error) {
    console.error(`[${LOG}] lista:`, error);
    fail("Não foi possível carregar os convites.", 500, "QUERY_FAILED");
  }
  const rows = (data ?? []) as InviteRow[];
  // Cliente adicionado à lista depois: ganha o link pessoal na primeira vez que a tela abre.
  for (const row of rows.filter((item) => !item.invite_token)) {
    const token = randomBytes(12).toString("base64url");
    const { error: tokenError } = await db.from("event_invites").update({ invite_token: token }).eq("id", row.id);
    if (tokenError) console.error(`[${LOG}] link pessoal:`, tokenError);
    else row.invite_token = token;
  }
  return rows.filter((row) => row.invite_token);
}

/** Área responsável pelo grupo do cliente (Cadastro de clientes), pela origem gravada na importação. */
async function loadAreas(db: SupabaseClient, rows: InviteRow[]): Promise<Map<string, string>> {
  const personIds: string[] = [];
  const contactIds: string[] = [];
  const sourceOf = new Map<string, { kind: string; id: string }>();
  for (const row of rows) {
    const match = row.notes?.match(/\[event-guest-source:(person|contact):([0-9a-f-]{36})\]/i);
    if (!match) continue;
    sourceOf.set(row.id, { kind: match[1], id: match[2] });
    (match[1] === "person" ? personIds : contactIds).push(match[2]);
  }
  const [people, contacts] = await Promise.all([
    personIds.length ? db.from("email_people").select("id, client_group_id").in("id", personIds) : null,
    contactIds.length ? db.from("email_contacts").select("id, client_group_id").in("id", contactIds) : null,
  ]);
  if (people?.error) console.error(`[${LOG}] pessoas:`, people.error);
  if (contacts?.error) console.error(`[${LOG}] contatos:`, contacts.error);
  const groupOf = new Map<string, string>();
  for (const item of people?.data ?? []) if (item.client_group_id) groupOf.set(`person:${item.id}`, item.client_group_id as string);
  for (const item of contacts?.data ?? []) if (item.client_group_id) groupOf.set(`contact:${item.id}`, item.client_group_id as string);
  const groupIds = [...new Set(groupOf.values())];
  const areaOfGroup = new Map<string, string>();
  if (groupIds.length) {
    const { data, error } = await db.from("email_client_groups").select("id, responsible_area").in("id", groupIds);
    if (error) console.error(`[${LOG}] grupos:`, error);
    for (const group of data ?? []) if (group.responsible_area) areaOfGroup.set(group.id as string, group.responsible_area as string);
  }
  const areas = new Map<string, string>();
  for (const [inviteId, source] of sourceOf) {
    const group = groupOf.get(`${source.kind}:${source.id}`);
    const area = group ? areaOfGroup.get(group) : undefined;
    if (area) areas.set(inviteId, area);
  }
  // Incluído à mão (sem origem no cadastro): a área vem do grupo com o mesmo nome; consultor parceiro tem grupo próprio.
  const missing = rows.filter((row) => !areas.has(row.id));
  const companies = [...new Set(missing.map((row) => row.company?.trim()).filter(Boolean) as string[])];
  const areaOfCompany = new Map<string, string>();
  if (companies.length) {
    const { data, error } = await db.from("email_client_groups").select("name, responsible_area").in("name", companies);
    if (error) console.error(`[${LOG}] grupos por nome:`, error);
    for (const group of data ?? []) if (group.responsible_area) areaOfCompany.set(group.name as string, group.responsible_area as string);
  }
  for (const row of missing) {
    const area = row.guest_type === "parceiro" ? CONSULTANT_AREA : areaOfCompany.get(row.company?.trim() ?? "");
    if (area) areas.set(row.id, area);
  }
  return areas;
}

const CONSULTANT_AREA = "Consultores parceiros";

/** Área, empresa ou vínculo que aparece embaixo do nome na lista de lugares. */
function headcountDetail(row: { guest_type: string; company: string | null; notes: string | null }, department: string | null): string | null {
  const notes = row.notes ?? "";
  if (row.guest_type === "colaborador") {
    if (department) return department;
    const area = notes.match(/Cadastro do escritório · ([^\n]+)/)?.[1];
    if (area) return area.trim();
    // Consultor interno: a frente da 1ª linha das notas ("Consultoria Estratégica", "Consultor do Financeiro").
    if (!/consultor/i.test(notes)) return null;
    const front = notes.split("\n")[0].split(" (")[0].trim();
    return front && front.length <= 40 ? front : "Consultor interno";
  }
  if (row.guest_type === "parceiro") return "Consultor parceiro";
  const origin = openLinkOrigin(notes);
  if (origin) return origin;
  const family = notes.match(/Família d[oa] [^.(\n]+\([^)]+\)/i)?.[0] ?? (/noiva do gustavo/i.test(notes) ? "Família do Gustavo (noiva)" : null);
  if (row.guest_type === "cliente") {
    const company = row.company?.trim() || null;
    return family ? [family, company].filter(Boolean).join(" · ") : company;
  }
  return family;
}

/** Lugares da festa inteira (equipe, clientes, consultores e família) contra o contratado no evento, com a lista de pessoas. */
async function loadHeadcount(db: SupabaseClient, directory: Awaited<ReturnType<typeof loadPeopleDirectory>>): Promise<Headcount | null> {
  const [invites, event] = await Promise.all([
    db
      .from("event_invites")
      .select("id, name, guest_type, company, notes, hr_employee_id, confirmation_status, plus_one, plus_one_name, plus_one_allowed")
      .eq("event_id", EVENT_ID)
      .order("name"),
    db.from("events").select("participants_expected").eq("id", EVENT_ID).maybeSingle(),
  ]);
  if (invites.error) {
    console.error(`[${LOG}] lugares:`, invites.error);
    return null;
  }
  const list = invites.data ?? [];
  const logos = await loadLogos(db, list.filter((row) => row.guest_type === "cliente").map((row) => row.company as string | null));
  const byEmployee = new Map(directory.map((person) => [person.id, person]));
  const entries: HeadcountInvite[] = list.map((row) => {
    const employee = row.hr_employee_id ? byEmployee.get(row.hr_employee_id as string) : undefined;
    const logo = row.guest_type === "cliente" ? (logos.get((row.company as string | null)?.trim() ?? "") ?? null) : null;
    return {
      id: row.id as string,
      name: row.name as string,
      guestType: row.guest_type as string,
      status: row.confirmation_status as string,
      notes: (row.notes as string | null) ?? null,
      plusOne: row.plus_one as boolean | null,
      plusOneName: (row.plus_one_name as string | null) ?? null,
      plusOneAllowed: row.plus_one_allowed === true,
      detail: headcountDetail(row as { guest_type: string; company: string | null; notes: string | null }, employee?.department ?? null),
      imageUrl: employee?.avatar_url ?? logo,
      imageIsLogo: !employee?.avatar_url && Boolean(logo),
    };
  });
  return computeHeadcount(buildHeadcountPeople(entries), (event.data?.participants_expected as number | null) ?? null);
}

function toBoardPerson(person: Awaited<ReturnType<typeof loadPeopleDirectory>>[number]): BoardPerson {
  return {
    userId: person.user_id as string,
    name: person.short_name,
    firstName: firstNameOf(person.short_name),
    position: person.position,
    department: person.department,
    avatarUrl: person.avatar_url,
    partner: /s[óo]cio/i.test(person.position ?? ""),
  };
}

/**
 * Monta a tela de envio. `asUserId` ("Ver como"): quem gerencia vê a tela exatamente como aquele remetente vê,
 * sem a gestão; as ações seguem bloqueadas na tela e a API de ações não muda.
 */
async function buildBoard(db: SupabaseClient, viewer: RsvpViewer, asUserId: string | null = null): Promise<ConvitesBoard> {
  const realManager = isManager(viewer);
  const [rows, closesAt, directory] = await Promise.all([loadInvites(db), loadDeadline(db), loadPeopleDirectory(db, LOG)]);
  const previewPerson = realManager && asUserId ? directory.find((person) => person.user_id === asUserId) : undefined;
  const manager = realManager && !previewPerson;
  const viewerId = previewPerson?.user_id ?? viewer.profileId;
  const headcount = manager ? await loadHeadcount(db, directory) : null;
  const visible = manager ? rows : rows.filter((row) => row.sender_user_id === viewerId);
  const senderCount = new Map<string, number>();
  for (const row of rows) if (row.sender_user_id) senderCount.set(row.sender_user_id, (senderCount.get(row.sender_user_id) ?? 0) + 1);
  const senders = realManager
    ? directory
        .filter((person) => person.user_id && senderCount.has(person.user_id))
        .map((person) => ({ ...toBoardPerson(person), invites: senderCount.get(person.user_id as string) ?? 0 }))
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    : [];
  const [areas, logos] = await Promise.all([loadAreas(db, visible), loadLogos(db, visible.map((row) => row.company))]);

  const assigned = new Set(visible.map((row) => row.sender_user_id).filter(Boolean) as string[]);
  const people: BoardPerson[] = directory
    .filter((person) => person.user_id && (assigned.has(person.user_id) || (manager && person.is_active)))
    .map(toBoardPerson);
  const self = directory.find((person) => person.user_id === viewerId);

  const invites: BoardInvite[] = visible.map((row) => ({
    id: row.id,
    name: row.name,
    firstName: firstNameOf(row.name),
    company: row.company,
    area: areas.get(row.id) ?? null,
    // E-mail provisório do cadastro ("preencherN@preencher.com.br") não é contato: não mostra.
    email: row.email && !/@preencher\.com\.br$/i.test(row.email.trim()) ? row.email.trim() : null,
    phone: classifyPhone(row.phone),
    senderUserId: row.sender_user_id,
    token: row.invite_token as string,
    logoUrl: logos.get(row.company?.trim() ?? "") ?? null,
    showLogo: row.show_company_logo !== false,
    sentAt: row.sent_at,
    sentChannel: SENT_CHANNELS.includes(row.sent_channel as SentChannel) ? (row.sent_channel as SentChannel) : null,
    openedAt: row.opened_at,
    attending: row.responded_at ? attendingOf(row.confirmation_status) : null,
    plusOne: row.plus_one === true,
    plusOneName: row.plus_one_name,
    dietary: row.dietary_restrictions,
    respondedAt: row.responded_at,
    consultant: row.guest_type === "parceiro",
    plusOneAllowed: row.plus_one_allowed === true,
  }));

  return {
    manager,
    viewer: { userId: viewerId, firstName: firstNameOf(self?.short_name ?? (previewPerson ? "" : viewer.name)) },
    closesAt,
    invites,
    people,
    headcount,
    preview: previewPerson ? { userId: viewerId, name: previewPerson.short_name } : null,
    senders,
  };
}

/** Resumo para o menu e a tela inicial: se a pessoa é responsável por algum convite e quantos faltam enviar. */
export async function convitesResumoDe(db: SupabaseClient, userId: string): Promise<ConvitesResumo> {
  const { data, error } = await db
    .from("event_invites")
    .select("phone, sent_at, responded_at, confirmation_status")
    .eq("event_id", EVENT_ID)
    .in("guest_type", INVITE_GUEST_TYPES)
    .eq("sender_user_id", userId);
  if (error) {
    console.error(`[${LOG}] resumo:`, error);
    fail("Não foi possível carregar os convites.", 500, "QUERY_FAILED");
  }
  const rows = data ?? [];
  const ready = rows.filter((row) =>
    awaitingSend({
      phoneKind: classifyPhone(row.phone as string | null).kind,
      sentAt: row.sent_at as string | null,
      attending: row.responded_at ? attendingOf(row.confirmation_status as string) : null,
    })
  ).length;
  return { sender: rows.length > 0, ready };
}

export async function getConvitesResumo(): Promise<ConvitesResumo> {
  const db = rsvpAdminClient();
  const viewer = await resolveRsvpViewer(db);
  return convitesResumoDe(db, viewer.profileId);
}

export async function getConvitesBoard(asUserId: string | null = null): Promise<ConvitesBoard> {
  const db = rsvpAdminClient();
  return buildBoard(db, await resolveRsvpViewer(db), asUserId);
}

async function ownInvite(db: SupabaseClient, viewer: RsvpViewer, inviteId: string): Promise<{ id: string; sender_user_id: string | null }> {
  const { data, error } = await db
    .from("event_invites")
    .select("id, sender_user_id")
    .eq("id", inviteId)
    .eq("event_id", EVENT_ID)
    .in("guest_type", INVITE_GUEST_TYPES)
    .maybeSingle();
  if (error || !data) fail("Convite não encontrado.", 404, "NOT_FOUND");
  if (!isManager(viewer) && data.sender_user_id !== viewer.profileId) fail("Este convite não está com você.", 403, "FORBIDDEN");
  return data as { id: string; sender_user_id: string | null };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseBoardAction(body: unknown): BoardAction | null {
  if (!body || typeof body !== "object") return null;
  const input = body as Record<string, unknown>;
  const inviteId = typeof input.inviteId === "string" && UUID.test(input.inviteId) ? input.inviteId : null;
  switch (input.action) {
    case "mark_sent":
      return inviteId && SENT_CHANNELS.includes(input.channel as SentChannel)
        ? { action: "mark_sent", inviteId, channel: input.channel as SentChannel }
        : null;
    case "unmark_sent":
      return inviteId ? { action: "unmark_sent", inviteId } : null;
    case "set_phone":
      return inviteId && typeof input.phone === "string" && input.phone.length <= 30
        ? { action: "set_phone", inviteId, phone: input.phone.trim() }
        : null;
    case "set_logo":
      return inviteId && typeof input.show === "boolean" ? { action: "set_logo", inviteId, show: input.show } : null;
    case "set_sender": {
      const ids = Array.isArray(input.inviteIds) ? input.inviteIds.filter((id): id is string => typeof id === "string" && UUID.test(id)) : [];
      const sender = input.senderUserId === null ? null : typeof input.senderUserId === "string" && UUID.test(input.senderUserId) ? input.senderUserId : undefined;
      return ids.length > 0 && ids.length <= 500 && sender !== undefined ? { action: "set_sender", inviteIds: ids, senderUserId: sender } : null;
    }
    case "set_answer": {
      const attending = input.attending === null ? null : typeof input.attending === "boolean" ? input.attending : undefined;
      if (!inviteId || attending === undefined) return null;
      const name = attending === true && typeof input.plusOneName === "string" ? input.plusOneName.trim().replace(/\s+/g, " ").slice(0, 80) : "";
      return { action: "set_answer", inviteId, attending, plusOneName: name.length >= 2 ? name : null };
    }
    case "add_guest": {
      const raw = (input.guest ?? {}) as Record<string, unknown>;
      const text = (value: unknown, max: number) =>
        typeof value === "string" && value.trim() ? value.replace(/\s+/g, " ").trim().slice(0, max) : null;
      const guestType = raw.guestType === "parceiro" ? "parceiro" : raw.guestType === "cliente" ? "cliente" : null;
      const sender = raw.senderUserId === null || raw.senderUserId === undefined ? null : typeof raw.senderUserId === "string" && UUID.test(raw.senderUserId) ? raw.senderUserId : undefined;
      if (!guestType || sender === undefined) return null;
      const phone = text(raw.phone, 30);
      const guest: NewGuest = {
        guestType,
        name: text(raw.name, 80) ?? "",
        company: guestType === "cliente" ? text(raw.company, 120) : null,
        phone: phone ? (classifyPhone(phone).display ?? phone) : null,
        email: text(raw.email, 120)?.toLowerCase() ?? null,
        role: text(raw.role, 80),
        senderUserId: sender,
        plusOneAllowed: typeof raw.plusOneAllowed === "boolean" ? raw.plusOneAllowed : guestType === "cliente",
        showLogo: raw.showLogo !== false,
        answer: null,
        note: text(raw.note, 200),
      };
      const answer = (raw.answer ?? null) as Record<string, unknown> | null;
      if (answer && typeof answer.attending === "boolean") {
        guest.answer = { attending: answer.attending, plusOneName: answer.attending ? text(answer.plusOneName, 80) : null };
      }
      return { action: "add_guest", guest };
    }
    case "edit_guest": {
      const raw = (input.edit ?? {}) as Record<string, unknown>;
      const text = (value: unknown, max: number) =>
        typeof value === "string" && value.trim() ? value.replace(/\s+/g, " ").trim().slice(0, max) : null;
      const guestType = raw.guestType === "parceiro" ? "parceiro" : raw.guestType === "cliente" ? "cliente" : null;
      if (!inviteId || !guestType) return null;
      const phone = text(raw.phone, 30);
      const edit: GuestEdit = {
        guestType,
        name: text(raw.name, 80) ?? "",
        company: guestType === "cliente" ? text(raw.company, 120) : null,
        email: text(raw.email, 120)?.toLowerCase() ?? null,
        phone: phone ? (classifyPhone(phone).display ?? phone) : null,
      };
      if (raw.plusOneName !== undefined) edit.plusOneName = text(raw.plusOneName, 80);
      return { action: "edit_guest", inviteId, edit };
    }
    case "set_plus_one_allowed":
      return inviteId && typeof input.allowed === "boolean" ? { action: "set_plus_one_allowed", inviteId, allowed: input.allowed } : null;
    case "set_deadline": {
      if (input.closesAt === null) return { action: "set_deadline", closesAt: null };
      const date = typeof input.closesAt === "string" ? new Date(input.closesAt) : null;
      return date && !Number.isNaN(date.getTime()) ? { action: "set_deadline", closesAt: date.toISOString() } : null;
    }
    default:
      return null;
  }
}

const normalizeName = (name: string) =>
  name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Pessoa do cadastro de clientes que é este convidado (mesmo e-mail ou mesmo nome no grupo), para ligar o convite a ela. */
async function cadastroMarker(db: SupabaseClient, guest: NewGuest): Promise<string | null> {
  if (!guest.company) return null;
  const { data: group } = await db.from("email_client_groups").select("id").ilike("name", guest.company).limit(1).maybeSingle();
  if (!group) return null;
  if (guest.email) {
    const { data: contact } = await db.from("email_contacts").select("id").eq("client_group_id", group.id).ilike("email", guest.email).limit(1).maybeSingle();
    if (contact) return `[event-guest-source:contact:${contact.id}]`;
  }
  const { data: people } = await db.from("email_people").select("id, name").eq("client_group_id", group.id);
  const person = (people ?? []).find((row) => normalizeName((row.name as string | null) ?? "") === normalizeName(guest.name));
  return person ? `[event-guest-source:person:${person.id}]` : null;
}

/** Inclui um convidado pela tela (só quem gerencia): confere duplicidade, liga ao cadastro e registra no histórico. */
async function addGuest(db: SupabaseClient, viewer: RsvpViewer, guest: NewGuest): Promise<void> {
  if (!isManager(viewer)) fail("Só quem gerencia os convites inclui convidados.", 403, "FORBIDDEN");
  const problem = newGuestProblem(guest);
  if (problem) fail(problem, 400, "INVALID");

  const { data: existing, error: existingError } = await db.from("event_invites").select("name, company, phone").eq("event_id", EVENT_ID);
  if (existingError) fail("Não foi possível conferir a lista de convidados.", 500, "QUERY_FAILED");
  const name = normalizeName(guest.name);
  const digits = (guest.phone ?? "").replace(/\D/g, "");
  const twin = (existing ?? []).find(
    (row) => normalizeName((row.name as string | null) ?? "") === name || (digits.length >= 10 && ((row.phone as string | null) ?? "").replace(/\D/g, "").endsWith(digits))
  );
  if (twin) {
    fail(`${twin.name as string}${twin.company ? ` (${twin.company as string})` : ""} já está na lista com esse nome ou telefone.`, 409, "DUPLICATE");
  }

  let senderName: string | null = null;
  if (guest.senderUserId) {
    const { data: sender } = await db.from("users").select("id, name, is_active").eq("id", guest.senderUserId).maybeSingle();
    if (!sender || sender.is_active === false) fail("Responsável não encontrado.", 400, "INVALID_SENDER");
    senderName = (sender.name as string | null) ?? null;
  }

  const day = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const marker = await cadastroMarker(db, guest);
  const answerNote = guest.answer
    ? `${guest.answer.attending ? `Vai${guest.answer.plusOneName ? ` com ${guest.answer.plusOneName}` : ""}` : "Não vai"}: registrado por ${viewer.name || "alguém do escritório"} em ${day} (resposta fora do convite).`
    : null;
  const notes = [
    `Incluído por ${viewer.name || "alguém do escritório"} em ${day} pela tela de convites${guest.plusOneAllowed ? ", com direito a acompanhante" : " (convite individual, sem acompanhante)"}.${guest.role ? ` Cargo: ${guest.role}.` : ""}`,
    guest.note ? `Observação: ${guest.note}` : null,
    answerNote,
    marker,
  ]
    .filter(Boolean)
    .join("\n");
  const { data: created, error } = await db
    .from("event_invites")
    .insert({
      event_id: EVENT_ID,
      name: guest.name,
      email: guest.email,
      guest_type: guest.guestType,
      company: guest.company,
      phone: guest.phone,
      notes,
      invite_token: randomBytes(12).toString("base64url"),
      sender_user_id: guest.senderUserId,
      invite_status: "nao_enviado",
      confirmation_status: guest.answer ? (guest.answer.attending ? "confirmado" : "recusado") : "sem_resposta",
      responded_at: guest.answer ? new Date().toISOString() : null,
      plus_one: guest.answer?.attending === true && Boolean(guest.answer.plusOneName),
      plus_one_name: guest.answer?.attending ? guest.answer.plusOneName : null,
      plus_one_allowed: guest.plusOneAllowed,
      show_company_logo: guest.guestType === "cliente" && guest.showLogo,
    })
    .select("id")
    .single();
  if (error || !created) {
    console.error(`[${LOG}] add_guest:`, error);
    fail("Não foi possível incluir o convidado. Tente de novo.", 500, "SAVE_FAILED");
  }
  const kind = guest.guestType === "parceiro" ? "consultor parceiro" : `cliente, ${guest.company}`;
  const { error: historyError } = await db.from("event_history").insert({
    event_id: EVENT_ID,
    action_type: "convidado",
    action_label: `Convidado incluído: ${guest.name} (${kind})${senderName ? ` · remetente ${senderName}` : ""}`,
    payload: { invite_id: created.id, guest_type: guest.guestType, company: guest.company, sender: senderName, via: "tela de convites" },
    actor_user_id: viewer.profileId,
  });
  if (historyError) console.error(`[${LOG}] histórico add_guest:`, historyError);
}

/** Corrige os dados de um convite (só quem gerencia): nome, tipo, grupo, contato e nome do acompanhante. */
async function editGuest(db: SupabaseClient, viewer: RsvpViewer, inviteId: string, edit: GuestEdit): Promise<void> {
  if (!isManager(viewer)) fail("Só quem gerencia os convites edita os dados.", 403, "FORBIDDEN");
  const problem = guestEditProblem(edit);
  if (problem) fail(problem, 400, "INVALID");
  const { data: current } = await db
    .from("event_invites")
    .select("id, name, guest_type, company, email, phone, notes, plus_one, plus_one_name")
    .eq("id", inviteId)
    .eq("event_id", EVENT_ID)
    .in("guest_type", INVITE_GUEST_TYPES)
    .maybeSingle();
  if (!current) fail("Convite não encontrado.", 404, "NOT_FOUND");

  const { data: others, error: othersError } = await db.from("event_invites").select("id, name, company, phone").eq("event_id", EVENT_ID).neq("id", current.id);
  if (othersError) fail("Não foi possível conferir a lista de convidados.", 500, "QUERY_FAILED");
  const name = normalizeName(edit.name);
  const digits = (edit.phone ?? "").replace(/\D/g, "");
  const twin = (others ?? []).find(
    (row) => normalizeName((row.name as string | null) ?? "") === name || (digits.length >= 10 && ((row.phone as string | null) ?? "").replace(/\D/g, "").endsWith(digits))
  );
  if (twin) fail(`${twin.name as string}${twin.company ? ` (${twin.company as string})` : ""} já está na lista com esse nome ou telefone.`, 409, "DUPLICATE");

  const before = [current.name as string, (current.company as string | null) ?? null].filter(Boolean).join(", ");
  const day = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const update: Record<string, unknown> = {
    guest_type: edit.guestType,
    name: edit.name,
    company: edit.company,
    email: edit.email,
    phone: edit.phone,
    notes: `${(current.notes as string | null) ?? ""}\nDados editados por ${viewer.name || "alguém do escritório"} em ${day} (antes: ${before}).`.trim(),
    updated_at: new Date().toISOString(),
  };
  if (edit.plusOneName !== undefined && current.plus_one === true) update.plus_one_name = edit.plusOneName;
  const { error } = await db.from("event_invites").update(update).eq("id", current.id);
  if (error) {
    console.error(`[${LOG}] edit_guest:`, error);
    fail("Não foi possível salvar. Tente de novo.", 500, "SAVE_FAILED");
  }
  const { error: historyError } = await db.from("event_history").insert({
    event_id: EVENT_ID,
    action_type: "convidado",
    action_label: `Dados do convidado editados: ${before} → ${[edit.name, edit.company].filter(Boolean).join(", ")}`,
    payload: { invite_id: current.id, antes: before, depois: edit.name, via: "tela de convites" },
    actor_user_id: viewer.profileId,
  });
  if (historyError) console.error(`[${LOG}] histórico edit_guest:`, historyError);
}

/** Grupos do cadastro de clientes, com a logo do ICP, para escolher ao incluir um convidado (só quem gerencia). */
export async function listClientGroups(): Promise<ClientGroupOption[]> {
  const db = rsvpAdminClient();
  const viewer = await resolveRsvpViewer(db);
  if (!isManager(viewer)) fail("Só quem gerencia os convites vê os grupos.", 403, "FORBIDDEN");
  const { data, error } = await db.from("email_client_groups").select("name").order("name");
  if (error) fail("Não foi possível carregar os grupos.", 500, "QUERY_FAILED");
  const names = [...new Set((data ?? []).map((row) => ((row.name as string | null) ?? "").trim()).filter(Boolean))];
  const logos = await loadLogos(db, names);
  return names.map((name) => ({ name, logoUrl: logos.get(name) ?? null }));
}

/** Ações da tela de envio; devolve a tela atualizada. */
export async function applyBoardAction(action: BoardAction): Promise<ConvitesBoard> {
  const db = rsvpAdminClient();
  const viewer = await resolveRsvpViewer(db);
  const now = new Date().toISOString();
  let error: { message: string } | null = null;

  if (action.action === "add_guest") {
    await addGuest(db, viewer, action.guest);
  } else if (action.action === "edit_guest") {
    await editGuest(db, viewer, action.inviteId, action.edit);
  } else if (action.action === "set_plus_one_allowed") {
    if (!isManager(viewer)) fail("Só quem gerencia os convites libera ou tira o acompanhante.", 403, "FORBIDDEN");
    const { data: current } = await db
      .from("event_invites")
      .select("id, name, notes, plus_one, plus_one_name")
      .eq("id", action.inviteId)
      .eq("event_id", EVENT_ID)
      .in("guest_type", INVITE_GUEST_TYPES)
      .maybeSingle();
    if (!current) fail("Convite não encontrado.", 404, "NOT_FOUND");
    if (!action.allowed && current.plus_one === true) {
      fail(
        `${current.name as string} já confirmou com ${(current.plus_one_name as string | null) ?? "um acompanhante"}. Para tirar, registre a resposta de novo, sem o acompanhante.`,
        409,
        "HAS_COMPANION"
      );
    }
    const day = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
    const note = `Acompanhante ${action.allowed ? "liberado" : "retirado (convite individual)"} por ${viewer.name || "alguém do escritório"} em ${day}.`;
    ({ error } = await db
      .from("event_invites")
      .update({ plus_one_allowed: action.allowed, notes: `${(current.notes as string | null) ?? ""}
${note}`.trim(), updated_at: now })
      .eq("id", current.id));
  } else if (action.action === "mark_sent") {
    const invite = await ownInvite(db, viewer, action.inviteId);
    ({ error } = await db
      .from("event_invites")
      .update({ invite_status: "enviado", sent_at: now, sent_channel: action.channel, sent_by_user_id: viewer.profileId, updated_at: now })
      .eq("id", invite.id));
  } else if (action.action === "unmark_sent") {
    const invite = await ownInvite(db, viewer, action.inviteId);
    ({ error } = await db
      .from("event_invites")
      .update({ invite_status: "nao_enviado", sent_at: null, sent_channel: null, sent_by_user_id: null, updated_at: now })
      .eq("id", invite.id));
  } else if (action.action === "set_phone") {
    const invite = await ownInvite(db, viewer, action.inviteId);
    if (action.phone && classifyPhone(action.phone).kind !== "celular") {
      fail("Informe um celular com DDD, como (19) 91234-5678.", 400, "INVALID_PHONE");
    }
    ({ error } = await db.from("event_invites").update({ phone: action.phone || null, updated_at: now }).eq("id", invite.id));
  } else if (action.action === "set_answer") {
    // Resposta que o cliente deu por fora (WhatsApp, telefone): quem envia ou quem gerencia registra.
    const invite = await ownInvite(db, viewer, action.inviteId);
    const { data: current } = await db.from("event_invites").select("notes").eq("id", invite.id).maybeSingle();
    const day = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
    const label =
      action.attending === null ? "Resposta desfeita" : action.attending ? `Vai${action.plusOneName ? ` com ${action.plusOneName}` : ""}` : "Não vai";
    const note = `${label}: registrado por ${viewer.name || "alguém do escritório"} em ${day} (resposta fora do convite).`;
    ({ error } = await db
      .from("event_invites")
      .update({
        confirmation_status: action.attending === null ? "sem_resposta" : action.attending ? "confirmado" : "recusado",
        responded_at: action.attending === null ? null : now,
        plus_one: action.attending === true ? Boolean(action.plusOneName) : false,
        plus_one_name: action.attending === true ? action.plusOneName : null,
        notes: `${(current?.notes as string | null) ?? ""}\n${note}`.trim(),
        updated_at: now,
      })
      .eq("id", invite.id));
  } else if (action.action === "set_logo") {
    const invite = await ownInvite(db, viewer, action.inviteId);
    ({ error } = await db.from("event_invites").update({ show_company_logo: action.show, updated_at: now }).eq("id", invite.id));
  } else if (action.action === "set_sender") {
    if (!isManager(viewer)) fail("Só quem gerencia os convites define o remetente.", 403, "FORBIDDEN");
    if (action.senderUserId) {
      const { data } = await db.from("users").select("id, is_active").eq("id", action.senderUserId).maybeSingle();
      if (!data || data.is_active === false) fail("Remetente não encontrado.", 400, "INVALID_SENDER");
    }
    ({ error } = await db
      .from("event_invites")
      .update({ sender_user_id: action.senderUserId, updated_at: now })
      .eq("event_id", EVENT_ID)
      .in("guest_type", INVITE_GUEST_TYPES)
      .in("id", action.inviteIds));
  } else {
    if (!isManager(viewer)) fail("Só quem gerencia os convites define o prazo.", 403, "FORBIDDEN");
    ({ error } = await db.from("events").update({ guest_rsvp_closes_at: action.closesAt }).eq("id", EVENT_ID));
  }

  if (error) {
    console.error(`[${LOG}] ${action.action}:`, error);
    fail("Não foi possível salvar. Tente de novo.", 500, "SAVE_FAILED");
  }
  return buildBoard(db, viewer);
}
