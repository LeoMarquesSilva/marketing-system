import { describe, expect, it } from "vitest";
import { anniversaryIn, audienceText, canInteractWithDate, dateCandidates, isMilestone, matchesFilter, publishAt, publishDay } from "./rules";
import type { MuralItem } from "./types";

const all = { aniversario: true, empresa: true, boas_vindas: true };

describe("datas", () => {
  it("29/02 vira 28/02 em ano sem dia 29", () => {
    expect(anniversaryIn("1996-02-29", 2026)).toBe("2026-02-28");
    expect(anniversaryIn("1996-02-29", 2028)).toBe("2028-02-29");
  });

  it("fim de semana sai na sexta ou na segunda", () => {
    expect(publishDay("2026-11-28")).toBe("2026-11-27"); // sábado → sexta
    expect(publishDay("2026-11-29")).toBe("2026-11-30"); // domingo → segunda
    expect(publishDay("2026-11-25")).toBe("2026-11-25");
    expect(publishAt("2026-11-25")).toBe("2026-11-25T11:00:00.000Z");
  });

  it("monta aniversário, tempo de casa e boas-vindas da janela", () => {
    const people = [
      { id: "a", birth_date: "1990-11-24", admission_date: "2020-01-10" },
      { id: "b", birth_date: null, admission_date: "2021-11-20" },
      { id: "c", birth_date: "1985-11-28", admission_date: "2026-11-23" },
    ];
    const found = dateCandidates(people, "2026-11-27", all);
    const keys = found.map((item) => `${item.kind}:${item.employeeId}:${item.year}`).sort();
    // b faz 5 anos de casa em 20/11 (sexta); c faz aniversário no sábado (sai na sexta 27) e entrou em 23/11.
    expect(keys).toEqual(["aniversario:a:2026", "aniversario:c:2026", "boas_vindas:c:2026", "empresa:b:2026"]);
    expect(found.find((item) => item.kind === "empresa")?.years).toBe(5);
    expect(found.find((item) => item.employeeId === "c" && item.kind === "aniversario")?.publishDay).toBe("2026-11-27");
  });

  it("não publica antes do dia nem o tipo desligado", () => {
    const people = [{ id: "a", birth_date: "1990-11-30", admission_date: "2025-11-30" }];
    expect(dateCandidates(people, "2026-11-27", all)).toEqual([]);
    expect(dateCandidates([{ id: "a", birth_date: "1990-11-24", admission_date: null }], "2026-11-27", { ...all, aniversario: false })).toEqual([]);
  });

  it("felicitar vale do dia do post até uma semana depois", () => {
    expect(canInteractWithDate("2026-11-28", "2026-11-27")).toBe(true); // sábado, post na sexta
    expect(canInteractWithDate("2026-11-25", "2026-11-24")).toBe(false);
    expect(canInteractWithDate("2026-11-10", "2026-11-17")).toBe(true);
    expect(canInteractWithDate("2026-11-10", "2026-11-18")).toBe(false);
  });

  it("marca os marcos de tempo de casa", () => {
    expect(isMilestone(5)).toBe(true);
    expect(isMilestone(3)).toBe(false);
    expect(isMilestone(null)).toBe(false);
  });
});

describe("mural", () => {
  const person = (name: string) => ({ id: name, name, department: null, position: null, avatarUrl: null });
  const base = { type: "post", topic: "conquista", audience: "pessoas", celebrated: [person("Ana Souza"), person("Bruno Lima")], department: null } as unknown as MuralItem;

  it("filtra por tipo", () => {
    expect(matchesFilter(base, "conquista")).toBe(true);
    expect(matchesFilter(base, "aviso")).toBe(false);
    expect(matchesFilter({ ...base, type: "empresa", topic: null }, "datas")).toBe(true);
    expect(matchesFilter({ ...base, type: "reconhecimento", topic: null }, "reconhecimento")).toBe(true);
  });

  it("descreve para quem é", () => {
    expect(audienceText(base)).toBe("Ana e Bruno");
    expect(audienceText({ ...base, celebrated: [person("Ana"), person("Bruno"), person("Caio"), person("Dani")] })).toBe("Ana, Bruno e mais 2");
    expect(audienceText({ ...base, audience: "area", department: "Trabalhista", celebrated: [] })).toBe("Área Trabalhista");
    expect(audienceText({ ...base, audience: "todos", celebrated: [] })).toBe("Todos");
  });
});
