"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { CircleCheck, ClipboardCheck, FileStack, Inbox, Plus, RefreshCw, Send, ShieldCheck, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MALA_DIRETA_NOVA_PATH } from "@/lib/access-control";
import type { ResumoDoLote } from "@/lib/mala-direta/lotes-server";
import { rotuloDoTipo } from "@/lib/mala-direta/tipos";
import { cn } from "@/lib/utils";
import { Aviso, BarraAba, Busca, CabecalhoLista, Carregando, Indicador, Indicadores, Painel, Selo, Vazio, linhaLista } from "../vistagem/ui";
import { AcessoMalaDireta, Andamento, ROTA_MALA, SeloStatusLote, dataCurta, malaApi, mensagemDeErro } from "./comum";

/**
 * A lista das malas diretas (a controladoria vê todas; o jurídico, as que pediu e as que têm processos seus) e a
 * Conferência jurídico (as que esperam a resposta do usuário; admin e controladoria veem a de todos os advogados).
 */
export type VisaoLista = "todas" | "conferencia";

interface ContextoDoCartao {
  eu: string | null;
  /** Admin ou controladoria: a conferência de todos os advogados, não só a dos processos do usuário. */
  tudo: boolean;
}

interface Cartao {
  id: string;
  rotulo: string;
  icone: LucideIcon;
  dica: string;
  filtro: (l: ResumoDoLote, ctx: ContextoDoCartao) => boolean;
  tom?: "alerta" | "perigo";
}

/** Os processos que contam na Conferência jurídico: os do usuário, ou todos para admin e controladoria. */
function daConferencia(l: ResumoDoLote, tudo: boolean): { total: number; pendente: number } {
  return tudo ? { total: l.contagem.total, pendente: l.contagem.pendente } : l.meus;
}

const CARTOES: Record<VisaoLista, Cartao[]> = {
  todas: [
    { id: "abertas", rotulo: "Em andamento", icone: Inbox, dica: "Na conferência, na validação ou no protocolo", filtro: (l) => ["conferencia", "validacao", "validado"].includes(l.status) },
    { id: "conferencia", rotulo: "Conferência do jurídico", icone: UserCheck, dica: "Esperam os advogados dizerem quais processos recebem", filtro: (l) => l.status === "conferencia", tom: "alerta" },
    { id: "validacao", rotulo: "Validação da controladoria", icone: ShieldCheck, dica: "Tudo respondido: a controladoria gera as peças e valida", filtro: (l) => l.status === "validacao", tom: "alerta" },
    { id: "protocolo", rotulo: "Protocolo", icone: Send, dica: "Validadas: pasta no SharePoint e protocolo em cada processo", filtro: (l) => l.status === "validado" },
    { id: "concluidas", rotulo: "Concluídas", icone: CircleCheck, dica: "Todos os protocolos feitos, com o comprovante no SharePoint", filtro: (l) => l.status === "concluido" || l.status === "cancelado" },
  ],
  conferencia: [
    {
      id: "aResponder",
      rotulo: "A responder",
      icone: ClipboardCheck,
      dica: "Malas diretas com processos sem resposta (os seus; admin e controladoria veem os de todos os advogados)",
      filtro: (l, { tudo }) => l.status === "conferencia" && daConferencia(l, tudo).pendente > 0,
      tom: "alerta",
    },
    {
      id: "respondidas",
      rotulo: "Já respondidas",
      icone: CircleCheck,
      dica: "Todos os processos já têm resposta",
      filtro: (l, { tudo }) => l.status !== "cancelado" && daConferencia(l, tudo).total > 0 && daConferencia(l, tudo).pendente === 0,
    },
    { id: "minhas", rotulo: "Pedidas por mim", icone: FileStack, dica: "As malas diretas que você pediu", filtro: (l, { eu }) => l.solicitanteId === eu },
  ],
};

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function ListaMalasDiretas({ visao }: { visao: VisaoLista }) {
  return (
    <AcessoMalaDireta>
      <Lista visao={visao} />
    </AcessoMalaDireta>
  );
}

function Lista({ visao }: { visao: VisaoLista }) {
  const [lotes, setLotes] = useState<ResumoDoLote[] | null>(null);
  const [trata, setTrata] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [cartao, setCartao] = useState(CARTOES[visao][0]!.id);
  const [busca, setBusca] = useState("");
  const [eu, setEu] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const dados = await malaApi.get<{ lotes: ResumoDoLote[]; trata: boolean; userId: string }>();
      setLotes(dados.lotes);
      setTrata(dados.trata);
      setEu(dados.userId);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const cartoes = CARTOES[visao];
  // Admin e controladoria veem a conferência de todos os advogados (e respondem por eles na mala direta).
  const ctx = useMemo<ContextoDoCartao>(() => ({ eu, tudo: trata }), [eu, trata]);
  const base = useMemo(() => {
    const todos = lotes ?? [];
    return visao === "conferencia" && !ctx.tudo ? todos.filter((l) => l.meus.total > 0 || l.solicitanteId === ctx.eu) : todos;
  }, [lotes, visao, ctx]);
  const atual = cartoes.find((c) => c.id === cartao) ?? cartoes[0]!;
  const visiveis = useMemo(() => {
    const termos = semAcento(busca).split(/\s+/).filter(Boolean);
    return base
      .filter((l) => atual.filtro(l, ctx))
      .filter((l) => {
        if (!termos.length) return true;
        const texto = semAcento(`${l.numero} ${l.grupoCliente} ${l.modeloNome} ${l.solicitanteNome ?? ""}`);
        return termos.every((t) => texto.includes(t));
      });
  }, [base, atual, busca, ctx]);

  return (
    <div className="space-y-4">
      <BarraAba
        resumo={
          visao === "conferencia"
            ? `Cada advogado diz, nos processos em que é o responsável no VIOS, se a mala direta vai ou não para o processo.${
                trata ? " Como admin ou controladoria, você vê os processos de todos os advogados e pode responder por eles." : ""
              }`
            : trata
              ? "O jurídico pede e confere; a controladoria gera as peças, valida, cria a pasta no SharePoint e protocola."
              : "As malas diretas que você pediu e as que têm processos seus."
        }
      >
        <Busca value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Grupo, modelo, número…" aria-label="Buscar mala direta" />
        <Button variant="outline" onClick={() => void carregar()} disabled={carregando}>
          <RefreshCw className={cn(carregando && "animate-spin")} />
          Atualizar
        </Button>
        <Button asChild>
          <Link href={MALA_DIRETA_NOVA_PATH}>
            <Plus />
            Nova mala direta
          </Link>
        </Button>
      </BarraAba>

      <Indicadores className={cartoes.length === 5 ? "lg:grid-cols-5" : "lg:grid-cols-3"}>
        {cartoes.map((c) => {
          const n = base.filter((l) => c.filtro(l, ctx)).length;
          return (
            <Indicador key={c.id} icone={c.icone} rotulo={c.rotulo} valor={n} tom={n > 0 ? c.tom : undefined} ativo={c.id === atual.id} onClick={() => setCartao(c.id)} dica={c.dica} />
          );
        })}
      </Indicadores>

      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}

      <Painel>
        <CabecalhoLista className="hidden grid-cols-[4rem_minmax(0,1.6fr)_minmax(0,1fr)_10rem_12rem_10rem] gap-4 lg:grid">
          <span>Nº</span>
          <span>Grupo cliente</span>
          <span>Modelo</span>
          <span>Conferência</span>
          <span>{visao === "conferencia" ? (trata ? "Processos" : "Seus processos") : "Peças · protocolo"}</span>
          <span>Situação</span>
        </CabecalhoLista>
        {carregando && !lotes ? (
          <Carregando rotulo="Carregando as malas diretas" />
        ) : visiveis.length === 0 ? (
          <Vazio icone={FileStack} titulo={visao === "conferencia" ? "Nada esperando a sua resposta" : "Nenhuma mala direta aqui"}>
            {visao === "conferencia"
              ? trata
                ? "Nenhuma mala direta neste filtro."
                : "Quando uma mala direta tiver processos em que você é o responsável, ela aparece aqui."
              : "Peça uma em Nova mala direta."}
          </Vazio>
        ) : (
          <ul className="divide-y divide-[#e6eef0]">
            {visiveis.map((l) => {
              const respondidos = l.contagem.total - l.contagem.pendente;
              return (
                <li key={l.id}>
                  <Link
                    href={`${ROTA_MALA}/${l.id}${visao === "conferencia" && l.meus.total > 0 ? "?meus=1" : ""}`}
                    className={cn(linhaLista(), "grid gap-x-4 gap-y-2 lg:grid-cols-[4rem_minmax(0,1.6fr)_minmax(0,1fr)_10rem_12rem_10rem] lg:items-center")}
                  >
                    <span className="font-mono text-sm text-muted-foreground">#{l.numero}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-foreground">{l.grupoCliente}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {l.solicitanteNome ?? "—"} · {dataCurta(l.criadoEm)}
                      </span>
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{l.modeloNome}</span>
                      <span className="block text-xs text-muted-foreground">{rotuloDoTipo(l.tipo)}</span>
                    </span>
                    <Andamento feito={respondidos} total={l.contagem.total} rotulo="respondidos" />
                    {visao === "conferencia" ? (
                      <span className="text-sm">
                        {daConferencia(l, trata).total === 0 ? (
                          <span className="text-muted-foreground">Nenhum seu</span>
                        ) : daConferencia(l, trata).pendente > 0 ? (
                          <Selo tom="alerta">{daConferencia(l, trata).pendente} a responder</Selo>
                        ) : (
                          <Selo tom="sucesso">{daConferencia(l, trata).total} respondidos</Selo>
                        )}
                      </span>
                    ) : l.status === "validado" || l.status === "concluido" ? (
                      <Andamento feito={l.contagem.protocoladas} total={l.contagem.recebe} tom="sucesso" rotulo="protocolados" />
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {l.contagem.recebe} recebem · {l.contagem.naoRecebe} não
                        {l.contagem.pecas ? ` · ${l.contagem.pecas} peças` : ""}
                      </span>
                    )}
                    <span>
                      <SeloStatusLote status={l.status} />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Painel>
    </div>
  );
}
