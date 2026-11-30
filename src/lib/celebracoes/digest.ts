import "server-only";

import { CELEB_HR_ONLY } from "@/lib/access-control";
import { todayInBrasilia } from "@/lib/inicio/dates";
import { enviarEmailMicrosoft, microsoftMailConfigurado } from "@/lib/microsoft-mail";
import { buildNotificationEmail } from "@/lib/notifications/email";
import { corporateEmail } from "@/lib/rh/welcome/corporate-email";
import { createRhServiceClient } from "@/lib/rh/team-context";
import { addDays, anniversaryIn } from "./rules";

/**
 * Resumo semanal ao gestor (decisão 6 de 24/11/2026): na segunda de manhã, um e-mail para cada gestor
 * direto com as datas do time na semana (aniversário, tempo de casa e boas-vindas). Nunca a idade.
 * Só roda com o mural aberto para todos e com o resumo ligado em Configurações.
 */

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function dayLabel(iso: string): string {
  const weekday = WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()];
  return `${weekday}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

interface EmployeeRow {
  id: string;
  full_name: string;
  user_id: string | null;
  manager_employee_id: string | null;
  birth_date: string | null;
  admission_date: string | null;
  is_automation: boolean | null;
}

export async function sendWeeklyDigest(now: Date = new Date()): Promise<{ sent: number; managers: number; skipped?: string }> {
  if (CELEB_HR_ONLY) return { sent: 0, managers: 0, skipped: "Mural de celebrações em teste (CELEB_HR_ONLY)." };
  const db = createRhServiceClient();
  const { data: settings } = await db.from("hr_celebration_settings").select("digest_enabled").eq("id", true).maybeSingle();
  if (settings && settings.digest_enabled === false) return { sent: 0, managers: 0, skipped: "Resumo semanal desligado nas Configurações." };
  if (!microsoftMailConfigurado()) return { sent: 0, managers: 0, skipped: "Microsoft 365 não configurado." };

  const today = todayInBrasilia(now);
  const end = addDays(today, 6);
  const { data, error } = await db
    .from("hr_employees")
    .select("id, full_name, user_id, manager_employee_id, birth_date, admission_date, is_automation")
    .eq("is_active", true);
  if (error) throw new Error(error.message);
  const people = ((data ?? []) as EmployeeRow[]).filter((row) => !row.is_automation);
  const byId = new Map(people.map((row) => [row.id, row]));
  const years = [...new Set([Number(today.slice(0, 4)), Number(end.slice(0, 4))])];
  const inWeek = (iso: string) => iso >= today && iso <= end;

  const byManager = new Map<string, Array<{ on: string; text: string }>>();
  for (const person of people) {
    if (!person.manager_employee_id || !byId.has(person.manager_employee_id)) continue;
    const name = person.full_name.trim().split(/\s+/).filter(Boolean);
    const short = name.length > 1 ? `${name[0]} ${name[name.length - 1]}` : (name[0] ?? "");
    const events: Array<{ on: string; text: string }> = [];
    for (const year of years) {
      if (person.birth_date) {
        const on = anniversaryIn(person.birth_date, year);
        if (inWeek(on)) events.push({ on, text: `${short} · aniversário · ${dayLabel(on)}` });
      }
      if (person.admission_date && year - Number(person.admission_date.slice(0, 4)) >= 1) {
        const on = anniversaryIn(person.admission_date, year);
        const count = year - Number(person.admission_date.slice(0, 4));
        if (inWeek(on)) events.push({ on, text: `${short} · ${count} ${count === 1 ? "ano" : "anos"} de casa · ${dayLabel(on)}` });
      }
    }
    if (person.admission_date && inWeek(person.admission_date)) {
      events.push({ on: person.admission_date, text: `${short} · boas-vindas (primeiro dia) · ${dayLabel(person.admission_date)}` });
    }
    if (!events.length) continue;
    const list = byManager.get(person.manager_employee_id) ?? [];
    list.push(...events);
    byManager.set(person.manager_employee_id, list);
  }
  if (!byManager.size) return { sent: 0, managers: 0 };

  const managerUsers = [...byManager.keys()].flatMap((id) => (byId.get(id)?.user_id ? [byId.get(id)!.user_id as string] : []));
  const { data: users } = await db.from("users").select("id, email").in("id", managerUsers);
  const emailByUser = new Map((users ?? []).map((row) => [row.id as string, corporateEmail(row.email as string | null)]));

  let sent = 0;
  for (const [managerId, events] of byManager) {
    const manager = byId.get(managerId);
    const to = manager?.user_id ? emailByUser.get(manager.user_id) : null;
    if (!manager || !to) continue;
    events.sort((a, b) => a.on.localeCompare(b.on));
    const { subject, html } = buildNotificationEmail({
      recipientName: manager.full_name,
      title: "Celebrações da sua equipe nesta semana",
      intro: `De ${dayLabel(today)} a ${dayLabel(end)}, o seu time tem estas datas. Que tal mandar uma mensagem no mural?`,
      items: events.map((event) => event.text),
      link: "/celebracoes",
      button: "Abrir o mural",
    });
    try {
      await enviarEmailMicrosoft({ para: to, assunto: subject, html });
      sent += 1;
    } catch (sendError) {
      console.error("[celebracoes] resumo semanal:", sendError);
    }
  }
  return { sent, managers: byManager.size };
}
