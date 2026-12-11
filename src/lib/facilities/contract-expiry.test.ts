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

describe("aviso de 60 dias do fim do contrato", () => {
  it("manda para o Felipe e o Financeiro", () => {
    expect(CONTRACT_EXPIRY_RECIPIENTS).toEqual(["felipe@bismarchipires.com.br", "financeiro@bismarchipires.com.br"]);
  });

  it("entra na janela com 60 dias e usa o período atual de quem renova sozinho", () => {
    const [warning] = contractsToWarn([base], new Set(), "2026-11-26");
    expect(warning.termEnd).toBe("2027-01-25");
    expect(warning.daysLeft).toBe(60);
    expect(warning.noticeDeadline).toBe("2026-12-26");
    expect(contractsToWarn([base], new Set(), "2026-11-25")).toEqual([]);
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
    expect(subject).toBe("Contrato vence em 25/01/2027: VIOS Jurídico");
    expect(html).toContain("contrato vence em 45 dias");
    expect(html).toContain("Para não renovar, é preciso avisar o fornecedor até 26/12/2026");
    expect(html).toMatch(/Valor: R\$\s1\.500,00 por mês/);
    expect(html).toContain("https://www.orqestrai.com.br/facilities/contratos");
    expect(html).not.toContain("Pessoas e Cultura");
  });

  it("mostra a carência enquanto ela vale", () => {
    const contract = { ...base, auto_renew: false, renewal_months: null, start_date: "2026-03-01", end_date: "2027-01-31", grace_months: 12, grace_penalty_value: 30, grace_penalty_kind: "percentual" as const };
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
