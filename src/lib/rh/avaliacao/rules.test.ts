import { describe, expect, it } from "vitest";
import {
  averageByValue,
  canGoBack,
  conceptFor,
  criteriaFor,
  distribution,
  formatScore,
  lowestCriteria,
  missingForSubmit,
  nextStatus,
  normalizeSettings,
  stepState,
  weightedAverage,
} from "./rules";
import { DEFAULT_REVIEW_SETTINGS, DEFAULT_SCALE, type CycleCriterion } from "./types";

const criterion = (id: string, patch: Partial<CycleCriterion> = {}): CycleCriterion => ({
  id,
  name: `Critério ${id}`,
  description: "",
  civil_value: "cliente",
  audience: "todos",
  weight: 1,
  sort_order: 0,
  ...patch,
});

describe("etapas do ciclo", () => {
  it("segue a ordem e só volta da calibração para as avaliações", () => {
    expect(nextStatus("rascunho")).toBe("avaliacao");
    expect(nextStatus("resultados")).toBe("encerrado");
    expect(nextStatus("encerrado")).toBeNull();
    expect(canGoBack("calibracao", "avaliacao")).toBe(true);
    expect(canGoBack("resultados", "calibracao")).toBe(false);
  });
});

describe("critérios da pessoa", () => {
  const list = [criterion("a"), criterion("lid", { audience: "gestores", civil_value: "lideranca" })];
  it("liderança só para quem lidera", () => {
    expect(criteriaFor(list, false, DEFAULT_REVIEW_SETTINGS).map((c) => c.id)).toEqual(["a"]);
    expect(criteriaFor(list, true, DEFAULT_REVIEW_SETTINGS).map((c) => c.id)).toEqual(["a", "lid"]);
    expect(criteriaFor(list, true, { ...DEFAULT_REVIEW_SETTINGS, leadership_criteria: false }).map((c) => c.id)).toEqual(["a"]);
  });
});

describe("notas", () => {
  it("média ponderada ignora critério sem nota", () => {
    const list = [criterion("a"), criterion("b", { weight: 2 }), criterion("c")];
    expect(weightedAverage(list, new Map([["a", 3], ["b", 2], ["c", null]]))).toBe(2.33);
    expect(weightedAverage(list, new Map())).toBeNull();
  });

  it("conceito arredonda para o nível mais próximo", () => {
    expect(conceptFor(2.49, DEFAULT_SCALE)?.label).toBe("Atende parcialmente");
    expect(conceptFor(2.5, DEFAULT_SCALE)?.label).toBe("Atende plenamente");
    expect(conceptFor(3.8, DEFAULT_SCALE)?.label).toBe("Supera");
    expect(conceptFor(null, DEFAULT_SCALE)).toBeNull();
  });

  it("distribuição por conceito e média por valor", () => {
    expect(distribution([1, 2.8, 3.1, 4, null], DEFAULT_SCALE).map((d) => d.count)).toEqual([1, 0, 2, 1]);
    const list = [criterion("a"), criterion("b"), criterion("c", { civil_value: "inovacao" })];
    const byValue = averageByValue(list, new Map([["a", 3], ["b", 2], ["c", 4]]));
    expect(byValue.get("cliente")).toBe(2.5);
    expect(byValue.get("inovacao")).toBe(4);
  });

  it("formata com vírgula", () => {
    expect(formatScore(2.8)).toBe("2,80");
    expect(formatScore(null)).toBe("–");
  });
});

describe("envio", () => {
  const list = [criterion("a"), criterion("b")];
  it("aponta o que falta (nota e comentário obrigatório)", () => {
    expect(missingForSubmit(list, [{ criterion_id: "a", score: 3, comment: "ok" }], true)).toEqual(["Critério b"]);
    expect(missingForSubmit(list, [{ criterion_id: "a", score: 3, comment: " " }, { criterion_id: "b", score: 2, comment: "x" }], true)).toEqual(["Critério a"]);
    expect(missingForSubmit(list, [{ criterion_id: "a", score: 3, comment: null }, { criterion_id: "b", score: 2, comment: null }], false)).toEqual([]);
  });

  it("situação de cada etapa", () => {
    expect(stepState(null, [])).toBe("pendente");
    expect(stepState(null, [{ score: null, comment: "rascunho" }])).toBe("rascunho");
    expect(stepState("2026-11-24", [])).toBe("enviada");
  });
});

describe("PDI sugerido", () => {
  it("pega os mais baixos abaixo de 'atende plenamente'", () => {
    const items = [{ name: "a", score: 3 }, { name: "b", score: 1 }, { name: "c", score: 2 }, { name: "d", score: 2 }, { name: "e", score: 4 }];
    expect(lowestCriteria(items).map((i) => i.name)).toEqual(["b", "c", "d"]);
    expect(lowestCriteria([{ name: "a", score: 3 }])).toEqual([]);
  });
});

describe("configurações", () => {
  it("preenche o que faltar com o padrão", () => {
    expect(normalizeSettings({ manager_sees_self: false })).toEqual({ ...DEFAULT_REVIEW_SETTINGS, manager_sees_self: false });
    expect(normalizeSettings(null)).toEqual(DEFAULT_REVIEW_SETTINGS);
  });
});
