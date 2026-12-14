"use client";

import { useCallback, useEffect, useState } from "react";
import { Bot, ChevronDown, LoaderCircle, RefreshCw, Sparkles, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AcaoDaFalha, GrupoDeFalhas } from "@/lib/processos/falhas-robo";
import type { AnaliseDasFalhas, FalhasDoRobo } from "@/lib/processos/falhas-robo-server";
import { cn } from "@/lib/utils";
import { Aviso, Painel, PainelTopo, Selo, type TomSelo } from "../vistagem/ui";
import { mensagemDeErro, processosApi } from "./processos-api";

const ACAO: Record<AcaoDaFalha, { rotulo: string; tom: TomSelo }> = {
  tentar_de_novo: { rotulo: "Tentar de novo resolve", tom: "sucesso" },
  equipe: { rotulo: "Precisa da equipe", tom: "alerta" },
  robo: { rotulo: "Precisa mudar o robô", tom: "perigo" },
};
const ONDE: Record<string, string> = { robo: "Robô", orqestrai: "ORQESTRAI", equipe: "Equipe" };

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * O agente das falhas do robô de autos: por que cada processo não baixou (a causa reconhecida pelo erro), o que fazer
 * agora e o que mudar no robô. "Pedir análise ao agente" manda os grupos à IA, que escreve o diagnóstico e prioriza as
 * melhorias. Com `entradaId`, só os processos daquela entrada; sem falhas, não aparece (`sempre` mostra o vazio).
 */
export function AgenteDasFalhas({
  entradaId,
  dias = 14,
  sempre = false,
  recolhido = false,
  onPedidos,
}: {
  entradaId?: string;
  dias?: number;
  sempre?: boolean;
  /** Começa só com o resumo das causas (na entrada, para não empurrar a lista para baixo). */
  recolhido?: boolean;
  onPedidos?: () => void;
}) {
  const [aberto, setAberto] = useState(!recolhido);
  const [falhas, setFalhas] = useState<FalhasDoRobo | null>(null);
  const [analise, setAnalise] = useState<AnaliseDasFalhas | null>(null);
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState("");
  const [ocupado, setOcupado] = useState("");

  const carregar = useCallback(async () => {
    try {
      const consulta = new URLSearchParams({ dias: String(dias), ...(entradaId ? { entrada: entradaId } : {}) });
      const resposta = await processosApi.get<{ falhas: FalhasDoRobo }>(`/autos/falhas?${consulta}`);
      setFalhas(resposta.falhas);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    }
  }, [dias, entradaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function analisar() {
    setOcupado("analise");
    setErro("");
    try {
      const resposta = await processosApi.post<{ falhas: FalhasDoRobo; analise: AnaliseDasFalhas }>("/autos/falhas", { dias, entrada: entradaId });
      setFalhas(resposta.falhas);
      setAnalise(resposta.analise);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setOcupado("");
    }
  }

  async function tentarDeNovo(grupo: GrupoDeFalhas) {
    setOcupado(grupo.causa.chave);
    setErro("");
    try {
      const ids = grupo.processos.map((processo) => processo.processoId);
      const { resultado } = await processosApi.post<{ resultado: { pedidos: number; emAndamento: number; semRobo: number; semArea?: number } }>("/autos/atualizar", { ids });
      setFeito(
        `${plural(resultado.pedidos, "pedido novo", "pedidos novos")} ao robô${resultado.emAndamento ? ` · ${resultado.emAndamento} já estavam na fila` : ""}${resultado.semArea ? ` · ${resultado.semArea} sem área no cadastro ficaram de fora` : ""}.`
      );
      onPedidos?.();
      await carregar();
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setOcupado("");
    }
  }

  if (!falhas) return erro && sempre ? <Aviso tom="erro">{erro}</Aviso> : null;
  const total = falhas.grupos.reduce((soma, grupo) => soma + grupo.processos.length, 0);
  if (!total && !sempre) return null;
  const daIa = new Map((analise?.grupos ?? []).map((grupo) => [grupo.causa, grupo]));

  return (
    <Painel aria-labelledby="agente-falhas">
      <PainelTopo
        id="agente-falhas"
        titulo={
          <span className="flex items-center gap-1.5">
            <Bot className="size-4 text-[#347796]" aria-hidden /> Por que não baixou ({total})
          </span>
        }
        descricao={`O agente das falhas do robô de autos: a causa de cada processo cujo último pedido falhou nos últimos ${dias} dias, o que fazer agora e o que mudar no robô.`}
      >
        {total ? (
          <Button size="sm" variant="ghost" aria-expanded={aberto} onClick={() => setAberto((atual) => !atual)}>
            <ChevronDown className={cn("transition-transform", aberto && "rotate-180")} /> {aberto ? "Recolher" : "Ver as causas"}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          disabled={Boolean(ocupado) || !total}
          onClick={() => {
            setAberto(true);
            void analisar();
          }}
        >
          {ocupado === "analise" ? <LoaderCircle className="animate-spin" /> : <Sparkles />} {analise ? "Analisar de novo" : "Pedir análise ao agente"}
        </Button>
      </PainelTopo>
      {erro ? <Aviso tom="erro" className="m-4">{erro}</Aviso> : null}
      {feito ? <Aviso tom="sucesso" className="m-4">{feito}</Aviso> : null}
      {analise && aberto ? (
        <div className="space-y-3 border-b border-[#e6eef0] bg-[#f6fbfc] px-4 py-3">
          <p className="text-sm leading-6 text-foreground">{analise.resumo}</p>
          {analise.prioridades.length ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Melhorias, por impacto</p>
              <ol className="mt-1.5 space-y-1.5">
                {analise.prioridades.map((item, posicao) => (
                  <li key={posicao} className="flex items-start gap-2 text-sm">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[#10293a] text-[11px] font-semibold text-white">{posicao + 1}</span>
                    <span className="min-w-0 flex-1">
                      {item.melhoria}
                      <span className="ml-1.5 text-xs text-muted-foreground">
                        {ONDE[item.onde] ?? item.onde} · destrava {plural(item.processos, "processo", "processos")}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">Análise da IA{analise.custoUS ? ` · US$ ${analise.custoUS.toFixed(4)}` : ""}. Sem nomes das partes: só tribunal, sistema e o texto do erro.</p>
        </div>
      ) : null}
      {total && !aberto ? (
        <div className="flex flex-wrap gap-1.5 px-4 py-3">
          {falhas.grupos.map((grupo) => (
            <button key={grupo.causa.chave} type="button" onClick={() => setAberto(true)} className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]">
              <Selo tom={ACAO[grupo.causa.acao].tom}>
                {grupo.processos.length} · {grupo.causa.titulo}
              </Selo>
            </button>
          ))}
        </div>
      ) : !aberto ? null : !total ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">Nenhum processo parado por erro no período.</p>
      ) : (
        <ul className="divide-y divide-[#e6eef0]">
          {falhas.grupos.map((grupo) => {
            const ia = daIa.get(grupo.causa.chave);
            const acao = ACAO[grupo.causa.acao];
            const melhoria = ia ? ia.melhoria : grupo.causa.melhoria;
            return (
              <li key={grupo.causa.chave} className="space-y-2 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-semibold tabular-nums text-[#10293a]">{grupo.processos.length}</span>
                  <span className="font-semibold text-[#10293a]">{grupo.causa.titulo}</span>
                  <Selo tom={acao.tom}>{acao.rotulo}</Selo>
                  {grupo.repetidas ? <Selo tom="alerta">{plural(grupo.repetidas, "repetiu", "repetiram")} a mesma falha</Selo> : null}
                  <span className="text-xs text-muted-foreground">{grupo.tribunais.map((item) => `${item.tribunal} ${item.quantidade}`).join(" · ")}</span>
                  {grupo.causa.acao === "tentar_de_novo" ? (
                    <Button size="sm" variant="outline" className="ml-auto" disabled={Boolean(ocupado)} onClick={() => void tentarDeNovo(grupo)}>
                      {ocupado === grupo.causa.chave ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} Tentar de novo {grupo.processos.length === 1 ? "o processo" : `os ${grupo.processos.length}`}
                    </Button>
                  ) : null}
                </div>
                <p className="text-sm leading-6 text-foreground">{ia?.diagnostico ?? grupo.causa.explicacao}</p>
                <p className="text-sm leading-6">
                  <span className="font-medium text-[#10293a]">O que fazer: </span>
                  {ia?.resolucao ?? grupo.causa.resolucao}
                </p>
                {melhoria ? (
                  <p className="flex items-start gap-1.5 text-sm leading-6 text-muted-foreground">
                    <Wrench className="mt-1 size-3.5 shrink-0" aria-hidden />
                    <span>
                      <span className="font-medium text-foreground">Para não acontecer de novo: </span>
                      {melhoria}
                    </span>
                  </p>
                ) : null}
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-[#347796]">
                    <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" aria-hidden /> Ver os processos e o erro do robô
                  </summary>
                  <ul className="mt-2 space-y-1.5">
                    {grupo.processos.map((processo) => (
                      <li key={processo.processoId} className="rounded-md bg-[#f6f8f9] px-2.5 py-1.5 text-xs">
                        <span className="font-medium tabular-nums text-[#10293a]">{processo.cnj}</span>
                        <span className="text-muted-foreground">
                          {" "}
                          · {processo.tribunal} · {processo.sistema} · {dataHora(processo.em)}
                          {processo.anteriores.length ? ` · ${plural(processo.anteriores.length + 1, "tentativa", "tentativas")}` : ""}
                        </span>
                        <span className={cn("mt-0.5 block break-words text-muted-foreground")}>{processo.erro}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </Painel>
  );
}
