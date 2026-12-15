import "server-only";

import { randomBytes } from "node:crypto";
import { FESTA_10_ANOS_EVENT_ID, firstNameOf, formatRsvpDeadline } from "@/lib/event-rsvp";
import { rsvpAdminClient } from "@/lib/event-rsvp-server";
import { RhHttpError } from "@/lib/rh/qualifications/server";
import { dietarySummary } from "@/lib/festa-convite";
import { openLinkKeyOf, openLinkMarker, type OpenLinkAnswer, type OpenLinkResult, type OpenLinkView } from "@/lib/festa-convite-links";

const LOG = "festa-convite-link";
const EVENT_ID = FESTA_10_ANOS_EVENT_ID;

interface OpenLink {
  key: string;
  /** Código do link (16 caracteres): quem tem o link responde. */
  token: string;
  hostName: string;
  /** Como a origem aparece na lista da festa e no quadro de lugares. */
  origin: string;
  /** Teto de respostas pelo link (o link é aberto). */
  limit: number;
}

/** Links abertos da festa. Gustavo: convidados dele, sem acompanhante (pedido de 30/11/2026). */
const OPEN_LINKS: OpenLink[] = [
  { key: "gustavo", token: "_2mZFBy3Hq_NjwGN", hostName: "Gustavo Bismarchi Motta", origin: "Pelo link do Gustavo", limit: 40 },
];

function fail(message: string, status: number, code: string): never {
  throw new RhHttpError(message, status, code);
}

function linkOf(token: string): OpenLink {
  const link = OPEN_LINKS.find((item) => item.token === token);
  if (!link) fail("Convite não encontrado. Confira o link que você recebeu.", 404, "NOT_FOUND");
  return link;
}

/** Origem do convidado ("Pelo link do Gustavo") pela marca gravada nas observações. */
export function openLinkOrigin(notes: string | null | undefined): string | null {
  const key = openLinkKeyOf(notes);
  return key ? (OPEN_LINKS.find((item) => item.key === key)?.origin ?? "Pelo link aberto") : null;
}

async function loadDeadline(): Promise<string | null> {
  const { data, error } = await rsvpAdminClient().from("events").select("guest_rsvp_closes_at").eq("id", EVENT_ID).maybeSingle();
  if (error) console.error(`[${LOG}] prazo:`, error);
  return (data?.guest_rsvp_closes_at as string | null) ?? null;
}

const isOpen = (closesAt: string | null) => !closesAt || Date.now() <= new Date(closesAt).getTime();

export async function getOpenLinkView(token: string): Promise<OpenLinkView> {
  const link = linkOf(token);
  const closesAt = await loadDeadline();
  return { hostName: link.hostName, hostFirstName: firstNameOf(link.hostName), closesAt, open: isOpen(closesAt) };
}

const normalize = (name: string) => name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Grava a resposta como convidado da festa (convidado externo, sem acompanhante), com a marca do link.
 * A mesma pessoa respondendo de novo (mesmo nome pelo mesmo link) atualiza a resposta em vez de duplicar.
 */
export async function saveOpenLinkAnswer(token: string, answer: OpenLinkAnswer): Promise<OpenLinkResult> {
  const link = linkOf(token);
  const closesAt = await loadDeadline();
  if (!isOpen(closesAt)) {
    fail(`O prazo para responder terminou${closesAt ? ` em ${formatRsvpDeadline(closesAt)}` : ""}. Fale com ${firstNameOf(link.hostName)}.`, 409, "CLOSED");
  }
  const db = rsvpAdminClient();
  const marker = openLinkMarker(link.key);
  const { data: existing, error: listError } = await db
    .from("event_invites")
    .select("id, name, notes, phone, plus_one, plus_one_name, plus_one_allowed, dietary_info")
    .eq("event_id", EVENT_ID)
    .like("notes", `%${marker}%`);
  if (listError) {
    console.error(`[${LOG}] lista:`, listError);
    fail("Não foi possível registrar a sua resposta. Tente de novo.", 500, "QUERY_FAILED");
  }
  const same = (existing ?? []).find((row) => normalize(row.name as string) === normalize(answer.name));
  if (!same && (existing ?? []).length >= link.limit) {
    fail(`A lista deste convite já está completa. Fale com ${firstNameOf(link.hostName)}.`, 409, "FULL");
  }
  const now = new Date().toISOString();
  // O link não pergunta por acompanhante, mas a equipe pode ter incluído um depois (ex.: Felipe Girotto Rocha):
  // se a pessoa responder de novo e continuar indo, o acompanhante (e o telefone, se ela não mandar outro) ficam.
  const keepCompanion = Boolean(same && answer.attending && same.plus_one_allowed === true && same.plus_one === true);
  const companionDietary = keepCompanion ? ((same?.dietary_info as { plusOne?: unknown } | null)?.plusOne ?? null) : null;
  const fields = {
    name: answer.name,
    phone: answer.phone ?? ((same?.phone as string | null | undefined) ?? null),
    confirmation_status: answer.attending ? "confirmado" : "recusado",
    responded_at: now,
    plus_one: keepCompanion,
    plus_one_name: keepCompanion ? ((same?.plus_one_name as string | null) ?? null) : null,
    plus_one_allowed: same ? same.plus_one_allowed === true : false,
    dietary_info: answer.attending ? { guest: answer.dietary, plusOne: companionDietary } : null,
    dietary_restrictions: answer.attending ? dietarySummary(answer.dietary, null) : null,
    updated_at: now,
  };
  const { error } = same
    ? await db.from("event_invites").update(fields).eq("id", same.id)
    : await db.from("event_invites").insert({
        ...fields,
        event_id: EVENT_ID,
        guest_type: "convidado_externo",
        invite_status: "enviado",
        invite_token: randomBytes(12).toString("base64url"),
        notes: `Convidado de ${link.hostName} pelo link aberto (sem acompanhante).\n${marker}`,
      });
  if (error) {
    console.error(`[${LOG}] gravar:`, error);
    fail("Não foi possível registrar a sua resposta. Tente de novo.", 500, "SAVE_FAILED");
  }
  return { firstName: firstNameOf(answer.name), attending: answer.attending, dietary: answer.dietary };
}
