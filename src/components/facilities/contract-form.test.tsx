import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ContractExtraction, ContractInput, FacilitiesSupplier } from "@/lib/facilities/types";

vi.mock("@/lib/facilities/client", () => ({ facilitiesApi: {}, uploadSupplierFile: vi.fn() }));

import { applyExtraction, ContractForm, contractMissing, emptyContractInput } from "./contract-form";

const supplier = {
  id: "s1",
  name: "Cervejaria Campinas",
  responsible_user_id: null,
  documents: [
    { id: "d1", contract_id: null, kind: "outro", title: "Pedido do chope", file_name: "OR - Cervejaria.pdf", has_file: true },
    { id: "d2", contract_id: "c9", kind: "contrato", title: "De outro contrato", file_name: "x.pdf", has_file: true },
    { id: "d3", contract_id: null, kind: "cartao_cnpj", title: "Cartão", file_name: "cnpj.pdf", has_file: true },
  ],
} as unknown as FacilitiesSupplier;

const order: ContractExtraction = {
  document_type: "ordem_servico",
  order_number: "134047",
  order_date: "2026-06-19",
  order_items: [
    { description: "Barril 50 L", quantity: 1, unit: null, unit_price: 750, total: 750, charge: "cobrado" },
    { description: "Chopeira elétrica", quantity: 1, unit: null, unit_price: 4500, total: 4500, charge: "nao_cobrado" },
  ],
  clauses: "Devolver os equipamentos.\nMulta por dano.",
  title: "Barril de chope",
  object: null,
  start_date: null,
  end_date: null,
  auto_renew: null,
  renewal_months: null,
  notice_days: null,
  grace_months: null,
  grace_penalty_value: null,
  grace_penalty_kind: null,
  adjustment_index: null,
  adjustment_month: null,
  value: 750,
  value_period: "total",
  contracting_party: null,
  supplier_document: null,
  summary: null,
};

const html = (form: ContractInput, contractId: string | null = null) =>
  renderToStaticMarkup(
    <ContractForm supplier={supplier} contractId={contractId} form={form} people={[]} onChange={() => {}} onSupplierChange={() => {}} onAttach={() => {}} />
  );

describe("formulário da ordem de serviço", () => {
  const form = applyExtraction(emptyContractInput(supplier), order);

  it("recebe valor, itens e cláusulas da leitura", () => {
    expect(form).toMatchObject({ formalization: "ordem_servico", order_number: "134047", order_date: "2026-06-19", value: 750, value_period: "total" });
    expect(form.order_items).toHaveLength(2);
    expect(contractMissing(form)).toBeNull();
  });

  it("mostra só o que a ordem tem: sem vigência, carência nem reajuste", () => {
    const page = html(form);
    for (const text of ["Número da ordem", "Itens e serviços", "Chopeira elétrica", "Não cobrado", "conferem com o valor da ordem", "Cláusulas", "Concluída", "Adicionar vigência"]) {
      expect(page).toContain(text);
    }
    for (const text of ["Vigência e renovação", "Tem carência", "Índice de reajuste"]) expect(page).not.toContain(text);
  });

  it("abre a vigência quando a ordem traz período", () => {
    expect(html({ ...form, start_date: "2026-01-01", end_date: "2026-12-31" })).toContain("Vigência e renovação");
  });

  it("oferece os arquivos soltos do cadastro, menos os que já têm contrato", () => {
    const page = html(emptyContractInput(supplier));
    expect(page).toContain("Pedido do chope");
    expect(page).not.toContain("De outro contrato");
    expect(page).not.toContain("Cartão");
    expect(html(emptyContractInput(supplier), "c1")).not.toContain("Pedido do chope");
  });

  it("não deixa salvar item sem descrição", () => {
    const items = [...form.order_items, { description: " ", quantity: null, unit: null, unit_price: null, total: null, charge: "cobrado" as const }];
    expect(contractMissing({ ...form, order_items: items })).toMatch(/Descreva cada item/);
  });
});

describe("formulário do contrato", () => {
  it("continua com vigência, carência e reajuste", () => {
    const form = applyExtraction(emptyContractInput(supplier), { ...order, document_type: "contrato", order_items: [], clauses: null, value_period: "mensal" });
    expect(form.formalization).toBe("contrato_assinado");
    const page = html(form);
    for (const text of ["Vigência e renovação", "Tem carência", "Índice de reajuste", "Vigente"]) expect(page).toContain(text);
    expect(page).not.toContain("Itens e serviços");
  });

  it("troca de volta para contrato se o arquivo lido não for uma ordem", () => {
    const started = { ...emptyContractInput(supplier), formalization: "ordem_servico" as const };
    expect(applyExtraction(started, { ...order, document_type: "contrato" }).formalization).toBe("contrato_assinado");
  });
});
