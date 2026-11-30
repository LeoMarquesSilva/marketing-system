import { describe, expect, it } from "vitest";
import type { PdiPerson } from "@/lib/rh/pdi/types";
import {
  accessSignal,
  attentionList,
  buildSignals,
  feedbackSignal,
  oneOnOneSignal,
  pdiSignal,
  reviewSignal,
  reviewStage,
  teamStats,
  upcomingDates,
  type ViewerScope,
} from "./rules";
import type { MemberFacts } from "./types";

const person = (id: string, name: string): PdiPerson => ({
  id,
  name,
  full_name: name,
  department: "Cível",
  position: "Advogada",
  avatar_url: null,
  is_active: true,
});

const ana = person("ana", "Ana Souza");
const gestor = person("gestor", "Bruno Lima");

const manager: ViewerScope = { employeeId: "gestor", ownerId: "gestor", canOpenPdi: true, canOpenOneOnOne: true, canOpenFeedback: true, canOpenReview: true, isHr: false };
const above: ViewerScope = { ...manager, employeeId: "socio", ownerId: "socio" };
/** RH vendo o painel do gestor: frase com o nome, peso de ação. */
const hrOnManager: ViewerScope = { ...manager, employeeId: "rh", ownerId: "gestor", isHr: true };

function facts(change: Partial<MemberFacts> = {}): MemberFacts {
  return {
    manager_id: "gestor",
    one_on_one: { last_at: "2026-11-10T13:00:00Z", days_since: 16, next_at: null, cadence: "em_dia", open_actions: 0 },
    feedback: { days_from_manager: 10, days_received: 5 },
    pdi: { id: "p1", title: "PDI", progress: 40, overdue_actions: 0, due_date: "2027-01-30", due_state: "em_dia", stale_days: 3, stale: false },
    review: null,
    comms_pending: [],
    access: { has_user: true, days_since_seen: 1 },
    ...change,
  };
}

describe("oneOnOneSignal", () => {
  it("atrasada vira alerta com o botão de marcar na dupla", () => {
    const signal = oneOnOneSignal(ana, facts({ one_on_one: { last_at: null, days_since: 42, next_at: null, cadence: "atrasada", open_actions: 0 } }), gestor, manager);
    expect(signal.tone).toBe("alerta");
    expect(signal.label).toBe("1:1 há 42 dias");
    expect(signal.action?.href).toBe("/1-1/gestor/ana?marcar=1");
  });

  it("quem está acima vê o nome do gestor direto e não ganha link da dupla", () => {
    const signal = oneOnOneSignal(ana, facts({ one_on_one: { last_at: null, days_since: null, next_at: null, cadence: "sem_reuniao", open_actions: 0 } }), gestor, above);
    expect(signal.label).toBe("Nunca teve 1:1 com Bruno");
    expect(signal.tone).toBe("atencao");
    expect(signal.action?.href).toBeNull();
  });

  it("o RH no painel do gestor vê a pendência como ação do gestor, com o link da dupla", () => {
    const signal = oneOnOneSignal(ana, facts({ one_on_one: { last_at: null, days_since: 40, next_at: null, cadence: "atrasada", open_actions: 0 } }), gestor, hrOnManager);
    expect(signal).toMatchObject({ tone: "alerta", label: "1:1 com Bruno há 40 dias" });
    expect(signal.action?.href).toBe("/1-1/gestor/ana?marcar=1");
  });

  it("sem gestor direto não inventa cadência", () => {
    expect(oneOnOneSignal(ana, facts({ manager_id: null }), null, manager).tone).toBe("neutro");
  });
});

describe("feedbackSignal", () => {
  it("passou do prazo da cobertura: alerta", () => {
    const signal = feedbackSignal(ana, facts({ feedback: { days_from_manager: 36, days_received: 2 } }), gestor, manager, 30);
    expect(signal).toMatchObject({ tone: "alerta", label: "Sem feedback seu há 36 dias" });
    expect(signal.action?.href).toBe("/feedback?dar=ana");
  });

  it("dentro do prazo: em dia, e quem está acima não ganha o botão", () => {
    const signal = feedbackSignal(ana, facts(), gestor, above, 30);
    expect(signal).toMatchObject({ tone: "ok", label: "Feedback de Bruno há 10 dias", action: null });
  });
});

describe("pdiSignal", () => {
  it("ação vencida pesa mais que o resto", () => {
    const signal = pdiSignal(ana, facts({ pdi: { ...facts().pdi!, overdue_actions: 2, stale: true } }), manager);
    expect(signal).toMatchObject({ tone: "alerta", label: "2 ações do PDI vencidas" });
  });

  it("sem PDI: atenção com o atalho para criar", () => {
    const signal = pdiSignal(ana, facts({ pdi: null }), manager);
    expect(signal.tone).toBe("atencao");
    expect(signal.action?.href).toBe("/pdi?aba=equipe&criar=ana");
  });

  it("sem acesso ao PDI, o link some", () => {
    expect(pdiSignal(ana, facts(), { ...manager, canOpenPdi: false }).action?.href).toBeNull();
  });
});

describe("avaliação", () => {
  const row = { self_submitted_at: null, manager_submitted_at: null, released_at: null, received_at: null };

  it("etapas do ciclo", () => {
    expect(reviewStage("avaliacao", row, null)).toBe("avaliar");
    expect(reviewStage("avaliacao", { ...row, manager_submitted_at: "x" }, null)).toBe("autoavaliacao");
    expect(reviewStage("avaliacao", { ...row, manager_submitted_at: "x", self_submitted_at: "x" }, null)).toBe("avaliado");
    expect(reviewStage("resultados", { ...row, manager_submitted_at: "x" }, null)).toBe("aguardando_resultado");
    expect(reviewStage("resultados", { ...row, manager_submitted_at: "x", released_at: "x" }, null)).toBe("devolutiva");
    expect(reviewStage("resultados", { ...row, manager_submitted_at: "x", released_at: "x" }, "2026-12-01")).toBe("confirmar");
    expect(reviewStage("resultados", { ...row, manager_submitted_at: "x", released_at: "x", received_at: "x" }, null)).toBe("concluida");
  });

  it("falta a avaliação: alerta só para quem avalia", () => {
    const review = { participant_id: "r1", cycle_name: "2027", stage: "avaliar" as const, evaluator_id: "gestor", self_due: "2027-10-10", manager_due: "2027-11-20", devolutiva_at: null };
    expect(reviewSignal(ana, facts({ review }), gestor, manager)).toMatchObject({ tone: "alerta", label: "Falta a sua avaliação (até 20/11)" });
    expect(reviewSignal(ana, facts({ review }), gestor, above)).toMatchObject({ tone: "atencao", label: "Falta a avaliação de Bruno (até 20/11)" });
  });
});

describe("acesso", () => {
  it("só sinaliza quem passou do prazo ou nunca entrou", () => {
    expect(accessSignal(facts(), 30)).toBeNull();
    expect(accessSignal(facts({ access: { has_user: true, days_since_seen: 45 } }), 30)?.label).toBe("Não entra no ORQESTRAI há 45 dias");
    expect(accessSignal(facts({ access: { has_user: true, days_since_seen: null } }), 30)?.label).toBe("Nunca entrou no ORQESTRAI");
    expect(accessSignal(facts({ access: { has_user: false, days_since_seen: null } }), 30)?.tone).toBe("neutro");
  });
});

describe("attentionList e teamStats", () => {
  it("alertas primeiro, na ordem dos módulos", () => {
    const bia = person("bia", "Bia Alves");
    const late = facts({ one_on_one: { last_at: null, days_since: 50, next_at: null, cadence: "atrasada", open_actions: 0 }, pdi: null });
    const members = [
      { person: ana, signals: buildSignals(ana, facts({ access: { has_user: true, days_since_seen: 40 } }), gestor, manager, { feedback_days: 30, access_days: 30 }) },
      { person: bia, signals: buildSignals(bia, late, gestor, manager, { feedback_days: 30, access_days: 30 }) },
    ];
    expect(attentionList(members).map((item) => `${item.person.id}:${item.key}:${item.tone}`)).toEqual([
      "bia:one_on_one:alerta",
      "bia:pdi:atencao",
      "ana:acesso:atencao",
    ]);
  });

  it("conta as coberturas", () => {
    const stats = teamStats(
      [
        { facts: facts(), relation: "direto", alerts: 0 },
        { facts: facts({ feedback: { days_from_manager: null, days_received: null }, pdi: null }), relation: "indireto", alerts: 1 },
      ],
      30
    );
    expect(stats).toEqual({ size: 2, direct: 1, one_on_one_ok: 2, feedback_ok: 1, pdi_ok: 1, with_alerts: 1 });
  });
});

describe("upcomingDates", () => {
  it("aniversário, tempo de casa, férias em andamento e fim do PDI em 30 dias", () => {
    const dates = upcomingDates(
      {
        birth_date: "1990-12-05",
        admission_date: "2020-12-20",
        leaves: [
          { start_date: "2026-11-20", end_date: "2026-11-30", kind: "ferias" },
          { start_date: "2027-03-01", end_date: "2027-03-10", kind: "ferias" },
        ],
        pdi_due: "2026-12-15",
      },
      "2026-11-26"
    );
    expect(dates.map((date) => date.label)).toEqual(["Férias até 30/11", "Aniversário em 05/12", "PDI vence em 15/12", "6 anos de casa em 20/12"]);
  });

  it("virada do ano e 29/02", () => {
    const dates = upcomingDates({ birth_date: "2000-01-03", admission_date: "2024-02-29", leaves: [], pdi_due: null }, "2026-12-20");
    expect(dates.map((date) => date.on)).toEqual(["2027-01-03"]);
    expect(upcomingDates({ birth_date: "2000-02-29", admission_date: null, leaves: [], pdi_due: null }, "2027-02-10")[0]?.on).toBe("2027-02-28");
  });
});
