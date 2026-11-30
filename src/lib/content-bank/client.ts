/** Chamadas da aba Posts para a fila do banco de conteúdo. */
import type { BankPrioritySetting } from "./priority";
import type { BankPriorityData, BankPriorityUpdate } from "./types";

/** Avisa a aba Posts que uma marcação mudou (o modal salva fora dela). */
export const BANK_PRIORITY_EVENT = "banco:prioridade-salva";

export async function fetchBankPriorityData(): Promise<BankPriorityData> {
  const res = await fetch("/api/planner/banco", { credentials: "include", cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as Partial<BankPriorityData> & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Não foi possível carregar o banco de conteúdo.");
  return { settings: data.settings ?? {}, requests: data.requests ?? {}, performance: data.performance ?? null };
}

export async function saveBankPrioritySetting(update: BankPriorityUpdate): Promise<BankPrioritySetting> {
  const res = await fetch("/api/planner/banco", {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(update),
  });
  const data = (await res.json().catch(() => ({}))) as { setting?: BankPrioritySetting; error?: string };
  if (!res.ok || !data.setting) throw new Error(data.error ?? "Não foi possível salvar.");
  window.dispatchEvent(new Event(BANK_PRIORITY_EVENT));
  return data.setting;
}
