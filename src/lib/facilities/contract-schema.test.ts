import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { contractSchema } from "./server";

const base = {
  title: "Barril de chope",
  object: "",
  status: "vigente",
  formalization: "ordem_servico",
  contracting_party: "",
  start_date: "",
  end_date: "",
  auto_renew: false,
  renewal_months: null,
  notice_days: null,
  adjustment_index: "",
  adjustment_month: null,
  value: 750,
  value_period: "total",
  responsible_user_id: null,
  sharepoint_url: "",
  notes: "",
};
const order = {
  order_number: " 134047 ",
  order_date: "2026-06-19",
  order_items: [{ description: " Barril 50 L ", quantity: 1, unit: "", unit_price: 750, total: 750, charge: "cobrado" }],
  clauses: "Devolver os equipamentos.",
};

describe("gravação da ordem de serviço", () => {
  it("guarda número, data, itens e cláusulas", () => {
    expect(contractSchema.parse({ ...base, ...order })).toMatchObject({
      order_number: "134047",
      order_date: "2026-06-19",
      order_items: [{ description: "Barril 50 L", unit: null, total: 750, charge: "cobrado" }],
      clauses: "Devolver os equipamentos.",
      start_date: null,
    });
  });

  it("nos outros tipos, os campos da ordem ficam vazios", () => {
    const row = contractSchema.parse({ ...base, ...order, formalization: "contrato_assinado" });
    expect(row).toMatchObject({ order_number: null, order_date: null, order_items: [], clauses: null });
  });

  it("aceita a tela antiga, que ainda não manda esses campos", () => {
    expect(contractSchema.parse({ ...base, formalization: "contrato_assinado" })).toMatchObject({ order_number: null, order_date: null, order_items: [], grace_months: null });
    // Vazio na data quebraria a coluna: tem de virar null.
    expect(contractSchema.parse({ ...base, order_number: "", order_date: "", clauses: "" })).toMatchObject({ order_number: null, order_date: null, clauses: null });
  });

  it("recusa item sem descrição", () => {
    expect(contractSchema.safeParse({ ...base, ...order, order_items: [{ ...order.order_items[0], description: " " }] }).success).toBe(false);
  });
});
