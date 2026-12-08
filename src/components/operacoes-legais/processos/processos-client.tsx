"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Check, CircleCheck, CloudUpload, Download, FolderSearch, Gavel, Landmark, ListChecks, LoaderCircle, RefreshCw, SearchX, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ProcessoResumo } from "@/lib/processos/types";
import {
  DIMENSOES,
  FILTROS_VAZIOS,
  distribuicao,
  enderecoDosFiltros,
  filtrando as temFiltro,
  filtrarCarteira,
  filtrosDoEndereco,
  processoDoNumero,
  resumoDosProcessos,
  rotuloDaChave,
  type Dimensao,
  type FatiaDaCarteira,
  type FiltrosDaCarteira,
} from "@/lib/processos/visao-carteira";
import { cn } from "@/lib/utils";
import { IconeArea, LogoGrupo } from "../vistagem/marcas";
import { Seletor, SeletorBusca } from "../vistagem/seletor";
import { Aviso, BarraAba, Busca, CabecalhoLista, Carregando, Indicador, Indicadores, Painel, PainelTopo, Selo, Vazio, linhaLista } from "../vistagem/ui";
import { AcessoProcessos } from "./acesso-processos";
import { BarraPreenchimento } from "./preenchimento-ui";
import { mensagemDeErro, processosApi } from "./processos-api";

const COLUNAS = "lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_9rem] lg:items-center lg:gap-4";
const PASSO = 100;

const ROTULO_DIMENSAO: Record<Dimensao, string> = { area: "Área", fase: "Fase", situacao: "Situação", grupo: "Grupo", responsavel: "Responsável", uf: "UF" };

const reais = (valor: number) =>
  valor >= 1_000_000_000
    ? `R$ ${(valor / 1_000_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} bi`
    : valor >= 1_000_000
    ? `R$ ${(valor / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`
    : valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const numero = (valor: number) => valor.toLocaleString("pt-BR");

function tomDaSituacao(situacao: string | null): "sucesso" | "alerta" | "neutro" {
  if (!situacao) return "neutro";
  if (/^ativo/i.test(situacao)) return "sucesso";
  if (/^suspens/i.test(situacao)) return "alerta";
  return "neutro";
}

export function ProcessosClient() {
  return (
    <AcessoProcessos>
      <Carteira />
    </AcessoProcessos>
  );
}

/**
 * A carteira de processos do escritório: abas por área, os números do recorte, a distribuição por fase, situação e grupo
 * (clicar numa barra filtra) e a lista. Os filtros ficam no endereço: voltar, recarregar e compartilhar mantêm o recorte.
 */
function Carteira() {
  const router = useRouter();
  const pathname = usePathname();
  const parametros = useSearchParams();
  const [processos, setProcessos] = useState<ProcessoResumo[] | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [filtros, setFiltros] = useState<FiltrosDaCarteira>(() => filtrosDoEndereco(new URLSearchParams(parametros.toString())));
  // "Mostrar mais" vale só para o filtro em que foi clicado: mudou o filtro, a lista volta ao começo.
  const [pagina, setPagina] = useState({ filtro: "", linhas: PASSO });
  const [exportando, setExportando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const resposta = await processosApi.get<{ processos: ProcessoResumo[] }>();
      setProcessos(resposta.processos);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // O endereço acompanha os filtros (a busca, com uma pausa para não regravar a cada tecla).
  const endereco = enderecoDosFiltros(filtros);
  const ultimoEndereco = useRef(endereco);
  useEffect(() => {
    if (endereco === ultimoEndereco.current) return;
    const espera = setTimeout(() => {
      ultimoEndereco.current = endereco;
      router.replace(endereco ? `${pathname}?${endereco}` : pathname, { scroll: false });
    }, 300);
    return () => clearTimeout(espera);
  }, [endereco, pathname, router]);

  const todos = useMemo(() => processos ?? [], [processos]);
  const filtrados = useMemo(() => filtrarCarteira(todos, filtros), [todos, filtros]);
  const resumo = useMemo(() => resumoDosProcessos(filtrados), [filtrados]);
  const areasDaCarteira = useMemo(() => distribuicao(todos, FILTROS_VAZIOS, "area"), [todos]);
  const fatias = useMemo(() => Object.fromEntries(DIMENSOES.map((dimensao) => [dimensao, distribuicao(todos, filtros, dimensao)])) as Record<Dimensao, FatiaDaCarteira[]>, [todos, filtros]);

  // Número completo na busca (CNJ com ou sem máscara, ou a CI): Enter abre a ficha direto, sem os outros filtros.
  const pelaBusca = useMemo(() => processoDoNumero(todos, filtros.busca) ?? (filtros.busca.trim() && filtrados.length === 1 ? filtrados[0] : null), [todos, filtros.busca, filtrados]);
  const abrirPelaBusca = () => {
    if (pelaBusca) router.push(`/operacoes-legais/processos/${pelaBusca.id}`);
  };

  const chaveDoFiltro = JSON.stringify(filtros);
  const visiveis = pagina.filtro === chaveDoFiltro ? pagina.linhas : PASSO;
  const comFiltro = temFiltro(filtros);

  const definir = (dimensao: Dimensao, valores: string[]) => setFiltros((atual) => ({ ...atual, [dimensao]: valores }));
  const alternar = (dimensao: Dimensao, chave: string) =>
    setFiltros((atual) => ({ ...atual, [dimensao]: atual[dimensao].includes(chave) ? atual[dimensao].filter((item) => item !== chave) : [...atual[dimensao], chave] }));
  const limpar = () => setFiltros(FILTROS_VAZIOS);

  async function exportar() {
    setExportando(true);
    setErro("");
    try {
      await processosApi.baixarPlanilha(comFiltro ? filtrados.map((processo) => processo.id) : null);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setExportando(false);
    }
  }

  if (carregando && !processos) return <Carregando rotulo="Carregando a carteira de processos" />;

  const areaEscolhida = filtros.area.length === 1 ? filtros.area[0] : "";
  const totalNasAreas = fatias.area.reduce((soma, fatia) => soma + fatia.total, 0);
  // As abas ficam sempre as mesmas e na mesma ordem (a da carteira inteira); a contagem é a do recorte.
  const contagemDaArea = new Map(fatias.area.map((fatia) => [fatia.chave, fatia.total]));
  const abasDeArea = areasDaCarteira.map((fatia) => ({ ...fatia, total: contagemDaArea.get(fatia.chave) ?? 0 }));
  const chips = DIMENSOES.flatMap((dimensao) => filtros[dimensao].map((chave) => ({ dimensao, chave, rotulo: rotuloDaChave(todos, dimensao, chave) })));

  return (
    <div className="space-y-4">
      {erro ? (
        <Aviso
          tom="erro"
          acao={
            <Button size="sm" variant="outline" className="-my-1 shrink-0" onClick={() => void carregar()}>
              <RefreshCw /> Tentar de novo
            </Button>
          }
        >
          {erro}
        </Aviso>
      ) : null}

      {!todos.length ? (
        <Painel>
          <Vazio icone={FolderSearch} titulo="Nenhum processo no cadastro ainda">
            <p>Traga os processos do VIOS pela tela de importação: a carga usa o SIOE e o relatório de processos.</p>
            <Button asChild className="mt-3">
              <Link href="/operacoes-legais/processos/importacao">
                <Upload /> Abrir a importação
              </Link>
            </Button>
          </Vazio>
        </Painel>
      ) : (
        <>
          <AbasDeArea fatias={abasDeArea} total={totalNasAreas} escolhida={areaEscolhida} varias={filtros.area.length > 1} onEscolher={(chave) => definir("area", chave ? [chave] : [])} />

          <Indicadores className="grid-cols-2">
            <Indicador icone={Gavel} rotulo={comFiltro ? "Processos no recorte" : "Processos do escritório"} valor={numero(resumo.total)}>
              {numero(resumo.ativos)} ativo{resumo.ativos === 1 ? "" : "s"} · {numero(resumo.encerrados)} encerrado{resumo.encerrados === 1 ? "" : "s"}
            </Indicador>
            <Indicador icone={Landmark} rotulo="Valor da causa (ativos)" valor={reais(resumo.valorDaCausaAtivos)} dica={resumo.valorDaCausaAtivos.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}>
              soma do valor da causa no VIOS
            </Indicador>
            <Indicador icone={ListChecks} rotulo="Saneamento (média)" valor={`${resumo.saneamentoMedio}%`} tom={resumo.saneamentoMedio >= 80 ? "sucesso" : resumo.saneamentoMedio < 50 ? "alerta" : "neutro"}>
              <span className="inline-flex items-center gap-1">
                <CircleCheck className="size-3 text-emerald-600" aria-hidden /> {numero(resumo.completos)} cadastro{resumo.completos === 1 ? "" : "s"} completo{resumo.completos === 1 ? "" : "s"}
              </span>
            </Indicador>
            <Indicador icone={CloudUpload} rotulo="Alterações a gravar no VIOS" valor={numero(resumo.pendentesVios)} tom={resumo.pendentesVios ? "alerta" : "neutro"}>
              campos editados aqui
            </Indicador>
          </Indicadores>

          <div className="grid gap-4 lg:grid-cols-3">
            <PainelDistribuicao titulo="Por fase" descricao="Clique para filtrar; dá para escolher mais de uma." fatias={fatias.fase} escolhidos={filtros.fase} onAlternar={(chave) => alternar("fase", chave)} />
            <PainelDistribuicao
              titulo="Por situação"
              descricao="Ativos, suspensos e arquivados, como no VIOS."
              fatias={fatias.situacao}
              escolhidos={filtros.situacao}
              onAlternar={(chave) => alternar("situacao", chave)}
            />
            <PainelDistribuicao
              titulo="Por grupo de cliente"
              descricao="Os maiores primeiro; a lista completa fica no filtro abaixo."
              fatias={fatias.grupo}
              escolhidos={filtros.grupo}
              onAlternar={(chave) => alternar("grupo", chave)}
              comLogo
            />
          </div>

          <div className="space-y-2">
            <BarraAba
              resumo={
                <span>
                  <strong className="font-semibold tabular-nums text-foreground">{numero(filtrados.length)}</strong> {filtrados.length === 1 ? "processo" : "processos"}
                  {comFiltro ? ` de ${numero(todos.length)}` : ""}
                </span>
              }
            >
              <Busca
                value={filtros.busca}
                onChange={(evento) => setFiltros((atual) => ({ ...atual, busca: evento.target.value }))}
                onKeyDown={(evento) => {
                  if (evento.key === "Enter") abrirPelaBusca();
                }}
                placeholder="Nº do processo, CI, parte, cliente ou ação"
                aria-label="Buscar processo (Enter abre a ficha quando o número é de um só processo)"
                className="sm:w-80"
              />
              <SeletorBusca
                valor={filtros.grupo.length === 1 ? filtros.grupo[0] : ""}
                onChange={(valor) => definir("grupo", valor ? [valor] : [])}
                opcoes={fatias.grupo.map((fatia) => ({ valor: fatia.chave, rotulo: fatia.rotulo, contagem: fatia.total }))}
                todos={{ rotulo: "Todos os grupos" }}
                rotulo="Grupo do cliente"
                className="sm:w-52"
              />
              <SeletorBusca
                valor={filtros.responsavel.length === 1 ? filtros.responsavel[0] : ""}
                onChange={(valor) => definir("responsavel", valor ? [valor] : [])}
                opcoes={fatias.responsavel.map((fatia) => ({ valor: fatia.chave, rotulo: fatia.rotulo, contagem: fatia.total }))}
                todos={{ rotulo: "Todos os responsáveis" }}
                rotulo="Advogado responsável"
                className="sm:w-56"
              />
              <Seletor
                valor={filtros.uf.length === 1 ? filtros.uf[0] : ""}
                onChange={(valor) => definir("uf", valor ? [valor] : [])}
                opcoes={fatias.uf.map((fatia) => ({ valor: fatia.chave, rotulo: fatia.rotulo, contagem: fatia.total }))}
                todos={{ rotulo: "Todas as UFs" }}
                rotulo="UF"
                className="sm:w-36"
              />
              <Button variant="outline" onClick={() => void exportar()} disabled={exportando || !filtrados.length} title="Capa com o resumo e uma aba por área, com todos os campos">
                {exportando ? <LoaderCircle className="animate-spin" /> : <Download />} Planilha
              </Button>
            </BarraAba>

            {pelaBusca ? (
              <p className="text-xs text-muted-foreground">
                <Link href={`/operacoes-legais/processos/${pelaBusca.id}`} className="font-medium text-[#285f7a] underline underline-offset-4 hover:text-[#10293a]">
                  Abrir a ficha de {pelaBusca.cnj ?? `CI ${pelaBusca.ci}`}
                </Link>{" "}
                <span aria-hidden>· ou tecle Enter</span>
              </p>
            ) : null}

            {chips.length || filtros.busca.trim() ? (
              <div className="flex flex-wrap items-center gap-1.5" aria-label="Filtros aplicados">
                <span className="text-xs text-muted-foreground">Filtrando por</span>
                {chips.map((chip) => (
                  <button
                    key={`${chip.dimensao}:${chip.chave}`}
                    type="button"
                    onClick={() => alternar(chip.dimensao, chip.chave)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#e8f8f8] py-0.5 pr-1.5 pl-2 text-xs font-medium text-[#285f7a] ring-1 ring-[#47cdd0]/30 ring-inset transition-colors hover:bg-[#d7f2f3] focus-visible:ring-2 focus-visible:ring-[#47cdd0] focus-visible:outline-none"
                    title="Tirar este filtro"
                  >
                    <span className="text-[#285f7a]/70">{ROTULO_DIMENSAO[chip.dimensao]}:</span> {chip.rotulo}
                    <X className="size-3" aria-hidden />
                  </button>
                ))}
                {filtros.busca.trim() ? (
                  <button
                    type="button"
                    onClick={() => setFiltros((atual) => ({ ...atual, busca: "" }))}
                    className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pr-1.5 pl-2 text-xs font-medium text-slate-700 ring-1 ring-slate-200 ring-inset hover:bg-slate-200"
                    title="Limpar a busca"
                  >
                    “{filtros.busca.trim()}” <X className="size-3" aria-hidden />
                  </button>
                ) : null}
                <Button variant="link" size="sm" className="h-auto px-1 py-0 text-xs" onClick={limpar}>
                  Limpar tudo
                </Button>
              </div>
            ) : null}
          </div>

          <Painel>
            {!filtrados.length ? (
              <Vazio icone={SearchX} titulo="Nenhum processo com esses filtros">
                <Button variant="link" className="h-auto p-0" onClick={limpar}>
                  Limpar os filtros
                </Button>
              </Vazio>
            ) : (
              <>
                <CabecalhoLista className={`hidden ${COLUNAS}`}>
                  <span>Processo</span>
                  <span>Partes</span>
                  <span>Área, ação e fase</span>
                  <span>Responsável</span>
                  <span>Saneamento</span>
                </CabecalhoLista>
                <ul className="divide-y divide-[#e6eef0]">
                  {filtrados.slice(0, visiveis).map((processo) => (
                    <LinhaDoProcesso key={processo.id} processo={processo} />
                  ))}
                </ul>
                {filtrados.length > visiveis ? (
                  <div className="border-t border-[#e6eef0] p-3 text-center">
                    <Button variant="outline" onClick={() => setPagina({ filtro: chaveDoFiltro, linhas: visiveis + PASSO })}>
                      Mostrar mais {Math.min(PASSO, filtrados.length - visiveis)} de {numero(filtrados.length - visiveis)}
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </Painel>
        </>
      )}
    </div>
  );
}

/** Abas das áreas, com a quantidade de cada uma no recorte dos outros filtros. */
function AbasDeArea({
  fatias,
  total,
  escolhida,
  varias,
  onEscolher,
}: {
  fatias: FatiaDaCarteira[];
  total: number;
  escolhida: string;
  varias: boolean;
  onEscolher: (chave: string) => void;
}) {
  const aba = (ativa: boolean) =>
    cn(
      "inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150",
      "focus-visible:ring-2 focus-visible:ring-[#47cdd0] focus-visible:outline-none",
      ativa ? "bg-[#10293a] text-white shadow-sm" : "text-[#285f7a] hover:bg-[#e8f8f8]"
    );
  // No celular as abas rolam de lado: a escolhida vem para a vista.
  const barra = useRef<HTMLElement>(null);
  useEffect(() => {
    barra.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [escolhida]);
  const contagem = (ativa: boolean) => cn("rounded-full px-1.5 py-px text-xs tabular-nums", ativa ? "bg-white/15 text-white" : "bg-[#eef5f6] text-[#285f7a]");
  return (
    <nav ref={barra} aria-label="Áreas" className="-mx-1 flex gap-1 overflow-x-auto [scrollbar-width:none] rounded-lg border border-[#dce9eb] bg-white p-1 shadow-[0_1px_2px_rgba(16,41,58,0.05)]">
      <button type="button" className={aba(!escolhida && !varias)} aria-pressed={!escolhida && !varias} onClick={() => onEscolher("")}>
        Todas as áreas <span className={contagem(!escolhida && !varias)}>{numero(total)}</span>
      </button>
      {fatias.map((fatia) => {
        const ativa = fatia.chave === escolhida;
        return (
          <button
            key={fatia.chave}
            type="button"
            className={cn(aba(ativa), !fatia.total && !ativa && "opacity-45")}
            aria-pressed={ativa}
            title={fatia.total ? undefined : "Nenhum processo desta área com os outros filtros"}
            onClick={() => onEscolher(ativa ? "" : fatia.chave)}
          >
            <IconeArea area={fatia.rotulo} /> {fatia.rotulo} <span className={contagem(ativa)}>{numero(fatia.total)}</span>
          </button>
        );
      })}
    </nav>
  );
}

const LIMITE_BARRAS = 7;

/** Barras de uma dimensão: cada linha é um filtro (clicar marca e desmarca). */
function PainelDistribuicao({
  titulo,
  descricao,
  fatias,
  escolhidos,
  onAlternar,
  comLogo = false,
}: {
  titulo: string;
  descricao: string;
  fatias: FatiaDaCarteira[];
  escolhidos: string[];
  onAlternar: (chave: string) => void;
  comLogo?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const maior = Math.max(1, ...fatias.map((fatia) => fatia.total));
  // Os escolhidos ficam sempre à vista, mesmo além do limite.
  const visiveis = aberto ? fatias : fatias.filter((fatia, indice) => indice < LIMITE_BARRAS || escolhidos.includes(fatia.chave));
  const algumEscolhido = escolhidos.length > 0;
  return (
    <Painel className="flex flex-col">
      <PainelTopo titulo={titulo} descricao={descricao} />
      {fatias.length ? (
        <ul className="flex-1 space-y-0.5 p-2">
          {visiveis.map((fatia) => {
            const escolhido = escolhidos.includes(fatia.chave);
            return (
              <li key={fatia.chave}>
                <button
                  type="button"
                  onClick={() => onAlternar(fatia.chave)}
                  aria-pressed={escolhido}
                  title={`${fatia.rotulo}: ${numero(fatia.total)} processo${fatia.total === 1 ? "" : "s"}${fatia.ativos !== fatia.total ? `, ${numero(fatia.ativos)} ativo${fatia.ativos === 1 ? "" : "s"}` : ""}`}
                  className={cn(
                    "group relative flex w-full items-center gap-2 overflow-hidden rounded-md px-2 py-1.5 text-left text-sm transition-colors duration-150",
                    "focus-visible:ring-2 focus-visible:ring-[#47cdd0] focus-visible:outline-none",
                    escolhido ? "bg-[#e8f8f8] ring-1 ring-[#47cdd0]/40 ring-inset" : "hover:bg-[#f6fafb]",
                    algumEscolhido && !escolhido && "opacity-60 hover:opacity-100"
                  )}
                >
                  <span
                    aria-hidden
                    className={cn("absolute inset-y-1 left-0 rounded-r-sm transition-[width] duration-300", escolhido ? "bg-[#47cdd0]/35" : "bg-[#3e84a8]/12 group-hover:bg-[#3e84a8]/18")}
                    style={{ width: `${Math.max(2, (fatia.total / maior) * 100)}%` }}
                  />
                  <span className="relative flex min-w-0 flex-1 items-center gap-2">
                    {escolhido ? <Check className="size-3.5 shrink-0 text-[#285f7a]" aria-hidden /> : null}
                    {comLogo ? <LogoGrupo grupo={fatia.rotulo} tamanho="sm" /> : null}
                    <span className={cn("truncate", escolhido ? "font-semibold text-[#10293a]" : "text-foreground")}>{fatia.rotulo}</span>
                  </span>
                  <span className="relative shrink-0 text-xs font-semibold tabular-nums text-[#10293a]">{numero(fatia.total)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="p-4 text-sm text-muted-foreground">Nenhum processo neste recorte.</p>
      )}
      {fatias.length > LIMITE_BARRAS ? (
        <div className="border-t border-[#e6eef0] px-2 py-1.5">
          <Button variant="ghost" size="sm" className="h-7 w-full text-xs" onClick={() => setAberto((atual) => !atual)}>
            {aberto ? "Mostrar menos" : `Mostrar todos (${fatias.length})`}
          </Button>
        </div>
      ) : null}
    </Painel>
  );
}

function LinhaDoProcesso({ processo }: { processo: ProcessoResumo }) {
  return (
    <li>
      <Link href={`/operacoes-legais/processos/${processo.id}`} className={`${linhaLista()} block space-y-2 lg:space-y-0 ${COLUNAS}`}>
        <div className="flex min-w-0 items-center gap-3">
          <LogoGrupo grupo={processo.grupoCliente} tamanho="md" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold tabular-nums text-[#10293a]">{processo.cnj ?? "Sem número CNJ"}</p>
            <p className="truncate text-xs text-muted-foreground">
              CI {processo.ci ?? "—"}
              {processo.uf ? ` · ${processo.uf}` : ""}
              {processo.comarca ? ` · ${processo.comarca}` : ""}
            </p>
          </div>
        </div>
        <div className="min-w-0 text-sm">
          <p className="truncate text-foreground" title={processo.parteAtiva ?? undefined}>
            {processo.parteAtiva ?? <span className="text-muted-foreground">Polo ativo não informado</span>}
          </p>
          <p className="truncate text-muted-foreground" title={processo.partePassiva ?? undefined}>
            <span className="text-xs">×</span> {processo.partePassiva ?? "Polo passivo não informado"}
          </p>
        </div>
        <div className="min-w-0 space-y-1">
          <p className="truncate text-sm text-foreground" title={[processo.area, processo.acao].filter(Boolean).join(" · ") || undefined}>
            {processo.area ? <span className="font-medium text-[#285f7a]">{processo.area}</span> : null}
            {processo.area && processo.acao ? <span className="text-muted-foreground"> · </span> : null}
            {processo.acao ?? (processo.area ? null : "—")}
          </p>
          <div className="flex flex-wrap gap-1">
            {processo.fase ? <Selo tom="marca">{processo.fase}</Selo> : null}
            {processo.situacao ? <Selo tom={tomDaSituacao(processo.situacao)}>{processo.situacao}</Selo> : null}
          </div>
        </div>
        <p className="truncate text-sm text-foreground" title={processo.advogadoResponsavel ?? undefined}>
          {processo.advogadoResponsavel ?? <span className="text-muted-foreground">Sem responsável</span>}
        </p>
        <div className="min-w-0 space-y-1">
          <BarraPreenchimento feitos={processo.feitos} total={processo.total} percentual={processo.percentual} />
          {processo.pendentesVios ? (
            <Selo tom="alerta" icone={CloudUpload}>
              {processo.pendentesVios} a gravar no VIOS
            </Selo>
          ) : null}
        </div>
      </Link>
    </li>
  );
}
