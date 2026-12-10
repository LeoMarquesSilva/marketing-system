import { describe, expect, it } from "vitest";
import {
  TabelaTrabalhista,
  atualizarConta,
  atualizarParcela,
  limitarAosIndicesTrabalhistas,
  memoriaTrabalhista,
  parcelasDoAdicional,
  type IndiceTrabalhista,
} from "./calculo-trabalhista";

/**
 * Índices fictícios, iguais todo mês, para a conta caber à mão: IPCA-E 1%, TR 0,1%, SELIC 1%, IPCA 0,5% e taxa legal
 * 0,4% ao mês.
 */
function tabelaFicticia(de = "2023-01", ate = "2025-12", troca: Partial<Record<string, Partial<IndiceTrabalhista>>> = {}): TabelaTrabalhista {
  const indices: IndiceTrabalhista[] = [];
  for (let ano = Number(de.slice(0, 4)), mes = Number(de.slice(5, 7)); `${ano}-${String(mes).padStart(2, "0")}` <= ate; mes === 12 ? ((mes = 1), (ano += 1)) : (mes += 1)) {
    const chave = `${ano}-${String(mes).padStart(2, "0")}-01`;
    indices.push({ mes: chave, ipcaE: 1, tr: 0.1, selic: 1, ipca: 0.5, taxaLegal: 0.4, ...troca[chave] });
  }
  return new TabelaTrabalhista(indices);
}

// Fase da Lei 14.905 de 30/08/2024 a 31/10/2024: agosto com 2/31 dias, setembro e outubro inteiros.
// IPCA: (1 + 0,5% × 2/31) × 1,005 × 1,005 = 1,0103508145…; taxa legal: 0,4 × 2/31 + 0,4 + 0,4 = 0,8258064…%.
const IPCA_LEI_ATE_OUTUBRO = 1.010350814516129;
const TAXA_LEGAL_ATE_OUTUBRO = 0.8258;

describe("atualizarParcela", () => {
  it("valor da causa: SELIC do ajuizamento a 29/08/2024 e depois IPCA + taxa legal", () => {
    // Ajuizamento 01/06/2024. SELIC: junho 1% + julho 1% + agosto 1% × 29/31 = 2,935484%.
    // Fator: 1,02935484 × 1,01035081 = 1,0400095; corrigido 10.400,09; juros 0,825806% = 85,88; total 10.485,98.
    const conta = atualizarParcela(tabelaFicticia(), { descricao: "Valor da causa", competencia: null, epocaPropria: "2024-06-01", valor: 10_000 }, "2024-06-01", "2024-10-31");
    expect(conta.fatorIpcaE).toBe(1);
    expect(conta.jurosTr).toBe(0);
    expect(conta.selic).toBeCloseTo(2.9355, 4);
    expect(conta.fatorIpca).toBeCloseTo(IPCA_LEI_ATE_OUTUBRO, 10);
    expect(conta.taxaLegal).toBeCloseTo(TAXA_LEGAL_ATE_OUTUBRO, 4);
    expect(conta.fator).toBeCloseTo(1.0400095, 7);
    expect(conta.corrigido).toBe(10_400.09);
    expect(conta.juros).toBe(85.88);
    expect(conta.total).toBe(10_485.98);
  });

  it("parcela mensal: IPCA-E + TR até a véspera do ajuizamento, SELIC e depois a Lei 14.905", () => {
    // Época própria 01/02/2024; ajuizamento 15/04/2024; data-base 31/10/2024.
    // IPCA-E: 1,01 × 1,01 × (1 + 1% × 14/30) = 1,02486047. TR: 1,001 × 1,001 × (1 + 0,1% × 14/30) − 1 = 0,246860%.
    // SELIC: abril 16/30 + maio, junho, julho + agosto 29/31 = 4,468817%.
    // Fator: 1,02486047 × 1,04468817 × 1,01035081 = 1,0817418; corrigido 108,17.
    // Juros: 0,246860% + 0,825806% = 1,072666% sobre o corrigido = 1,16; total 109,33.
    const conta = atualizarParcela(tabelaFicticia(), { descricao: "Adicional 01/2024", competencia: "2024-01", epocaPropria: "2024-02-01", valor: 100 }, "2024-04-15", "2024-10-31");
    expect(conta.fatorIpcaE).toBeCloseTo(1.02486047, 8);
    expect(conta.jurosTr).toBeCloseTo(0.2469, 4);
    expect(conta.selic).toBeCloseTo(4.4688, 4);
    expect(conta.fator).toBeCloseTo(1.0817418, 7);
    expect(conta.corrigido).toBe(108.17);
    expect(conta.jurosPercentual).toBeCloseTo(1.0727, 4);
    expect(conta.juros).toBe(1.16);
    expect(conta.total).toBe(109.33);
  });

  it("ação ajuizada depois da Lei 14.905: desde 30/08/2024 vale IPCA + taxa legal também antes do ajuizamento, e não há SELIC", () => {
    // Época própria 01/08/2024; ajuizamento 10/01/2025; data-base 31/03/2025.
    // Pré-judicial só de 01/08 a 29/08/2024: IPCA-E 1 + 1% × 29/31 = 1,00935484; TR 0,1% × 29/31 = 0,093548%.
    // Lei 14.905 de 30/08/2024 a 31/03/2025: IPCA (1 + 0,5% × 2/31) × 1,005^7 = 1,03586344; taxa legal 0,4 × 2/31 + 0,4 × 7 = 2,825806%.
    // Corrigido 1.000 × 1,00935484 × 1,03586344 = 1.045,55; juros 2,919355% = 30,52; total 1.076,08.
    const conta = atualizarParcela(tabelaFicticia(), { descricao: "Adicional 07/2024", competencia: "2024-07", epocaPropria: "2024-08-01", valor: 1000 }, "2025-01-10", "2025-03-31");
    expect(conta.selic).toBe(0);
    expect(conta.fatorIpcaE).toBeCloseTo(1.00935484, 8);
    expect(conta.jurosTr).toBeCloseTo(0.0935, 4);
    expect(conta.fatorIpca).toBeCloseTo(1.03586344, 8);
    expect(conta.taxaLegal).toBeCloseTo(2.8258, 4);
    expect(conta.corrigido).toBe(1045.55);
    expect(conta.juros).toBe(30.52);
    expect(conta.total).toBe(1076.08);
  });

  it("taxa legal negativa não entra (conta como zero)", () => {
    const tabela = tabelaFicticia("2024-08", "2024-10", { "2024-09-01": { taxaLegal: -0.2 } });
    const conta = atualizarParcela(tabela, { descricao: "x", competencia: null, epocaPropria: "2024-09-01", valor: 100 }, "2024-09-01", "2024-10-31");
    // Só outubro: 0,4%.
    expect(conta.taxaLegal).toBe(0.4);
  });

  it("parcela com época própria depois da data-base fica nominal", () => {
    const conta = atualizarParcela(tabelaFicticia(), { descricao: "x", competencia: null, epocaPropria: "2024-11-01", valor: 50 }, "2024-06-01", "2024-10-31");
    expect(conta.fator).toBe(1);
    expect(conta.total).toBe(50);
  });
});

describe("atualizarConta", () => {
  it("soma as parcelas e põe os reflexos sobre o total atualizado", () => {
    // A parcela do teste anterior (109,33) duas vezes: 218,66; reflexos de 15% = 32,80; total 251,46.
    const parcela = { descricao: "Adicional 01/2024", competencia: "2024-01", epocaPropria: "2024-02-01", valor: 100 };
    const avisos: string[] = [];
    const conta = atualizarConta(tabelaFicticia(), [parcela, { ...parcela, descricao: "Adicional 01/2024 (bis)" }], "2024-04-15", "2024-10-31", 15, avisos);
    expect(conta?.valor).toBe(200);
    expect(conta?.total).toBe(218.66);
    expect(conta?.reflexos).toEqual({ percentual: 15, nominal: 30, valor: 32.8 });
    expect(conta?.totalGeral).toBe(251.46);
    expect(avisos).toEqual([]);
  });

  it("deixa fora, com aviso, a parcela que esbarra em índice que falta", () => {
    const tabela = tabelaFicticia("2024-01", "2024-10", { "2024-03-01": { ipcaE: null } });
    const avisos: string[] = [];
    const conta = atualizarConta(
      tabela,
      [
        { descricao: "Adicional 01/2024", competencia: "2024-01", epocaPropria: "2024-02-01", valor: 100 },
        { descricao: "Adicional 04/2024", competencia: "2024-04", epocaPropria: "2024-05-01", valor: 100 },
      ],
      "2024-05-01",
      "2024-10-31",
      null,
      avisos
    );
    expect(conta?.parcelas.map((parcela) => parcela.descricao)).toEqual(["Adicional 04/2024"]);
    expect(avisos[0]).toMatch(/Adicional 01\/2024 ficou fora: O IPCA-E de 03\/2024/);
  });
});

describe("parcelasDoAdicional", () => {
  it("põe a época própria no dia 1º do mês seguinte ao trabalhado (Súmula 381)", () => {
    expect(parcelasDoAdicional([{ mes: "2023-12", valor: 520.8 }, { mes: "2024-01", valor: 0 }])).toEqual([
      { descricao: "Adicional 12/2023", competencia: "2023-12", epocaPropria: "2024-01-01", valor: 520.8 },
    ]);
  });
});

describe("limites e memória", () => {
  it("para a conta no último dia do último mês com índice", () => {
    expect(limitarAosIndicesTrabalhistas("2024-11-15", "2024-10-01")).toBe("2024-10-31");
    expect(limitarAosIndicesTrabalhistas("2024-10-15", "2024-10-01")).toBe("2024-10-15");
    expect(limitarAosIndicesTrabalhistas("2024-10-15", null)).toBe("2024-10-15");
  });

  it("os índices de hoje são o último mês com IPCA e taxa legal", () => {
    const tabela = tabelaFicticia("2024-01", "2024-11", { "2024-11-01": { ipca: null } });
    expect(tabela.indicesAte).toBe("2024-10-01");
  });

  it("monta o valor da causa e o risco, com as fases e os índices de cada uma", () => {
    const tabela = tabelaFicticia();
    const memoria = memoriaTrabalhista(tabela, {
      valorDaCausa: 10_000,
      ajuizamento: "2024-06-01",
      risco: { meses: [{ mes: "2024-01", valor: 100 }], reflexosPercentual: 15, descricao: "Adicional de grau médio (20%)" },
      hoje: "2024-11-20",
      indicesAte: "2024-10-01",
    });
    expect(memoria?.ate).toBe("2024-10-31");
    expect(memoria?.valorDaCausa?.totalGeral).toBe(10_485.98);
    expect(memoria?.risco?.parcelas).toHaveLength(1);
    expect(memoria?.fases.map((fase) => [fase.chave, fase.de, fase.ate])).toEqual([
      ["pre_judicial", "2024-02-01", "2024-05-31"],
      ["selic", "2024-06-01", "2024-08-29"],
      ["lei_14905", "2024-08-30", "2024-10-31"],
    ]);
    // Pré-judicial: 4 meses inteiros de IPCA-E a 1% = 1,01^4 = 1,04060401.
    expect(memoria?.fases[0].indices[0]).toEqual({ nome: "IPCA-E acumulado", tipo: "fator", valor: expect.closeTo(1.04060401, 8) });
    expect(memoria?.fases[1].indices[0]).toEqual({ nome: "SELIC somada", tipo: "percentual", valor: 2.9355 });
    expect(memoria?.fases[2].indices[1]).toEqual({ nome: "Taxa legal somada (juros)", tipo: "percentual", valor: TAXA_LEGAL_ATE_OUTUBRO });
  });

  it("ação ajuizada depois do último índice: valor da causa nominal, com aviso", () => {
    const memoria = memoriaTrabalhista(tabelaFicticia(), { valorDaCausa: 1000, ajuizamento: "2024-11-11", risco: null, hoje: "2024-11-20", indicesAte: "2024-10-01" });
    expect(memoria?.ate).toBe("2024-10-31");
    expect(memoria?.valorDaCausa?.totalGeral).toBe(1000);
    expect(memoria?.fases).toEqual([]);
    expect(memoria?.avisos).toEqual(["Ação ajuizada depois do último índice publicado (31/10/2024): o valor da causa ainda não tem atualização."]);
  });

  it("sem a data do ajuizamento ou sem índices, não calcula", () => {
    const entrada = { valorDaCausa: 1000, ajuizamento: null, risco: null, hoje: "2024-10-31", indicesAte: "2024-10-01" };
    expect(memoriaTrabalhista(tabelaFicticia(), entrada)).toBeNull();
    expect(memoriaTrabalhista(null, { ...entrada, ajuizamento: "2024-06-01" })).toBeNull();
    expect(memoriaTrabalhista(new TabelaTrabalhista([]), { ...entrada, ajuizamento: "2024-06-01" })).toBeNull();
  });
});
