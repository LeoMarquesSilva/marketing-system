import { describe, expect, it } from "vitest";
import { CONFIGURACOES_PADRAO, lerValor, montarConfiguracoes, normalizarValor } from "./configuracoes";
import { temDemandaDeRisco, type PastaSioe } from "./triagem";

describe("configurações da Vistagem", () => {
  it("sem nada no banco, vale o padrão do código", () => {
    expect(montarConfiguracoes([])).toEqual(CONFIGURACOES_PADRAO);
    expect(CONFIGURACOES_PADRAO.etiquetasDeRisco).toEqual(["Demanda de risco"]);
    expect(CONFIGURACOES_PADRAO.iaSugestaoTarefa).toBe(true);
  });

  it("usa o que está no banco e ignora valor inválido", () => {
    const configuracoes = montarConfiguracoes([
      { chave: "horaArquivoEsperado", valor: 9 },
      { chave: "iaSugestaoTarefa", valor: false },
      { chave: "etiquetasDeRisco", valor: [] },
    ]);
    expect(configuracoes.horaArquivoEsperado).toBe(9);
    expect(configuracoes.iaSugestaoTarefa).toBe(false);
    // Lista vazia não vale (precisa de pelo menos uma etiqueta): fica o padrão.
    expect(configuracoes.etiquetasDeRisco).toEqual(CONFIGURACOES_PADRAO.etiquetasDeRisco);
  });

  it("hora do alerta só entre 7h e 9h (o cron confere às 9h)", () => {
    expect(lerValor("horaArquivoEsperado", 10)).toBe(CONFIGURACOES_PADRAO.horaArquivoEsperado);
    expect(() => normalizarValor("horaArquivoEsperado", 6)).toThrow();
    expect(normalizarValor("horaArquivoEsperado", 7)).toBe(7);
  });

  it("limpa etiquetas repetidas (sem diferença de acento e maiúscula)", () => {
    expect(normalizarValor("etiquetasDeRisco", ["Crítico", "critico", " Demanda de risco "])).toEqual(["Crítico", "Demanda de risco"]);
  });

  it("vistadores: listas sem vazios nem repetidos, áreas sem ninguém saem; recusa área fora da lista", () => {
    expect(
      normalizarValor("vistadores", {
        Trabalhista: { normal: [" Isadora Godoy ", "isadora godoy", ""], risco: [] },
        Cível: { normal: [], risco: [] },
        "Todas as áreas": { normal: ["Ricardo Pires"] },
      })
    ).toEqual({
      Trabalhista: { normal: ["Isadora Godoy"] },
      "Todas as áreas": { normal: ["Ricardo Pires"] },
    });
    expect(() => normalizarValor("vistadores", { "Área inventada": { normal: ["Fulano"] } })).toThrow();
  });

  it("vistadores: a mesma pessoa pode vistar as normais e as de risco da área", () => {
    expect(
      normalizarValor("vistadores", {
        Cível: { normal: ["Giovani Pina de Freitas", "Maria Caroline"], risco: ["Giovani Pina de Freitas"] },
      })
    ).toEqual({ Cível: { normal: ["Giovani Pina de Freitas", "Maria Caroline"], risco: ["Giovani Pina de Freitas"] } });
  });

  it("vistadores no formato antigo (um nome só) viram lista", () => {
    expect(lerValor("vistadores", { Trabalhista: { normal: "Isadora Godoy", risco: null } })).toEqual({
      Trabalhista: { normal: ["Isadora Godoy"], risco: [] },
    });
  });
});

describe("etiquetas de risco configuráveis", () => {
  const pasta = (etiquetas: string) => ({ etiquetas }) as PastaSioe;

  it("vale a lista escolhida, como palavra inteira e sem acento", () => {
    expect(temDemandaDeRisco(pasta("Carteira X | Urgente"), ["Urgente"])).toBe(true);
    expect(temDemandaDeRisco(pasta("Carteira X | Demanda de risco"), ["Urgente"])).toBe(false);
    expect(temDemandaDeRisco(pasta("Carteira Urgentíssima"), ["Urgente"])).toBe(false);
  });
});

describe("feriados: dias sem expediente por tribunal (Configurações)", () => {
  it("o padrão é a planilha do Samuel (07 e 08/12/2026, 18/12 no TJPR)", () => {
    const dias = CONFIGURACOES_PADRAO.diasDosTribunais.map((linha) => linha.dia);
    expect(new Set(dias)).toEqual(new Set(["2026-12-07", "2026-12-08", "2026-12-18"]));
    expect(montarConfiguracoes([]).diasDosTribunais).toEqual(CONFIGURACOES_PADRAO.diasDosTribunais);
  });

  it("valor salvo inválido fica com o padrão; o válido é normalizado ao gravar", () => {
    expect(lerValor("diasDosTribunais", [{ dia: "25/01/2027", tribunais: ["TJSP"], expediente: false, motivo: "Aniversário" }])).toEqual(
      CONFIGURACOES_PADRAO.diasDosTribunais
    );
    expect(normalizarValor("diasDosTribunais", [{ dia: "2027-01-25", tribunais: ["tjsp", "TJSP"], expediente: false, motivo: " Aniversário de SP " }])).toEqual([
      { dia: "2027-01-25", tribunais: ["TJSP"], expediente: false, motivo: "Aniversário de SP" },
    ]);
    expect(() => normalizarValor("diasDosTribunais", [{ dia: "2027-01-25", tribunais: [], expediente: false, motivo: "x" }])).toThrow();
  });
});
