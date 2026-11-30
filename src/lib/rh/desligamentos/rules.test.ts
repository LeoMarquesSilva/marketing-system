import { describe, expect, it } from "vitest";
import { sanitizeInterview } from "./interview";
import {
  buildManagerTree,
  groupOf,
  headcountAt,
  monthlySeries,
  monthsBetween,
  periodRange,
  summarizeInterviews,
  tenureBand,
  tenureMonths,
  turnoverRate,
} from "./rules";

describe("tipo e tempo de casa", () => {
  it("agrupa como o Feedz", () => {
    expect(groupOf("pedido_demissao")).toBe("voluntario");
    expect(groupOf("dispensa")).toBe("involuntario");
    expect(groupOf("fim_contrato")).toBe("involuntario");
    expect(groupOf("comum_acordo")).toBe("acordo");
    expect(groupOf(null)).toBe("nao_informado");
  });

  it("meses completos e faixas", () => {
    expect(tenureMonths("2025-03-15", "2026-03-14")).toBe(11);
    expect(tenureMonths("2025-03-15", "2026-03-15")).toBe(12);
    expect(tenureMonths(null, "2026-03-15")).toBeNull();
    expect(tenureBand(5)).toBe("ate_6m");
    expect(tenureBand(11)).toBe("6_12m");
    expect(tenureBand(12)).toBe("1_2a");
    expect(tenureBand(59)).toBe("2_5a");
    expect(tenureBand(60)).toBe("5a_mais");
  });
});

describe("turnover", () => {
  const rows = [
    { admission_date: "2020-01-10", is_active: true, last_day: null },
    { admission_date: "2024-05-01", is_active: false, last_day: "2026-03-20" },
    { admission_date: "2026-02-01", is_active: true, last_day: null },
    // Inativo sem registro: fica de fora (não sabemos quando saiu).
    { admission_date: "2019-01-01", is_active: false, last_day: null },
  ];

  it("quem estava na casa no dia", () => {
    expect(headcountAt(rows, "2026-01-31")).toBe(2);
    expect(headcountAt(rows, "2026-03-20")).toBe(3);
    expect(headcountAt(rows, "2026-03-21")).toBe(2);
  });

  it("fórmula do Feedz", () => {
    expect(turnoverRate(22, 58, 60)).toBe(37.3);
    expect(turnoverRate(1, 0, 0)).toBeNull();
  });

  it("série por mês", () => {
    const series = monthlySeries(monthsBetween("2026-02-01", "2026-03-31"), rows, [{ last_day: "2026-03-20", group: "voluntario" }], "2026-11-26");
    expect(series).toEqual([
      { month: "2026-02", admissions: 1, voluntary: 0, involuntary: 0, other: 0, rate: 0 },
      { month: "2026-03", admissions: 0, voluntary: 1, involuntary: 0, other: 0, rate: 40 },
    ]);
  });

  it("períodos", () => {
    expect(periodRange("12m", "2026-11-26", null)).toMatchObject({ start: "2025-11-27", end: "2026-11-26" });
    expect(periodRange("ano_anterior", "2026-11-26", null)).toMatchObject({ start: "2025-01-01", end: "2025-12-31" });
    expect(monthsBetween("2025-11-27", "2026-02-02")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });
});

describe("entrevista", () => {
  it("guarda só as perguntas da lista, no formato certo", () => {
    expect(sanitizeInterview({ motivo: "  Proposta melhor ", gestor: 4, recomendaria: 11, voltaria: "sim", extra: "x", equipe: "3" })).toEqual({
      motivo: "Proposta melhor",
      gestor: 4,
      equipe: 3,
      voltaria: "sim",
    });
    expect(sanitizeInterview({})).toBeNull();
  });

  it("médias e recomendaria no formato do eNPS", () => {
    const summary = summarizeInterviews([
      { interview: { gestor: 4, recomendaria: 9 } },
      { interview: { gestor: 2, recomendaria: 6 } },
      { interview: { recomendaria: 8 } },
      { interview: null },
    ]);
    expect(summary.count).toBe(3);
    expect(summary.scores.find((score) => score.key === "gestor")).toMatchObject({ average: 3, count: 2 });
    expect(summary.recommend).toEqual({ count: 3, average: 7.7, promoters: 1, passives: 1, detractors: 1, nps: 0 });
  });
});

describe("árvore por gestor direto", () => {
  it("raízes, totais e quem fica solto", () => {
    const people = ["socio", "gestora", "ana", "bia", "solto"].map((id) => ({ id, name: id }));
    const managers: Record<string, string | null> = { socio: null, gestora: "socio", ana: "gestora", bia: "gestora", solto: null };
    const tree = buildManagerTree(people, (id) => managers[id] ?? null);
    expect(tree.roots.map((root) => [root.person.id, root.direct, root.total])).toEqual([["socio", 1, 3]]);
    expect(tree.roots[0].children[0]).toMatchObject({ direct: 2, total: 2 });
    expect(tree.loose.map((person) => person.id)).toEqual(["solto"]);
  });
});
