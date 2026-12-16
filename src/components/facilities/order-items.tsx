"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, CircleAlert, PackageOpen, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Input } from "@/components/ui/input";
import { checkOrderTotal, emptyOrderItem, orderItemMeasure, orderItemsTotal } from "@/lib/facilities/order";
import { ORDER_ITEM_CHARGE_LABEL, ORDER_ITEM_CHARGES, type OrderItem, type OrderItemCharge } from "@/lib/facilities/types";
import { cn } from "@/lib/utils";
import { formatBrl } from "./facilities-visuals";
import { Field, Segmented } from "./form-parts";

const CHARGE_CHIP: Record<OrderItemCharge, string> = {
  cobrado: "",
  nao_cobrado: "bg-slate-100 text-slate-600",
  desconto: "bg-[#e8f8f8] text-[#13676a]",
};

function ChargeChip({ charge, className }: { charge: OrderItemCharge; className?: string }) {
  if (charge === "cobrado") return null;
  return (
    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", CHARGE_CHIP[charge], className)}>
      {ORDER_ITEM_CHARGE_LABEL[charge]}
    </span>
  );
}

function ItemTotal({ item }: { item: OrderItem }) {
  if (item.total == null) {
    return (
      <span className={cn("text-sm", item.charge === "nao_cobrado" ? "text-muted-foreground" : "font-medium text-amber-800")}>
        {item.charge === "nao_cobrado" ? "—" : "Sem valor"}
      </span>
    );
  }
  return (
    <span className={cn("text-sm tabular-nums", item.charge === "nao_cobrado" ? "text-muted-foreground" : "font-semibold text-foreground")}>
      {item.charge === "desconto" ? "− " : ""}
      {formatBrl(item.total)}
    </span>
  );
}

/** Campo com vírgula (0,635 M²): guarda o texto enquanto a pessoa digita. */
function DecimalInput({ id, value, onChange }: { id: string; value: number | null; onChange: (value: number | null) => void }) {
  const [text, setText] = useState(value == null ? "" : String(value).replace(".", ","));
  return (
    <Input
      id={id}
      inputMode="decimal"
      className="tabular-nums"
      value={text}
      placeholder="1"
      onChange={(e) => {
        const clean = e.target.value.replace(/[^\d.,]/g, "").replace(".", ",");
        const [whole, ...rest] = clean.split(",");
        const next = rest.length ? `${whole},${rest.join("")}` : whole;
        setText(next);
        const number = Number(next.replace(",", "."));
        onChange(next === "" || !Number.isFinite(number) ? null : number);
      }}
    />
  );
}

/** Conferência da soma com o valor da ordem (no formulário e na ficha). */
export function OrderTotalCheck({ items, value, onUseTotal }: { items: OrderItem[]; value: number | null; onUseTotal?: (total: number) => void }) {
  if (!items.length) return null;
  const check = checkOrderTotal(items, value);
  const total = orderItemsTotal(items);
  const ok = check.status === "confere";
  const useTotal = onUseTotal && total != null && (check.status === "diferente" || (check.status === "nada" && value == null));
  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md px-3 py-2 text-sm ring-1 ring-inset",
        ok
          ? "bg-[#eefafa] text-[#13676a] ring-[#bfe9ea]"
          : check.status === "nada"
            ? "bg-[#f2f8f9] text-[#1f4a5e] ring-[#dce9eb]"
            : "bg-amber-50 text-amber-900 ring-amber-200"
      )}
    >
      {ok ? <CheckCircle2 className="size-4 shrink-0" aria-hidden /> : <CircleAlert className="size-4 shrink-0" aria-hidden />}
      <span className="min-w-0 flex-1">
        {check.status === "confere" && `Os itens somam ${formatBrl(check.total)} e conferem com o valor da ordem.`}
        {check.status === "diferente" &&
          `Os itens somam ${formatBrl(check.total)}, mas o valor da ordem é ${formatBrl(value ?? 0)}: ${formatBrl(Math.abs(check.difference))} ${check.difference > 0 ? "a mais" : "a menos"} nos itens.`}
        {check.status === "incompleto" &&
          `${check.missing === 1 ? "1 item cobrado está" : `${check.missing} itens cobrados estão`} sem valor: não dá para conferir a soma.`}
        {check.status === "nada" && (total == null ? "Nenhum item cobrado." : `Os itens somam ${formatBrl(total)}.`)}
      </span>
      {useTotal && (
        <Button type="button" size="sm" variant="outline" className="bg-white" onClick={() => onUseTotal(total)}>
          Usar a soma
        </Button>
      )}
    </div>
  );
}

/** Itens da ordem: linhas fáceis de conferir; toque numa para editar. */
export function OrderItemsEditor({
  items,
  value,
  onChange,
  onUseTotal,
}: {
  items: OrderItem[];
  value: number | null;
  onChange: (items: OrderItem[]) => void;
  onUseTotal: (total: number) => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const patch = (index: number, change: Partial<OrderItem>) => onChange(items.map((item, i) => (i === index ? { ...item, ...change } : item)));

  return (
    <div className="space-y-3">
      {items.length === 0 ? (
        <div className="flex items-center gap-3 rounded-md border border-dashed border-[#c9dde1] px-4 py-4 text-sm text-muted-foreground">
          <PackageOpen className="size-5 shrink-0 text-[#3e84a8]" aria-hidden />
          Envie o PDF para a IA listar os itens, ou adicione um por um.
        </div>
      ) : (
        <ol className="divide-y divide-[#eef3f5] rounded-md border border-[#dce9eb] bg-white">
          {items.map((item, index) => {
            const expanded = open === index;
            const id = `ctr-item-${index}`;
            return (
              <li key={index}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`${id}-campos`}
                  onClick={() => setOpen(expanded ? null : index)}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-[#f6fafb] focus-visible:bg-[#f6fafb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#47cdd0]/50"
                >
                  <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground" aria-hidden>
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "line-clamp-2 text-sm font-medium sm:line-clamp-1",
                        item.description ? "text-foreground" : "text-muted-foreground"
                      )}
                    >
                      {item.description || "Novo item"}
                    </span>
                    {orderItemMeasure(item) && (
                      <span className="block truncate text-xs tabular-nums text-muted-foreground">{orderItemMeasure(item)}</span>
                    )}
                    <ChargeChip charge={item.charge} className="mt-1 inline-block sm:hidden" />
                  </span>
                  <ChargeChip charge={item.charge} className="hidden sm:inline" />
                  <ItemTotal item={item} />
                  <ChevronDown
                    className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-150", expanded && "rotate-180")}
                    aria-hidden
                  />
                </button>
                {expanded && (
                  <div id={`${id}-campos`} className="space-y-4 border-t border-[#eef3f5] bg-[#fafcfc] px-4 py-4">
                    <Field label="Item ou serviço *" htmlFor={`${id}-desc`}>
                      <Input
                        id={`${id}-desc`}
                        value={item.description}
                        autoFocus={!item.description}
                        onChange={(e) => patch(index, { description: e.target.value })}
                      />
                    </Field>
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                      <Field label="Quantidade" htmlFor={`${id}-qtd`}>
                        <DecimalInput id={`${id}-qtd`} value={item.quantity} onChange={(quantity) => patch(index, { quantity })} />
                      </Field>
                      <Field label="Unidade" htmlFor={`${id}-un`}>
                        <Input
                          id={`${id}-un`}
                          value={item.unit ?? ""}
                          maxLength={20}
                          placeholder="Un"
                          onChange={(e) => patch(index, { unit: e.target.value || null })}
                        />
                      </Field>
                      <Field label="Valor unitário" htmlFor={`${id}-unit`}>
                        <CurrencyInput
                          id={`${id}-unit`}
                          value={item.unit_price == null ? "" : String(item.unit_price)}
                          onChange={(v) => patch(index, { unit_price: v === "" ? null : Number(v) })}
                        />
                      </Field>
                      <Field label="Total" htmlFor={`${id}-total`}>
                        <CurrencyInput
                          id={`${id}-total`}
                          value={item.total == null ? "" : String(item.total)}
                          onChange={(v) => patch(index, { total: v === "" ? null : Number(v) })}
                        />
                      </Field>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <Segmented
                        label="Como o item entra no valor"
                        value={item.charge}
                        options={ORDER_ITEM_CHARGES.map((charge) => ({ value: charge, label: ORDER_ITEM_CHARGE_LABEL[charge] }))}
                        onChange={(charge) => patch(index, { charge })}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="gap-1.5 text-red-700 hover:bg-red-50 hover:text-red-800"
                        onClick={() => {
                          setOpen(null);
                          onChange(items.filter((_, i) => i !== index));
                        }}
                      >
                        <Trash2 className="size-4" />
                        Remover item
                      </Button>
                    </div>
                    {item.charge === "nao_cobrado" && (
                      <p className="text-xs text-muted-foreground">Comodato, empréstimo ou brinde: aparece na ordem, mas não entra no valor.</p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <OrderTotalCheck items={items} value={value} onUseTotal={onUseTotal} />
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="gap-1.5"
        disabled={items.length >= 100}
        onClick={() => {
          onChange([...items, emptyOrderItem()]);
          setOpen(items.length);
        }}
      >
        <Plus className="size-4" />
        Adicionar item
      </Button>
    </div>
  );
}

/** Itens da ordem na ficha: o que foi cobrado primeiro, o que veio sem cobrança embaixo. */
export function OrderItemsList({ items, value }: { items: OrderItem[]; value: number | null }) {
  const charged = items.filter((item) => item.charge !== "nao_cobrado");
  const free = items.filter((item) => item.charge === "nao_cobrado");
  const row = (item: OrderItem, index: number) => (
    <li key={index} className="flex items-baseline justify-between gap-4 px-3 py-2.5">
      <span className="min-w-0">
        <span className="block text-sm text-foreground">{item.description}</span>
        {orderItemMeasure(item) && <span className="block text-xs tabular-nums text-muted-foreground">{orderItemMeasure(item)}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {item.charge === "desconto" && <ChargeChip charge={item.charge} />}
        <ItemTotal item={item} />
      </span>
    </li>
  );
  const check = checkOrderTotal(items, value);
  return (
    <div className="space-y-3">
      {charged.length > 0 && <ul className="divide-y divide-[#eef3f5] rounded-md border border-[#e6eef0]">{charged.map(row)}</ul>}
      {check.status !== "nada" && <OrderTotalCheck items={items} value={value} />}
      {free.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">Não cobrados (comodato, empréstimo ou brinde)</p>
          <ul className="divide-y divide-[#eef3f5] rounded-md bg-[#fafcfc] ring-1 ring-inset ring-[#e6eef0]">{free.map(row)}</ul>
        </div>
      )}
    </div>
  );
}
