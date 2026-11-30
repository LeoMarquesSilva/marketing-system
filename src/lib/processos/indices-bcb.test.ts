import { describe, expect, it } from "vitest";
import { fatoresSelicPorMes, janelasDeConsulta, lerSerieSgs, montarIndicesTrabalhistas, taxaLegal, urlDaSerie, type SeriesDoBanco } from "./indices-bcb";

describe("séries do SGS", () => {
  it("monta o endereço com as datas no formato do Banco Central", () => {
    expect(urlDaSerie(433, "2024-01-01", "2024-12-31")).toBe("https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json&dataInicial=01/01/2024&dataFinal=31/12/2024");
  });

  it("divide a consulta em janelas de até 10 anos", () => {
    expect(janelasDeConsulta("2000-01-01", "2026-11-30")).toEqual([
      ["2000-01-01", "2009-12-31"],
      ["2010-01-01", "2019-12-31"],
      ["2020-01-01", "2026-11-30"],
    ]);
    expect(janelasDeConsulta("2024-07-01", "2026-11-30")).toEqual([["2024-07-01", "2026-11-30"]]);
  });

  it("lê os pontos e recusa formato estranho", () => {
    expect(lerSerieSgs([{ data: "01/02/2024", valor: "0.83" }], 433)).toEqual([{ data: "2024-02-01", valor: 0.83 }]);
    expect(() => lerSerieSgs({ erro: "x" }, 433)).toThrow(/433/);
    expect(() => lerSerieSgs([{ data: "2024-02-01", valor: "0.83" }], 433)).toThrow(/ponto inválido/);
  });
});

describe("taxa legal (Res. CMN 5.171/2024)", () => {
  it("é o Fator SELIC dividido pelo Fator IPCA-15, menos 1, com 6 casas", () => {
    // 1,00907122 ÷ 1,0030 − 1 = 0,00605306… → 0,605306%.
    expect(taxaLegal(1.00907122, 0.3)).toBe(0.605306);
  });

  it("nunca é negativa", () => {
    // 1,004 ÷ 1,005 < 1.
    expect(taxaLegal(1.004, 0.5)).toBe(0);
  });

  it("o Fator SELIC do mês é o produto dos fatores diários", () => {
    // Taxa anual 0: fator diário 1. Taxa anual 10,40%: 1,104^(1/252) = 1,00039270 (8 casas); dois dias = 1,00078555.
    const fatores = fatoresSelicPorMes([
      { data: "2024-07-01", valor: 10.4 },
      { data: "2024-07-02", valor: 10.4 },
      { data: "2024-08-01", valor: 0 },
    ]);
    expect(fatores.get("2024-07-01")).toBe(1.00078555);
    expect(fatores.get("2024-08-01")).toBe(1);
  });
});

describe("montarIndicesTrabalhistas", () => {
  const vazia: SeriesDoBanco = { ipcaE: [], ipca: [], selic: [], tr: [], selicDiaria: [], ipca15: [] };

  it("junta as séries por mês e põe a taxa legal no mês seguinte ao da SELIC e do IPCA-15", () => {
    const indices = montarIndicesTrabalhistas(
      {
        ...vazia,
        ipcaE: [{ data: "2024-08-01", valor: 0.19 }],
        ipca: [{ data: "2024-08-01", valor: -0.02 }],
        selic: [{ data: "2024-08-01", valor: 0.87 }],
        // TR: só a do primeiro dia do mês vale.
        tr: [
          { data: "2024-08-01", valor: 0.0716 },
          { data: "2024-08-02", valor: 0.05 },
        ],
        selicDiaria: [{ data: "2024-07-01", valor: 0 }],
        ipca15: [{ data: "2024-07-01", valor: 0.3 }],
      },
      "2024-09-01"
    );
    expect(indices).toEqual([{ mes: "2024-08-01", ipcaE: 0.19, ipca: -0.02, selic: 0.87, tr: 0.0716, taxaLegal: 0 }]);
  });

  it("não calcula a taxa legal de mês cuja SELIC ainda não fechou, nem antes de agosto de 2024", () => {
    const indices = montarIndicesTrabalhistas(
      {
        ...vazia,
        selicDiaria: [
          { data: "2024-06-03", valor: 10.4 },
          { data: "2024-09-02", valor: 10.4 },
        ],
        ipca15: [
          { data: "2024-06-01", valor: 0.39 },
          { data: "2024-09-01", valor: 0.13 },
        ],
      },
      "2024-09-01"
    );
    expect(indices).toEqual([]);
  });
});
