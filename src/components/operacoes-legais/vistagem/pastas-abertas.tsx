"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { authFetch } from "@/lib/auth-fetch";
import type { PastaAberta } from "@/lib/vistagem/pastas-abertas";
import { linkPastaVios, linkTarefaVios } from "@/lib/vistagem/vios-links";
import { formatarData, formatarDataHora } from "./publicacao-ui";
import { Selo } from "./ui";

/**
 * As pastas que o robô abriu no VIOS a partir das publicações sem pasta (pela Triagem Manual). Aparecem na Conferência,
 * aba "Abertura de pasta", na mesma lista dos pedidos que foram à Central (pedido de 14/12/2026).
 */

const primeiroNome = (nome: string) => nome.trim().split(/\s+/).slice(0, 2).join(" ");

function LinkVios({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-[#347796] hover:underline">
      {children}
      <ExternalLink className="size-3" aria-hidden />
    </a>
  );
}

/** Carrega as pastas abertas na primeira vez em que a aba é aberta (vem da fila do SAMA, fora da lista da Conferência). */
export function usePastasAbertas(ativa: boolean) {
  const [pastas, setPastas] = useState<PastaAberta[] | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const resposta = await authFetch("/api/operacoes-legais/vistagem/controladoria/pastas-abertas");
      const corpo = await resposta.json();
      if (!resposta.ok) throw new Error(corpo.error ?? "Falha ao carregar as pastas abertas.");
      setPastas(corpo.pastas as PastaAberta[]);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao carregar as pastas abertas.");
    }
  }, []);

  const falta = ativa && !pastas && !erro;
  useEffect(() => {
    if (falta) void carregar();
  }, [falta, carregar]);

  return { pastas, erro, carregar };
}

/** A pasta no VIOS: a CI, quando foi aberta, quem pediu e a ATUALIZAÇÃO DE CADASTRO que ela levou. */
export function PastaNoVios({ pasta }: { pasta: PastaAberta }) {
  const { cadastro } = pasta;
  return (
    <div className="min-w-0 space-y-1 text-xs text-muted-foreground">
      <p>
        <LinkVios href={linkPastaVios(pasta.ci)}>{`Pasta CI ${pasta.ci}`}</LinkVios>
      </p>
      <p>
        Aberta em <span className="tabular-nums">{formatarDataHora(pasta.abertaEm)}</span>
        {pasta.pedidaPor ? `, pedida por ${primeiroNome(pasta.pedidaPor)}` : ""}
      </p>
      {cadastro?.ci ? (
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <span>
            Atualização de cadastro{cadastro.data ? <span className="tabular-nums"> para {formatarData(cadastro.data)}</span> : null}:
          </span>
          <a href={linkTarefaVios(cadastro.ci)} target="_blank" rel="noreferrer" className="font-medium text-[#347796] hover:underline">
            CI {cadastro.ci}
          </a>
          {cadastro.situacao ? (
            <Selo tom={/conclu/i.test(cadastro.situacao) ? "sucesso" : "neutro"} titulo="Situação no VIOS (cópia da madrugada)">
              {cadastro.situacao}
            </Selo>
          ) : null}
        </p>
      ) : cadastro?.erro ? (
        <p className="text-red-700">Atualização de cadastro não criada: {cadastro.erro}</p>
      ) : (
        <p>Sem a atualização de cadastro</p>
      )}
    </div>
  );
}
