import { describe, expect, it } from "vitest";
import { ajudaDoCampo } from "./campos";
import { colunasDoPerfil } from "./planilha";
import { creditoNaRj, descreverCreditoNaRj } from "./rec-credito";
import { CAMPOS_DA_LEITURA, instrucoesDaLeitura } from "./sugestoes";

// Item 7: o crédito do nosso cliente na recuperação judicial ou falência do devedor. Só dados fictícios.

describe("crédito do cliente na RJ do devedor", () => {
  it("sem tipo de insolvência, o devedor não está em RJ", () => {
    expect(creditoNaRj(null)).toBeNull();
    expect(creditoNaRj({ tipo_insolvencia: null, valor_credito: 1000 })).toBeNull();
    expect(creditoNaRj({ tipo_insolvencia: "  " })).toBeNull();
  });

  it("lê o valor, a classe e a situação do crédito", () => {
    const rj = creditoNaRj({ tipo_insolvencia: "recuperacao_judicial", valor_credito: "12345.67", classe_credito: "quirografario", situacao_credito: "habilitado" });
    expect(rj).toEqual({ tipo: "recuperacao_judicial", valor: 12345.67, classe: "quirografario", situacao: "habilitado" });
    expect(descreverCreditoNaRj(rj!)).toBe("Recuperação judicial · Classe III: quirografário · Habilitado");
  });

  it("valor vazio fica nulo, sem virar zero", () => {
    const rj = creditoNaRj({ tipo_insolvencia: "falencia", valor_credito: null });
    expect(rj?.valor).toBeNull();
    expect(descreverCreditoNaRj(rj!)).toBe("Falência");
  });

  it("o campo explica que é só o crédito do cliente", () => {
    expect(ajudaDoCampo("valor_credito")).toMatch(/NOSSO cliente/);
  });

  it("a leitura da IA da Rec. Crédito procura a RJ do devedor", () => {
    for (const campo of ["tipo_insolvencia", "valor_credito", "classe_credito", "situacao_credito"]) {
      expect(CAMPOS_DA_LEITURA).toContain(campo);
    }
    expect(instrucoesDaLeitura()).toMatch(/Recuperação judicial ou falência DO DEVEDOR/);
  });

  it("a planilha da Rec. Crédito traz o crédito na RJ", () => {
    expect(colunasDoPerfil("rec_credito").map((coluna) => coluna.chave)).toContain("valor_credito");
  });
});
