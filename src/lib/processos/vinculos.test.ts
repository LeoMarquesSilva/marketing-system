import { describe, expect, it } from "vitest";
import { agruparNaCarteira, cnjsDosOutrosNumeros, conferirVinculo, dadosDoVinculo, descreverVinculo, partesEnvolvidas, rotuloDosVinculados } from "./vinculos";

// Só dados fictícios (CNJs com dígito verificador inválido).
const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";

describe("dados do vínculo", () => {
  it("valida tipo, objeto e recorte de partes", () => {
    expect(dadosDoVinculo({ tipo: "recurso", objeto: "  só a penhora  ", pessoas: [P1, P1] })).toEqual({ tipo: "recurso", objeto: "só a penhora", pessoas: [P1] });
    expect(dadosDoVinculo({ tipo: "incidente", pessoas: [] })).toEqual({ tipo: "incidente", objeto: null, pessoas: null });
    expect(() => dadosDoVinculo({ tipo: "outro" })).toThrow(/tipo/);
    expect(() => dadosDoVinculo({ tipo: "recurso", pessoas: ["x"] })).toThrow(/Partes/);
    expect(() => dadosDoVinculo({ tipo: "recurso", objeto: "a".repeat(501) })).toThrow(/500/);
  });
});

describe("regras do vínculo", () => {
  const base = { principalId: "a", vinculadoId: "b", principalJaEVinculado: false, vinculadoJaTemPrincipal: false, vinculadoTemVinculados: false };
  it("aceita um nível, um principal por processo", () => {
    expect(() => conferirVinculo(base)).not.toThrow();
    expect(() => conferirVinculo({ ...base, vinculadoId: "a" })).toThrow(/ele mesmo/);
    expect(() => conferirVinculo({ ...base, vinculadoJaTemPrincipal: true })).toThrow(/já está vinculado/);
    expect(() => conferirVinculo({ ...base, principalJaEVinculado: true })).toThrow(/principal dele/);
    expect(() => conferirVinculo({ ...base, vinculadoTemVinculados: true })).toThrow(/já tem vinculados/);
  });
});

describe("outros números", () => {
  it("acha os CNJs em qualquer formato, sem repetir", () => {
    expect(cnjsDosOutrosNumeros(["0000001-23.2024.8.26.0100", "2º Grau: 0000002-45.2023.8.26.0001", "Outros: 123", "00000012320248260100"])).toEqual([
      "00000012320248260100",
      "00000024520238260001",
    ]);
    expect(cnjsDosOutrosNumeros("0000003-67.2022.8.26.0002; 999")).toEqual(["00000036720228260002"]);
    expect(cnjsDosOutrosNumeros(null)).toEqual([]);
  });
});

describe("recorte das partes", () => {
  const partes = [
    { pessoaId: P1, nome: "Devedor Exemplo", polo: "passivo", papel: "parte" },
    { pessoaId: P2, nome: "Fiador Exemplo", polo: "passivo", papel: "fiador" },
  ];
  it("sem recorte, todas; com recorte, só as escolhidas", () => {
    expect(partesEnvolvidas(partes, null)).toHaveLength(2);
    expect(partesEnvolvidas(partes, [P2]).map((parte) => parte.nome)).toEqual(["Fiador Exemplo"]);
  });
  it("descreve tipo, objeto e partes", () => {
    expect(descreverVinculo({ tipo: "recurso", objeto: "só os honorários", pessoas: [P2], partesDoPrincipal: partes })).toBe("Recurso · só os honorários · envolve Fiador Exemplo");
    expect(descreverVinculo({ tipo: "incidente", objeto: null, pessoas: null, partesDoPrincipal: partes })).toBe("Incidente");
  });
});

describe("carteira", () => {
  const linhas = [{ id: "a" }, { id: "b" }, { id: "c" }];
  it("tira o vinculado quando o principal está na lista e soma na linha do principal", () => {
    const agrupadas = agruparNaCarteira(linhas, [
      { principalId: "a", vinculadoId: "b", tipo: "recurso", objeto: null, cnj: null },
      { principalId: "z", vinculadoId: "c", tipo: "recurso", objeto: null, cnj: null },
    ]);
    expect(agrupadas.map((linha) => [linha.id, linha.vinculados.length])).toEqual([
      ["a", 1],
      ["c", 0],
    ]);
  });
  it("rótulo do +N", () => {
    expect(rotuloDosVinculados([])).toBeNull();
    expect(rotuloDosVinculados([{ tipo: "recurso" }])).toBe("+1 recurso");
    expect(rotuloDosVinculados([{ tipo: "recurso" }, { tipo: "recurso" }])).toBe("+2 recursos");
    expect(rotuloDosVinculados([{ tipo: "conexo" }, { tipo: "conexo" }])).toBe("+2 ações conexas");
    expect(rotuloDosVinculados([{ tipo: "recurso" }, { tipo: "incidente" }])).toBe("+2 vinculados");
  });
});
