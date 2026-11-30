import { parseDietaryChoice, type DietaryChoice } from "@/lib/festa-convite";

/**
 * Link aberto de convite (sem login e sem acompanhante): alguém do escritório repassa para quem quiser
 * convidar e cada resposta entra na lista da festa marcada com a origem do link.
 */
export const OPEN_LINK_PATH = "/convite/aberto";

export function openLinkPath(token: string): string {
  return `${OPEN_LINK_PATH}/${token}`;
}

/** Marca gravada nas observações do convidado: diz de qual link a pessoa veio. */
export function openLinkMarker(key: string): string {
  return `[event-invite-link:${key}]`;
}

export function openLinkKeyOf(notes: string | null | undefined): string | null {
  return notes?.match(/\[event-invite-link:([a-z0-9-]+)\]/i)?.[1] ?? null;
}

export interface OpenLinkView {
  /** Quem convida (ex.: Gustavo Bismarchi Motta). */
  hostName: string;
  hostFirstName: string;
  closesAt: string | null;
  open: boolean;
}

export interface OpenLinkAnswer {
  name: string;
  phone: string | null;
  attending: boolean;
  dietary: DietaryChoice | null;
}

export interface OpenLinkResult {
  firstName: string;
  attending: boolean;
  dietary: DietaryChoice | null;
}

const clean = (value: unknown, max: number): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Valida a resposta do link aberto. Nome com nome e sobrenome; o campo "site" é armadilha para robôs. */
export function parseOpenLinkAnswer(body: unknown): OpenLinkAnswer | null {
  if (!body || typeof body !== "object") return null;
  const input = body as Record<string, unknown>;
  if (clean(input.site, 200)) return null;
  const name = clean(input.name, 80);
  if (name.length < 5 || name.split(" ").filter((part) => part.length >= 2).length < 2) return null;
  if (typeof input.attending !== "boolean") return null;
  const phone = clean(input.phone, 30);
  if (phone && phone.replace(/\D/g, "").length < 10) return null;
  const dietary = input.attending ? parseDietaryChoice(input.dietary) : null;
  if (dietary === undefined) return null;
  return { name, phone: phone || null, attending: input.attending, dietary };
}
