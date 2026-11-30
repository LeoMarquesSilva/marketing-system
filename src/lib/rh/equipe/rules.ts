/** Regras puras do Painel do gestor (testadas em rules.test.ts). */

import type { PdiPerson } from "@/lib/rh/pdi/types";
import type {
  AttentionItem,
  MemberFacts,
  MemberSignal,
  ReviewStage,
  SignalKey,
  TeamAction,
  TeamMember,
  TeamPanelSettings,
  TeamStats,
  UpcomingDate,
} from "./types";

/** Quem está vendo e o que pode abrir (os links só aparecem para telas que a pessoa abre). */
export interface ViewerScope {
  employeeId: string | null;
  /**
   * De quem é o painel. Pendência vira "alerta" (ação) só quando a responsabilidade é dessa pessoa
   * (gestor direto ou quem avalia); a dos liderados indiretos fica como "atenção".
   */
  ownerId: string | null;
  canOpenPdi: boolean;
  canOpenOneOnOne: boolean;
  canOpenFeedback: boolean;
  canOpenReview: boolean;
  isHr: boolean;
}

const KEY_ORDER: SignalKey[] = ["one_on_one", "pdi", "avaliacao", "feedback", "comunicados", "acesso"];

export function shortDay(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

function days(count: number): string {
  return count === 1 ? "1 dia" : `${count} dias`;
}

function firstName(person: PdiPerson | null): string {
  return person?.name.split(" ")[0] ?? "o gestor";
}

function action(kind: TeamAction["kind"], label: string, href: string | null): TeamAction {
  return { kind, label, href };
}

export function oneOnOneSignal(
  member: PdiPerson,
  facts: MemberFacts,
  manager: PdiPerson | null,
  viewer: ViewerScope
): MemberSignal {
  const { one_on_one: info } = facts;
  if (!facts.manager_id) return { key: "one_on_one", tone: "neutro", label: "Sem gestor direto no cadastro", action: null };
  const mine = viewer.employeeId === facts.manager_id;
  const tone = facts.manager_id === viewer.ownerId ? "alerta" : "atencao";
  const pairHref = viewer.canOpenOneOnOne && (mine || viewer.isHr) ? `/1-1/${facts.manager_id}/${member.id}` : null;
  const who = mine ? "" : ` com ${firstName(manager)}`;
  if (info.cadence === "sem_reuniao") {
    return { key: "one_on_one", tone, label: `Nunca teve 1:1${who}`, action: action("marcar_1_1", "Marcar 1:1", pairHref && `${pairHref}?marcar=1`) };
  }
  if (info.cadence === "atrasada") {
    const late = info.days_since !== null ? `1:1${who} há ${days(info.days_since)}` : `1:1${who} atrasada`;
    return { key: "one_on_one", tone, label: late, action: action("marcar_1_1", "Marcar 1:1", pairHref && `${pairHref}?marcar=1`) };
  }
  if (info.next_at && (info.days_since === null || info.days_since > 0)) {
    return { key: "one_on_one", tone: "ok", label: `Próxima 1:1${who} em ${shortDay(info.next_at.slice(0, 10))}`, action: action("abrir_1_1", "Abrir 1:1", pairHref) };
  }
  const label = info.days_since === 0 ? `1:1${who} hoje` : `1:1${who} há ${days(info.days_since ?? 0)}`;
  return { key: "one_on_one", tone: "ok", label, action: action("abrir_1_1", "Abrir 1:1", pairHref) };
}

export function feedbackSignal(
  member: PdiPerson,
  facts: MemberFacts,
  manager: PdiPerson | null,
  viewer: ViewerScope,
  coverageDays: number
): MemberSignal {
  const mine = viewer.employeeId === facts.manager_id;
  const give = mine && viewer.canOpenFeedback ? action("dar_feedback", "Dar feedback", `/feedback?dar=${member.id}`) : null;
  if (!facts.manager_id) {
    const received = facts.feedback.days_received;
    return {
      key: "feedback",
      tone: "neutro",
      label: received === null ? "Nunca recebeu feedback" : `Último feedback há ${days(received)}`,
      action: null,
    };
  }
  const from = mine ? "seu" : `de ${firstName(manager)}`;
  const tone = facts.manager_id === viewer.ownerId ? "alerta" : "atencao";
  const value = facts.feedback.days_from_manager;
  if (value === null) return { key: "feedback", tone, label: `Nunca recebeu feedback ${from}`, action: give };
  if (value > coverageDays) return { key: "feedback", tone, label: `Sem feedback ${from} há ${days(value)}`, action: give };
  return { key: "feedback", tone: "ok", label: value === 0 ? `Feedback ${from} hoje` : `Feedback ${from} há ${days(value)}`, action: give };
}

export function pdiSignal(member: PdiPerson, facts: MemberFacts, viewer: ViewerScope): MemberSignal {
  const pdi = facts.pdi;
  if (!pdi) {
    const create = viewer.canOpenPdi && (viewer.employeeId === facts.manager_id || viewer.isHr) ? action("criar_pdi", "Criar PDI", `/pdi?aba=equipe&criar=${member.id}`) : null;
    return { key: "pdi", tone: "atencao", label: "Sem PDI ativo", action: create };
  }
  const open = action("abrir_pdi", "Abrir PDI", viewer.canOpenPdi ? `/pdi/${pdi.id}` : null);
  const tone = facts.manager_id === viewer.ownerId ? "alerta" : "atencao";
  if (pdi.overdue_actions > 0) {
    return { key: "pdi", tone, label: pdi.overdue_actions === 1 ? "1 ação do PDI vencida" : `${pdi.overdue_actions} ações do PDI vencidas`, action: open };
  }
  if (pdi.due_state === "atrasado") return { key: "pdi", tone, label: `PDI passou do prazo (${shortDay(pdi.due_date)})`, action: open };
  if (pdi.stale) return { key: "pdi", tone: "atencao", label: `PDI sem atualização há ${days(pdi.stale_days ?? 0)}`, action: open };
  return { key: "pdi", tone: "ok", label: `PDI em ${pdi.progress}%`, action: open };
}

export function reviewSignal(member: PdiPerson, facts: MemberFacts, manager: PdiPerson | null, viewer: ViewerScope): MemberSignal | null {
  const review = facts.review;
  if (!review) return null;
  // Frase pela pessoa que está vendo ("sua"); peso pelo dono do painel (quem avalia é ele?).
  const mine = viewer.employeeId !== null && viewer.employeeId === review.evaluator_id;
  const responsible = review.evaluator_id !== null && review.evaluator_id === viewer.ownerId;
  const tone = responsible ? "alerta" : "atencao";
  const result = viewer.canOpenReview ? `/avaliacao/${review.participant_id}/resultado` : null;
  const labels: Record<ReviewStage, () => MemberSignal> = {
    autoavaliacao: () => ({ key: "avaliacao", tone: "neutro", label: `Autoavaliação pendente (até ${shortDay(review.self_due)})`, action: null }),
    avaliar: () => ({
      key: "avaliacao",
      tone,
      label: mine ? `Falta a sua avaliação (até ${shortDay(review.manager_due)})` : `Falta a avaliação de ${firstName(manager)} (até ${shortDay(review.manager_due)})`,
      action: mine ? action("avaliar", "Avaliar", viewer.canOpenReview ? `/avaliacao/${review.participant_id}?tipo=gestor` : null) : null,
    }),
    avaliado: () => ({ key: "avaliacao", tone: "ok", label: `${review.cycle_name}: avaliação enviada`, action: null }),
    calibracao: () => ({ key: "avaliacao", tone: "neutro", label: `${review.cycle_name}: em calibração`, action: null }),
    aguardando_resultado: () => ({ key: "avaliacao", tone: "neutro", label: `${review.cycle_name}: resultado com o RH`, action: null }),
    devolutiva: () => ({
      key: "avaliacao",
      tone,
      label: mine ? "Marcar a devolutiva da avaliação" : `Devolutiva da avaliação com ${firstName(manager)} pendente`,
      action:
        (mine || viewer.isHr) && review.evaluator_id && viewer.canOpenOneOnOne
          ? action("devolutiva", "Marcar devolutiva", `/1-1/${review.evaluator_id}/${member.id}?marcar=1`)
          : null,
    }),
    confirmar: () => ({ key: "avaliacao", tone: "neutro", label: "Devolutiva feita, falta a pessoa confirmar", action: action("ver_avaliacao", "Ver resultado", result) }),
    concluida: () => ({ key: "avaliacao", tone: "ok", label: `${review.cycle_name}: concluída`, action: action("ver_avaliacao", "Ver resultado", result) }),
  };
  return labels[review.stage]();
}

export function commsSignal(facts: MemberFacts): MemberSignal | null {
  const count = facts.comms_pending.length;
  if (!count) return null;
  return {
    key: "comunicados",
    tone: "atencao",
    label: count === 1 ? "1 comunicado sem ciência" : `${count} comunicados sem ciência`,
    action: null,
  };
}

export function accessSignal(facts: MemberFacts, accessDays: number): MemberSignal | null {
  if (!facts.access.has_user) return { key: "acesso", tone: "neutro", label: "Sem acesso ao ORQESTRAI", action: null };
  const seen = facts.access.days_since_seen;
  if (seen === null) return { key: "acesso", tone: "atencao", label: "Nunca entrou no ORQESTRAI", action: null };
  if (seen > accessDays) return { key: "acesso", tone: "atencao", label: `Não entra no ORQESTRAI há ${days(seen)}`, action: null };
  return null;
}

export function buildSignals(
  member: PdiPerson,
  facts: MemberFacts,
  manager: PdiPerson | null,
  viewer: ViewerScope,
  settings: Pick<TeamPanelSettings, "feedback_days" | "access_days">
): MemberSignal[] {
  return [
    oneOnOneSignal(member, facts, manager, viewer),
    feedbackSignal(member, facts, manager, viewer, settings.feedback_days),
    pdiSignal(member, facts, viewer),
    reviewSignal(member, facts, manager, viewer),
    commsSignal(facts),
    accessSignal(facts, settings.access_days),
  ].filter((signal): signal is MemberSignal => Boolean(signal));
}

/** Lista "Precisa de atenção": alertas primeiro, na ordem 1:1, PDI, avaliação, feedback, comunicados, acesso. */
export function attentionList(members: Array<Pick<TeamMember, "person" | "signals">>): AttentionItem[] {
  const items: Array<AttentionItem & { order: number }> = [];
  for (const member of members) {
    for (const signal of member.signals) {
      if (signal.tone !== "alerta" && signal.tone !== "atencao") continue;
      items.push({
        person: member.person,
        key: signal.key,
        tone: signal.tone,
        text: signal.label,
        action: signal.action,
        order: (signal.tone === "alerta" ? 0 : 100) + KEY_ORDER.indexOf(signal.key),
      });
    }
  }
  return items
    .sort((a, b) => a.order - b.order || a.person.name.localeCompare(b.person.name, "pt-BR"))
    .map(({ order: _order, ...item }) => item);
}

export function isOneOnOneOk(facts: MemberFacts): boolean {
  return Boolean(facts.manager_id) && facts.one_on_one.cadence === "em_dia";
}

export function isFeedbackOk(facts: MemberFacts, coverageDays: number): boolean {
  return facts.feedback.days_from_manager !== null && facts.feedback.days_from_manager <= coverageDays;
}

export function isPdiOk(facts: MemberFacts): boolean {
  const pdi = facts.pdi;
  return Boolean(pdi) && pdi!.overdue_actions === 0 && pdi!.due_state !== "atrasado" && !pdi!.stale;
}

export function teamStats(members: Array<Pick<TeamMember, "facts" | "relation" | "alerts">>, coverageDays: number): TeamStats {
  return {
    size: members.length,
    direct: members.filter((member) => member.relation === "direto").length,
    one_on_one_ok: members.filter((member) => isOneOnOneOk(member.facts)).length,
    feedback_ok: members.filter((member) => isFeedbackOk(member.facts, coverageDays)).length,
    pdi_ok: members.filter((member) => isPdiOk(member.facts)).length,
    with_alerts: members.filter((member) => member.alerts > 0).length,
  };
}

// ---------------------------------------------------------------------------
// Próximas datas (30 dias).
// ---------------------------------------------------------------------------

export function addDaysIso(iso: string, amount: number): string {
  const date = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)) + amount));
  return date.toISOString().slice(0, 10);
}

/** Aniversário de uma data (nascimento ou admissão) no ano pedido; 29/02 vira 28/02 em ano comum. */
export function anniversaryOn(date: string, year: number): string {
  const month = date.slice(5, 7);
  let day = date.slice(8, 10);
  if (month === "02" && day === "29") {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    if (!leap) day = "28";
  }
  return `${year}-${month}-${day}`;
}

export interface DateSourceRow {
  birth_date: string | null;
  admission_date: string | null;
  leaves: Array<{ start_date: string; end_date: string; kind: string }>;
  pdi_due: string | null;
}

export function upcomingDates(source: DateSourceRow, today: string, windowDays = 30): UpcomingDate[] {
  const end = addDaysIso(today, windowDays);
  const inWindow = (iso: string) => iso >= today && iso <= end;
  const years = [...new Set([Number(today.slice(0, 4)), Number(end.slice(0, 4))])];
  const result: UpcomingDate[] = [];
  for (const year of years) {
    if (source.birth_date) {
      const on = anniversaryOn(source.birth_date, year);
      if (inWindow(on)) result.push({ kind: "aniversario", on, label: `Aniversário em ${shortDay(on)}` });
    }
    if (source.admission_date) {
      const count = year - Number(source.admission_date.slice(0, 4));
      const on = anniversaryOn(source.admission_date, year);
      if (count >= 1 && inWindow(on)) result.push({ kind: "tempo_de_casa", on, label: `${count} ${count === 1 ? "ano" : "anos"} de casa em ${shortDay(on)}` });
    }
  }
  if (source.admission_date && inWindow(source.admission_date)) {
    result.push({ kind: "boas_vindas", on: source.admission_date, label: `Começa em ${shortDay(source.admission_date)}` });
  }
  for (const leave of source.leaves) {
    const kind = leave.kind === "ferias" ? "ferias" : "recesso";
    const name = kind === "ferias" ? "Férias" : "Recesso";
    if (leave.start_date <= today && leave.end_date >= today) {
      result.push({ kind, on: leave.end_date, label: `${name} até ${shortDay(leave.end_date)}`, ongoing: true });
    } else if (inWindow(leave.start_date)) {
      result.push({ kind, on: leave.start_date, label: `${name} de ${shortDay(leave.start_date)} a ${shortDay(leave.end_date)}` });
    }
  }
  if (source.pdi_due && inWindow(source.pdi_due)) result.push({ kind: "fim_pdi", on: source.pdi_due, label: `PDI vence em ${shortDay(source.pdi_due)}` });
  return result.sort((a, b) => Number(Boolean(b.ongoing)) - Number(Boolean(a.ongoing)) || a.on.localeCompare(b.on));
}

/** Em que etapa da avaliação a pessoa está (ciclo aberto). */
export function reviewStage(
  cycleStatus: "avaliacao" | "calibracao" | "resultados",
  row: { self_submitted_at: string | null; manager_submitted_at: string | null; released_at: string | null; received_at: string | null },
  devolutivaAt: string | null
): ReviewStage {
  if (cycleStatus === "avaliacao") {
    if (!row.manager_submitted_at) return "avaliar";
    if (!row.self_submitted_at) return "autoavaliacao";
    return "avaliado";
  }
  if (cycleStatus === "calibracao") return row.manager_submitted_at ? "calibracao" : "avaliar";
  if (!row.manager_submitted_at) return "avaliar";
  if (!row.released_at) return "aguardando_resultado";
  if (row.received_at) return "concluida";
  return devolutivaAt ? "confirmar" : "devolutiva";
}
