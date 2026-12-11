"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, FolderCheck, SearchX, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { authFetch } from "@/lib/auth-fetch";
import { combinaCampos } from "@/lib/vistagem/busca";
import { DIAS_PASTAS_ABERTAS, SITUACAO_DA_PUBLICACAO, camposDaPastaAberta, type PastaAberta } from "@/lib/vistagem/pastas-abertas";
import { linkPastaVios, linkTarefaVios } from "@/lib/vistagem/vios-links";
import { cn } from "@/lib/utils";
import { BotaoHistorico } from "./historico-publicacao";
import { SeloArea } from "./marcas";
import { formatarData, formatarDataHora } from "./publicacao-ui";
import { Aviso, CabecalhoLista, Carregando, Painel, PainelTopo, Selo, Vazio } from "./ui";

/**
 * Aba "Pastas abertas" da Triagem Manual: as pastas que o robô abriu no VIOS a partir das publicações sem pasta. A
 * publicação liberada sai da Triagem; aqui fica a pasta, a ATUALIZAÇÃO DE CADASTRO e onde a publicação está agora (o
 * Histórico conta o resto). Carrega só quando a aba é aberta.
 */

const COLUNAS = "lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.15fr)] lg:items-start lg:gap-4";

const primeiroNome = (nome: string) => nome.trim().split(/\s+/).slice(0, 2).join(" ");

function LinkVios({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-[#347796] hover:underline">
      {children}
      <ExternalLink className="size-3" aria-hidden />
    </a>
  );
}

function Linha({ pasta }: { pasta: PastaAberta }) {
  const { publicacao, cadastro } = pasta;
  return (
    <li className={cn("space-y-2 px-4 py-3 text-sm lg:space-y-0", COLUNAS)}>
      <div className="min-w-0">
        <p className="truncate font-mono font-medium" title={pasta.processo}>
          {pasta.processo}
        </p>
        <p className="truncate text-xs text-muted-foreground" title={pasta.cliente ?? undefined}>
          {pasta.cliente ?? "Sem cliente"}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {publicacao?.tribunal ? <span>{publicacao.tribunal}</span> : null}
          {publicacao?.escritorio ? <SeloArea area={publicacao.escritorio} /> : null}
          {publicacao?.dataPublicacao ? <span>publ. {formatarData(publicacao.dataPublicacao)}</span> : null}
        </p>
      </div>
      <div className="min-w-0">
        <LinkVios href={linkPastaVios(pasta.ci)}>{`Pasta CI ${pasta.ci}`}</LinkVios>
        <p className="text-xs text-muted-foreground">Aberta em {formatarDataHora(pasta.abertaEm)}</p>
        {pasta.pedidaPor ? <p className="truncate text-xs text-muted-foreground">Pedida por {primeiroNome(pasta.pedidaPor)}</p> : null}
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground lg:hidden">ATUALIZAÇÃO DE CADASTRO</p>
        {cadastro?.ci ? (
          <>
            <LinkVios href={linkTarefaVios(cadastro.ci)}>{`CI ${cadastro.ci}`}</LinkVios>
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {cadastro.data ? <span>para {formatarData(cadastro.data)}</span> : null}
              {cadastro.situacao ? (
                <Selo tom={/conclu/i.test(cadastro.situacao) ? "sucesso" : "neutro"} titulo="Situação no VIOS (cópia da madrugada)">
                  {cadastro.situacao}
                </Selo>
              ) : null}
            </p>
          </>
        ) : cadastro?.erro ? (
          <p className="text-xs text-red-700">Não foi criada: {cadastro.erro}</p>
        ) : (
          <p className="text-xs text-muted-foreground">Sem a tarefa</p>
        )}
      </div>
      <div className="flex min-w-0 flex-col items-start gap-1.5">
        {publicacao ? (
          <>
            <Selo tom={publicacao.status === "checado" ? "sucesso" : "marca"}>{SITUACAO_DA_PUBLICACAO[publicacao.status] ?? publicacao.status}</Selo>
            {pasta.semAPasta ? (
              <Selo
                tom="perigo"
                icone={TriangleAlert}
                titulo="A publicação foi liberada antes de o robô terminar e seguiu como se não tivesse pasta. Não abra outra: use esta CI."
              >
                Seguiu sem esta pasta
              </Selo>
            ) : null}
            <BotaoHistorico publicacaoId={publicacao.id} processo={pasta.processo} />
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Publicação não encontrada</p>
        )}
      </div>
    </li>
  );
}

export function PastasAbertas({ busca, onTotal }: { busca: string; onTotal?: (total: number) => void }) {
  const [pastas, setPastas] = useState<PastaAberta[] | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setErro("");
    setPastas(null);
    try {
      const resposta = await authFetch("/api/operacoes-legais/vistagem/controladoria/pastas-abertas");
      const corpo = await resposta.json();
      if (!resposta.ok) throw new Error(corpo.error ?? "Falha ao carregar as pastas abertas.");
      const lista = corpo.pastas as PastaAberta[];
      setPastas(lista);
      onTotal?.(lista.length);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao carregar as pastas abertas.");
    }
  }, [onTotal]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const filtradas = useMemo(() => (pastas ?? []).filter((pasta) => combinaCampos(camposDaPastaAberta(pasta), busca)), [pastas, busca]);
  const semAPasta = useMemo(() => (pastas ?? []).filter((pasta) => pasta.semAPasta), [pastas]);

  if (erro) {
    return (
      <Aviso
        tom="erro"
        titulo="Não foi possível carregar as pastas abertas"
        acao={
          <Button size="sm" variant="outline" className="-my-1 shrink-0" onClick={() => void carregar()}>
            Tentar de novo
          </Button>
        }
      >
        {erro}
      </Aviso>
    );
  }
  if (!pastas) {
    return (
      <Painel>
        <Carregando rotulo="Carregando as pastas abertas" />
      </Painel>
    );
  }
  return (
    <div className="space-y-4">
      {semAPasta.length ? (
        <Aviso tom="alerta" titulo={`${semAPasta.length} publicação(ões) seguiram sem a pasta que o robô abriu`}>
          Foram liberadas antes de o robô terminar e seguiram como se não tivessem pasta: {semAPasta.map((pasta) => `${pasta.processo} (CI ${pasta.ci})`).join(", ")}.
          Não abra outra pasta para elas: use a CI desta lista.
        </Aviso>
      ) : null}
      <Painel>
        <PainelTopo
          titulo={`Pastas abertas pela Triagem Manual (${filtradas.length})`}
          descricao={`As pastas que o robô abriu no VIOS a partir das publicações sem pasta, nos últimos ${DIAS_PASTAS_ABERTAS} dias, a mais nova primeiro. O Histórico mostra o caminho da publicação.`}
        />
        {!filtradas.length ? (
          <Vazio icone={busca.trim() ? SearchX : FolderCheck} titulo={busca.trim() ? "Nenhuma pasta aberta com essa busca" : "Nenhuma pasta aberta pela Triagem"} />
        ) : (
          <>
            <CabecalhoLista className={cn("hidden", COLUNAS)}>
              <span>Processo</span>
              <span>Pasta no VIOS</span>
              <span>ATUALIZAÇÃO DE CADASTRO</span>
              <span>Publicação agora</span>
            </CabecalhoLista>
            <ul className="divide-y divide-[#eef3f5]">
              {filtradas.map((pasta) => (
                <Linha key={pasta.id} pasta={pasta} />
              ))}
            </ul>
          </>
        )}
      </Painel>
    </div>
  );
}
