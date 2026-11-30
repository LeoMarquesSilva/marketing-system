import { describe, expect, it } from "vitest";
import { parteContraria, partesDoVios } from "./partes";

describe("parte contrária pelas partes do VIOS", () => {
  it("separa as partes que o VIOS manda grudadas", () => {
    expect(partesDoVios("Reclamado: Empresa Exemplo LtdaReclamado: OUTRA EMPRESA SA")).toEqual([
      { papel: "Reclamado", nome: "Empresa Exemplo Ltda" },
      { papel: "Reclamado", nome: "OUTRA EMPRESA SA" },
    ]);
    expect(partesDoVios("Reclamante: Maria Souza dos Anjos")).toEqual([{ papel: "Reclamante", nome: "Maria Souza dos Anjos" }]);
    expect(partesDoVios("Terceiro interessado: Fulano de Tal")).toEqual([{ papel: "Terceiro interessado", nome: "Fulano de Tal" }]);
    expect(partesDoVios(null)).toEqual([]);
  });

  it("é o polo em que o cliente não está", () => {
    const ativas = "Reclamante: Maria Souza dos Anjos";
    const passivas = "Reclamado: Empresa Exemplo LtdaReclamado: OUTRA EMPRESA SA";
    expect(parteContraria(ativas, passivas, "Empresa Exemplo Comercio Ltda")).toBe("Maria Souza dos Anjos");
    // O cliente no polo ativo (ex.: ação de cobrança): a contrária é o passivo.
    expect(parteContraria("Autor: Empresa Exemplo Ltda", "Réu: João Pereira", "Grupo Empresa Exemplo")).toBe("João Pereira");
    // Sem achar o cliente, vale o ativo (o escritório defende a reclamada).
    expect(parteContraria(ativas, passivas, "Cliente Desconhecido SA")).toBe("Maria Souza dos Anjos");
    expect(parteContraria(null, null, "Empresa Exemplo")).toBeNull();
  });

  it("várias contrárias saem juntas, sem repetir", () => {
    expect(parteContraria("Reclamante: Ana LimaReclamante: Ana LimaReclamante: Bruno Reis", "Reclamado: Empresa Exemplo Ltda", "Empresa Exemplo")).toBe("Ana Lima, Bruno Reis");
  });
});

describe("partes como a cópia do SAMA guarda (lista de textos)", () => {
  it("junta os textos da lista", () => {
    expect(parteContraria(["Reclamante: Maria Souza dos Anjos"], ["Reclamado: Empresa Exemplo LtdaReclamado: OUTRA SA"], "Empresa Exemplo")).toBe("Maria Souza dos Anjos");
  });
});
