/**
 * Ordem de serviço (ou pedido) de fornecedor que não tem contrato: itens, conferência da soma e
 * textos próprios. Nem tudo que está na lista entra no valor: equipamento em comodato e brinde
 * aparecem com preço, mas não são cobrados. E quantidade × valor unitário nem sempre dá o total da
 * linha (o fornecedor aplica margem), então a conferência usa só os totais.
 */

import { CONTRACT_STATUS_LABEL, type ContractStatus, type OrderItem, type SupplierContract } from "./types";

export function isOrder(contract: Pick<SupplierContract, "formalization">): boolean {
  return contract.formalization === "ordem_servico";
}

export function emptyOrderItem(): OrderItem {
  return { description: "", quantity: null, unit: null, unit_price: null, total: null, charge: "cobrado" };
}

/** Soma do que é cobrado, menos os descontos; null quando nenhum item tem valor. */
export function orderItemsTotal(items: OrderItem[]): number | null {
  const counted = items.filter((item) => item.charge !== "nao_cobrado" && item.total != null);
  if (!counted.length) return null;
  const cents = counted.reduce((sum, item) => sum + Math.round((item.total ?? 0) * 100) * (item.charge === "desconto" ? -1 : 1), 0);
  return cents / 100;
}

export type OrderCheck =
  /** Sem itens, ou sem o valor da ordem: não há o que conferir. */
  | { status: "nada" }
  | { status: "confere"; total: number }
  /** Itens cobrados sem valor: a soma está incompleta. */
  | { status: "incompleto"; missing: number }
  | { status: "diferente"; total: number; difference: number };

/** Confere a soma dos itens cobrados com o valor da ordem. */
export function checkOrderTotal(items: OrderItem[], value: number | null): OrderCheck {
  const missing = items.filter((item) => item.charge !== "nao_cobrado" && item.total == null).length;
  if (missing) return { status: "incompleto", missing };
  const total = orderItemsTotal(items);
  if (total == null || value == null) return { status: "nada" };
  const cents = Math.round(total * 100) - Math.round(value * 100);
  // Até 5 centavos é arredondamento das linhas.
  if (Math.abs(cents) <= 5) return { status: "confere", total };
  return { status: "diferente", total, difference: cents / 100 };
}

const quantityFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** "0,635 M² × R$ 1.249,31" / "2 Un" / null sem quantidade nem unitário. */
export function orderItemMeasure(item: OrderItem): string | null {
  const quantity = item.quantity == null ? null : `${quantityFormat.format(item.quantity)}${item.unit ? ` ${item.unit}` : ""}`;
  const price = item.unit_price == null ? null : brl.format(item.unit_price);
  return [quantity, price].filter(Boolean).join(" × ") || null;
}

/** Cláusulas guardadas uma por linha, sem linhas vazias. */
export function clauseList(clauses: string | null): string[] {
  return (clauses ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

const ORDER_STATUS_LABEL: Record<ContractStatus, string> = {
  vigente: "Em andamento",
  em_negociacao: "Em negociação",
  encerrado: "Concluída",
};

/** Ordem de serviço não "vence": ela está em andamento ou concluída. */
export function contractStatusLabel(contract: Pick<SupplierContract, "formalization" | "status">): string {
  return (isOrder(contract) ? ORDER_STATUS_LABEL : CONTRACT_STATUS_LABEL)[contract.status];
}
