import { describe, expect, it } from "vitest";
import { nomeProprio, parteContraria, partesDoVios } from "./partes";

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

describe("nome com as iniciais maiúsculas (30/11/2026)", () => {
  it("padroniza o que vem em MAIÚSCULAS ou minúsculas, com as ligações em minúscula", () => {
    expect(nomeProprio("FULANO PEREIRA DOS SANTOS")).toBe("Fulano Pereira dos Santos");
    expect(nomeProprio("maria de souza e silva")).toBe("Maria de Souza e Silva");
    expect(nomeProprio("ESPÓLIO DE FULANO EXEMPLO")).toBe("Espólio de Fulano Exemplo");
    expect(nomeProprio("  ÂNGELA   ÚRSULA  ")).toBe("Ângela Úrsula");
    expect(nomeProprio("Maria Souza dos Anjos")).toBe("Maria Souza dos Anjos");
  });

  it("hífen, apóstrofo, abreviação, siglas de empresa e números romanos", () => {
    expect(nomeProprio("ANA-CLARA D'ÁVILA")).toBe("Ana-Clara D'Ávila");
    expect(nomeProprio("BANCO J. EXEMPLO S.A")).toBe("Banco J. Exemplo S.A");
    expect(nomeProprio("EMPRESA EXEMPLO S/A")).toBe("Empresa Exemplo S/A");
    expect(nomeProprio("COMERCIO EXEMPLO LTDA - ME")).toBe("Comercio Exemplo Ltda - ME");
    expect(nomeProprio("FULANO DE TAL II")).toBe("Fulano de Tal II");
    // "Da" no começo do nome continua maiúsculo.
    expect(nomeProprio("DA SILVA TRANSPORTES")).toBe("Da Silva Transportes");
  });

  it("vale na parte contrária e junta os repetidos com grafias diferentes", () => {
    expect(parteContraria("Reclamante: FULANO PEREIRA DOS SANTOSReclamante: Fulano Pereira dos Santos", "Reclamado: Empresa Exemplo Ltda", "Empresa Exemplo")).toBe(
      "Fulano Pereira dos Santos"
    );
  });
});
