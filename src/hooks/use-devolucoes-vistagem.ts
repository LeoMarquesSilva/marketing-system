"use client";

import { useEffect, useSyncExternalStore } from "react";
import { EVENTO_CONTAGENS_VISTAGEM } from "@/hooks/use-vistagem-contagens";
import type { DevolucaoParaRefazer } from "@/lib/vistagem/devolucao-aviso";

/**
 * Vistagens devolvidas que esperam por quem está logado. Uma lista só para a tela toda (o sino e o cartão de aviso
 * leem a mesma): quem busca é o cartão, montado uma vez no layout.
 */

/** Com a aba visível, confere de 5 em 5 minutos (quem ativou a notificação já é avisado na hora). */
const INTERVALO_MS = 5 * 60 * 1000;
const CONFERIR_MS = 30 * 1000;

const VAZIA: DevolucaoParaRefazer[] = [];
let lista: DevolucaoParaRefazer[] = VAZIA;
let buscadaEm = 0;
let emAndamento: Promise<void> | null = null;
const ouvintes = new Set<() => void>();

function guardar(nova: DevolucaoParaRefazer[]): void {
  if (!nova.length && !lista.length) return;
  lista = nova.length ? nova : VAZIA;
  for (const ouvinte of ouvintes) ouvinte();
}

export function atualizarDevolucoes(): Promise<void> {
  emAndamento ??= (async () => {
    buscadaEm = Date.now();
    try {
      const resposta = await fetch("/api/operacoes-legais/vistagem/devolucoes", { cache: "no-store", credentials: "same-origin" });
      if (!resposta.ok) return;
      const corpo = (await resposta.json()) as { devolucoes?: DevolucaoParaRefazer[] };
      guardar(Array.isArray(corpo.devolucoes) ? corpo.devolucoes : VAZIA);
    } catch {
      // O aviso é auxiliar: sem rede, tenta de novo na próxima volta.
    } finally {
      emAndamento = null;
    }
  })();
  return emAndamento;
}

function assinar(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
}

/** A lista atual (vazia para quem não tem nada devolvido ou não acessa a Vistagem). */
export function useDevolucoesVistagem(): DevolucaoParaRefazer[] {
  return useSyncExternalStore(
    assinar,
    () => lista,
    () => VAZIA
  );
}

/** Mantém a lista em dia enquanto a pessoa está no ORQESTRAI. `quem` é o id de quem está logado; null não busca. */
export function useRondaDasDevolucoes(quem: string | null): void {
  useEffect(() => {
    if (!quem) return;
    void atualizarDevolucoes();
    const conferir = () => {
      if (document.visibilityState === "visible" && Date.now() - buscadaEm >= INTERVALO_MS) void atualizarDevolucoes();
    };
    // Vistou de novo: o item sai do sino na hora, sem esperar a próxima volta.
    const depoisDeVistar = () => {
      if (lista.length) window.setTimeout(() => void atualizarDevolucoes(), 1000);
    };
    const timer = window.setInterval(conferir, CONFERIR_MS);
    document.addEventListener("visibilitychange", conferir);
    window.addEventListener(EVENTO_CONTAGENS_VISTAGEM, depoisDeVistar);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", conferir);
      window.removeEventListener(EVENTO_CONTAGENS_VISTAGEM, depoisDeVistar);
      guardar(VAZIA);
    };
  }, [quem]);
}
