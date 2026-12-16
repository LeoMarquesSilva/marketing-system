"use client";

import { useCallback, useEffect, useState } from "react";
import { CircleAlert, ExternalLink, LoaderCircle } from "lucide-react";
import { authFetch } from "@/lib/auth-fetch";
import type { AberturaDaEntrada } from "@/lib/processos/entrada-robo";
import type { PastaAberta } from "@/lib/vistagem/pastas-abertas";
import { linkPastaVios, linkTarefaVios } from "@/lib/vistagem/vios-links";
import { formatarData, formatarDataHora } from "./publicacao-ui";
import { Selo } from "./ui";

/**
 * As pastas que o robô abriu no VIOS a partir das publicações sem pasta (pela Triagem Manual). Aparecem na Conferência,
 * aba "Abertura de pasta", na mesma lista dos pedidos que foram à Central (pedido de 14/12/2026) e das que a Entrada de
 * clientes mandou direto ao robô (16/12/2026).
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
  const [entradas, setEntradas] = useState<AberturaDaEntrada[]>([]);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const resposta = await authFetch("/api/operacoes-legais/vistagem/controladoria/pastas-abertas");
      const corpo = await resposta.json();
      if (!resposta.ok) throw new Error(corpo.error ?? "Falha ao carregar as pastas abertas.");
      setPastas(corpo.pastas as PastaAberta[]);
      setEntradas((corpo.entradas as AberturaDaEntrada[] | undefined) ?? []);
      if (corpo.entradasIndisponiveis) setErro("As pastas pedidas na Entrada de clientes não carregaram.");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao carregar as pastas abertas.");
    }
  }, []);

  const falta = ativa && !pastas && !erro;
  useEffect(() => {
    if (falta) void carregar();
  }, [falta, carregar]);

  return { pastas, entradas, erro, carregar };
}

/** A pasta pedida na Entrada de clientes: na fila do robô, aberta (com a CI e o que ele agendou) ou o erro que voltou. */
export function PastaDaEntrada({ entrada }: { entrada: AberturaDaEntrada }) {
  const { tarefas } = entrada;
  return (
    <div className="min-w-0 space-y-1 text-xs text-muted-foreground">
      {entrada.ci ? (
        <p>
          <LinkVios href={linkPastaVios(entrada.ci)}>{`Pasta CI ${entrada.ci}`}</LinkVios>
        </p>
      ) : null}
      <p>
        {entrada.pastaJaExistia ? "A pasta já existia. Pedida" : "Pedida"} em <span className="tabular-nums">{formatarDataHora(entrada.enviadaEm)}</span>
        {entrada.pedidaPor ? `, por ${primeiroNome(entrada.pedidaPor)}` : ""}
      </p>
      {entrada.situacao === "fila" ? (
        <p>
          <Selo tom="alerta" icone={LoaderCircle}>
            Na fila do robô
          </Selo>
        </p>
      ) : entrada.situacao === "erro" ? (
        <div className="space-y-1">
          <Selo tom="perigo" icone={CircleAlert}>
            {entrada.ci ? "Erro nos agendamentos" : "Pasta não aberta"}
          </Selo>
          {entrada.erro ? <p className="whitespace-pre-wrap break-words text-red-700">{entrada.erro}</p> : null}
        </div>
      ) : null}
      {tarefas.length ? (
        <ul className="space-y-0.5">
          {tarefas.map((tarefa, indice) => (
            <li key={tarefa.ci ?? `${tarefa.tarefa}-${indice}`}>
              {tarefa.tarefa}
              {tarefa.data ? <span className="tabular-nums"> para {tarefa.data.includes("-") ? formatarData(tarefa.data) : tarefa.data}</span> : null}
              {tarefa.ci ? (
                <>
                  :{" "}
                  <a href={linkTarefaVios(tarefa.ci)} target="_blank" rel="noreferrer" className="font-medium text-[#347796] hover:underline">
                    CI {tarefa.ci}
                  </a>
                </>
              ) : tarefa.erro ? (
                <span className="text-red-700">: não criada ({tarefa.erro})</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {entrada.avisos.map((aviso) => (
        <p key={aviso}>{aviso}</p>
      ))}
    </div>
  );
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
