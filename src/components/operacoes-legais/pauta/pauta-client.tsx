"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  CalendarDays,
  Check,
  CircleCheck,
  CircleSlash,
  Clock,
  Download,
  History,
  Landmark,
  Link2,
  LoaderCircle,
  MapPin,
  RefreshCw,
  Repeat,
  Tags,
  TriangleAlert,
  UserRoundX,
  Users,
  Video,
  VideoOff,
} from "lucide-react";
import { Segmented } from "@/components/facilities/form-parts";
import { Button } from "@/components/ui/button";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { alertasDaAudiencia, hojeEmBrasilia, local, pendenteNoVios, respostasDosConvites, somarDias, type Contexto } from "@/lib/audiencias/agenda";
import { ultimaAtualizacao } from "@/lib/audiencias/check";
import { ROTULO_MODALIDADE, ROTULO_MUDANCA, ROTULO_TIPO, type AlertaAudiencia, type Audiencia, type Papel, type PessoaPauta, type TipoAudiencia } from "@/lib/audiencias/tipos";
import { cn } from "@/lib/utils";
import { descricaoDoTribunal } from "@/lib/vistagem/tribunais";
import { IconeTribunal } from "../vistagem/marcas";
import { IconeOpcao, Seletor } from "../vistagem/seletor";
import { Aviso, BarraAba, Busca, Carregando, Painel, Selo, Vazio } from "../vistagem/ui";
import { AcessoPauta, Avatar, CnjNoTribunal, cidadeParaExibir, Dupla, LinkDoVios, LogoCliente, ResumoDoFiltro, SeloOrigem, SeloTipo, TrocaDialog, cliente, diaPorExtenso, hora, mensagemDeErro, pautaApi, quando, type DadosDaPauta } from "./comum";
import { CartaoDoDia, type ComAlertas } from "./cartao-do-dia";
import { DetalheAudiencia, type NavegacaoNaLista } from "./detalhe-audiencia";
import { ExportarPautaDialog } from "./exportar-pauta";

// A coluna do compromisso vem logo depois do cliente e da parte contrária (pedido da equipe, 01/12/2026).
const COLUNAS = "lg:grid lg:grid-cols-[4.25rem_minmax(0,1.75fr)_7.5rem_minmax(0,1.25fr)_minmax(0,1.2fr)_8.5rem_minmax(0,1.05fr)] lg:items-center lg:gap-4";
const PERIODOS = [
  { value: "7", label: "7 dias" },
  { value: "15", label: "15 dias" },
  { value: "30", label: "30 dias" },
  // 16/12/2026: a equipe precisa da pauta de 2027, e com 30 dias o recesso deixava a tela vazia.
  { value: "90", label: "90 dias" },
  { value: "365", label: "1 ano" },
];

/** Os filtros do painel "No período" ("" = todas do período). */
type CartaoPauta = "" | "mudaram" | "canceladas" | "semLink" | "cedo";
const ROTULO_CARTAO: Record<Exclude<CartaoPauta, "">, string> = {
  mudaram: "Mudaram no tribunal",
  canceladas: "Canceladas no PJe",
  semLink: "Online sem link",
  cedo: "Antes das 10h",
};
const CARTOES = Object.keys(ROTULO_CARTAO) as Exclude<CartaoPauta, "">[];


function noCartao(cartao: Exclude<CartaoPauta, "">, { aud, alertas }: ComAlertas): boolean {
  if (cartao === "canceladas") return aud.situacao === "cancelada";
  if (aud.situacao !== "designada") return false;
  if (cartao === "mudaram") return aud.mudancas.length > 0 && !aud.mudancaConferidaEm;
  if (cartao === "semLink") return alertas.some((x) => x.tipo === "sem_link");
  return alertas.some((x) => x.tipo === "cedo");
}

/** Contagem por valor, para os filtros (pessoa, tribunal, tipo). */
function contar<T>(itens: T[], chaves: (item: T) => (string | null | undefined)[]): Map<string, number> {
  const contagem = new Map<string, number>();
  for (const item of itens) for (const chave of new Set(chaves(item))) if (chave) contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
  return contagem;
}

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Os filtros ficam no link (para mandar a pauta filtrada na reunião): lidos ao abrir e regravados a cada mudança. */
function lerDoLink(): Record<string, string> {
  if (typeof window === "undefined") return {};
  return Object.fromEntries(new URLSearchParams(window.location.search).entries());
}

export function PautaClient() {
  return (
    <AcessoPauta>
      <Pauta />
    </AcessoPauta>
  );
}

function Pauta() {
  const doLink = useRef(lerDoLink()).current;
  const hoje = hojeEmBrasilia();
  const [periodo, setPeriodo] = useState(() => (PERIODOS.some((p) => p.value === doLink.dias) ? doLink.dias! : "7"));
  // Primeiro dia do período: hoje, ou um dia passado para ver pautas antigas (pedido da equipe, 26/11/2026).
  // Data do link só se for um dia que existe ("2026-13-01" derrubaria a tela).
  const [inicio, setInicio] = useState(() => (/^\d{4}-\d{2}-\d{2}$/.test(doLink.de ?? "") && !Number.isNaN(Date.parse(`${doLink.de}T12:00:00Z`)) ? doLink.de! : hoje));
  const [dados, setDados] = useState<DadosDaPauta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState(doLink.q ?? "");
  const [pessoa, setPessoa] = useState(doLink.pessoa ?? "");
  const [tribunal, setTribunal] = useState(doLink.tribunal ?? "");
  const [tipo, setTipo] = useState(() => (doLink.tipo && doLink.tipo in ROTULO_TIPO ? doLink.tipo : ""));
  const [cartao, setCartao] = useState<CartaoPauta>(() => (CARTOES.includes(doLink.filtro as Exclude<CartaoPauta, "">) ? (doLink.filtro as CartaoPauta) : ""));
  const [aberta, setAberta] = useState<Audiencia | null>(null);
  const [troca, setTroca] = useState<{ aud: Audiencia; papel: Papel } | null>(null);
  const [linkCopiado, setLinkCopiado] = useState(false);
  const [exportando, setExportando] = useState(false);
  const dias = Number(periodo);

  // Regrava o link com os filtros (sem criar uma entrada nova no histórico do navegador).
  useEffect(() => {
    const p = new URLSearchParams();
    if (inicio !== hoje) p.set("de", inicio);
    if (periodo !== "7") p.set("dias", periodo);
    if (pessoa) p.set("pessoa", pessoa);
    if (tribunal) p.set("tribunal", tribunal);
    if (tipo) p.set("tipo", tipo);
    if (cartao) p.set("filtro", cartao);
    if (busca.trim()) p.set("q", busca.trim());
    const texto = p.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${texto ? `?${texto}` : ""}`);
  }, [inicio, hoje, periodo, pessoa, tribunal, tipo, cartao, busca]);

  // Cada pedido ganha um número: trocando de período rápido, a resposta que chega atrasada é descartada.
  const pedido = useRef(0);
  const carregar = useCallback(async () => {
    const este = ++pedido.current;
    setCarregando(true);
    setErro(null);
    try {
      const resposta = await pautaApi.get<DadosDaPauta>(`?de=${inicio}&ate=${somarDias(inicio, dias)}`);
      if (este === pedido.current) setDados(resposta);
    } catch (e) {
      if (este === pedido.current) setErro(mensagemDeErro(e));
    } finally {
      if (este === pedido.current) setCarregando(false);
    }
  }, [inicio, dias]);
  const rotuloPeriodo = inicio === hoje ? (dias === 365 ? "Próximos 12 meses" : `Próximos ${dias} dias`) : `${dias === 365 ? "12 meses" : `${dias} dias`} desde ${inicio.slice(8, 10)}/${inicio.slice(5, 7)}/${inicio.slice(0, 4)}`;

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const pessoas = useMemo(() => new Map((dados?.pessoas ?? []).map((p) => [p.id, p])), [dados]);
  const contexto: Contexto = useMemo(
    () => ({ pessoas, todas: dados?.audiencias ?? [], duracoes: dados?.duracoes, respostas: respostasDosConvites(dados?.convites ?? [], dados?.audiencias ?? []) }),
    [pessoas, dados]
  );

  // O período: as designadas e as canceladas no PJe que ainda pedem conferência no VIOS.
  const doPeriodo: ComAlertas[] = useMemo(
    () =>
      (dados?.audiencias ?? [])
        .filter((a) => a.situacao === "designada" || (a.situacao === "cancelada" && pendenteNoVios(a)))
        .map((aud) => ({ aud, alertas: alertasDaAudiencia(aud, contexto) })),
    [dados, contexto]
  );

  // Busca, pessoa, tribunal e tipo. O painel "No período" conta o que sobra; o filtro escolhido estreita mais um passo.
  const semCartao = useMemo(() => {
    const termo = semAcento(busca.trim());
    return doPeriodo.filter(({ aud: a }) => {
      if (pessoa && a.titularId !== pessoa && a.backupId !== pessoa) return false;
      if (tribunal && a.tribunal !== tribunal) return false;
      if (tipo && a.tipo !== tipo) return false;
      if (!termo) return true;
      const texto = semAcento(
        [a.cnj, cliente(a), a.parteContraria, a.orgao, a.viosTarefaCi, a.correspondente, a.titularId && pessoas.get(a.titularId)?.nomeVios, a.backupId && pessoas.get(a.backupId)?.nomeVios].filter(Boolean).join(" ")
      );
      return texto.includes(termo);
    });
  }, [doPeriodo, busca, pessoa, tribunal, tipo, pessoas]);

  const filtradas = useMemo(() => (cartao ? semCartao.filter((x) => noCartao(cartao, x)) : semCartao), [semCartao, cartao]);

  const porDia = useMemo(() => {
    const grupos = new Map<string, ComAlertas[]>();
    for (const x of filtradas) {
      const dia = local(x.aud.inicio).dia;
      grupos.set(dia, [...(grupos.get(dia) ?? []), x]);
    }
    return [...grupos.entries()];
  }, [filtradas]);

  // Os dois cartões do topo: o primeiro dia do período (hoje, em geral) e o próximo dia com audiência.
  const diasDoTopo = useMemo(() => {
    const comDia = new Map<string, ComAlertas[]>();
    for (const x of semCartao) {
      const dia = local(x.aud.inicio).dia;
      comDia.set(dia, [...(comDia.get(dia) ?? []), x]);
    }
    const seguinte = [...comDia.keys()].filter((d) => d > inicio).sort()[0] ?? somarDias(inicio, 1);
    return [
      { dia: inicio, itens: comDia.get(inicio) ?? [] },
      { dia: seguinte, itens: comDia.get(seguinte) ?? [] },
    ];
  }, [semCartao, inicio]);

  // Setas do modal: a ordem em que a lista aparece na tela (dia a dia, já com os filtros).
  const navegacao = useMemo<NavegacaoNaLista | null>(() => {
    if (!aberta) return null;
    const ids = porDia.flatMap(([, itens]) => itens.map(({ aud }) => aud.id));
    const i = ids.indexOf(aberta.id);
    if (i < 0) return null;
    return { posicao: i + 1, total: ids.length, anterior: ids[i - 1] ?? null, proxima: ids[i + 1] ?? null };
  }, [aberta, porDia]);

  const abrirPorId = (id: string) => setAberta(dados?.audiencias.find((a) => a.id === id) ?? null);

  const numeros = useMemo(
    () => ({
      total: semCartao.filter((x) => x.aud.situacao === "designada").length,
      mudaram: semCartao.filter((x) => noCartao("mudaram", x)).length,
      canceladas: semCartao.filter((x) => noCartao("canceladas", x)).length,
      semLink: semCartao.filter((x) => noCartao("semLink", x)).length,
      cedo: semCartao.filter((x) => noCartao("cedo", x)).length,
    }),
    [semCartao]
  );

  // Opções dos filtros, com a contagem do período (como na Vistagem).
  const porPessoa = useMemo(() => contar(doPeriodo, (x) => [x.aud.titularId, x.aud.backupId]), [doPeriodo]);
  const porTribunal = useMemo(() => contar(doPeriodo, (x) => [x.aud.tribunal]), [doPeriodo]);
  const porTipo = useMemo(() => contar(doPeriodo, (x) => [x.aud.tipo]), [doPeriodo]);

  const filtrosAtivos = [
    cartao ? ROTULO_CARTAO[cartao] : null,
    pessoa ? `Pessoa: ${pessoas.get(pessoa)?.nomeCurto ?? "—"}` : null,
    tribunal || null,
    tipo ? ROTULO_TIPO[tipo as TipoAudiencia] : null,
    busca.trim() ? `Busca: “${busca.trim()}”` : null,
  ].filter((f): f is string => Boolean(f));

  function limparFiltros() {
    setCartao("");
    setPessoa("");
    setTribunal("");
    setTipo("");
    setBusca("");
  }

  function atualizar(aud: Audiencia) {
    setDados((d) => (d ? { ...d, audiencias: d.audiencias.map((a) => (a.id === aud.id ? aud : a)) } : d));
    setAberta((a) => (a?.id === aud.id ? aud : a));
  }


  function copiarLink() {
    void navigator.clipboard?.writeText(window.location.href).then(() => {
      setLinkCopiado(true);
      window.setTimeout(() => setLinkCopiado(false), 1800);
    });
  }

  // "Ir para o dia" para logo abaixo do cabeçalho do sistema (que gruda no topo e muda de altura conforme a tela).
  const [alturaDoTopo, setAlturaDoTopo] = useState(56);
  useEffect(() => {
    const topo = document.querySelector("header");
    if (!topo) return;
    const medir = () => setAlturaDoTopo(topo.getBoundingClientRect().height);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(topo);
    return () => observador.disconnect();
  }, []);

  function irParaODia(dia: string) {
    document.getElementById(`dia-${dia}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const atualizadoEm = ultimaAtualizacao(dados?.leituras ?? []);

  return (
    <div className="space-y-4">
      <BarraAba
        resumo={
          <div className="flex flex-wrap items-center gap-2" data-tour="pt-pauta-periodo">
            <div className="flex items-center gap-2" title="Escolha um dia passado para ver pautas antigas">
              <span className="whitespace-nowrap text-xs font-semibold text-muted-foreground">A partir de</span>
              <DatePickerField value={inicio} onChange={(v) => v && setInicio(v)} className="w-[10.5rem]" endYear={Number(hoje.slice(0, 4)) + 1} />
            </div>
            {inicio !== hoje ? (
              <Button variant="ghost" size="sm" onClick={() => setInicio(hoje)}>
                Hoje
              </Button>
            ) : null}
            <Segmented label="Período" value={periodo} options={PERIODOS} onChange={setPeriodo} />
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" title="Hora da leitura mais recente do tribunal (PJe e DJEN) e do VIOS">
              <History className="size-3.5 text-[#3e84a8]" aria-hidden />
              {atualizadoEm ? (
                <span>
                  Atualizado em <b className="font-medium tabular-nums text-foreground">{quando(atualizadoEm)}</b>
                </span>
              ) : dados ? (
                "Nenhuma leitura ainda"
              ) : (
                "Carregando…"
              )}
            </span>
            <Button variant="ghost" size="sm" onClick={() => void carregar()} disabled={carregando} title="Relê a pauta (as leituras do PJe e a conferência com o VIOS)">
              {carregando ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
              Atualizar
            </Button>
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-2" data-tour="pt-pauta-acoes">
        <Button variant="outline" onClick={copiarLink} title="Copia o link desta pauta com os filtros, para mandar a alguém">
          {linkCopiado ? <Check /> : <Link2 />}
          {linkCopiado ? "Link copiado" : "Copiar link"}
        </Button>
        <Button variant="outline" onClick={() => setExportando(true)} disabled={!dados} title="Planilha da pauta para mandar ao cliente: escolha o período, o cliente e os tipos">
          <Download />
          Exportar Excel
        </Button>
        </div>
      </BarraAba>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.05fr)]" data-tour="pt-pauta-dias">
        <CartaoDoDia dia={diasDoTopo[0]!.dia} itens={diasDoTopo[0]!.itens} hoje={hoje} pessoas={pessoas} destaque carregando={!dados} aoClicar={() => irParaODia(diasDoTopo[0]!.dia)} />
        <CartaoDoDia dia={diasDoTopo[1]!.dia} itens={diasDoTopo[1]!.itens} hoje={hoje} pessoas={pessoas} carregando={!dados} aoClicar={() => irParaODia(diasDoTopo[1]!.dia)} />
        <PainelDoPeriodo
          rotulo={rotuloPeriodo}
          total={dados ? numeros.total : null}
          ativo={cartao}
          aoEscolher={(c) => setCartao((atual) => (atual === c ? "" : c))}
          filtros={[
            { valor: "mudaram", icone: Repeat, contagem: numeros.mudaram, tom: "perigo", dica: "As que mudaram no PJe e ainda não foram conferidas" },
            { valor: "canceladas", icone: CircleSlash, contagem: numeros.canceladas, tom: "perigo", dica: "As canceladas no PJe que ainda pedem conferência no VIOS" },
            { valor: "semLink", icone: VideoOff, contagem: numeros.semLink, tom: "alerta", dica: "As online ainda sem link da sala" },
            { valor: "cedo", icone: Clock, contagem: numeros.cedo, tom: "alerta", dica: "As que começam antes das 10h" },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2" data-tour="pt-pauta-filtros">
        <Busca placeholder="Buscar cliente, processo, pessoa ou CI" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => (e.key === "Escape" ? setBusca("") : null)} className="sm:w-72" aria-label="Buscar audiência" />
        <Seletor
          rotulo="Pessoa"
          className="sm:w-56"
          valor={pessoa}
          onChange={setPessoa}
          todos={{ rotulo: "Todas as pessoas", contagem: doPeriodo.length, icone: <IconeOpcao icone={Users} /> }}
          opcoes={(dados?.pessoas ?? [])
            .filter((p) => p.fazAudiencia && p.ativo)
            .map((p) => ({ valor: p.id, rotulo: p.nomeCurto, contagem: porPessoa.get(p.id) ?? 0, icone: <Avatar pessoa={p} className="size-5" /> }))}
        />
        <Seletor
          rotulo="Tribunal"
          className="sm:w-56"
          valor={tribunal}
          onChange={setTribunal}
          todos={{ rotulo: "Todos os tribunais", contagem: doPeriodo.length, icone: <IconeOpcao icone={Landmark} /> }}
          opcoes={[...porTribunal.entries()]
            .sort(([a], [b]) => a.localeCompare(b, "pt-BR", { numeric: true }))
            .map(([sigla, quantidade]) => ({ valor: sigla, rotulo: sigla, descricao: descricaoDoTribunal(sigla), contagem: quantidade, icone: <IconeTribunal sigla={sigla} /> }))}
        />
        <Seletor
          rotulo="Tipo de audiência"
          className="sm:w-48"
          valor={tipo}
          onChange={setTipo}
          todos={{ rotulo: "Todos os tipos", contagem: doPeriodo.length, icone: <IconeOpcao icone={Tags} /> }}
          opcoes={(Object.keys(ROTULO_TIPO) as TipoAudiencia[])
            .filter((t) => porTipo.has(t))
            .map((t) => ({ valor: t, rotulo: ROTULO_TIPO[t], contagem: porTipo.get(t) ?? 0, icone: <IconeOpcao icone={Tags} /> }))}
        />
      </div>

      <ResumoDoFiltro mostrando={filtradas.length} de={doPeriodo.length} unidade="audiências do período" filtros={filtrosAtivos} aoLimpar={limparFiltros} />
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      {carregando && !dados ? <Carregando rotulo="Carregando a pauta" /> : null}
      {dados && !porDia.length ? (
        <Painel>
          {filtrosAtivos.length ? (
            <Vazio icone={CalendarDays} titulo="Nenhuma audiência com estes filtros">
              <Button variant="outline" size="sm" className="mt-1" onClick={limparFiltros}>
                Limpar filtros
              </Button>
            </Vazio>
          ) : (
            <Vazio icone={CalendarDays} titulo="Nenhuma audiência no período">
              A pauta é montada pelas leituras do PJe. Se o robô ainda não rodou, a última leitura aparece em Configurações.
            </Vazio>
          )}
        </Painel>
      ) : null}

      {porDia.length ? (
        <Painel data-tour="pt-pauta-lista">
          <div className={cn("hidden border-b border-[#e6eef0] bg-white px-4 py-2 text-xs font-medium text-muted-foreground", COLUNAS)}>
            <span>Hora</span>
            <span>Cliente e parte contrária</span>
            <span>Compromisso</span>
            <span>Onde</span>
            <span>Quem vai</span>
            <span>Sala</span>
            <span>Situação</span>
          </div>
          {porDia.map(([dia, itens]) => {
            const designadas = itens.filter((x) => x.aud.situacao === "designada").length;
            const canceladas = itens.length - designadas;
            return (
              <section key={dia} id={`dia-${dia}`} aria-label={diaPorExtenso(dia)} style={{ scrollMarginTop: alturaDoTopo + 8 }}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#e6eef0] bg-[#f2f8f9] px-4 py-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#10293a]">
                    <CalendarDays className="size-4 text-[#3e84a8]" aria-hidden />
                    {diaPorExtenso(dia)}
                  </span>
                  {dia === hoje ? <Selo tom="escuro">Hoje</Selo> : dia === somarDias(hoje, 1) ? <Selo tom="marca">Amanhã</Selo> : null}
                  <span className="text-xs text-muted-foreground">
                    {[designadas ? `${designadas} ${designadas === 1 ? "audiência" : "audiências"}` : null, canceladas ? `${canceladas} ${canceladas === 1 ? "cancelada" : "canceladas"} no PJe` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                <ul>
                  {itens.map((x) => (
                    <LinhaDaAudiencia key={x.aud.id} item={x} pessoas={pessoas} contexto={contexto} aoAbrir={() => setAberta(x.aud)} />
                  ))}
                </ul>
              </section>
            );
          })}
        </Painel>
      ) : null}

      <DetalheAudiencia
        aud={aberta}
        dados={dados}
        contexto={contexto}
        aoFechar={() => setAberta(null)}
        aoAtualizar={atualizar}
        aoTrocar={(aud, papel) => setTroca({ aud, papel })}
        navegacao={navegacao}
        aoNavegar={abrirPorId}
      />
      {dados ? <TrocaDialog aud={troca?.aud ?? null} papel={troca?.papel ?? "titular"} dados={dados} aberto={Boolean(troca)} aoFechar={() => setTroca(null)} aoTrocar={atualizar} /> : null}
      {exportando ? (
        <ExportarPautaDialog
          aoFechar={() => setExportando(false)}
          inicial={{ de: inicio, ate: somarDias(inicio, dias), pessoa, tipo }}
          carregados={dados ? { de: inicio, ate: somarDias(inicio, dias), dados } : null}
        />
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ topo */

/** O período inteiro e os filtros do que pede atenção nele (eram os cartões do topo). */
function PainelDoPeriodo({
  rotulo,
  total,
  filtros,
  ativo,
  aoEscolher,
}: {
  rotulo: string;
  total: number | null;
  filtros: { valor: Exclude<CartaoPauta, "">; icone: LucideIcon; contagem: number; tom: "perigo" | "alerta"; dica: string }[];
  ativo: CartaoPauta;
  aoEscolher: (c: Exclude<CartaoPauta, "">) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-lg border border-[#dce9eb] bg-white p-4 shadow-[0_1px_2px_rgba(16,41,58,0.05)]">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-semibold uppercase text-[#285f7a]">{rotulo}</p>
        <p className="text-sm text-muted-foreground">
          <b className="text-base font-semibold tabular-nums text-[#10293a]">{total ?? "—"}</b> {total === 1 ? "audiência" : "audiências"}
        </p>
      </div>
      <div className="mt-2 grid flex-1 grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        {filtros.map((f) => {
          const ligado = ativo === f.valor;
          const temAlgo = f.contagem > 0;
          return (
            <button
              key={f.valor}
              type="button"
              aria-pressed={ligado}
              title={ligado ? "Clique de novo para mostrar todas" : f.dica}
              onClick={() => aoEscolher(f.valor)}
              className={cn(
                "flex min-w-0 items-center gap-2 rounded-md border px-2.5 py-2 text-left text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]/60",
                ligado ? "border-[#347796] bg-[#347796] text-white" : "border-[#e6eef0] bg-[#f9fbfc] hover:bg-[#f1f7f8]"
              )}
            >
              <f.icone className={cn("size-4 shrink-0", ligado ? "text-white" : temAlgo ? (f.tom === "perigo" ? "text-red-700" : "text-amber-700") : "text-[#9fb4bc]")} aria-hidden />
              <span className={cn("min-w-0 flex-1 truncate", !ligado && !temAlgo && "text-muted-foreground")}>{ROTULO_CARTAO[f.valor]}</span>
              <span className={cn("shrink-0 font-semibold tabular-nums", ligado ? "text-white" : temAlgo ? (f.tom === "perigo" ? "text-red-700" : "text-amber-700") : "text-muted-foreground")}>{f.contagem}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ linha */

/** Onde: a vara e, embaixo, como (presencial ou online) e o que mais importa (rito, juízo digital, fórum). */
function Onde({ aud }: { aud: Audiencia }) {
  const m = aud.modalidadeTribunal;
  const Icone = m === "presencial" ? MapPin : Video;
  const cidade = cidadeParaExibir(aud.orgao);
  const extra = [aud.ritoSumarissimo ? "Rito sumaríssimo" : null, aud.juizoDigital ? "Juízo 100% Digital" : null, !aud.ritoSumarissimo && !aud.juizoDigital && cidade ? `Fórum de ${cidade}` : null].filter(Boolean).join(" · ");
  return (
    <span className="block min-w-0">
      <span className="block truncate text-sm" title={aud.orgao ?? undefined}>
        {aud.orgao ?? "—"}
      </span>
      <span className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
        {m ? <Icone className="size-3.5 shrink-0 text-[#3e84a8]" aria-hidden /> : null}
        {m ? (
          <span className="shrink-0">
            {ROTULO_MODALIDADE[m]}
            {m === "hibrida" ? (aud.modalidadeEquipe ? ` · vamos ${aud.modalidadeEquipe === "video" ? "online" : "presencial"}` : " · escolher") : ""}
          </span>
        ) : (
          <span className="font-medium text-amber-800">Modalidade a completar</span>
        )}
        {extra ? <span className="truncate">· {extra}</span> : null}
      </span>
    </span>
  );
}

const pararClique = (e: { stopPropagation: () => void }) => e.stopPropagation();

/** A sala: botão "Entrar" quando há link (abre em outra aba sem abrir a audiência), presencial ou "sem link ainda". */
function Sala({ aud }: { aud: Audiencia }) {
  // Presencial já aparece em "Onde": aqui só um traço discreto (e nada no celular, onde as colunas empilham).
  if (aud.modalidadeTribunal === "presencial")
    return (
      <span className="hidden text-xs text-muted-foreground lg:inline" title="Presencial: sem sala online">
        —
      </span>
    );
  if (!aud.linkSala)
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800">
        <VideoOff className="size-3.5" aria-hidden />
        Sem link ainda
      </span>
    );
  const fonte = aud.linkFonte === "pje" ? "Link do PJe" : aud.linkFonte === "djen" ? "Da intimação" : "Colocado à mão";
  return (
    <span className="block">
      <Button asChild size="xs" variant="outline" className="border-[#bfe3e6] text-[#0f5f9e] hover:bg-[#e8f8f8]">
        <a href={aud.linkSala} target="_blank" rel="noreferrer" onClick={pararClique} onKeyDown={pararClique} title={`Entrar na sala: ${aud.linkSala}`}>
          <Video />
          Entrar
        </a>
      </Button>
      <span className="mt-0.5 block text-xs text-muted-foreground">{fonte}</span>
    </span>
  );
}

/** Situação: só o que foge do normal ganha cor; sem nada, um "Em ordem" discreto. */
function Situacao({ aud, alertas }: { aud: Audiencia; alertas: AlertaAudiencia[] }) {
  const cancelada = aud.situacao === "cancelada";
  const selos = [
    cancelada ? (
      <Selo key="cancelada" tom="perigo" icone={CircleSlash}>
        Cancelada no PJe
      </Selo>
    ) : null,
    aud.mudancas.length && !aud.mudancaConferidaEm && !cancelada ? (
      <Selo key="mudou" tom="perigo" icone={Repeat}>
        {aud.mudancas.map((m) => ROTULO_MUDANCA[m]).join(", ")}
      </Selo>
    ) : null,
    alertas.some((x) => x.tipo === "sem_titular") ? (
      <Selo key="semTitular" tom="perigo" icone={UserRoundX}>
        Sem titular
      </Selo>
    ) : null,
    alertas.some((x) => x.tipo === "choque" || x.tipo === "deslocamento") ? (
      <Selo key="conflito" tom="alerta" icone={TriangleAlert}>
        {alertas.some((x) => x.tipo === "choque") ? "Conflito de horário" : "Sem tempo de deslocamento"}
      </Selo>
    ) : null,
    alertas.some((x) => x.tipo === "recusou") ? (
      <Selo key="recusou" tom="perigo" icone={UserRoundX}>
        Titular recusou o convite
      </Selo>
    ) : null,
  ].filter(Boolean);
  // Os selos de origem (a confirmar, Jus.br, Outlook) e Ex-Cliente / Não compareceremos já dizem algo: sem "Em ordem".
  const temSeloDeOrigem = aud.origem === "vios" || aud.origem === "jusbr" || aud.origem === "outlook" || aud.exCliente || aud.naoComparecer;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1">
      <SeloOrigem aud={aud} />
      {selos}
      {!selos.length && !cancelada && !temSeloDeOrigem && !alertas.some((x) => x.tipo !== "cedo") ? (
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <CircleCheck className="size-3.5 text-[#9fb4bc]" aria-hidden />
          Em ordem
        </span>
      ) : null}
    </span>
  );
}

function LinhaDaAudiencia({ item, pessoas, contexto, aoAbrir }: { item: ComAlertas; pessoas: Map<string, PessoaPauta>; contexto: Contexto; aoAbrir: () => void }) {
  const { aud: a, alertas } = item;
  const cancelada = a.situacao === "cancelada";
  // Prévia que veio da agenda do Outlook (convite do cliente): a linha em amarelo-claro, pedido de 30/11/2026.
  const previa = a.tipo === "previa";
  // UNA, inicial, instrução e conciliação com o fundo rosa-claro (pedidos de 08/12 e 10/12/2026), para as audiências
  // saltarem aos olhos no meio das perícias e sessões.
  const audiencia = a.tipo === "una" || a.tipo === "inicial" || a.tipo === "instrucao" || a.tipo === "conciliacao";
  const cedo = alertas.some((x) => x.tipo === "cedo");
  return (
    <li className="border-b border-[#e6eef0] last:border-b-0">
      {/* Linha clicável (e não <button>) porque leva links dentro: link dentro de botão não é HTML válido. */}
      <div
        role="button"
        tabIndex={0}
        onClick={aoAbrir}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
          e.preventDefault();
          aoAbrir();
        }}
        className={cn(
          "w-full cursor-pointer space-y-2 px-4 py-3 text-left transition-colors duration-150 hover:bg-[#f6fafb] focus-visible:bg-[#f6fafb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#47cdd0] lg:space-y-0",
          COLUNAS,
          cancelada && "bg-[#fafcfc]",
          previa && !cancelada && "bg-[#e7f9a5] hover:bg-[#dcf291] focus-visible:bg-[#dcf291]",
          audiencia && !cancelada && "bg-[#fce1ec] hover:bg-[#f8d0e0] focus-visible:bg-[#f8d0e0]"
        )}
      >
        <span className="flex items-center gap-1.5 lg:block">
          <span className={cn("text-base font-semibold tabular-nums text-[#10293a]", cancelada && "text-muted-foreground line-through")}>{hora(a.inicio)}</span>
          {cedo ? (
            <span className="inline-flex items-center gap-0.5 text-xs font-medium text-amber-800 lg:mt-0.5 lg:flex" title="Começa antes das 10h">
              <Clock className="size-3" aria-hidden />
              cedo
            </span>
          ) : null}
        </span>
        <span className="flex min-w-0 items-start gap-2.5">
          <LogoCliente aud={a} tamanho="md" className={cn("mt-0.5", cancelada && "opacity-60")} />
          <span className="block min-w-0">
            {/* A parte contrária na mesma linha do cliente, sem quebrar (pedido da equipe, 01/12/2026). */}
            <span
              className="flex min-w-0 items-baseline gap-1.5 whitespace-nowrap"
              title={a.parteContraria ? `${cliente(a)} × ${a.parteContraria}` : undefined}
            >
              <span className={cn("max-w-[65%] shrink-0 truncate text-sm font-semibold", cancelada && "text-muted-foreground line-through")}>{cliente(a)}</span>
              {a.parteContraria ? <span className="min-w-0 truncate text-sm text-muted-foreground">× {a.parteContraria}</span> : null}
            </span>
            <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <CnjNoTribunal cnj={a.cnj} tribunal={a.tribunal} />
              <LinkDoVios aud={a} />
            </span>
          </span>
        </span>
        <span className="block">
          <SeloTipo aud={a} className="text-[13px]" />
        </span>
        <Onde aud={a} />
        <Dupla aud={a} pessoas={pessoas} respostas={contexto.respostas?.get(a.id)} />
        <Sala aud={a} />
        <Situacao aud={a} alertas={alertas} />
      </div>
    </li>
  );
}
