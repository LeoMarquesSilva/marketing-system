"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowLeftRight, CalendarCheck, CircleCheck, ClipboardCheck, Clock, Download, LoaderCircle, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { paraOrientacao, paraRedistribuicao, resolvida, rotuloDoStatus, type DiaDeRedistribuicoes, type Orientacao, type QuadroOrientacao, type Redistribuicao } from "@/lib/gestao-prazos/redistribuicoes";
import { cn } from "@/lib/utils";
import { chaveNome } from "@/lib/vistagem/agendamento";
import { AvatarPessoa } from "../vistagem/combobox-busca";
import { SeletorBusca, type OpcaoSeletor } from "../vistagem/seletor";
import { Aviso, BarraAba, Busca, Carregando, Indicador, Indicadores, Painel, PainelTopo, Selo, Vazio } from "../vistagem/ui";
import { AcessoGestaoPrazos, mensagemDeErro, prazosApi, semAcento } from "./comum";
import { LinhaOrientacao, LinhaTroca, TabelaDeOrientacoes, TabelaDeTrocas, type MudarTroca, type PreencherOrientacao } from "./linhas-redistribuicoes";
import { NavegacaoDeDias } from "./navegacao-de-dias";
import { RedistribuirDialog } from "./redistribuir-dialog";
import { useAoVivo } from "./use-ao-vivo";

const TABELAS = ["gestao_redistribuicoes", "gestao_orientacoes"];
/** Enquanto uma troca está com o robô, a tela pergunta por ela neste intervalo. */
const ESPERA_DO_ROBO_MS = 20_000;

type Filtro = "trocas" | "24h" | "revisao" | "prontas";
const trocaAberta = (r: Redistribuicao) => r.vios !== "ok";
const trocaPassa = (r: Redistribuicao, f: Filtro | "") => !f || (f === "trocas" && trocaAberta(r)) || (f === "prontas" && !trocaAberta(r));
const orientacaoPassa = (o: Orientacao, f: Filtro | "") => !f || (f === "prontas" ? resolvida(o) : f === o.quadro && !resolvida(o));

/**
 * Gestão de Prazos › Redistribuições: a planilha "REDISTRIBUIÇÕES E ORIENTAÇÕES" da Insolvência. Quem acompanha troca o
 * responsável e a data; as tarefas de 24 horas e as revisões vêm do VIOS, e a equipe preenche o status.
 */
export function RedistribuicoesClient() {
  return (
    <AcessoGestaoPrazos>
      <Quadros />
    </AcessoGestaoPrazos>
  );
}

function Quadros() {
  const [dados, setDados] = useState<DiaDeRedistribuicoes | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<"conferir" | "exportar" | null>(null);
  const [busca, setBusca] = useState("");
  const [pessoa, setPessoa] = useState("");
  const [filtro, setFiltro] = useState<Filtro | "">("");
  const [destacados, setDestacados] = useState<ReadonlySet<string>>(new Set());
  /** Janela aberta, com a CI quando ela parte de uma linha. */
  const [redistribuindo, setRedistribuindo] = useState<string | null>(null);
  /** Trocas esperando a resposta do servidor: os botões delas ficam travados. */
  const [mudando, setMudando] = useState<ReadonlySet<string>>(new Set());
  const pedido = useRef(0);

  const carregar = useCallback(async (dia: string | null) => {
    const este = ++pedido.current;
    setCarregando(true);
    try {
      const lidos = await prazosApi.get<DiaDeRedistribuicoes>(`/redistribuicoes${dia ? `?dia=${dia}` : ""}`);
      if (este !== pedido.current) return;
      setDados(lidos);
      setErro(null);
    } catch (e) {
      if (este === pedido.current) setErro(mensagemDeErro(e));
    } finally {
      if (este === pedido.current) setCarregando(false);
    }
  }, []);

  useEffect(() => {
    const inicio = window.setTimeout(() => void carregar(null), 0);
    return () => window.clearTimeout(inicio);
  }, [carregar]);

  const diaNaTela = dados?.dia ?? null;
  const comORobo = dados?.redistribuicoes.some((r) => r.vios === "enviado") ?? false;
  useEffect(() => {
    if (!comORobo) return;
    const relogio = window.setInterval(() => {
      if (document.visibilityState === "visible") void carregar(diaNaTela);
    }, ESPERA_DO_ROBO_MS);
    return () => window.clearInterval(relogio);
  }, [comORobo, carregar, diaNaTela]);

  const porTroca = useCallback((r: Redistribuicao) => {
    setDados((atual) => {
      if (!atual) return atual;
      const outras = atual.redistribuicoes;
      if (r.vios === "desfeita") return { ...atual, redistribuicoes: outras.filter((x) => x.id !== r.id) };
      // Hoje também mostra as trocas de dias anteriores que ainda não estão no VIOS.
      if (outras.some((x) => x.id === r.id)) return { ...atual, redistribuicoes: outras.map((x) => (x.id === r.id ? r : x)) };
      return atual.dia === r.dia ? { ...atual, redistribuicoes: [...outras, r] } : atual;
    });
  }, []);

  const porOrientacao = useCallback((o: Orientacao) => {
    setDados((atual) => {
      if (!atual || atual.dia !== o.dia) return atual;
      const outras = atual.orientacoes;
      if (o.removida) return { ...atual, orientacoes: outras.filter((x) => x.id !== o.id) };
      return { ...atual, orientacoes: outras.some((x) => x.id === o.id) ? outras.map((x) => (x.id === o.id ? o : x)) : [...outras, o] };
    });
  }, []);

  const destacar = (id: string) => {
    setDestacados((atual) => new Set(atual).add(id));
    window.setTimeout(() => setDestacados((atual) => new Set([...atual].filter((x) => x !== id))), 2500);
  };

  const aoVivo = useAoVivo({
    tabelas: TABELAS,
    dia: diaNaTela,
    aoMudar: (tabela, linha) => {
      if (tabela === "gestao_redistribuicoes") {
        const r = paraRedistribuicao(linha);
        porTroca(r);
        if (r.pedidoPor !== dados?.eu) destacar(r.id);
      } else {
        const o = paraOrientacao(linha);
        const anterior = dados?.orientacoes.find((x) => x.id === o.id);
        porOrientacao(o);
        if (o.atualizadoPor !== dados?.eu && anterior?.atualizadoEm !== o.atualizadoEm) destacar(o.id);
      }
    },
    aoVoltar: () => void carregar(diaNaTela),
  });

  const mudarTroca: MudarTroca = (troca, acao) => {
    setMudando((atual) => new Set(atual).add(troca.id));
    prazosApi
      .patch<Redistribuicao>(`/redistribuicoes/${troca.id}`, { acao })
      .then(porTroca)
      .catch((e) => setErro(`CI ${troca.ci}: ${mensagemDeErro(e)}`))
      .finally(() => setMudando((atual) => new Set([...atual].filter((x) => x !== troca.id))));
  };

  const preencher: PreencherOrientacao = (linha, campo, valor) => {
    porOrientacao({ ...linha, ...(campo === "removida" ? { removida: true } : { [campo]: valor }) });
    prazosApi
      .patch<Orientacao>(`/redistribuicoes/orientacoes/${linha.id}`, { campo, valor })
      .then(porOrientacao)
      .catch((e) => {
        porOrientacao(linha);
        setErro(`${linha.tarefa ?? "Tarefa"} (CI ${linha.ci}) não foi salva: ${mensagemDeErro(e)}`);
      });
  };

  async function fazer(qual: "conferir" | "exportar", acao: () => Promise<void>) {
    setOcupado(qual);
    try {
      await acao();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setOcupado(null);
    }
  }

  const trocas = useMemo(() => dados?.redistribuicoes ?? [], [dados]);
  const orientacoes = useMemo(() => dados?.orientacoes ?? [], [dados]);
  const fotos = dados?.fotos;

  const pessoas = useMemo<OpcaoSeletor[]>(() => {
    const contagem = new Map<string, number>();
    const listas = [...trocas.map((r) => [r.responsavel, r.novoResponsavel]), ...orientacoes.map((o) => o.responsaveis)];
    for (const nomes of listas) for (const nome of new Set(nomes)) if (nome) contagem.set(nome, (contagem.get(nome) ?? 0) + 1);
    return [...contagem].sort(([a], [b]) => a.localeCompare(b, "pt-BR")).map(([nome, n]) => ({
      valor: nome,
      rotulo: nome,
      icone: <AvatarPessoa nome={nome} foto={fotos?.[chaveNome(nome)]} className="size-5" />,
      contagem: n,
    }));
  }, [trocas, orientacoes, fotos]);

  const termos = semAcento(busca).split(/\s+/).filter(Boolean);
  const daBusca = (nomes: (string | null)[], campos: (string | null)[]) => {
    if (pessoa && !nomes.includes(pessoa)) return false;
    const texto = semAcento([...nomes, ...campos].filter(Boolean).join(" "));
    return termos.every((termo) => texto.includes(termo));
  };
  const trocasDaBusca = trocas.filter((r) => daBusca([r.responsavel, r.novoResponsavel], [r.ci, r.cnj, r.cnj?.replace(/\D/g, "") ?? null, r.tarefa, r.carteira]));
  const orientacoesDaBusca = orientacoes.filter((o) => daBusca(o.responsaveis, [o.ci, o.cnj, o.cnj?.replace(/\D/g, "") ?? null, o.tarefa, o.carteira, o.observacao, rotuloDoStatus(o)]));

  if (!dados) {
    if (!erro) return <Carregando rotulo="Carregando as redistribuições" />;
    return (
      <Aviso
        tom="erro"
        acao={
          <Button variant="outline" size="sm" onClick={() => void carregar(null)} disabled={carregando}>
            Tentar de novo
          </Button>
        }
      >
        {erro}
      </Aviso>
    );
  }

  const ehHoje = dados.dia === dados.hoje;
  const total = trocasDaBusca.length + orientacoesDaBusca.length;
  const cartoes: { id: Filtro; rotulo: string; icone: LucideIcon; dica: string; tom: "alerta" | "perigo" | "sucesso"; de: number }[] = [
    { id: "trocas", rotulo: "Trocas que faltam no VIOS", icone: ArrowLeftRight, dica: "Redistribuídas aqui e ainda sem OK", tom: "alerta", de: trocasDaBusca.length },
    { id: "24h", rotulo: "24 horas pendentes", icone: Clock, dica: "Sem baixa no VIOS nem status final", tom: "perigo", de: orientacoesDaBusca.filter((o) => o.quadro === "24h").length },
    { id: "revisao", rotulo: "Prontas para revisão", icone: ClipboardCheck, dica: "Enviar com baixa e Revisar aberto", tom: "alerta", de: orientacoesDaBusca.filter((o) => o.quadro === "revisao").length },
    { id: "prontas", rotulo: "Resolvidas", icone: CircleCheck, dica: "Trocas com OK, tarefas feitas e revisadas", tom: "sucesso", de: total },
  ];

  const quadroDeOrientacoes = (quadro: QuadroOrientacao, textos: Omit<TextosDoQuadro, "id">) => {
    const todas = orientacoes.filter((o) => o.quadro === quadro);
    const visiveis = orientacoesDaBusca.filter((o) => o.quadro === quadro && orientacaoPassa(o, filtro));
    return (
      <Quadro id={`quadro-${quadro}`} {...textos} total={todas.length} visiveis={visiveis.length} acao={ehHoje ? <IncluirPorCi quadro={quadro} aoIncluir={porOrientacao} /> : null}>
        <TabelaDeOrientacoes quadro={quadro} rotuladaPor={`quadro-${quadro}`}>
          {visiveis.map((o) => (
            <LinhaOrientacao
              key={o.id}
              linha={o}
              fotos={dados.fotos}
              destacado={destacados.has(o.id)}
              preencher={preencher}
              redistribuir={dados.acompanha && ehHoje && quadro === "revisao" ? () => setRedistribuindo(o.ci) : undefined}
            />
          ))}
        </TabelaDeOrientacoes>
      </Quadro>
    );
  };
  const trocasVisiveis = trocasDaBusca.filter((r) => trocaPassa(r, filtro));

  return (
    <div className="space-y-4">
      <BarraAba
        resumo={<NavegacaoDeDias dia={dados.dia} hoje={dados.hoje} dias={dados.dias} viosLidoEm={dados.viosLidoEm} aoVivo={aoVivo} carregando={carregando} abrir={(dia) => void carregar(dia)} />}
      >
        {dados.acompanha && ehHoje ? (
          <Button
            variant="outline"
            disabled={ocupado !== null}
            title="Confere a lista de hoje com a última leitura do VIOS (2h e 12h)"
            onClick={() =>
              void fazer("conferir", async () => {
                await prazosApi.post("/redistribuicoes/conferir");
                await carregar(dados.dia);
              })
            }
          >
            <RefreshCw className={cn("size-4", ocupado === "conferir" && "animate-spin")} aria-hidden />
            Conferir com o VIOS
          </Button>
        ) : null}
        <Button
          variant="outline"
          disabled={ocupado !== null}
          title="Excel com uma aba por dia, como a planilha"
          onClick={() =>
            void fazer("exportar", async () => {
              const mes = await prazosApi.get<{ mes: string; redistribuicoes: Redistribuicao[]; orientacoes: Orientacao[] }>(`/redistribuicoes/mes?mes=${dados.dia.slice(0, 7)}`);
              const { baixarRedistribuicoesDoMes } = await import("@/lib/gestao-prazos/planilha-redistribuicoes");
              baixarRedistribuicoesDoMes(mes);
            })
          }
        >
          {ocupado === "exportar" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
          Exportar o mês
        </Button>
        {dados.acompanha && ehHoje ? (
          <Button onClick={() => setRedistribuindo("")}>
            <ArrowLeftRight className="size-4" aria-hidden />
            Redistribuir
          </Button>
        ) : null}
      </BarraAba>

      {erro ? (
        <Aviso
          tom="erro"
          acao={
            <Button variant="ghost" size="sm" onClick={() => setErro(null)}>
              Fechar
            </Button>
          }
        >
          {erro}
        </Aviso>
      ) : null}

      <Indicadores>
        {cartoes.map((c) => {
          const n = trocasDaBusca.filter((r) => trocaPassa(r, c.id)).length + orientacoesDaBusca.filter((o) => orientacaoPassa(o, c.id)).length;
          return (
            <Indicador
              key={c.id}
              icone={c.icone}
              rotulo={c.rotulo}
              dica={c.dica}
              tom={n > 0 ? c.tom : undefined}
              valor={
                <>
                  {n}
                  <span className="text-base font-normal text-muted-foreground"> de {c.de}</span>
                </>
              }
              ativo={filtro === c.id}
              onClick={() => setFiltro((atual) => (atual === c.id ? "" : c.id))}
            />
          );
        })}
      </Indicadores>

      <div className="flex flex-wrap items-center gap-2">
        <Busca value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Tarefa, carteira, CNJ, CI…" aria-label="Buscar tarefa" />
        <div className="w-full sm:w-64">
          <SeletorBusca rotulo="Pessoa" valor={pessoa} onChange={setPessoa} opcoes={pessoas} todos={{ rotulo: "Todas as pessoas" }} buscaPlaceholder="Buscar pessoa…" />
        </div>
        {pessoa !== dados.eu && pessoas.some((p) => p.valor === dados.eu) ? (
          <Button variant="ghost" onClick={() => setPessoa(dados.eu)}>
            Só os meus
          </Button>
        ) : null}
        {filtro || busca || pessoa ? (
          <Button
            variant="ghost"
            onClick={() => {
              setFiltro("");
              setBusca("");
              setPessoa("");
            }}
          >
            Limpar filtros
          </Button>
        ) : null}
        <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground">
          <CircleCheck className="size-3 text-emerald-700" aria-hidden /> já tem baixa no VIOS
        </span>
      </div>

      <div className={cn("space-y-4 transition-opacity duration-150", carregando && !comORobo && "opacity-60")} aria-busy={carregando}>
        <Quadro
          id="quadro-trocas"
          titulo="Redistribuições"
          descricao={ehHoje ? "Trocas de responsável ou de data pedidas hoje e as de antes que ainda não estão no VIOS." : "Trocas de responsável ou de data pedidas neste dia."}
          faixa="bg-[#2a6aa6]"
          vazio={dados.acompanha && ehHoje ? "Nenhuma troca hoje. Use o botão Redistribuir." : "Nenhuma troca neste dia."}
          total={trocas.length}
          visiveis={trocasVisiveis.length}
        >
          <TabelaDeTrocas rotuladaPor="quadro-trocas">
            {trocasVisiveis.map((r) => (
              <LinhaTroca key={r.id} troca={r} dia={dados.dia} fotos={dados.fotos} acompanha={dados.acompanha} robo={dados.robo} destacado={destacados.has(r.id)} ocupada={mudando.has(r.id)} mudar={mudarTroca} />
            ))}
          </TabelaDeTrocas>
        </Quadro>
        {quadroDeOrientacoes("24h", {
          titulo: "24 horas, cancelamentos e orientações",
          descricao: "Ciência, Informar Cliente e Subsídios abertos até este dia, e o que a equipe incluir.",
          faixa: "bg-[#9a4d12]",
          vazio: "Nenhuma tarefa de 24 horas pendente.",
        })}
        {quadroDeOrientacoes("revisao", {
          titulo: "Revisões",
          descricao: "O Enviar já tem baixa no VIOS e o Revisar continua aberto.",
          faixa: "bg-[#2f6b3a]",
          vazio: "Nenhum prazo pronto para revisão.",
        })}
      </div>

      {redistribuindo !== null ? (
        <RedistribuirDialog
          pessoas={dados.pessoas}
          fotos={dados.fotos}
          hoje={dados.hoje}
          robo={dados.robo}
          buscaInicial={redistribuindo}
          aoFechar={() => setRedistribuindo(null)}
          aoGravar={(gravadas) => gravadas.forEach(porTroca)}
        />
      ) : null}
    </div>
  );
}

interface TextosDoQuadro {
  id: string;
  titulo: string;
  descricao: string;
  faixa: string;
  vazio: string;
}

function Quadro({ id, titulo, descricao, faixa, vazio, total, visiveis, acao, children }: TextosDoQuadro & { total: number; visiveis: number; acao?: ReactNode; children: ReactNode }) {
  return (
    <Painel className="@container" aria-labelledby={id}>
      <PainelTopo id={id} titulo={titulo} descricao={descricao} className={cn("border-b-0 py-2 [&_h2]:text-base [&_h2]:text-white [&_p]:text-white/85", faixa)}>
        {acao}
        <Selo>{visiveis === total ? `${total} ${total === 1 ? "tarefa" : "tarefas"}` : `${visiveis} de ${total}`}</Selo>
      </PainelTopo>
      {visiveis ? children : <Vazio icone={CalendarCheck} titulo={total ? "Nenhuma tarefa com estes filtros." : vazio} />}
    </Painel>
  );
}

/** Para o que a regra não traz: a tarefa entra na lista de hoje pela CI. */
function IncluirPorCi({ quadro, aoIncluir }: { quadro: QuadroOrientacao; aoIncluir: (o: Orientacao) => void }) {
  const [ci, setCi] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);

  async function incluir() {
    if (!ci) return;
    setGravando(true);
    setErro(null);
    try {
      aoIncluir(await prazosApi.post<Orientacao>("/redistribuicoes/orientacoes", { ci, quadro }));
      setCi(null);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setGravando(false);
    }
  }

  if (ci === null)
    return (
      <Button variant="outline" size="sm" className="bg-white" onClick={() => setCi("")}>
        <Plus className="size-3.5" aria-hidden />
        Incluir pela CI
      </Button>
    );
  return (
    <form
      className="flex flex-wrap items-center justify-end gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        void incluir();
      }}
    >
      {erro ? <span className="max-w-96 text-right text-xs text-white">{erro}</span> : null}
      <Input
        autoFocus
        inputMode="numeric"
        value={ci}
        onChange={(e) => setCi(e.target.value.replace(/\D/g, "").slice(0, 9))}
        onKeyDown={(e) => (e.key === "Escape" ? setCi(null) : null)}
        placeholder={quadro === "revisao" ? "CI do Revisar" : "CI da tarefa"}
        aria-label="CI da tarefa"
        className="h-8 w-32 bg-white"
      />
      <Button type="submit" size="sm" variant="outline" className="bg-white" disabled={!ci || gravando}>
        {gravando ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : null}
        Incluir
      </Button>
      <Button type="button" size="sm" variant="ghost" className="text-white hover:bg-white/15 hover:text-white" onClick={() => setCi(null)}>
        Cancelar
      </Button>
    </form>
  );
}
