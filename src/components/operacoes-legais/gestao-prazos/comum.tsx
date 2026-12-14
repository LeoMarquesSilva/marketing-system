"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { hasGestaoPrazosAccess } from "@/lib/access-control";
import { authFetch } from "@/lib/auth-fetch";

const BASE = "/api/operacoes-legais/gestao-prazos";

async function ler<T>(resposta: Response): Promise<T> {
  const corpo = (await resposta.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!resposta.ok) throw new Error(corpo?.error ?? "Não foi possível concluir a operação.");
  return corpo as T;
}

const comCorpo = (method: string, corpo: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });

export const prazosApi = {
  get: async <T,>(caminho = "") => ler<T>(await authFetch(`${BASE}${caminho}`)),
  post: async <T,>(caminho: string, corpo?: unknown) => ler<T>(await authFetch(`${BASE}${caminho}`, corpo === undefined ? { method: "POST" } : comCorpo("POST", corpo))),
  patch: async <T,>(caminho: string, corpo: unknown) => ler<T>(await authFetch(`${BASE}${caminho}`, comCorpo("PATCH", corpo))),
};

/** Para a busca: sem acento e em minúsculas. */
export const semAcento = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function mensagemDeErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : "Não foi possível concluir a operação.";
}

export function AcessoGestaoPrazos({ children }: { children: ReactNode }) {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const permitido = Boolean(user) && hasGestaoPrazosAccess(profile);
  useEffect(() => {
    if (!loading && !permitido) router.replace("/");
  }, [loading, permitido, router]);
  if (loading || !permitido) {
    return (
      <div className="flex min-h-[48vh] items-center justify-center">
        <LoaderCircle className="size-6 animate-spin text-muted-foreground" aria-label="Carregando" />
      </div>
    );
  }
  return <>{children}</>;
}

const FUSO_MS = 3 * 60 * 60 * 1000;

/** "14/12 às 10:32" */
export function quando(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = new Date(Date.parse(iso) - FUSO_MS).toISOString();
  return `${t.slice(8, 10)}/${t.slice(5, 7)} às ${t.slice(11, 16)}`;
}

/** Coluna estreita: a hora, se foi no próprio dia da lista; senão, o dia. */
export function horaOuDia(iso: string | null | undefined, dia: string): string {
  if (!iso) return "";
  const t = new Date(Date.parse(iso) - FUSO_MS).toISOString();
  return t.slice(0, 10) === dia ? t.slice(11, 16) : diaMes(t);
}

/** "11/12" */
export function diaMes(iso: string | null | undefined): string {
  return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "";
}

/** "segunda-feira, 14/12/2026" */
export function diaPorExtenso(iso: string): string {
  const semana = new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" });
  return `${semana}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}
