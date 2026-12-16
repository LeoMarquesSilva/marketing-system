import { describe, expect, it } from "vitest";
import { checkOrderTotal, clauseList, contractStatusLabel, orderItemMeasure, orderItemsTotal } from "./order";
import type { OrderItem } from "./types";

function item(overrides: Partial<OrderItem>): OrderItem {
  return { description: "Item", quantity: 1, unit: null, unit_price: null, total: null, charge: "cobrado", ...overrides };
}

describe("soma da ordem de serviço", () => {
  it("não conta comodato nem brinde (pedido real da Cervejaria)", () => {
    const items = [
      item({ description: "Barril 50 L", total: 750 }),
      item({ description: "Cilindro 4 kg", total: 1500, charge: "nao_cobrado" }),
      item({ description: "Chopeira", total: 4500, charge: "nao_cobrado" }),
      item({ description: "Copo descartável", quantity: 100, total: 0, charge: "nao_cobrado" }),
    ];
    expect(orderItemsTotal(items)).toBe(750);
    expect(checkOrderTotal(items, 750)).toEqual({ status: "confere", total: 750 });
  });

  it("soma serviços e frete, e acusa item pulado (pedido real da Marmoraria)", () => {
    const totals = [793.31, 110.5, 56.55, 170.63, 130, 15.6, 65, 406.25, 150];
    const items = totals.map((total) => item({ total }));
    expect(checkOrderTotal(items, 1897.84)).toEqual({ status: "confere", total: 1897.84 });
    expect(
      checkOrderTotal(
        items.filter((i) => i.total !== 65),
        1897.84
      )
    ).toEqual({ status: "diferente", total: 1832.84, difference: -65 });
  });

  it("abate o desconto e tolera centavos de arredondamento", () => {
    const items = [item({ total: 100.02 }), item({ total: 10, charge: "desconto" })];
    expect(orderItemsTotal(items)).toBe(90.02);
    expect(checkOrderTotal(items, 90).status).toBe("confere");
  });

  it("avisa quando falta valor em item cobrado, em vez de ficar calado", () => {
    expect(checkOrderTotal([item({ total: 10 }), item({ total: null })], 10)).toEqual({ status: "incompleto", missing: 1 });
    expect(checkOrderTotal([item({ total: 10 }), item({ total: null, charge: "nao_cobrado" })], 10).status).toBe("confere");
    expect(checkOrderTotal([], 10)).toEqual({ status: "nada" });
    expect(checkOrderTotal([item({ total: 10 })], null)).toEqual({ status: "nada" });
  });
});

describe("textos da ordem", () => {
  it("mostra quantidade, unidade e valor unitário", () => {
    expect(orderItemMeasure(item({ quantity: 0.635, unit: "M²", unit_price: 1249.31 }))).toMatch(/^0,635 M² × R\$\s1\.249,31$/);
    expect(orderItemMeasure(item({ quantity: null }))).toBeNull();
  });

  it("separa as cláusulas por linha", () => {
    expect(clauseList("Devolver os equipamentos.\n\n  Multa por dano.  ")).toEqual(["Devolver os equipamentos.", "Multa por dano."]);
    expect(clauseList(null)).toEqual([]);
  });

  it("ordem fica em andamento ou concluída; contrato continua vigente ou encerrado", () => {
    expect(contractStatusLabel({ formalization: "ordem_servico", status: "encerrado" })).toBe("Concluída");
    expect(contractStatusLabel({ formalization: "contrato_assinado", status: "encerrado" })).toBe("Encerrado");
  });
});
