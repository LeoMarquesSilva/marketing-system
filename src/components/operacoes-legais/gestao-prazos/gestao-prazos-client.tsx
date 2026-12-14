"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { CalendarCheck, ChevronLeft, ChevronRight, CircleCheck, CircleDashed, Download, LoaderCircle, RefreshCw, Send, TimerOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { hojeEmBrasilia } from "@/lib/audiencias/agenda";
import { pendente, semPreenchimento, type CampoEditavel, type ListaDoDia, type PrazoDoDia, type Quadro } from "@/lib/gestao-prazos/tipos";
import { cn } from "@/lib/utils";
import { linkTarefaVios } from "@/lib/vistagem/vios-links";
import { Seletor, SeletorBusca, type OpcaoSeletor } from "../vistagem/seletor";
import { Aviso, BarraAba, Busca, CabecalhoLista, Carregando, Indicador, Indicadores, Painel, PainelTopo, Selo, Vazio } from "../vistagem/ui";
import { AcessoGestaoPrazos, diaMes, diaPorExtenso, mensagemDeErro, prazosApi, quando } from "./comum";
import { HistoricoDialog } from "./historico-dialog";
import { COLUNAS_D1, COLUNAS_FATAIS, LinhaPrazo, type Preencher } from "./linha-prazo";
import { usePrazosAoVivo, type EstadoAoVivo } from "./use-prazos-ao-vivo";

interface Cartao {
  id: "emBranco" | "aRevisar" | "aProtocolar" | "protocolados";
  rotulo: string;
  icone: LucideIcon;
  dica: string;
  tom?: "alerta" | "perigo" | "sucesso";
  passa: (p: PrazoDoDia) => boolean;
}

const CARTOES: Cartao[] = [
  { id: "emBranco", rotulo: "Sem preenchimento", icone: CircleDashed, dica: "Ninguém informou o andamento ainda", tom: "alerta", passa: semPreenchimento },
  { id: "aRevisar", rotulo: "Enviados, falta revisar", icone: Send, dica: "Enviado Sim e Revisado sem o Sim", passa: (p) => pendente(p) && p.enviado === true && p.revisado !== true },
  { id: "aProtocolar", rotulo: "Falta protocolar", icone: TimerOff, dica: "Sem protocolo, tirando os reagendados e cancelados", tom: "perigo", passa: pendente },
  { id: "protocolados", rotulo: "Protocolados", icone: CircleCheck, dica: "Protocolado Sim", tom: "sucesso", passa: (p) => p.protocolado === true },
];

const semAcento = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * Gestão de Prazos: a planilha "FATAIS e D-1" da Insolvência. Os prazos vêm do VIOS; o jurídico preenche Enviado, Revisado,
 * Protocolado, Reagendado/Cancelado e Responsável pela Revisão; quem acompanha vê cada mudança na hora.
 */
export function GestaoPrazosClient() {
  return (
    <AcessoGestaoPrazos>
      <Gestao />
    </AcessoGestaoPrazos>
  );
}

function Gestao() {
  const [dados, setDados] = useState<ListaDoDia | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<"conferir" | "exportar" | null>(null);
  const [busca, setBusca] = useState("");
  const [pessoa, setPessoa] = useState("");
  const [filtro, setFiltro] = useState<Cartao["id"] | "">("");
  const [historico, setHistorico] = useState<PrazoDoDia | null>(null);
  const [destacados, setDestacados] = useState<ReadonlySet<string>>(new Set());

  /** Campos que ainda estão sendo gravados: o que chega pelo tempo real não desfaz o que a pessoa acabou de clicar. */
  const gravando = useRef(new Map<string, { campo: CampoEditavel; valor: boolean | string | null; vez: number }>());
  const vez = useRef(0);
  const pedido = useRef(0);

  const carregar = useCallback(async (dia: string | null) => {
    const este = ++pedido.current;
    setCarregando(true);
    try {
      const lidos = await prazosApi.get<ListaDoDia>(dia ? `?dia=${dia}` : "");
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

  // Aba aberta de um dia para o outro: ao voltar para ela, abre a lista do dia novo.
  const diaNaTela = dados?.dia ?? null;
  const hojeDaTela = dados?.hoje ?? null;
  useEffect(() => {
    const conferir = () => {
      if (document.visibilityState === "visible" && hojeDaTela && diaNaTela === hojeDaTela && hojeEmBrasilia() !== hojeDaTela) void carregar(null);
    };
    document.addEventListener("visibilitychange", conferir);
    return () => document.removeEventListener("visibilitychange", conferir);
  }, [carregar, diaNaTela, hojeDaTela]);

  /** Põe a linha na tela, mantendo os campos que esta pessoa está gravando agora. */
  const porNaTela = useCallback((prazo: PrazoDoDia) => {
    let linha = prazo;
    for (const [chave, { campo, valor }] of gravando.current) if (chave.startsWith(`${prazo.id}:`)) linha = { ...linha, [campo]: valor };
    setDados((atual) => {
      if (!atual || atual.dia !== prazo.dia) return atual;
      const existe = atual.prazos.some((p) => p.id === prazo.id);
      return { ...atual, prazos: existe ? atual.prazos.map((p) => (p.id === prazo.id ? linha : p)) : [...atual.prazos, linha] };
    });
  }, []);

  const eu = dados?.eu ?? null;
  const aoVivo = usePrazosAoVivo({
    dia: diaNaTela,
    aoMudar: (prazo) => {
      const anterior = dados?.prazos.find((p) => p.id === prazo.id);
      porNaTela(prazo);
      if (prazo.atualizadoPor === eu || anterior?.atualizadoEm === prazo.atualizadoEm) return;
      setDestacados((atual) => new Set(atual).add(prazo.id));
      window.setTimeout(() => {
        setDestacados((atual) => {
          const novo = new Set(atual);
          novo.delete(prazo.id);
          return novo;
        });
      }, 2500);
    },
    aoVoltar: () => void carregar(diaNaTela),
  });

  const preencher = useCallback<Preencher>(
    (prazo, campo, valor) => {
      const chave = `${prazo.id}:${campo}`;
      const minhaVez = ++vez.current;
      gravando.current.set(chave, { campo, valor, vez: minhaVez });
      porNaTela(prazo);
      // Só a última gravação do campo solta a trava: dois cliques seguidos não voltam ao primeiro valor.
      const soltar = () => {
        if (gravando.current.get(chave)?.vez !== minhaVez) return false;
        gravando.current.delete(chave);
        return true;
      };
      prazosApi
        .patch<PrazoDoDia>(`/${prazo.id}`, { campo, valor })
        .then((gravado) => {
          if (soltar()) porNaTela(gravado);
        })
        .catch((e) => {
          // Só o campo que falhou volta ao que era; o resto da linha pode ter mudado enquanto isso.
          if (soltar()) setDados((atual) => (atual ? { ...atual, prazos: atual.prazos.map((p) => (p.id === prazo.id ? { ...p, [campo]: prazo[campo] } : p)) } : atual));
          setErro(`${prazo.tarefa ?? "Prazo"} (CI ${prazo.ci}) não foi salvo: ${mensagemDeErro(e)}`);
        });
    },
    [porNaTela]
  );

  async function conferirVios() {
    setOcupado("conferir");
    try {
      await prazosApi.post("/conferir");
      await carregar(diaNaTela);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setOcupado(null);
    }
  }

  async function exportar() {
    if (!dados) return;
    setOcupado("exportar");
    try {
      const { mes, prazos } = await prazosApi.get<{ mes: string; prazos: PrazoDoDia[] }>(`/mes?mes=${dados.dia.slice(0, 7)}`);
      if (!prazos.length) throw new Error("Este mês ainda não tem prazos para exportar.");
      const { baixarPlanilhaDoMes } = await import("@/lib/gestao-prazos/planilha");
      baixarPlanilhaDoMes(mes, prazos);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setOcupado(null);
    }
  }

  const prazos = useMemo(() => dados?.prazos ?? [], [dados]);

  const pessoas = useMemo<OpcaoSeletor[]>(() => {
    const contagem = new Map<string, number>();
    for (const p of prazos) {
      const nomes = new Set([...p.responsaveisProtocolo, ...(p.responsavelRevisao ? [p.responsavelRevisao] : [])]);
      for (const nome of nomes) contagem.set(nome, (contagem.get(nome) ?? 0) + 1);
    }
    return [...contagem].sort(([a], [b]) => a.localeCompare(b, "pt-BR")).map(([nome, n]) => ({ valor: nome, rotulo: nome, contagem: n }));
  }, [prazos]);

  // Os cartões contam o que sobra da busca e da pessoa; o cartão escolhido filtra a lista.
  const daBusca = useMemo(() => {
    const termos = semAcento(busca).split(/\s+/).filter(Boolean);
    return prazos.filter((p) => {
      if (pessoa && p.responsavelRevisao !== pessoa && !p.responsaveisProtocolo.includes(pessoa)) return false;
      if (!termos.length) return true;
      const texto = semAcento(
        [p.tarefa, p.carteira, p.cnj, p.cnj?.replace(/\D/g, ""), p.ci, p.observacao, p.responsavelRevisao, ...p.responsaveisProtocolo].filter(Boolean).join(" ")
      );
      return termos.every((termo) => texto.includes(termo));
    });
  }, [prazos, busca, pessoa]);
  const cartao = CARTOES.find((c) => c.id === filtro);
  const visiveis = cartao ? daBusca.filter(cartao.passa) : daBusca;

  if (!dados) {
    if (!erro) return <Carregando rotulo="Carregando os prazos" />;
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

  // `dias` vem do mais novo para o mais antigo.
  const posicao = dados.dias.indexOf(dados.dia);
  const anterior = posicao >= 0 ? dados.dias[posicao + 1] : undefined;
  const seguinte = posicao > 0 ? dados.dias[posicao - 1] : undefined;
  const opcoesDeDia = (posicao >= 0 ? dados.dias : [dados.dia, ...dados.dias]).map((dia) => ({
    valor: dia,
    rotulo: diaPorExtenso(dia),
    descricao: dia === dados.hoje ? "Hoje" : null,
  }));

  return (
    <div className="space-y-4">
      <BarraAba
        resumo={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="icon" aria-label="Dia anterior" disabled={!anterior || carregando} onClick={() => void carregar(anterior ?? null)}>
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
            <Seletor rotulo="Dia" valor={dados.dia} onChange={(dia) => void carregar(dia)} opcoes={opcoesDeDia} className="w-60" />
            <Button variant="outline" size="icon" aria-label="Dia seguinte" disabled={!seguinte || carregando} onClick={() => void carregar(seguinte ?? null)}>
              <ChevronRight className="size-4" aria-hidden />
            </Button>
            <SeloAoVivo estado={aoVivo} />
            {dados.viosLidoEm ? <span className="text-xs text-muted-foreground">VIOS lido em {quando(dados.viosLidoEm)}</span> : null}
          </div>
        }
      >
        {dados.acompanha && dados.dia === dados.hoje ? (
          <Button variant="outline" onClick={() => void conferirVios()} disabled={ocupado !== null} title="Confere a lista de hoje com a última leitura do VIOS (2h e 12h)">
            <RefreshCw className={cn("size-4", ocupado === "conferir" && "animate-spin")} aria-hidden />
            Conferir com o VIOS
          </Button>
        ) : null}
        <Button variant="outline" onClick={() => void exportar()} disabled={ocupado !== null} title="Excel com uma aba por dia, como a planilha">
          {ocupado === "exportar" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
          Exportar o mês
        </Button>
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
      {dados.antigos.length ? (
        <Aviso tom="alerta" titulo={`${dados.antigos.length === 1 ? "1 prazo aberto" : `${dados.antigos.length} prazos abertos`} há mais de 30 dias, fora da lista. Confira no VIOS:`}>
          <ul className="space-y-0.5">
            {dados.antigos.map((a) => (
              <li key={a.ci}>
                <a href={linkTarefaVios(a.ci)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                  CI {a.ci}
                </a>
                , protocolar era {diaMes(a.data)}: {[a.tarefa, a.carteira].filter(Boolean).join(" · ")}
              </li>
            ))}
          </ul>
        </Aviso>
      ) : null}

      <Indicadores>
        {CARTOES.map((c) => {
          const n = daBusca.filter(c.passa).length;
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
                  <span className="text-base font-normal text-muted-foreground"> de {daBusca.length}</span>
                </>
              }
              ativo={filtro === c.id}
              onClick={() => setFiltro((atual) => (atual === c.id ? "" : c.id))}
            />
          );
        })}
      </Indicadores>

      <div className="flex flex-wrap items-center gap-2">
        <Busca value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Tarefa, carteira, CNJ, CI…" aria-label="Buscar prazo" />
        <div className="w-full sm:w-64">
          <SeletorBusca rotulo="Pessoa" valor={pessoa} onChange={setPessoa} opcoes={pessoas} todos={{ rotulo: "Todas as pessoas", contagem: prazos.length }} buscaPlaceholder="Buscar pessoa…" />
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
      </div>

      <div className={cn("space-y-4 transition-opacity duration-150", carregando && "opacity-60")} aria-busy={carregando}>
        {(["fatal", "d1"] as const).map((quadro) => (
          <QuadroDePrazos
            key={quadro}
            quadro={quadro}
            dia={dados.dia}
            total={prazos.filter((p) => p.quadro === quadro).length}
            prazos={visiveis.filter((p) => p.quadro === quadro)}
            pessoas={dados.pessoas}
            acompanha={dados.acompanha}
            destacados={destacados}
            preencher={preencher}
            abrirHistorico={setHistorico}
          />
        ))}
      </div>

      {historico ? <HistoricoDialog prazo={historico} aoFechar={() => setHistorico(null)} /> : null}
    </div>
  );
}

function SeloAoVivo({ estado }: { estado: EstadoAoVivo }) {
  if (estado === "ao-vivo")
    return (
      <Selo tom="sucesso" titulo="As mudanças de todos aparecem aqui na hora">
        <span className="mr-1.5 inline-block size-1.5 rounded-full bg-emerald-500 align-middle" aria-hidden />
        Ao vivo
      </Selo>
    );
  if (estado === "conectando") return <Selo>Conectando…</Selo>;
  return (
    <Selo tom="alerta" titulo="O que você preenche é salvo, mas as mudanças dos outros só aparecem quando a conexão voltar ou ao recarregar a página.">
      Sem tempo real
    </Selo>
  );
}

const TEXTO: Record<Quadro, { titulo: string; descricao: (dia: string) => string; vazio: string; faixa: string }> = {
  fatal: {
    titulo: "Fatais",
    descricao: () => "Passaram da data de protocolar e continuavam abertos no VIOS.",
    vazio: "Nenhum prazo passou da data de protocolar.",
    faixa: "border-l-4 border-l-red-600",
  },
  d1: { titulo: "D-1", descricao: (dia) => `Protocolar em ${diaMes(dia)}.`, vazio: "Nenhum prazo para protocolar neste dia.", faixa: "border-l-4 border-l-[#48466e]" },
};

function QuadroDePrazos({
  quadro,
  dia,
  total,
  prazos,
  pessoas,
  acompanha,
  destacados,
  preencher,
  abrirHistorico,
}: {
  quadro: Quadro;
  dia: string;
  total: number;
  prazos: PrazoDoDia[];
  pessoas: string[];
  acompanha: boolean;
  destacados: ReadonlySet<string>;
  preencher: Preencher;
  abrirHistorico: (prazo: PrazoDoDia) => void;
}) {
  const { titulo, descricao, vazio, faixa } = TEXTO[quadro];
  return (
    <Painel className="@container" aria-labelledby={`quadro-${quadro}`}>
      <PainelTopo id={`quadro-${quadro}`} titulo={titulo} descricao={descricao(dia)} className={faixa}>
        <Selo tom={quadro === "fatal" && total ? "perigo" : "neutro"}>{prazos.length === total ? `${total} ${total === 1 ? "prazo" : "prazos"}` : `${prazos.length} de ${total}`}</Selo>
      </PainelTopo>
      {prazos.length ? (
        <>
          <CabecalhoLista className={cn("hidden gap-x-3 @5xl:grid", quadro === "fatal" ? COLUNAS_FATAIS : COLUNAS_D1)}>
            <span>Prazo</span>
            <span>Resp. pelo protocolo</span>
            <span>Enviado</span>
            <span>Revisado</span>
            <span>Protocolado</span>
            <span>Reagendado / Cancelado</span>
            <span>Resp. pela revisão</span>
            {quadro === "fatal" ? <span>Conta como fatal?</span> : null}
          </CabecalhoLista>
          <ul className="divide-y divide-[#e6eef0]">
            {prazos.map((p) => (
              <LinhaPrazo
                key={p.id}
                prazo={p}
                pessoas={pessoas}
                acompanha={acompanha}
                destacado={destacados.has(p.id)}
                preencher={preencher}
                abrirHistorico={abrirHistorico}
              />
            ))}
          </ul>
        </>
      ) : (
        <Vazio icone={CalendarCheck} titulo={total ? "Nenhum prazo com estes filtros." : vazio} />
      )}
    </Painel>
  );
}
