import "server-only";

import { TEAM_PANEL_HR_ONLY } from "@/lib/access-control";
import type { FeriasAccessMode } from "@/lib/ferias/access";
import { enviarEmailMicrosoft, microsoftMailConfigurado } from "@/lib/microsoft-mail";
import { buildNotificationEmail } from "@/lib/notifications/email";
import { notifyEmployees } from "@/lib/notifications/server";
import { loadPeopleDirectory } from "@/lib/rh/people-directory";
import { todayInBrasilia } from "@/lib/rh/pdi/progress";
import { collectReports, type EmployeeLink } from "@/lib/rh/pdi/team";
import { corporateEmail } from "@/lib/rh/welcome/corporate-email";
import { computeTeam, createRhServiceClient, toPerson } from "@/lib/rh/team-context";
import { addDaysIso, attentionList } from "./rules";
import { internals, loadDataset } from "./server";
import type { ViewerScope } from "./rules";

/**
 * Resumo semanal ao gestor (decisão 2 de 26/11/2026): toda segunda de manhã, no sino e por e-mail, o que
 * está pedindo atenção na equipe e as datas da semana. Cada canal tem a sua chave nas Configurações.
 * Com a trava do painel ligada, não sai para ninguém.
 */

const MAX_ITEMS = 8;

export async function sendWeeklyTeamDigest(now: Date = new Date()): Promise<{ leaders: number; bell: number; email: number; skipped?: string }> {
  if (TEAM_PANEL_HR_ONLY) return { leaders: 0, bell: 0, email: 0, skipped: "Painel do gestor em teste (TEAM_PANEL_HR_ONLY)." };
  const db = createRhServiceClient();
  const settingsRow = await internals.loadSettings(db);
  const { digest_last_sent_at: _last, ...settings } = settingsRow;
  const emailOn = settings.digest_email_enabled && microsoftMailConfigurado();
  if (!settings.digest_bell_enabled && !emailOn) return { leaders: 0, bell: 0, email: 0, skipped: "Resumo semanal desligado nas Configurações." };

  const [directory, employeesResult, usersResult] = await Promise.all([
    loadPeopleDirectory(db, "equipe-resumo"),
    db.from("hr_employees").select("id, user_id, manager_employee_id, department, position, is_active, is_automation"),
    db.from("users").select("id, email, ferias_access_mode, ferias_area_scope"),
  ]);
  if (employeesResult.error) throw new Error(employeesResult.error.message);
  if (usersResult.error) throw new Error(usersResult.error.message);

  const people = new Map(directory.map((person) => [person.id, toPerson(person)]));
  const links = new Map<string, EmployeeLink>();
  const employees = (employeesResult.data ?? []).filter((row) => !row.is_automation);
  for (const row of employees) {
    links.set(row.id as string, {
      id: row.id as string,
      manager_employee_id: (row.manager_employee_id as string | null) ?? null,
      department: (row.department as string | null) ?? null,
      is_active: Boolean(row.is_active),
    });
  }
  const users = new Map((usersResult.data ?? []).map((row) => [row.id as string, row]));
  const ctx = { people, links };

  // Quem lidera: tem liderado direto ativo ou liderança por área em Usuários.
  const leaders = employees
    .filter((row) => row.is_active && row.user_id)
    .map((row) => {
      const user = users.get(row.user_id as string);
      const team = computeTeam(
        {
          employeeId: row.id as string,
          position: (row.position as string | null) ?? null,
          department: (row.department as string | null) ?? null,
          accessMode: (user?.ferias_access_mode as FeriasAccessMode | null) ?? null,
          areaScope: (user?.ferias_area_scope as string[] | null) ?? null,
        },
        links
      );
      return { row, user, team: [...team].filter((id) => people.get(id)?.is_active) };
    })
    .filter((leader) => leader.team.length > 0);
  if (!leaders.length) return { leaders: 0, bell: 0, email: 0 };

  const ids = [...new Set(leaders.flatMap((leader) => leader.team))];
  const data = await loadDataset(db, ids, links, settings, now);
  const today = todayInBrasilia(now);
  const weekEnd = addDaysIso(today, 6);

  let bell = 0;
  let email = 0;
  for (const leader of leaders) {
    const leaderId = leader.row.id as string;
    const viewer: ViewerScope = { employeeId: leaderId, ownerId: leaderId, isHr: false, canOpenPdi: true, canOpenOneOnOne: true, canOpenFeedback: true, canOpenReview: true };
    const reports = collectReports(leaderId, links.values());
    const members = leader.team.map((id) => internals.buildMember(ctx, id, internals.relationOf(id, leaderId, links, reports), data, viewer, settings, today));
    const attention = attentionList(members).filter((item) => item.tone === "alerta");
    const dates = members.flatMap((member) =>
      member.dates.filter((date) => date.ongoing || date.on <= weekEnd).map((date) => `${member.person.name} · ${date.label.charAt(0).toLowerCase()}${date.label.slice(1)}`)
    );
    if (!attention.length && !dates.length) continue;

    const parts = [
      attention.length ? `${attention.length} ${attention.length === 1 ? "ponto de atenção" : "pontos de atenção"}` : null,
      dates.length ? `${dates.length} ${dates.length === 1 ? "data" : "datas"} na semana` : null,
    ].filter(Boolean);
    const summary = parts.join(" e ");

    if (settings.digest_bell_enabled) {
      await notifyEmployees(db, [leaderId], { kind: "equipe_resumo", title: "Sua equipe nesta semana", body: summary, link: "/equipe" });
      bell += 1;
    }
    const to = emailOn ? corporateEmail((leader.user?.email as string | null) ?? null) : null;
    if (to) {
      const items = [...attention.map((item) => `${item.person.name}: ${item.text.charAt(0).toLowerCase()}${item.text.slice(1)}`), ...dates].slice(0, MAX_ITEMS);
      const extra = attention.length + dates.length - items.length;
      const { subject, html } = buildNotificationEmail({
        recipientName: people.get(leaderId)?.full_name ?? "",
        title: "Sua equipe nesta semana",
        intro: `Resumo de segunda-feira: ${summary}.${extra > 0 ? ` E mais ${extra} no painel.` : ""}`,
        items,
        link: "/equipe",
        button: "Abrir o painel",
      });
      try {
        await enviarEmailMicrosoft({ para: to, assunto: subject, html });
        email += 1;
      } catch (sendError) {
        console.error("[equipe] resumo semanal:", sendError);
      }
    }
  }
  await db.from("hr_team_panel_settings").update({ digest_last_sent_at: now.toISOString() }).eq("id", true);
  return { leaders: leaders.length, bell, email };
}
