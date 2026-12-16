import { describe, expect, it } from "vitest";
import { buildContractExpiryEmail, CONTRACT_EXPIRY_RECIPIENTS, contractsToWarn, expiryKey, type ExpiryContract } from "./contract-expiry";

const base: ExpiryContract = {
  id: "c1",
  title: "Sistema de gestão jurídica",
  status: "vigente",
  start_date: "2024-01-25",
  end_date: "2025-01-25",
  auto_renew: true,
  renewal_months: 12,
  notice_days: 30,
  grace_months: null,
  grace_penalty_value: null,
  grace_penalty_kind: null,
  value: 1500,
  value_period: "mensal",
  supplierName: "VIOS Jurídico",
  responsibleName: null,
};

describe("aviso de 60 dias do contrato", () => {
  it("manda para o Felipe e o Financeiro", () => {
    expect(CONTRACT_EXPIRY_RECIPIENTS).toEqual(["felipe@bismarchipires.com.br", "financeiro@bismarchipires.com.br"]);
  });

  it("conta 60 dias do prazo de aviso, no período atual de quem renova sozinho", () => {
    const [warning] = contractsToWarn([base], new Set(), "2026-10-27");
    expect(warning).toMatchObject({ termEnd: "2027-01-25", daysLeft: 90, noticeDeadline: "2026-12-26", decideBy: "2026-12-26", daysToDecide: 60 });
    expect(contractsToWarn([base], new Set(), "2026-10-26")).toEqual([]);
  });

  it("com 90 dias de aviso prévio, avisa antes do prazo, e não um mês depois (caso da Neoway)", () => {
    const neoway = { ...base, id: "n", start_date: "2023-03-31", end_date: "2024-03-31", notice_days: 90, supplierName: "Neoway" };
    const [warning] = contractsToWarn([neoway], new Set(), "2026-12-17");
    expect(warning).toMatchObject({ termEnd: "2027-03-31", daysLeft: 104, decideBy: "2026-12-31", daysToDecide: 14 });
    const { subject, html } = buildContractExpiryEmail(warning, "2026-12-17");
    expect(subject).toBe("Decidir até 31/12/2026: contrato com Neoway");
    expect(html).toContain("termina em 31/12/2026, daqui a 14 dias. O período vai até 31/03/2027.");
  });

  it("sem aviso prévio, conta do fim do contrato", () => {
    const contract = { ...base, notice_days: null };
    expect(contractsToWarn([contract], new Set(), "2026-11-26")[0]).toMatchObject({ decideBy: "2027-01-25", daysToDecide: 60 });
    expect(contractsToWarn([contract], new Set(), "2026-11-25")).toEqual([]);
  });

  it("se o prazo de aviso já passou sem e-mail, ainda avisa e diz que passou", () => {
    const [warning] = contractsToWarn([base], new Set(), "2027-01-10");
    expect(warning.daysToDecide).toBe(-15);
    const { subject, html } = buildContractExpiryEmail(warning, "2027-01-10");
    expect(subject).toBe("Contrato vence em 25/01/2027: VIOS Jurídico");
    expect(html).toContain("terminou em 26/12/2026");
  });

  it("não repete o aviso do mesmo período, mas avisa de novo no período seguinte", () => {
    const sent = new Set([expiryKey("c1", "2027-01-25")]);
    expect(contractsToWarn([base], sent, "2026-12-11")).toEqual([]);
    expect(contractsToWarn([base], sent, "2027-11-30")[0]?.termEnd).toBe("2028-01-25");
  });

  it("ignora contrato encerrado, sem fim ou que já venceu sem renovar", () => {
    const today = "2026-12-11";
    expect(contractsToWarn([{ ...base, status: "encerrado" }], new Set(), today)).toEqual([]);
    expect(contractsToWarn([{ ...base, end_date: null }], new Set(), today)).toEqual([]);
    expect(contractsToWarn([{ ...base, auto_renew: false, renewal_months: null, end_date: "2026-11-15" }], new Set(), today)).toEqual([]);
  });

  it("monta o e-mail com o prazo para não renovar", () => {
    const [warning] = contractsToWarn([base], new Set(), "2026-12-11");
    const { subject, html } = buildContractExpiryEmail(warning, "2026-12-11");
    expect(subject).toBe("Decidir até 26/12/2026: contrato com VIOS Jurídico");
    expect(html).toContain("decidir até 26/12/2026");
    expect(html).toContain("para não renovar, é preciso avisar o fornecedor dentro desse prazo (aviso prévio de 30 dias)");
    expect(html).toContain("Fim do período: 25/01/2027 (faltam 45 dias)");
    expect(html).toMatch(/Valor: R\$\s1\.500,00 por mês/);
    expect(html).toContain("https://www.orqestrai.com.br/facilities/contratos");
    expect(html).not.toContain("Pessoas e Cultura");
  });

  it("mostra a carência enquanto ela vale", () => {
    const contract = {
      ...base,
      auto_renew: false,
      renewal_months: null,
      start_date: "2026-03-01",
      end_date: "2027-01-31",
      grace_months: 12,
      grace_penalty_value: 30,
      grace_penalty_kind: "percentual" as const,
    };
    const [warning] = contractsToWarn([contract], new Set(), "2026-12-11");
    expect(buildContractExpiryEmail(warning, "2026-12-11").html).toContain("Carência: 12 meses, até 01/03/2027 · multa de 30% das parcelas restantes");
    const old = { ...contract, start_date: "2024-01-01", grace_months: 6 };
    const [late] = contractsToWarn([old], new Set(), "2026-12-11");
    expect(buildContractExpiryEmail(late, "2026-12-11").html).not.toContain("Carência:");
  });

  it("contrato que não renova sozinho pede a decisão", () => {
    const contract = { ...base, auto_renew: false, renewal_months: null, end_date: "2027-01-31", notice_days: null };
    const [warning] = contractsToWarn([contract], new Set(), "2026-12-11");
    const { html } = buildContractExpiryEmail(warning, "2026-12-11");
    expect(html).toContain("Ele não renova sozinho: decida se vai renovar, renegociar ou encerrar.");
  });
});
