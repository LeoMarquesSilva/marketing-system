import { describe, expect, it } from "vitest";
import { reparticaoAtual, repartirResponsaveis, type ProcessoParaRepartir } from "./entrada-responsaveis";

const processos = (n: number, de: (i: number) => Partial<ProcessoParaRepartir> = () => ({})): ProcessoParaRepartir[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, responsavel: null, revisor: null, ...de(i) }));

const contar = (mapa: Map<string, { responsavel: string }>) => {
  const contagem: Record<string, number> = {};
  for (const par of mapa.values()) contagem[par.responsavel] = (contagem[par.responsavel] ?? 0) + 1;
  return contagem;
};

describe("repartirResponsaveis", () => {
  it("reparte igualmente, com no máximo 1 de diferença", () => {
    const mapa = repartirResponsaveis(processos(10), ["Ana", "Bia", "Caio"], { fixo: "Davi" });
    expect(contar(mapa)).toEqual({ Ana: 4, Bia: 3, Caio: 3 });
    expect([...mapa.values()].every((par) => par.revisor === "Davi")).toBe(true);
  });

  it("intercala os processos entre as pessoas", () => {
    const mapa = repartirResponsaveis(processos(6), ["Ana", "Bia", "Caio"], { fixo: "Davi" });
    expect([...mapa.values()].map((par) => par.responsavel)).toEqual(["Ana", "Bia", "Caio", "Ana", "Bia", "Caio"]);
  });

  it("no rodízio, o revisor é o colega seguinte da lista", () => {
    const mapa = repartirResponsaveis(processos(3), ["Ana", "Bia", "Caio"], "rodizio");
    expect([...mapa.values()]).toEqual([
      { responsavel: "Ana", revisor: "Bia" },
      { responsavel: "Bia", revisor: "Caio" },
      { responsavel: "Caio", revisor: "Ana" },
    ]);
  });

  it("revisor fixo que também é responsável: nas pastas dele revisa o colega seguinte", () => {
    const mapa = repartirResponsaveis(processos(3), ["Ana", "Bia", "Caio"], { fixo: "Ana" });
    expect(mapa.get("p0")).toEqual({ responsavel: "Ana", revisor: "Bia" });
    expect(mapa.get("p1")).toEqual({ responsavel: "Bia", revisor: "Ana" });
  });

  it("reaplicar a mesma escolha não troca ninguém", () => {
    const primeira = repartirResponsaveis(processos(11), ["Ana", "Bia", "Caio"], { fixo: "Davi" });
    const de = processos(11, (i) => ({ responsavel: primeira.get(`p${i}`)!.responsavel }));
    const segunda = repartirResponsaveis(de, ["Ana", "Bia", "Caio"], { fixo: "Davi" });
    expect([...segunda.entries()]).toEqual([...primeira.entries()]);
  });

  it("quem entra na equipe recebe só o necessário para igualar", () => {
    const de = processos(9, (i) => ({ responsavel: i < 5 ? "Ana" : "Bia" }));
    const mapa = repartirResponsaveis(de, ["Ana", "Bia", "Caio"], { fixo: "Davi" });
    expect(contar(mapa)).toEqual({ Ana: 3, Bia: 3, Caio: 3 });
    // As 3 primeiras da Ana e as 3 primeiras da Bia ficam como estavam.
    expect(["p0", "p1", "p2"].map((id) => mapa.get(id)!.responsavel)).toEqual(["Ana", "Ana", "Ana"]);
    expect(["p5", "p6", "p7"].map((id) => mapa.get(id)!.responsavel)).toEqual(["Bia", "Bia", "Bia"]);
  });

  it("uma pessoa só é o par de sempre; rodízio com uma pessoa não vale", () => {
    expect(contar(repartirResponsaveis(processos(4), ["Ana"], { fixo: "Davi" }))).toEqual({ Ana: 4 });
    expect(() => repartirResponsaveis(processos(4), ["Ana"], "rodizio")).toThrow();
    expect(() => repartirResponsaveis(processos(4), [], { fixo: "Davi" })).toThrow();
  });
});

describe("reparticaoAtual", () => {
  it("conta quantos processos cada pessoa tem", () => {
    expect(reparticaoAtual(["Bia", "Ana", "Bia", null])).toEqual([
      { nome: "Bia", processos: 2 },
      { nome: "Ana", processos: 1 },
    ]);
  });
});
