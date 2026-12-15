import "server-only";

import { timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FESTA_10_ANOS_EVENT_ID } from "@/lib/event-rsvp";
import { rsvpAdminClient } from "@/lib/event-rsvp-server";
import { LISTA_UNAVAILABLE, buildLista, isListaLinkOpen, isListaToken, parseListaLink, type ListaConfirmados, type ListaRow } from "@/lib/festa-lista";
import { getDietaryByUserIds } from "@/lib/rh/registration/server";
import { RhHttpError } from "@/lib/rh/qualifications/server";

const LOG = "festa-lista";
const LOAD_FAILED = "Não foi possível carregar a lista. Tente de novo em instantes.";
/**
 * Link da organizadora em app_settings: { "token": "…", "active": true, "expiresAt": null }.
 * Trocar o código ou pôr "active": false vale na hora, sem publicar. Só admin grava nessa tabela.
 */
export const LISTA_SETTINGS_KEY = "festa_10_anos_lista_organizadora";

/** Só o necessário para montar a lista: telefone, e-mail, código do convite e responsável nem são lidos. */
const LISTA_SELECT = "name, guest_type, confirmation_status, company, notes, plus_one, plus_one_name, transport, dietary_info, dietary_restrictions, hr_employee_id";

function fail(message: string, status: number, code: string): never {
  throw new RhHttpError(message, status, code);
}

function sameToken(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

async function requireOpenLink(db: SupabaseClient, token: string): Promise<void> {
  if (!isListaToken(token)) fail(LISTA_UNAVAILABLE, 404, "NOT_FOUND");
  const { data, error } = await db.from("app_settings").select("value").eq("key", LISTA_SETTINGS_KEY).maybeSingle();
  if (error) {
    console.error(`[${LOG}] link:`, error);
    fail(LOAD_FAILED, 500, "QUERY_FAILED");
  }
  const link = parseListaLink(data?.value);
  // Código errado, trocado, desligado ou vencido: a mesma mensagem, sem dizer qual foi o caso.
  if (!link || !isListaLinkOpen(link) || !sameToken(link.token, token)) fail(LISTA_UNAVAILABLE, 404, "NOT_FOUND");
}

/** Área e restrição alimentar (ficha cadastral) de quem é da equipe. */
async function loadTeam(db: SupabaseClient, employeeIds: string[]) {
  const team = new Map<string, { department: string | null; dietary: unknown }>();
  if (employeeIds.length === 0) return team;
  const { data, error } = await db.from("hr_employees").select("id, department, user_id").in("id", employeeIds);
  if (error) {
    // Melhor a página avisar que não atualizou do que mostrar a equipe sem as restrições.
    console.error(`[${LOG}] equipe:`, error);
    fail(LOAD_FAILED, 500, "QUERY_FAILED");
  }
  const employees = data ?? [];
  const dietary = await getDietaryByUserIds(db, employees.map((row) => row.user_id as string));
  for (const row of employees) {
    team.set(row.id as string, { department: (row.department as string | null) ?? null, dietary: row.user_id ? (dietary.get(row.user_id as string) ?? null) : null });
  }
  return team;
}

/** Confirmados da festa neste momento, para o link da organizadora (sem login: o segredo é o link). */
export async function getListaConfirmados(token: string): Promise<ListaConfirmados> {
  const db = rsvpAdminClient();
  await requireOpenLink(db, token);
  const { data, error } = await db
    .from("event_invites")
    .select(LISTA_SELECT)
    .eq("event_id", FESTA_10_ANOS_EVENT_ID)
    .eq("confirmation_status", "confirmado");
  if (error) {
    console.error(`[${LOG}] convidados:`, error);
    fail(LOAD_FAILED, 500, "QUERY_FAILED");
  }
  const rows = (data ?? []) as (ListaRow & { hr_employee_id: string | null })[];
  const team = await loadTeam(db, [...new Set(rows.map((row) => row.hr_employee_id).filter(Boolean) as string[])]);
  return buildLista(
    rows.map((row) => {
      const member = row.hr_employee_id ? team.get(row.hr_employee_id) : undefined;
      return { ...row, department: member?.department ?? null, registrationDietary: member?.dietary ?? null };
    }),
    new Date().toISOString()
  );
}
