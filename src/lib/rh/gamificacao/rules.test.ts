import { describe, expect, it } from "vitest";
import type { PdiPerson } from "@/lib/rh/pdi/types";
import {
  areaRanking,
  cycleOf,
  defaultRules,
  drawOne,
  drawPool,
  givingRoom,
  isOutOfContest,
  medals,
  personTotal,
  prizeCandidates,
  ranking,
  recentCycles,
  scoreActions,
  visibleRanking,
} from "./rules";
import type { ActionRule, GamiSettings, Mission, PersonScore } from "./types";

const person = (id: string, department = "Cível"): PdiPerson => ({ id, name: id, full_name: id, department, position: null, avatar_url: null, is_active: true });

const settings: GamiSettings = {
  enabled: true,
  cycle: "mensal",
  models: ["colegas", "acoes", "missoes"],
  peer_allowance: 100,
  peer_max_per_person: 50,
  ranking_visibility: "top3",
  prize_mode: "nenhum",
  prize_description: null,
  prize_value: null,
  prize_goal: null,
  prize_top_n: 3,
  prize_min_givers: 3,
  exclude_partners: true,
  excluded_employee_ids: ["andressa"],
};

describe("ciclos", () => {
  it("mensal e trimestral", () => {
    expect(cycleOf("2026-11-26", "mensal")).toEqual({ start: "2026-11-01", end: "2026-11-30", label: "novembro de 2026" });
    expect(cycleOf("2026-11-26", "trimestral")).toMatchObject({ start: "2026-10-01", end: "2026-12-31", label: "4º trimestre de 2026" });
    expect(recentCycles("2026-01-10", "mensal", 2).map((cycle) => cycle.start)).toEqual(["2026-01-01", "2025-12-01"]);
  });
});

describe("pontos", () => {
  const rules: ActionRule[] = [
    { key: "feedback_enviado", points: 50, cycle_limit: 2, is_active: true },
    { key: "comunicado_ciencia", points: 10, cycle_limit: null, is_active: true },
    { key: "one_on_one", points: 50, cycle_limit: 4, is_active: false },
  ];
  const events = [
    { employee_id: "ana", action: "feedback_enviado" as const, at: "2026-11-02T10:00:00Z" },
    { employee_id: "ana", action: "feedback_enviado" as const, at: "2026-11-03T10:00:00Z" },
    { employee_id: "ana", action: "feedback_enviado" as const, at: "2026-11-04T10:00:00Z" },
    { employee_id: "ana", action: "comunicado_ciencia" as const, at: "2026-11-05T10:00:00Z" },
    { employee_id: "ana", action: "one_on_one" as const, at: "2026-11-06T10:00:00Z" },
  ];

  it("limite por ciclo e ação desligada não conta", () => {
    expect(scoreActions(events, rules)).toEqual([
      { key: "feedback_enviado", count: 3, counted: 2, points: 100 },
      { key: "comunicado_ciencia", count: 1, counted: 1, points: 10 },
    ]);
  });

  it("soma ações, pontos de colegas e missão concluída, só dos modelos ligados", () => {
    const mission: Mission = { id: "m", title: "Reconheça 3", description: null, action_key: "feedback_enviado", target: 3, points: 150, starts_on: "2026-11-01", ends_on: "2026-11-30", is_active: true };
    const kudos = [
      { from_employee_id: "bia", to_employee_id: "ana", points: 20, civil_value: "cliente" as const, created_at: "2026-11-10T10:00:00Z" },
      { from_employee_id: "caio", to_employee_id: "ana", points: 30, civil_value: "cliente" as const, created_at: "2026-11-11T10:00:00Z" },
    ];
    const total = personTotal({ events, kudosReceived: kudos, missions: [mission], rules, models: ["acoes", "colegas", "missoes"], feedbackValues: ["inovacao"] });
    expect(total).toMatchObject({ total: 110 + 50 + 150, kudos_points: 50, kudos_givers: 2, missions_points: 150, by_value: { cliente: 2, inovacao: 1 } });
    expect(personTotal({ events, kudosReceived: kudos, missions: [mission], rules, models: ["colegas"] }).total).toBe(50);
  });

  it("referência pronta, mas desligada até o RH ligar", () => {
    const rules = defaultRules([{ key: "feedback_enviado", points: 70, cycle_limit: null, is_active: true }]);
    expect(rules.find((rule) => rule.key === "feedback_enviado")).toEqual({ key: "feedback_enviado", points: 70, cycle_limit: null, is_active: true });
    expect(rules.find((rule) => rule.key === "one_on_one")).toEqual({ key: "one_on_one", points: 50, cycle_limit: 4, is_active: false });
  });
});

describe("disputa", () => {
  const score = (id: string, total: number, extra: Partial<PersonScore> = {}): PersonScore => ({
    person: person(id),
    total,
    actions: [],
    kudos_points: 0,
    kudos_givers: 0,
    missions_points: 0,
    eligible: true,
    by_value: {},
    ...extra,
  });

  it("sócios e quem posta por função ficam fora", () => {
    expect(isOutOfContest({ id: "socio", isPartner: true }, settings)).toBe(true);
    expect(isOutOfContest({ id: "andressa", isPartner: false }, settings)).toBe(true);
    expect(isOutOfContest({ id: "ana", isPartner: false }, settings)).toBe(false);
  });

  it("ranking com empate e o que o colaborador vê", () => {
    const rows = ranking([score("ana", 300), score("bia", 300), score("caio", 200), score("davi", 100), score("eva", 50, { eligible: false })]);
    expect(rows.map((row) => `${row.person.id}:${row.position}`)).toEqual(["ana:1", "bia:1", "caio:3", "davi:4"]);
    expect(visibleRanking(rows, "top3", "davi").map((row) => row.person.id)).toEqual(["ana", "bia", "caio", "davi"]);
    expect(visibleRanking(rows, "so_rh", "davi").map((row) => row.person.id)).toEqual(["davi"]);
    expect(visibleRanking(rows, "completo", "davi")).toHaveLength(4);
  });

  it("prêmio por meta, top, destaque CIVIL e sorteio", () => {
    const scores = [
      score("ana", 600, { by_value: { cliente: 3 }, kudos_givers: 4 }),
      score("bia", 450, { by_value: { cliente: 1, valorizacao: 2 }, kudos_givers: 2 }),
      score("caio", 100, { kudos_givers: 3 }),
    ];
    expect(prizeCandidates(scores, { ...settings, prize_mode: "meta", prize_goal: 400 }).map((c) => c.person.id)).toEqual(["ana", "bia"]);
    expect(prizeCandidates(scores, { ...settings, prize_mode: "top", prize_top_n: 1 }).map((c) => c.person.id)).toEqual(["ana"]);
    expect(prizeCandidates(scores, { ...settings, prize_mode: "destaque_civil" }).map((c) => `${c.person.id}:${c.civil_value}`)).toEqual(["ana:cliente", "bia:valorizacao"]);
    expect(drawPool(scores, 3).map((s) => s.person.id)).toEqual(["ana", "caio"]);
    expect(drawOne(["ana", "caio"], 0.99)).toBe("caio");
    expect(drawOne([], 0.5)).toBeNull();
  });

  it("média por área só de quem concorre", () => {
    expect(areaRanking([score("a", 100), score("b", 300), { ...score("c", 900), person: person("c", "Trabalhista"), eligible: false }])).toEqual([{ area: "Cível", people: 2, average: 200 }]);
  });
});

describe("cota e medalhas", () => {
  it("cota do ciclo e teto por pessoa", () => {
    const given = [
      { from_employee_id: "ana", to_employee_id: "bia", points: 40, civil_value: "cliente" as const, created_at: "2026-11-02" },
      { from_employee_id: "ana", to_employee_id: "caio", points: 30, civil_value: "cliente" as const, created_at: "2026-11-03" },
    ];
    expect(givingRoom({ allowance: 100, maxPerPerson: 50, givenInCycle: given, to: "bia" })).toEqual({ left: 30, leftForPerson: 10 });
    expect(givingRoom({ allowance: 100, maxPerPerson: 50, givenInCycle: given, to: "davi" })).toEqual({ left: 30, leftForPerson: 30 });
  });

  it("medalhas pelo ano", () => {
    const list = medals([{ employee_id: "ana", action: "feedback_enviado", at: "2026-03-01" }], { cliente: 5 });
    expect(list.find((medal) => medal.key === "primeiro_feedback")?.earned).toBe(true);
    expect(list.find((medal) => medal.key === "reconhecedor")).toMatchObject({ earned: false, progress: 1, threshold: 10 });
    expect(list.find((medal) => medal.key === "valor_civil")?.earned).toBe(true);
  });
});
