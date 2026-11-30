/** Chamadas da aba Posts para a fila do banco de conteúdo. */
import type { BankCopyState, PostType } from "./copy";
import type { BankPrioritySetting } from "./priority";
import type { BankItemKind, BankPriorityData, BankPriorityUpdate } from "./types";

/** Avisa a aba Posts que uma marcação ou texto mudou (o modal salva fora dela). */
export const BANK_PRIORITY_EVENT = "banco:prioridade-salva";

export async function fetchBankPriorityData(): Promise<BankPriorityData> {
  const res = await fetch("/api/planner/banco", { credentials: "include", cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as Partial<BankPriorityData> & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Não foi possível carregar o banco de conteúdo.");
  return {
    settings: data.settings ?? {},
    requests: data.requests ?? {},
    reels: data.reels ?? {},
    copy: data.copy ?? {},
    performance: data.performance ?? null,
  };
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

export interface BankCopyResponse {
  state: BankCopyState | null;
  caption: string | null;
  message: string | null;
}

export type BankCopyMode = "auto" | "legenda" | "mensagem" | "tudo";

/** Gera os textos (a IA lê a arte); "auto" só preenche o que falta. */
export async function requestBankCopy(input: {
  kind: BankItemKind;
  id: string;
  mode?: BankCopyMode;
  instruction?: string;
  postType?: PostType;
}): Promise<BankCopyResponse> {
  const res = await fetch("/api/planner/banco/textos", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "auto", ...input }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<BankCopyResponse> & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Não foi possível gerar os textos.");
  window.dispatchEvent(new Event(BANK_PRIORITY_EVENT));
  return { state: data.state ?? null, caption: data.caption ?? null, message: data.message ?? null };
}

export async function saveBankCopyText(input: {
  kind: BankItemKind;
  id: string;
  caption?: string;
  message?: string;
  postType?: PostType;
}): Promise<BankCopyResponse> {
  const res = await fetch("/api/planner/banco/textos", {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<BankCopyResponse> & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Não foi possível salvar o texto.");
  window.dispatchEvent(new Event(BANK_PRIORITY_EVENT));
  return { state: data.state ?? null, caption: data.caption ?? null, message: data.message ?? null };
}

/** Ao concluir um post no Planner: pede os textos sem esperar (segue mesmo se a tela mudar). */
export function requestBankCopyInBackground(kind: BankItemKind, id: string): void {
  try {
    void fetch("/api/planner/banco/textos", {
      method: "POST",
      credentials: "include",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, id, mode: "auto" }),
    }).catch(() => undefined);
  } catch {
    // Sem rede: a fila completa depois.
  }
}
