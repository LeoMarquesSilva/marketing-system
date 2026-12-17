"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bot,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Download,
  FileSearch,
  FileSpreadsheet,
  FileText,
  FolderInput,
  FolderSearch,
  Landmark,
  LoaderCircle,
  Send,
  Shapes,
  Sparkles,
  Upload,
  FilePlus2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import type { EntradaDetalhe, EntradaResumo, EnvioDaLinha, ItemDaEntrada, PreviaDaEntrada } from "@/lib/processos/entrada-server";
import type { PrazoDoProcesso } from "@/lib/processos/prazos-server";
import { dataDaTarefa } from "@/lib/processos/tarefas";
import { ROTULO_ETIQUETA } from "@/lib/vistagem/agendamento";
import { acaoDaClasse, classeEhRito } from "@/lib/processos/classe";
import { ESCRITORIOS } from "@/lib/vistagem/triagem";
import { cn } from "@/lib/utils";
import { DialogoAcao } from "../vistagem/dialogo-acao";
import { SeletorBusca, type OpcaoSeletor } from "../vistagem/seletor";
import { Aviso, BarraAba, Busca, Campo, CabecalhoLista, Carregando, Indicador, Indicadores, Painel, PainelTopo, Selo, Vazio, campoClasse, type TomSelo } from "../vistagem/ui";
import { AcessoProcessos } from "./acesso-processos";
import { DialogoConferencia, ResponsaveisPorArea } from "./entrada-conferencia";
import { AgenteDasFalhas } from "./falhas-robo-painel";
import { PainelPrazos, dataBr } from "./prazos-painel";
import { abrirAutos, formatarDataHora, mensagemDeErro, processosApi } from "./processos-api";
import { VisualizadorAutos } from "./visualizador-autos";
import type { AutosDoProcesso } from "@/lib/processos/autos-types";

/** A ficha abre num painel por cima da lista; o código dela só carrega quando alguém abre. */
const FichaNoPainel = dynamic(() => import("./ficha-client").then((modulo) => modulo.FichaNoPainel), {
  ssr: false,
  loading: () => <Carregando rotulo="Abrindo a ficha" />,
});

/**
 * Entrada de cliente novo (ou carteira transferida): a lista de processos do cliente vira cadastro, cada processo
 * ganha a área (a regra sugere, a equipe confirma), a capa, os autos e a leitura de entrada (contrário, bloqueio,
 * defesas, renúncia e prazos em curso). Os prazos aceitos vão ao robô de agendamento junto com a abertura da pasta.
 */

const BASE = "/operacoes-legais/processos/entrada";

/** De qual lista do cliente a linha veio: a primeira (a da criação da entrada) ou outra incluída depois. */
function listaDaLinha(item: ItemDaEntrada): string {
  return typeof item.dadosOriginais.lista === "string" ? item.dadosOriginais.lista : "Lista original";
}

/** Inclui outra lista do mesmo cliente nesta entrada (processos novos, outra remessa). */
function IncluirLista({ entradaId, ocupado, onIncluida, onErro }: { entradaId: string; ocupado: boolean; onIncluida: (mensagem: string) => void; onErro: (mensagem: string) => void }) {
  const [enviando, setEnviando] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  async function incluir(arquivo: File) {
    setEnviando(true);
    onErro("");
    try {
      const form = new FormData();
      form.append("arquivo", arquivo);
      const resposta = await fetch(`/api/operacoes-legais/processos/entrada/${entradaId}/incluir`, { method: "POST", body: form });
      const corpo = (await resposta.json().catch(() => ({}))) as { incluida?: { criados: number; vinculados: number; repetidas: number; pendencias: number }; error?: string };
      if (!resposta.ok || !corpo.incluida) throw new Error(corpo.error ?? "Não foi possível incluir a lista.");
      const { criados, vinculados, repetidas } = corpo.incluida;
      onIncluida(`Lista incluída: ${criados} processo(s) novo(s), ${vinculados} já no cadastro${repetidas ? `, ${repetidas} que já estavam na entrada` : ""}. Agora complete as capas e peça os autos das linhas novas.`);
    } catch (falha) {
      onErro(falha instanceof Error ? falha.message : String(falha));
    } finally {
      setEnviando(false);
      if (campo.current) campo.current.value = "";
    }
  }
  return (
    <>
      <input ref={campo} type="file" accept=".xlsx,.xlsm,.xls,.csv" className="hidden" onChange={(evento) => {
        const arquivo = evento.target.files?.[0];
        if (arquivo) void incluir(arquivo);
      }} />
      <Button variant="outline" size="sm" disabled={ocupado || enviando} onClick={() => campo.current?.click()} title="Outra planilha do mesmo cliente: as linhas entram nesta entrada">
        {enviando ? <LoaderCircle className="animate-spin" /> : <FilePlus2 />} Incluir outra lista
      </Button>
    </>
  );
}

const SITUACAO_LINHA: Record<ItemDaEntrada["situacao"], { rotulo: string; tom: TomSelo }> = {
  a_conferir: { rotulo: "A conferir", tom: "neutro" },
  conferido: { rotulo: "Conferido", tom: "sucesso" },
  pendencia: { rotulo: "Pendência", tom: "alerta" },
};
const ENVIO: Record<string, { rotulo: string; tom: TomSelo }> = {
  fila: { rotulo: "Na fila do robô", tom: "alerta" },
  feito: { rotulo: "Pasta aberta", tom: "sucesso" },
  erro: { rotulo: "Erro no envio", tom: "perigo" },
  pendente: { rotulo: "Não foi ao robô", tom: "alerta" },
};
const COR: Record<string, string> = { Vermelho: "bg-red-500", Preto: "bg-[#10293a]", Azul: "bg-blue-500", Verde: "bg-emerald-500", Amarelo: "bg-amber-400", Laranja: "bg-orange-500", Roxo: "bg-purple-500" };

const prazosAbertos = (prazos: PrazoDoProcesso[]) => prazos.filter((prazo) => prazo.situacao === "sugerido" || prazo.situacao === "aceito");
const valido = (item: ItemDaEntrada) => Boolean(item.processoId && item.cnj && item.repetidaDe === null);

export function EntradasClient() {
  return (
    <AcessoProcessos>
      <Entradas />
    </AcessoProcessos>
  );
}

export function EntradaClient({ id, linha = null }: { id: string; /** A linha em que a tela chega (id). */ linha?: string | null }) {
  return (
    <AcessoProcessos>
      <Entrada key={linha ?? ""} id={id} linha={linha} />
    </AcessoProcessos>
  );
}

/* ------------------------------------------------------------------ lista */

function Entradas() {
  const [entradas, setEntradas] = useState<EntradaResumo[] | null>(null);
  const [erro, setErro] = useState("");
  const [nova, setNova] = useState(false);
  const [rodada, setRodada] = useState(0);
  const baixando = Boolean(entradas?.some((entrada) => entrada.autos.naFila > 0));

  useEffect(() => {
    let ativo = true;
    processosApi.get<{ entradas: EntradaResumo[] }>("/entrada").then(
      (resposta) => {
        if (ativo) setEntradas(resposta.entradas);
      },
      (falha: unknown) => {
        if (ativo) setErro(mensagemDeErro(falha));
      }
    );
    return () => {
      ativo = false;
    };
  }, [rodada]);

  // Com autos na fila do robô, a lista se atualiza sozinha a cada minuto.
  useEffect(() => {
    if (!baixando) return;
    const relogio = window.setTimeout(() => setRodada((n) => n + 1), 60_000);
    return () => window.clearTimeout(relogio);
  }, [baixando, entradas]);

  if (!entradas && !erro) return <Carregando rotulo="Carregando as entradas" />;

  return (
    <div className="space-y-4">
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      {nova ? <NovaEntrada onFechar={() => setNova(false)} /> : null}
      <Painel>
        <PainelTopo titulo="Entradas de cliente" descricao="Cada lista de processos recebida de um cliente novo (ou de uma carteira transferida), com o saneamento de entrada.">
          {!nova ? (
            <Button size="sm" onClick={() => setNova(true)}>
              <Upload /> Nova entrada
            </Button>
          ) : null}
        </PainelTopo>
        {!entradas?.length ? (
          <Vazio icone={FolderInput} titulo="Nenhuma entrada ainda">
            Suba a lista de processos do cliente (xlsx ou csv) em Nova entrada.
          </Vazio>
        ) : (
          <ul className="divide-y divide-[#e6eef0]">
            {entradas.map((entrada) => (
              <li key={entrada.id}>
                <Link href={`${BASE}/${entrada.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-[#f4f7f8]">
                  <FileSpreadsheet className="size-5 shrink-0 text-[#347796]" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#10293a]">{entrada.nome}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[entrada.grupoCliente, entrada.arquivoNome, entrada.criadoPorNome ? `por ${entrada.criadoPorNome}` : null, formatarDataHora(entrada.criadoEm)].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <BarraDosAutos autos={entrada.autos} />
                  <div className="flex flex-wrap gap-1">
                    <Selo tom="marca">
                      {entrada.itens} linha{entrada.itens === 1 ? "" : "s"}
                    </Selo>
                    {Object.entries(entrada.porSituacao).map(([situacao, n]) => (
                      <Selo key={situacao} tom={SITUACAO_LINHA[situacao as ItemDaEntrada["situacao"]]?.tom ?? "neutro"}>
                        {SITUACAO_LINHA[situacao as ItemDaEntrada["situacao"]]?.rotulo ?? situacao}: {n}
                      </Selo>
                    ))}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Painel>
    </div>
  );
}

/** Download dos autos da entrada: baixados sobre os processos, com o que está na fila e o que deu erro. */
function BarraDosAutos({ autos }: { autos: EntradaResumo["autos"] }) {
  if (!autos.processos) return null;
  const resto = [autos.naFila ? `${autos.naFila} na fila` : null, autos.comErro ? `${autos.comErro} com erro` : null, autos.semPedido ? `${autos.semPedido} sem pedido` : null].filter(Boolean).join(" · ");
  return (
    <div className="w-full sm:w-56" title={resto || undefined}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-semibold tabular-nums text-[#10293a]">Autos {autos.percentual}%</span>
        <span className="tabular-nums text-muted-foreground">
          {autos.baixados} de {autos.processos}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#e6eef0]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={autos.percentual} aria-label="Autos baixados">
        <div className={cn("h-full rounded-full transition-[width]", autos.percentual === 100 ? "bg-emerald-500" : "bg-[#347796]")} style={{ width: `${autos.percentual}%` }} />
      </div>
      {resto ? <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{resto}</p> : null}
    </div>
  );
}

/** Subir a lista: a prévia mostra o que foi lido antes de criar a entrada. */
function NovaEntrada({ onFechar }: { onFechar: () => void }) {
  const router = useRouter();
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [nome, setNome] = useState("");
  const [grupo, setGrupo] = useState("");
  const [cliente, setCliente] = useState("");
  const [palavras, setPalavras] = useState("");
  const [aba, setAba] = useState("");
  const [previa, setPrevia] = useState<PreviaDaEntrada | null>(null);
  const [ocupado, setOcupado] = useState<"" | "previa" | "criar">("");
  const [erro, setErro] = useState("");

  const campos = () => ({ arquivo, aba, cliente, palavras });

  async function verPrevia(arquivoEscolhido = arquivo, abaEscolhida = aba) {
    if (!arquivoEscolhido) return;
    setOcupado("previa");
    setErro("");
    try {
      const resposta = await processosApi.enviarFormulario<{ previa: PreviaDaEntrada }>("/entrada", { ...campos(), arquivo: arquivoEscolhido, aba: abaEscolhida, previa: "1" });
      setPrevia(resposta.previa);
      setAba(resposta.previa.aba);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setOcupado("");
    }
  }

  async function criar() {
    if (!arquivo) return;
    setOcupado("criar");
    setErro("");
    try {
      const resposta = await processosApi.enviarFormulario<{ criada: { id: string } }>("/entrada", { ...campos(), nome, grupo });
      router.push(`${BASE}/${resposta.criada.id}`);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
      setOcupado("");
    }
  }

  const totais = previa?.totais;

  return (
    <Painel>
      <PainelTopo titulo="Nova entrada de cliente" descricao="A lista do cliente: o sistema acha as colunas (processo, autor, réu, valor, observação), corrige o CNJ pelo dígito verificador, marca os repetidos e guarda a cor de cada linha.">
        <Button size="sm" variant="ghost" onClick={onFechar} disabled={Boolean(ocupado)}>
          Fechar
        </Button>
      </PainelTopo>
      <div className="space-y-4 p-4">
        <div className="grid gap-3 md:grid-cols-2">
          <Campo rotulo="Nome da entrada" dica="Ex.: Cliente — transferência 12/2026">
            <Input value={nome} onChange={(evento) => setNome(evento.target.value)} />
          </Campo>
          <Campo rotulo="Grupo do cliente" dica="Como no VIOS; entra no recorte de todas as áreas.">
            <Input value={grupo} onChange={(evento) => setGrupo(evento.target.value)} />
          </Campo>
          <Campo rotulo="Cliente (nome como no VIOS)" dica="Vai para a abertura da pasta.">
            <Input value={cliente} onChange={(evento) => setCliente(evento.target.value)} />
          </Campo>
          <Campo rotulo="Como o cliente aparece nas partes" dica="Palavras separadas por vírgula; acham o polo do cliente (autor ou réu).">
            <Input value={palavras} onChange={(evento) => setPalavras(evento.target.value)} placeholder="Ex.: nome curto, sigla" />
          </Campo>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={arquivoRef}
            type="file"
            accept=".xlsx,.xlsm,.xls,.csv"
            className="hidden"
            onChange={(evento) => {
              const escolhido = evento.target.files?.[0] ?? null;
              setArquivo(escolhido);
              setPrevia(null);
              setAba("");
              if (escolhido) void verPrevia(escolhido, "");
              evento.target.value = "";
            }}
          />
          <Button variant="outline" onClick={() => arquivoRef.current?.click()} disabled={Boolean(ocupado)}>
            {ocupado === "previa" ? <LoaderCircle className="animate-spin" /> : <Upload />} {arquivo ? "Trocar a lista" : "Escolher a lista do cliente"}
          </Button>
          {arquivo ? <span className="text-sm text-muted-foreground">{arquivo.name}</span> : null}
          {previa && previa.abas.length > 1 ? (
            <select className={cn(campoClasse, "w-auto")} value={aba} onChange={(evento) => void verPrevia(arquivo, evento.target.value)} aria-label="Aba da planilha">
              {previa.abas.map((nomeAba) => (
                <option key={nomeAba} value={nomeAba}>
                  {nomeAba}
                </option>
              ))}
            </select>
          ) : null}
          {arquivo && previa ? (
            <Button variant="outline" size="sm" onClick={() => void verPrevia()} disabled={Boolean(ocupado)}>
              Refazer a prévia
            </Button>
          ) : null}
        </div>
        {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
        {previa && totais ? (
          <div className="space-y-3">
            <Indicadores>
              <Indicador icone={ClipboardList} rotulo="Processos" valor={totais.processos}>
                {totais.linhas} linhas · {totais.repetidas} repetida{totais.repetidas === 1 ? "" : "s"}
              </Indicador>
              <Indicador icone={FolderSearch} rotulo="Já no cadastro" valor={totais.jaCadastrados}>
                {totais.comPasta} com pasta no VIOS
              </Indicador>
              <Indicador icone={Shapes} rotulo="Polo do cliente" valor={`${totais.ativo} / ${totais.passivo}`}>
                ativo / passivo · {totais.semPolo} a conferir
              </Indicador>
              <Indicador icone={FileSearch} rotulo="Números com problema" valor={totais.invalidas} tom={totais.invalidas ? "alerta" : "sucesso"}>
                {totais.corrigidas} corrigido{totais.corrigidas === 1 ? "" : "s"} pelo dígito
              </Indicador>
            </Indicadores>
            <p className="text-xs text-muted-foreground">
              Colunas achadas: {Object.entries(previa.colunas).map(([chave, coluna]) => `${chave} → ${String(coluna)}`).join(" · ") || "nenhuma"}
              {Object.keys(totais.porCor ?? {}).length ? ` · cores: ${Object.entries(totais.porCor).map(([cor, n]) => `${cor} ${n}`).join(", ")}` : ""}
            </p>
            {previa.avisos.map((aviso) => (
              <Aviso key={aviso} tom="alerta">
                {aviso}
              </Aviso>
            ))}
            <div className="max-h-80 overflow-auto rounded-md border border-[#e6eef0]">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#f4f7f8] text-muted-foreground">
                  <tr>
                    <th className="px-2 py-1.5">Linha</th>
                    <th className="px-2 py-1.5">Processo</th>
                    <th className="px-2 py-1.5">Autor</th>
                    <th className="px-2 py-1.5">Réu</th>
                    <th className="px-2 py-1.5">Polo</th>
                    <th className="px-2 py-1.5">Observação</th>
                  </tr>
                </thead>
                <tbody>
                  {previa.amostra.slice(0, 60).map((linha) => (
                    <tr key={linha.linha} className="border-t border-[#e6eef0]">
                      <td className="px-2 py-1 tabular-nums">{linha.linha}</td>
                      <td className="px-2 py-1 tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          <span className={cn("size-2 rounded-full", COR[linha.cor] ?? "bg-slate-300")} title={linha.cor} />
                          {linha.cnj ?? linha.numeroOriginal ?? "—"}
                        </span>
                      </td>
                      <td className="max-w-48 truncate px-2 py-1">{linha.autor}</td>
                      <td className="max-w-48 truncate px-2 py-1">{linha.reu}</td>
                      <td className="px-2 py-1">{linha.polo === "ativo" ? "Ativo" : linha.polo === "passivo" ? "Passivo" : "—"}</td>
                      <td className="px-2 py-1">
                        {linha.repetidaDe !== null ? `Repetido (linha ${linha.repetidaDe})` : linha.problema ? "Número inválido" : linha.cnjCorrigido ? "Corrigido pelo dígito" : linha.jaCadastrado ? `Já no cadastro${linha.jaCadastrado.ci ? ` (CI ${linha.jaCadastrado.ci})` : ""}` : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <Button onClick={() => void criar()} disabled={Boolean(ocupado) || !nome.trim()} title={!nome.trim() ? "Dê um nome à entrada" : undefined}>
                {ocupado === "criar" ? <LoaderCircle className="animate-spin" /> : <Check />} Criar a entrada com {totais.processos} processo{totais.processos === 1 ? "" : "s"}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </Painel>
  );
}

/* ---------------------------------------------------------------- detalhe */

type Etapa = "" | "capas" | "classificar" | "autos" | "ler" | "area" | "enviar" | "excel";

function Entrada({ id, linha }: { id: string; linha: string | null }) {
  const [entrada, setEntrada] = useState<EntradaDetalhe | null>(null);
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState("");
  const [etapa, setEtapa] = useState<Etapa>("");
  const [progresso, setProgresso] = useState("");
  const [selecao, setSelecao] = useState<Set<string>>(new Set());
  const [aberto, setAberto] = useState<string | null>(null);
  const [ficha, setFicha] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [area, setArea] = useState("");
  const [situacao, setSituacao] = useState("");
  const [cor, setCor] = useState("");
  const [filtroPrazo, setFiltroPrazo] = useState("");
  const [filtroPasta, setFiltroPasta] = useState("");
  const [lista, setLista] = useState("");
  const [envio, setEnvio] = useState(false);
  // Linhas sem área confirmada no "Pedir autos": o quadro pede a área antes (ela paga a leitura pela IA).
  const [areaAntesDosAutos, setAreaAntesDosAutos] = useState<ItemDaEntrada[] | null>(null);
  const [areaEscolhida, setAreaEscolhida] = useState("");
  const [conferindo, setConferindo] = useState<string | null>(null);
  const [versaoAreas, setVersaoAreas] = useState(0);

  const chegou = useRef(false);

  const carregar = useCallback(async () => {
    try {
      const resposta = await processosApi.get<{ entrada: EntradaDetalhe }>(`/entrada/${id}`);
      setEntrada(resposta.entrada);
      // Veio da Conferência por uma linha: só ela na lista, aberta e, se o robô recusou, já na conferência.
      const alvo = !chegou.current && linha ? resposta.entrada.itens.find((item) => item.id === linha) : undefined;
      chegou.current = true;
      if (alvo) {
        setBusca(alvo.cnj ?? alvo.numeroOriginal ?? "");
        setAberto(alvo.id);
        if (alvo.envio?.situacao === "erro" && valido(alvo) && alvo.area) setConferindo(alvo.id);
      }
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    }
  }, [id, linha]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // A lista fica no fim da página: quem veio por uma linha desce até ela. Os quadros de cima carregam depois e a
  // empurram, então a tela a acompanha até a pessoa mexer.
  const carregada = Boolean(entrada);
  useEffect(() => {
    const alvo = carregada && linha ? document.getElementById(`linha-${linha}`) : null;
    if (!alvo) return;
    const observador = new ResizeObserver(() => alvo.scrollIntoView({ block: "center" }));
    observador.observe(document.body);
    const soltar = () => observador.disconnect();
    const gestos = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    gestos.forEach((gesto) => window.addEventListener(gesto, soltar, { once: true, passive: true }));
    return () => {
      soltar();
      gestos.forEach((gesto) => window.removeEventListener(gesto, soltar));
    };
  }, [carregada, linha]);

  // Enquanto o robô traz autos ou a leitura automática não terminou, a tela se atualiza sozinha a cada minuto.
  const emAndamento = useMemo(() => (entrada?.itens ?? []).some((item) => valido(item) && (item.autos.pedidoAberto || (item.autos.documentos > 0 && !item.leitura))), [entrada]);
  useEffect(() => {
    if (!emAndamento || etapa) return;
    const relogio = window.setInterval(() => void carregar(), 60_000);
    return () => window.clearInterval(relogio);
  }, [emAndamento, etapa, carregar]);

  const itens = useMemo(() => entrada?.itens ?? [], [entrada]);
  const validos = useMemo(() => itens.filter(valido), [itens]);

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = busca.replace(/\D/g, "");
    return itens.filter((item) => {
      if (area && chaveDaArea(item) !== area) return false;
      if (situacao && item.situacao !== situacao) return false;
      if (cor && item.cor !== cor) return false;
      if (lista && listaDaLinha(item) !== lista) return false;
      if (filtroPasta === "tem" && !item.pastaVios) return false;
      if (filtroPasta === "sem" && item.pastaVios) return false;
      const abertos = prazosAbertos(item.prazos);
      if (filtroPrazo === "sugerido" && !abertos.some((prazo) => prazo.situacao === "sugerido")) return false;
      if (filtroPrazo === "aceito" && !abertos.some((prazo) => prazo.situacao === "aceito")) return false;
      if (filtroPrazo === "sem" && (abertos.length || !item.leitura || item.leitura.erro)) return false;
      if (filtroPrazo === "falta_ler" && !(item.autos.documentos > 0 && !item.leitura)) return false;
      if (filtroPrazo === "sem_autos" && item.autos.documentos > 0) return false;
      if (!termo) return true;
      if (digitos.length >= 4 && (item.cnj ?? item.numeroOriginal ?? "").replace(/\D/g, "").includes(digitos)) return true;
      return [item.dadosOriginais.autor, item.dadosOriginais.reu, item.classe].some((valor) => typeof valor === "string" && valor.toLowerCase().includes(termo));
    });
  }, [itens, busca, area, situacao, cor, filtroPrazo, filtroPasta, lista]);

  async function rodar(acao: Etapa, corpo: Record<string, unknown>, repetir?: (resultado: Record<string, unknown>) => boolean, mensagem?: (resultado: Record<string, unknown>) => string) {
    setEtapa(acao);
    setErro("");
    setFeito("");
    try {
      let resultado: Record<string, unknown> = {};
      for (let rodada = 1; rodada <= 40; rodada += 1) {
        resultado = (await processosApi.post<{ resultado: Record<string, unknown> }>(`/entrada/${id}`, { acao, ...corpo })).resultado;
        if (!repetir?.(resultado)) break;
        setProgresso(`Rodada ${rodada}: faltam ${String(resultado.restantes)}…`);
      }
      setFeito(mensagem?.(resultado) ?? "Feito.");
      await carregar();
      if (acao === "area" || acao === "classificar" || acao === "capas") setVersaoAreas((versao) => versao + 1);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setEtapa("");
      setProgresso("");
    }
  }

  const escolhidos = () => (selecao.size ? [...selecao] : null);

  function pedirAutos() {
    const alvo = validos.filter((item) => !selecao.size || selecao.has(item.id));
    const semArea = alvo.filter((item) => !item.areaConfirmadaEm);
    if (semArea.length) {
      setAreaAntesDosAutos(semArea);
      return;
    }
    void rodar("autos", { itens: escolhidos() }, undefined, mensagemDosAutos);
  }

  function mensagemDosAutos(resultado: Record<string, unknown>): string {
    const fora = Array.isArray(resultado.semAreaConfirmada) ? resultado.semAreaConfirmada.length : 0;
    return `${String(resultado.pedidos ?? 0)} pedido(s) ao robô. Acompanhe em Robô de autos.${fora ? ` ${fora} linha(s) sem área confirmada ficaram de fora.` : ""}`;
  }

  /** Confirma a área das linhas (a sugerida ou a escolhida para todas) e só então pede os autos. */
  async function confirmarAreaEPedirAutos(linhas: ItemDaEntrada[], area: string | null) {
    setEtapa("area");
    setErro("");
    try {
      const { resultado } = await processosApi.post<{ resultado: { confirmadas: number; semBase: number } }>(`/entrada/${id}`, { acao: "area", itens: linhas.map((item) => item.id), area });
      setAreaAntesDosAutos(null);
      setVersaoAreas((versao) => versao + 1);
      await rodar("autos", { itens: escolhidos() }, undefined, (autos) =>
        `${resultado.confirmadas} área(s) confirmada(s). ${mensagemDosAutos(autos)}${resultado.semBase ? ` ${resultado.semBase} sem a classe precisam da área escolhida.` : ""}`
      );
    } catch (falha) {
      setErro(mensagemDeErro(falha));
      setEtapa("");
    }
  }

  async function enviar(tipoAcao: string) {
    setEtapa("enviar");
    setErro("");
    setFeito("");
    try {
      // Muitas linhas não cabem numa chamada: o servidor para no tempo dele e a tela manda o que sobrou.
      const resultado: { item: string; situacao: string; erro: string | null }[] = [];
      let faltam = [...selecao];
      while (faltam.length) {
        const rodada = await processosApi.post<{ resultado: typeof resultado }>(`/entrada/${id}`, { acao: "enviar", itens: faltam, tipoAcao: tipoAcao || null });
        if (!rodada.resultado.length) break;
        resultado.push(...rodada.resultado);
        const feitas = new Set(resultado.map((linha) => linha.item));
        faltam = faltam.filter((item) => !feitas.has(item));
      }
      const erros = resultado.filter((linha) => linha.situacao === "erro");
      const ok = resultado.length - erros.length;
      setFeito(`${ok} linha${ok === 1 ? "" : "s"} mandada${ok === 1 ? "" : "s"} ao robô de agendamento (abertura da pasta + prazos aceitos).`);
      if (erros.length) {
        const porLinha = new Map(itens.map((item) => [item.id, item]));
        setErro(erros.map((linha) => `Linha ${porLinha.get(linha.item)?.linha ?? "?"}: ${linha.erro}`).join(" · "));
      }
      setEnvio(false);
      setSelecao(new Set());
      await carregar();
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setEtapa("");
    }
  }

  async function baixar() {
    setEtapa("excel");
    setErro("");
    try {
      await processosApi.baixarEntrada(id);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setEtapa("");
    }
  }

  if (!entrada && !erro) return <Carregando rotulo="Carregando a entrada" />;
  if (!entrada) return <Aviso tom="erro">{erro}</Aviso>;

  const porArea = new Map<string, number>();
  for (const item of validos) porArea.set(chaveDaArea(item), (porArea.get(chaveDaArea(item)) ?? 0) + 1);
  const confirmadas = validos.filter((item) => item.areaConfirmadaEm).length;
  const comAutos = validos.filter((item) => item.autos.documentos > 0).length;
  const naFila = validos.filter((item) => item.autos.pedidoAberto).length;
  const lidos = validos.filter((item) => item.leitura && !item.leitura.erro).length;
  const falhasDeLeitura = validos.filter((item) => item.leitura?.erro).length;
  const sugeridos = validos.reduce((soma, item) => soma + item.prazos.filter((prazo) => prazo.situacao === "sugerido").length, 0);
  const aceitos = validos.reduce((soma, item) => soma + item.prazos.filter((prazo) => prazo.situacao === "aceito").length, 0);
  const vencidos = validos.filter((item) => prazosAbertos(item.prazos).some((prazo) => prazo.calculo?.faixa === "vencido" || prazo.calculo?.faixa === "ate_5_dias")).length;
  const noRobo = (situacao: string) => validos.filter((item) => item.envio?.situacao === situacao).length;
  const [feitasPeloRobo, naFilaDoRobo, voltaramDoRobo] = [noRobo("feito"), noRobo("fila"), noRobo("erro") + noRobo("pendente")];
  const cores = [...new Set(itens.map((item) => item.cor).filter(Boolean))];
  const listas = [...new Set(itens.map(listaDaLinha))];
  const comPasta = validos.filter((item) => item.pastaVios).length;
  const ocupado = Boolean(etapa);
  const opcoesArea: OpcaoSeletor[] = [...porArea.entries()].sort((a, b) => b[1] - a[1]).map(([valor, contagem]) => ({ valor, rotulo: valor, contagem }));
  const todasSelecionadas = filtrados.length > 0 && filtrados.every((item) => selecao.has(item.id));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link href={BASE}>
            <ArrowLeft /> Entradas
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold text-[#10293a]">{entrada.nome}</h1>
          <p className="truncate text-xs text-muted-foreground">
            {[entrada.cliente ? `Cliente: ${entrada.cliente}` : "Cliente não informado (precisa para abrir a pasta)", entrada.grupoCliente, entrada.arquivoNome, entrada.criadoPorNome ? `por ${entrada.criadoPorNome}` : null].filter(Boolean).join(" · ")}
          </p>
        </div>
        <IncluirLista entradaId={id} ocupado={ocupado} onIncluida={(mensagem) => {
          setFeito(mensagem);
          void carregar();
        }} onErro={setErro} />
        <Button variant="outline" size="sm" onClick={() => void baixar()} disabled={ocupado}>
          {etapa === "excel" ? <LoaderCircle className="animate-spin" /> : <Download />} Exportar saneamento
        </Button>
      </div>

      <Indicadores>
        <Indicador icone={ClipboardList} rotulo="Processos" valor={validos.length}>
          {[...porArea.entries()].map(([nome, n]) => `${nome}: ${n}`).join(" · ")}
        </Indicador>
        <Indicador icone={Shapes} rotulo="Áreas confirmadas" valor={`${confirmadas}/${validos.length}`} tom={confirmadas === validos.length ? "sucesso" : "neutro"}>
          a regra sugere, a equipe confirma
        </Indicador>
        <Indicador icone={CalendarClock} rotulo="Prazos a decidir" valor={sugeridos} tom={sugeridos ? "alerta" : "neutro"}>
          {aceitos} aceito{aceitos === 1 ? "" : "s"} · {vencidos} vencido{vencidos === 1 ? "" : "s"} ou em até 5 dias
        </Indicador>
        <Indicador icone={FolderSearch} rotulo="Autos baixados" valor={`${comAutos}/${validos.length}`} tom={comAutos === validos.length ? "sucesso" : "neutro"}>
          {naFila ? `${naFila} na fila do robô de autos` : "nenhum na fila do robô de autos"}
        </Indicador>
        <Indicador icone={Sparkles} rotulo="Lidos pela IA" valor={`${lidos}/${comAutos}`} tom={comAutos && lidos === comAutos ? "sucesso" : "neutro"}>
          {falhasDeLeitura ? `${falhasDeLeitura} sem leitura (PDF digitalizado ou erro) · ` : ""}lê sozinho quando os autos chegam
        </Indicador>
        <Indicador icone={Bot} rotulo="Robô de agendamento" valor={feitasPeloRobo} tom={voltaramDoRobo ? "alerta" : "neutro"}>
          {feitasPeloRobo === 1 ? "linha feita" : "linhas feitas"} · {naFilaDoRobo} na fila · {voltaramDoRobo} com erro para corrigir
        </Indicador>
      </Indicadores>

      <Painel>
        <PainelTopo titulo="Etapas" descricao="Na ordem: capa (classe e assuntos pelo DataJud, que refinam a área), autos, leitura de entrada pela IA, conferência das áreas e dos prazos, e o envio ao robô de agendamento.">
          {progresso ? <span className="text-xs text-muted-foreground">{progresso}</span> : null}
        </PainelTopo>
        <div className="flex flex-wrap gap-2 p-4">
          <Button
            variant="outline"
            size="sm"
            disabled={ocupado}
            onClick={() =>
              void rodar(
                "capas",
                {},
                (resultado) => Number(resultado.restantes) > 0 && !resultado.indisponivel,
                (resultado) =>
                  resultado.indisponivel
                    ? `O DataJud não está respondendo agora (${String(resultado.indisponivel)}). ${String(resultado.restantes)} capa(s) ficaram para depois: rode as capas de novo mais tarde.`
                    : `Capas completas. ${String(resultado.semDataJud ?? 0)} sem o processo no DataJud.`
              )
            }
          >
            {etapa === "capas" ? <LoaderCircle className="animate-spin" /> : <Landmark />} 1. Completar capas
          </Button>
          <Button variant="outline" size="sm" disabled={ocupado} onClick={() => void rodar("classificar", {}, undefined, (resultado) => `Áreas reclassificadas: ${String(resultado.alteradas)} mudaram (as confirmadas ficam).`)}>
            {etapa === "classificar" ? <LoaderCircle className="animate-spin" /> : <Shapes />} Reaplicar a regra de área
          </Button>
          <Button variant="outline" size="sm" disabled={ocupado} onClick={() => pedirAutos()}>
            {etapa === "autos" ? <LoaderCircle className="animate-spin" /> : <FolderSearch />} 2. Pedir autos{selecao.size ? ` (${selecao.size})` : ""}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={ocupado}
            onClick={() =>
              void rodar(
                "ler",
                { itens: escolhidos() },
                (resultado) => Number(resultado.restantes) > 0,
                (resultado) =>
                  `Leitura feita: ${String(resultado.lidas)} processo(s), ${String(resultado.prazos)} prazo(s) sugerido(s), ${String(resultado.sugestoes)} sugestão(ões) de campos.${Array.isArray(resultado.falhas) && resultado.falhas.length ? ` Falhas: ${resultado.falhas.join("; ")}` : ""}`
              )
            }
          >
            {etapa === "ler" ? <LoaderCircle className="animate-spin" /> : <Sparkles />} 3. Ler os autos (IA){selecao.size ? ` (${selecao.size})` : ""}
          </Button>
          <div className="flex items-center gap-1">
            <select className={cn(campoClasse, "h-8 w-auto text-xs")} value={areaEscolhida} onChange={(evento) => setAreaEscolhida(evento.target.value)} aria-label="Área para confirmar">
              <option value="">A sugerida de cada linha (menos as sem classe)</option>
              {entrada.areas.map((nome) => (
                <option key={nome} value={nome}>
                  {nome}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              size="sm"
              disabled={ocupado || !selecao.size}
              onClick={() => void rodar("area", { itens: [...selecao], area: areaEscolhida || null }, undefined, (resultado) => `${String(resultado.confirmadas)} área(s) confirmada(s).${Number(resultado.semBase) ? ` ${String(resultado.semBase)} sem a classe ficaram de fora: escolha a área delas.` : ""}`).then(() => setSelecao(new Set()))}
            >
              {etapa === "area" ? <LoaderCircle className="animate-spin" /> : <Check />} 4. Confirmar área ({selecao.size})
            </Button>
          </div>
          <Button size="sm" disabled={ocupado || !selecao.size} onClick={() => setEnvio(true)}>
            <Send /> 5. Mandar ao robô ({selecao.size})
          </Button>
        </div>
      </Painel>

      <ResponsaveisPorArea entradaId={id} versao={versaoAreas} onFeito={(mensagem) => {
        setFeito(mensagem);
        void carregar();
      }} />

      {feito ? <Aviso tom="sucesso">{feito}</Aviso> : null}
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}

      <AgenteDasFalhas entradaId={id} dias={60} recolhido onPedidos={() => void carregar()} />

      <BarraAba
        resumo={
          <span>
            <strong className="font-semibold text-foreground tabular-nums">{filtrados.length}</strong> linha{filtrados.length === 1 ? "" : "s"}
            {selecao.size ? ` · ${selecao.size} escolhida${selecao.size === 1 ? "" : "s"}` : ""}
          </span>
        }
      >
        <Busca value={busca} onChange={(evento) => setBusca(evento.target.value)} placeholder="CNJ, parte ou classe" aria-label="Buscar na entrada" />
        <SeletorBusca valor={area} onChange={setArea} opcoes={opcoesArea} todos={{ rotulo: "Todas as áreas" }} rotulo="Área" className="sm:w-56" />
        <select className={cn(campoClasse, "sm:w-40")} value={situacao} onChange={(evento) => setSituacao(evento.target.value)} aria-label="Situação">
          <option value="">Qualquer situação</option>
          {Object.entries(SITUACAO_LINHA).map(([valor, { rotulo }]) => (
            <option key={valor} value={valor}>
              {rotulo}
            </option>
          ))}
        </select>
        <select className={cn(campoClasse, "sm:w-44")} value={filtroPrazo} onChange={(evento) => setFiltroPrazo(evento.target.value)} aria-label="Prazo">
          <option value="">Com ou sem prazo</option>
          <option value="sugerido">Prazo a decidir</option>
          <option value="aceito">Prazo aceito</option>
          <option value="sem">Lido, sem prazo em curso</option>
          <option value="falta_ler">Autos baixados, falta ler</option>
          <option value="sem_autos">Ainda sem autos</option>
        </select>
        <select className={cn(campoClasse, "sm:w-44")} value={filtroPasta} onChange={(evento) => setFiltroPasta(evento.target.value)} aria-label="Pasta no VIOS">
          <option value="">Com ou sem pasta no VIOS</option>
          <option value="tem">Já tem pasta no VIOS ({comPasta})</option>
          <option value="sem">Sem pasta: abrir ({validos.length - comPasta})</option>
        </select>
        {listas.length > 1 ? (
          <select className={cn(campoClasse, "sm:w-52")} value={lista} onChange={(evento) => setLista(evento.target.value)} aria-label="Lista de origem">
            <option value="">Todas as listas</option>
            {listas.map((nome) => (
              <option key={nome} value={nome}>
                {nome}
              </option>
            ))}
          </select>
        ) : null}
        {cores.length > 1 ? (
          <select className={cn(campoClasse, "sm:w-36")} value={cor} onChange={(evento) => setCor(evento.target.value)} aria-label="Cor na lista do cliente">
            <option value="">Qualquer cor</option>
            {cores.map((nome) => (
              <option key={nome} value={nome}>
                {nome} na lista
              </option>
            ))}
          </select>
        ) : null}
      </BarraAba>

      <Painel>
        <CabecalhoLista className="hidden lg:grid lg:grid-cols-[1.5rem_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.9fr)_9rem] lg:items-center lg:gap-3">
          <input
            type="checkbox"
            className="size-4 accent-[#347796]"
            checked={todasSelecionadas}
            onChange={() => setSelecao(todasSelecionadas ? new Set() : new Set(filtrados.filter(valido).map((item) => item.id)))}
            aria-label="Escolher todas as linhas filtradas"
          />
          <span>Processo</span>
          <span>Área</span>
          <span>Prazos</span>
          <span>Situação</span>
        </CabecalhoLista>
        {!filtrados.length ? (
          <Vazio icone={FolderSearch} titulo="Nenhuma linha com esses filtros" />
        ) : (
          <ul className="divide-y divide-[#e6eef0]">
            {filtrados.map((item) => (
              <LinhaDaEntrada
                key={item.id}
                item={item}
                areas={entrada.areas}
                escolhida={selecao.has(item.id)}
                aberta={aberto === item.id}
                onEscolher={() =>
                  setSelecao((atual) => {
                    const proxima = new Set(atual);
                    if (proxima.has(item.id)) proxima.delete(item.id);
                    else proxima.add(item.id);
                    return proxima;
                  })
                }
                onAbrir={() => setAberto((atual) => (atual === item.id ? null : item.id))}
                onAlterar={async (corpo) => {
                  setErro("");
                  try {
                    await processosApi.post(`/entrada/${id}`, corpo);
                    await carregar();
                  } catch (falha) {
                    setErro(mensagemDeErro(falha));
                  }
                }}
                onFeito={setFeito}
                onPrazos={(prazos) => setEntrada((atual) => (atual ? { ...atual, itens: atual.itens.map((linha) => (linha.id === item.id ? { ...linha, prazos } : linha)) } : atual))}
                onFicha={setFicha}
                onConferir={() => setConferindo(item.id)}
              />
            ))}
          </ul>
        )}
      </Painel>

      <VisualizadorAutos />
      <Sheet
        open={Boolean(ficha)}
        onOpenChange={(aberta) => {
          if (aberta) return;
          setFicha(null);
          // O que se aprovou ou mudou na ficha volta para a linha (sugestões a conferir, ação, prazos).
          void carregar();
        }}
      >
        <SheetContent semFechar className="max-w-[min(1280px,100vw)] overflow-y-auto bg-[#f4f7f8] p-3 sm:p-4" aria-describedby={undefined}>
          <SheetTitle className="sr-only">Ficha do processo</SheetTitle>
          <SheetDescription className="sr-only">A ficha do processo por cima da entrada; feche para voltar à lista.</SheetDescription>
          {ficha ? <FichaNoPainel id={ficha} de="entrada" onFechar={() => setFicha(null)} /> : null}
        </SheetContent>
      </Sheet>

      <DialogoConferencia
        entradaId={id}
        itemId={conferindo}
        onFechar={() => setConferindo(null)}
        onEnviado={(mensagem) => {
          setFeito(mensagem);
          setVersaoAreas((versao) => versao + 1);
          void carregar();
        }}
      />
      <DialogoAreaAntesDosAutos
        linhas={areaAntesDosAutos}
        ocupado={etapa === "area" || etapa === "autos"}
        onFechar={() => setAreaAntesDosAutos(null)}
        onConfirmar={(linhas, area) => void confirmarAreaEPedirAutos(linhas, area)}
      />
      <DialogoEnvio aberto={envio} ocupado={etapa === "enviar"} itens={itens.filter((item) => selecao.has(item.id))} onFechar={() => setEnvio(false)} onEnviar={(tipoAcao) => void enviar(tipoAcao)} />
    </div>
  );
}

function LinhaDaEntrada({
  item,
  areas,
  escolhida,
  aberta,
  onEscolher,
  onAbrir,
  onAlterar,
  onFeito,
  onPrazos,
  onFicha,
  onConferir,
}: {
  item: ItemDaEntrada;
  areas: string[];
  escolhida: boolean;
  aberta: boolean;
  onEscolher: () => void;
  onAbrir: () => void;
  onAlterar: (corpo: Record<string, unknown>) => Promise<void>;
  onFeito: (mensagem: string) => void;
  onPrazos: (prazos: PrazoDoProcesso[]) => void;
  onFicha: (processoId: string) => void;
  onConferir: () => void;
}) {
  const [pendencia, setPendencia] = useState(item.pendencia ?? "");
  const abertos = prazosAbertos(item.prazos);
  const sugeridos = abertos.filter((prazo) => prazo.situacao === "sugerido").length;
  const proximo = abertos.filter((prazo) => dataDaTarefa(prazo)).sort((a, b) => String(dataDaTarefa(a)).localeCompare(String(dataDaTarefa(b))))[0];
  const envio = item.envio as (EnvioDaLinha & Record<string, unknown>) | null;
  const selo = envio ? ENVIO[envio.situacao] : null;
  const partes = [item.dadosOriginais.autor, item.dadosOriginais.reu].filter((valor): valor is string => typeof valor === "string" && Boolean(valor)).join(" × ");
  const pode = valido(item);
  // Clique simples abre a ficha no painel; com Cmd/Ctrl (ou o botão do meio), a página inteira numa aba nova.
  const abrirFicha = (evento: React.MouseEvent, processoId: string) => {
    if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.button !== 0) return;
    evento.preventDefault();
    onFicha(processoId);
  };

  return (
    <li id={`linha-${item.id}`} className={cn(escolhida && "bg-[#f2fbfb]")}>
      <div className="grid gap-2 px-4 py-3 lg:grid-cols-[1.5rem_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.9fr)_9rem] lg:items-center lg:gap-3">
        <input type="checkbox" className="size-4 accent-[#347796]" checked={escolhida} disabled={!pode} onChange={onEscolher} aria-label={`Escolher a linha ${item.linha}`} />
        <div className="flex min-w-0 items-start gap-2">
          <button type="button" className="mt-0.5 shrink-0 rounded text-muted-foreground hover:text-[#10293a]" onClick={onAbrir} aria-expanded={aberta} aria-label={aberta ? "Recolher a linha" : "Abrir a linha"}>
            {aberta ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          </button>
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-sm font-semibold tabular-nums text-[#10293a]">
              <span className={cn("size-2 shrink-0 rounded-full", COR[item.cor] ?? "bg-slate-300")} title={`${item.cor} na lista do cliente`} />
              {item.processoId ? (
                <Link href={fichaDaLinha(item.processoId)} onClick={(evento) => abrirFicha(evento, item.processoId as string)} className="hover:underline" title="Abrir a ficha do processo (o que a IA leu, sugestões e prazos)">
                  {item.cnj ?? item.numeroOriginal ?? "Sem número"}
                </Link>
              ) : (
                (item.cnj ?? item.numeroOriginal ?? "Sem número")
              )}
            </span>
            <button type="button" className="block w-full truncate text-left text-xs text-muted-foreground" onClick={onAbrir}>
              {typeof item.dadosOriginais.lista === "string" ? `${item.dadosOriginais.lista}, linha ${String(item.dadosOriginais.linha_na_lista ?? item.linha)}` : `Linha ${item.linha}`}
              {item.pastaVios ? ` · pasta no VIOS: CI ${item.pastaVios.ci}${item.pastaVios.ativa ? "" : ` (${item.pastaVios.situacao ?? "encerrada"})`}` : item.processo?.ci ? ` · CI ${item.processo.ci}` : ""}
              {item.polo ? ` · cliente no polo ${item.polo}` : ""} · {partes || "partes não informadas"}
              {item.vinculo
                ? ` · ${item.vinculo.confirmado ? "vinculado" : "vínculo sugerido"} a ${item.vinculo.linhaDoPrincipal ? `linha ${item.vinculo.linhaDoPrincipal}` : item.vinculo.principal}`
                : ""}
            </button>
          </span>
        </div>
        <div className="min-w-0">
          <SeloDaArea item={item} />
          <p className="truncate text-xs text-muted-foreground" title={explicacaoDaArea(item).porque}>
            {explicacaoDaArea(item).curta}
          </p>
        </div>
        <div className="min-w-0 text-xs">
          {abertos.length ? (
            <>
              <p className="font-medium text-[#10293a]">
                {abertos.length} em curso{sugeridos ? ` · ${sugeridos} a decidir` : ""}
              </p>
              {proximo ? (
                <p className="text-muted-foreground">
                  {proximo.etiqueta === "PRAZO" ? "Fatal" : ROTULO_ETIQUETA[proximo.etiqueta]} {dataBr(dataDaTarefa(proximo))}
                </p>
              ) : null}
            </>
          ) : (
            <SituacaoDaLeitura item={item} />
          )}
          {item.processoId && item.sugestoesAConferir ? (
            <Link href={fichaDaLinha(item.processoId)} onClick={(evento) => abrirFicha(evento, item.processoId as string)} className="mt-0.5 block font-medium text-[#347796] hover:underline">
              {item.sugestoesAConferir} sugest{item.sugestoesAConferir === 1 ? "ão" : "ões"} a conferir na ficha →
            </Link>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1">
          <Selo tom={SITUACAO_LINHA[item.situacao].tom}>{SITUACAO_LINHA[item.situacao].rotulo}</Selo>
          {selo ? (
            <Selo tom={selo.tom} titulo={envio?.erro ? String(envio.erro) : undefined}>
              {selo.rotulo}
            </Selo>
          ) : null}
        </div>
      </div>

      {aberta ? (
        <div className="space-y-4 border-t border-[#e6eef0] bg-[#fafcfc] px-4 py-4">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <section className="space-y-4 rounded-lg border border-[#e6eef0] bg-white p-4" aria-label="Conferência da linha">
              <div>
                <h3 className="text-sm font-semibold text-[#10293a]">Conferência</h3>
                <p className="text-xs text-muted-foreground">O que a equipe decide antes de abrir a pasta.</p>
              </div>
              <Passo numero={1} titulo="Área" feito={Boolean(item.areaConfirmadaEm)}>
                <BlocoDaArea item={item} areas={areas} pode={pode} onAlterar={onAlterar} />
              </Passo>
              <Passo numero={2} titulo="Polo do cliente" feito={Boolean(item.polo)}>
                <Opcoes
                  rotulo="Polo do cliente"
                  valor={item.polo ?? ""}
                  opcoes={[
                    { valor: "ativo", rotulo: "Ativo", dica: "autor / credor" },
                    { valor: "passivo", rotulo: "Passivo", dica: "réu / devedor" },
                  ]}
                  onEscolher={(polo) => void onAlterar({ acao: "item", item: item.id, polo: polo === item.polo ? null : polo })}
                />
                <p className="text-xs text-muted-foreground">
                  Na lista do cliente: {typeof item.dadosOriginais.autor === "string" && item.dadosOriginais.autor ? <>autor <span className="text-[#10293a]">{item.dadosOriginais.autor}</span></> : "autor não informado"} ·{" "}
                  {typeof item.dadosOriginais.reu === "string" && item.dadosOriginais.reu ? <>réu <span className="text-[#10293a]">{item.dadosOriginais.reu}</span></> : "réu não informado"}
                </p>
              </Passo>
              <Passo numero={3} titulo="Situação" feito={item.situacao === "conferido"}>
                <Opcoes
                  rotulo="Situação da linha"
                  valor={item.situacao}
                  opcoes={Object.entries(SITUACAO_LINHA).map(([valor, { rotulo }]) => ({ valor, rotulo }))}
                  onEscolher={(situacao) => void onAlterar({ acao: "item", item: item.id, situacao })}
                />
                {item.situacao === "pendencia" || item.pendencia ? (
                  <div className="space-y-1.5">
                    <label htmlFor={`pendencia-${item.id}`} className="text-xs font-medium text-[#10293a]">
                      O que falta
                    </label>
                    <textarea
                      id={`pendencia-${item.id}`}
                      className={cn(campoClasse, "min-h-16 resize-y py-2 text-sm")}
                      value={pendencia}
                      onChange={(evento) => setPendencia(evento.target.value)}
                      placeholder="Ex.: confirmar com o cliente o número do processo"
                    />
                    <div className="flex justify-end gap-2">
                      {pendencia !== (item.pendencia ?? "") ? (
                        <Button size="sm" variant="ghost" onClick={() => setPendencia(item.pendencia ?? "")}>
                          Desfazer
                        </Button>
                      ) : null}
                      <Button size="sm" variant="outline" disabled={pendencia === (item.pendencia ?? "")} onClick={() => void onAlterar({ acao: "item", item: item.id, pendencia, ...(pendencia.trim() ? { situacao: "pendencia" } : {}) })}>
                        Salvar pendência
                      </Button>
                    </div>
                  </div>
                ) : null}
              </Passo>
              <Passo numero={4} titulo={item.pastaVios ? `Agendar na pasta CI ${item.pastaVios.ci}` : "Abrir a pasta e agendar"} feito={Boolean(envio && ["fila", "feito"].includes(envio.situacao))} ultimo>
                {envio && ["fila", "feito"].includes(envio.situacao) ? (
                  <p className="text-xs text-muted-foreground">
                    {envio.situacao === "feito" ? "Feito pelo robô" : "Na fila do robô"}
                    {envio.pastaCi ? ` · pasta CI ${String(envio.pastaCi)}` : ""}
                  </p>
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground">
                      Confira o cliente, a ação, o responsável e o revisor, a capa e os prazos aceitos. Ao confirmar, a linha fica conferida e vai ao robô
                      {item.pastaVios ? " (só as tarefas: a pasta já existe)." : " (abertura da pasta e, atrás dela, os prazos)."}
                    </p>
                    {envio?.erro ? <p className="text-xs text-red-700">{String(envio.erro)}</p> : null}
                    <Button size="sm" disabled={!pode || !item.area} onClick={onConferir}>
                      <FolderInput /> {envio ? "Conferir de novo e mandar" : "Conferir e mandar ao robô"}
                    </Button>
                  </>
                )}
              </Passo>
            </section>

            <aside className="space-y-3 rounded-lg border border-[#e6eef0] bg-white p-4" aria-label="Dados do processo">
              <h3 className="text-sm font-semibold text-[#10293a]">Dados do processo</h3>
              <dl className="space-y-2.5 text-sm">
                <Dado rotulo="Ação">
                  {item.processo?.acao ? (
                    item.processo.acao
                  ) : acaoDaClasse(item.classe) ? (
                    <>
                      {acaoDaClasse(item.classe)} <span className="text-xs text-amber-700">(pela classe; a ação ainda não está no cadastro)</span>
                    </>
                  ) : (
                    <span className="text-amber-700">
                      A definir: precisa para abrir a pasta
                      {item.classe && classeEhRito(item.classe) ? <span className="block text-xs text-muted-foreground">{item.classe} é o rito, não a ação: a ação vem do pedido da inicial (sugestão na ficha).</span> : null}
                    </span>
                  )}
                </Dado>
                <Dado rotulo="Órgão">{[item.processo?.orgao, item.processo?.cidade, item.processo?.uf].filter(Boolean).join(" · ") || "—"}</Dado>
                <Dado rotulo="Valor da causa">{valorDaCausa(item)}</Dado>
                <Dado rotulo="Último andamento">
                  {item.processo?.ultimoAndamento ? (
                    <>
                      {item.processo.ultimoAndamentoData ? <span className="tabular-nums">{dataBr(item.processo.ultimoAndamentoData)} · </span> : null}
                      {item.processo.ultimoAndamento}
                    </>
                  ) : (
                    "—"
                  )}
                </Dado>
                <Dado rotulo="Autos">
                  {item.autos.documentos && item.processoId ? (
                    <BotaoDosAutos processoId={item.processoId} documentos={item.autos.documentos} onErro={onFeito} />
                  ) : item.autos.pedidoAberto ? (
                    "Na fila do robô"
                  ) : (
                    "Não baixados"
                  )}
                </Dado>
                {typeof item.dadosOriginais.observacao === "string" && item.dadosOriginais.observacao ? <Dado rotulo="Observação do cliente">{item.dadosOriginais.observacao}</Dado> : null}
                {envio?.pastaCi ? <Dado rotulo="Pasta aberta">CI {String(envio.pastaCi)}</Dado> : null}
                {envio?.erro ? (
                  <Dado rotulo="Robô de agendamento">
                    <span className="text-red-700">{String(envio.erro)}</span>
                  </Dado>
                ) : null}
              </dl>
              {item.processoId ? (
                <Button asChild size="sm" className="w-full">
                  <Link href={fichaDaLinha(item.processoId)} onClick={(evento) => abrirFicha(evento, item.processoId as string)}>
                    Abrir a ficha
                    {item.sugestoesAConferir ? <span className="ml-1 rounded-full bg-white/20 px-1.5 text-xs">{item.sugestoesAConferir} a conferir</span> : null}
                  </Link>
                </Button>
              ) : null}
            </aside>
          </div>
          {item.processoId ? (
            <div className="rounded-lg border border-[#e6eef0] bg-white">
              <PainelPrazos processoId={item.processoId} area={item.area} semMoldura onFeito={onFeito} onPrazos={onPrazos} />
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** O envio ao robô: o que vai (abertura da pasta + prazos aceitos) e o que ainda impede cada linha. */
/** Antes de pedir os autos: as linhas sem área confirmada. A área paga a leitura pela IA (projeto dela na OpenAI). */
function DialogoAreaAntesDosAutos({
  linhas,
  ocupado,
  onFechar,
  onConfirmar,
}: {
  linhas: ItemDaEntrada[] | null;
  ocupado: boolean;
  onFechar: () => void;
  onConfirmar: (linhas: ItemDaEntrada[], area: string | null) => void;
}) {
  const [area, setArea] = useState<string | null>(null);
  const lista = linhas ?? [];
  const semBase = lista.filter(semBaseParaArea);
  const comSugestao = lista.filter((item) => !semBaseParaArea(item));
  const porArea = new Map<string, number>();
  for (const item of comSugestao) porArea.set(item.area ?? "Sem sugestão", (porArea.get(item.area ?? "Sem sugestão") ?? 0) + 1);

  return (
    <DialogoAcao
      aberto={Boolean(linhas)}
      onFechar={onFechar}
      ocupado={ocupado}
      icone={Shapes}
      titulo={`${lista.length} linha${lista.length === 1 ? "" : "s"} sem área confirmada`}
      descricao="A área é obrigatória antes de pedir os autos: a leitura pela IA, logo depois do download, é cobrada do projeto da área na OpenAI."
      rodape={
        <>
          <Button variant="ghost" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          {area ? (
            <Button onClick={() => onConfirmar(lista, area)} disabled={ocupado}>
              {ocupado ? <LoaderCircle className="animate-spin" /> : <FolderSearch />} {area} para todas e pedir autos
            </Button>
          ) : (
            <Button onClick={() => onConfirmar(comSugestao, null)} disabled={ocupado || !comSugestao.length}>
              {ocupado ? <LoaderCircle className="animate-spin" /> : <FolderSearch />} Confirmar a sugerida e pedir autos
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3 text-sm">
        {comSugestao.length ? (
          <div>
            <p className="font-medium text-[#10293a]">Área sugerida</p>
            <ul className="mt-1 space-y-0.5 text-muted-foreground">
              {[...porArea].map(([nome, quantas]) => (
                <li key={nome}>
                  {nome}: {quantas} linha{quantas === 1 ? "" : "s"}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {semBase.length ? (
          <p className="text-amber-800">
            {semBase.length} linha{semBase.length === 1 ? "" : "s"} sem a classe (linha{semBase.length === 1 ? "" : "s"} {semBase.map((item) => item.linha).slice(0, 12).join(", ")}
            {semBase.length > 12 ? "…" : ""}): a regra pôs Cível por falta de base. Escolha a área abaixo ou na linha.
          </p>
        ) : null}
        <div>
          <p className="font-medium text-[#10293a]">Ou escolha uma área para todas</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ESCRITORIOS.map((opcao) => (
              <button
                key={opcao}
                type="button"
                onClick={() => setArea((atual) => (atual === opcao ? null : opcao))}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs transition-colors",
                  area === opcao ? "border-[#347796] bg-[#347796] text-white" : "border-[#d7e3e7] text-[#10293a] hover:bg-[#f2f7f8]"
                )}
              >
                {opcao}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Depois, corrija as exceções linha a linha.</p>
        </div>
      </div>
    </DialogoAcao>
  );
}

function DialogoEnvio({
  aberto,
  ocupado,
  itens,
  onFechar,
  onEnviar,
}: {
  aberto: boolean;
  ocupado: boolean;
  itens: ItemDaEntrada[];
  onFechar: () => void;
  onEnviar: (tipoAcao: string) => void;
}) {
  const [tipoAcao, setTipoAcao] = useState("");
  const semArea = itens.filter((item) => !item.areaConfirmadaEm).length;
  const semAcao = itens.filter((item) => !item.processo?.acao).length;
  const jaFoi = itens.filter((item) => item.envio && ["fila", "feito"].includes(String((item.envio as Record<string, unknown>).situacao))).length;
  const aceitos = itens.reduce((soma, item) => soma + item.prazos.filter((prazo) => prazo.situacao === "aceito").length, 0);
  const sugeridos = itens.reduce((soma, item) => soma + item.prazos.filter((prazo) => prazo.situacao === "sugerido").length, 0);

  return (
    <DialogoAcao
      aberto={aberto}
      onFechar={onFechar}
      ocupado={ocupado}
      icone={Send}
      titulo={`Mandar ${itens.length} linha${itens.length === 1 ? "" : "s"} ao robô de agendamento`}
      descricao="Cada linha vai direto ao robô: ele abre a pasta no VIOS (área, cliente, ação e a capa do tribunal) e agenda as tarefas aceitas (o Prazo com a fatal e o fluxo, a Providência e o Compromisso com a data escolhida). A linha com campo vazio ou fora da lista do VIOS não vai: fica com erro, dizendo o que preencher. Não vem de publicação: nada é vinculado a publicação."
      rodape={
        <>
          <Button variant="ghost" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button onClick={() => onEnviar(tipoAcao)} disabled={ocupado || !itens.length}>
            {ocupado ? <LoaderCircle className="animate-spin" /> : <Send />} Mandar ao robô
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm">
        <ul className="list-disc space-y-1 pl-5 text-[#10293a]">
          <li>
            {aceitos} tarefa{aceitos === 1 ? "" : "s"} aceita{aceitos === 1 ? "" : "s"} {aceitos === 1 ? "vai" : "vão"} como agendamento.
          </li>
          {sugeridos ? <li className="text-amber-800">{sugeridos} prazo{sugeridos === 1 ? "" : "s"} ainda a decidir não vai{sugeridos === 1 ? "" : "ão"}: aceite antes, ou mande depois só o prazo.</li> : null}
          {semArea ? <li className="text-red-700">{semArea} linha{semArea === 1 ? "" : "s"} sem área confirmada: volta{semArea === 1 ? "" : "m"} com erro.</li> : null}
          {jaFoi ? <li className="text-muted-foreground">{jaFoi} já foi{jaFoi === 1 ? "" : "ram"} ao robô e fica{jaFoi === 1 ? "" : "m"} de fora.</li> : null}
        </ul>
        <Campo rotulo="Ação (lista do VIOS)" dica={semAcao ? `${semAcao} linha${semAcao === 1 ? "" : "s"} sem ação no cadastro: usa esta. As demais ficam com a do cadastro.` : "Todas as linhas já têm a ação no cadastro; deixe em branco."}>
          <Input value={tipoAcao} onChange={(evento) => setTipoAcao(evento.target.value)} placeholder="Ex.: Indenizatória, Cobrança, Execução de Título Extrajudicial" />
        </Campo>
      </div>
    </DialogoAcao>
  );
}

/**
 * Os autos baixados do processo, para conferir antes de salvar: abre o PDF numa janela por cima da entrada (um
 * documento, direto; mais de um, a lista para escolher).
 */
function BotaoDosAutos({ processoId, documentos, onErro }: { processoId: string; documentos: number; onErro: (mensagem: string) => void }) {
  const [lista, setLista] = useState<AutosDoProcesso["documentos"] | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const abrir = async (documentoId: string) => {
    setAbrindo(true);
    try {
      await abrirAutos(documentoId);
    } catch (falha) {
      onErro(mensagemDeErro(falha));
    } finally {
      setAbrindo(false);
    }
  };
  const verAutos = async () => {
    setAbrindo(true);
    try {
      const { autos } = await processosApi.get<{ autos: AutosDoProcesso }>(`/${processoId}/autos`);
      const disponiveis = autos.documentos.filter((documento) => !documento.arquivoRemovidoEm);
      if (!disponiveis.length) {
        onErro("O PDF dos autos não está mais guardado: peça os autos de novo para ver.");
        return;
      }
      if (disponiveis.length === 1) await abrirAutos(disponiveis[0].id);
      else setLista(disponiveis);
    } catch (falha) {
      onErro(mensagemDeErro(falha));
    } finally {
      setAbrindo(false);
    }
  };
  return (
    <span className="block space-y-1.5">
      <span className="flex flex-wrap items-center gap-2">
        <span>
          {documentos} documento{documentos === 1 ? "" : "s"} baixado{documentos === 1 ? "" : "s"}
        </span>
        <Button size="sm" variant="outline" disabled={abrindo} onClick={() => void verAutos()}>
          {abrindo ? <LoaderCircle className="animate-spin" /> : <FileText />} Ver os autos
        </Button>
      </span>
      {lista && lista.length > 1 ? (
        <span className="block divide-y divide-[#e6eef0] rounded-md border border-[#e6eef0]">
          {lista.map((documento) => (
            <button key={documento.id} type="button" className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-sm hover:bg-[#f2fbfb]" onClick={() => void abrir(documento.id)}>
              <FileText className="size-3.5 shrink-0 text-[#3e84a8]" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{documento.nome}</span>
              {documento.paginas ? <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{documento.paginas} p.</span> : null}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}

const fichaDaLinha = (processoId: string) => `/operacoes-legais/processos/${processoId}?de=entrada`;

function valorDaCausa(item: ItemDaEntrada): string {
  const valor = item.processo?.valorAcao ?? item.dadosOriginais.valor_causa;
  const numero = typeof valor === "number" ? valor : Number(valor);
  return valor !== null && valor !== undefined && valor !== "" && Number.isFinite(numero) ? numero.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—";
}

/** Um passo da conferência: número (ou check quando feito), título e o que decidir. */
function Passo({ numero, titulo, feito, ultimo, children }: { numero: number; titulo: string; feito: boolean; ultimo?: boolean; children: ReactNode }) {
  return (
    <div className="relative flex gap-3">
      {!ultimo ? <span className="absolute bottom-0 left-3 top-7 w-px bg-[#e6eef0]" aria-hidden /> : null}
      <span
        className={cn(
          "relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
          feito ? "bg-[#1f8a70] text-white" : "border border-[#c9d9de] bg-white text-[#347796]"
        )}
        aria-hidden
      >
        {feito ? <Check className="size-3.5" /> : numero}
      </span>
      <div className={cn("min-w-0 flex-1 space-y-2", !ultimo && "pb-1")}>
        <p className="text-sm font-medium leading-6 text-[#10293a]">
          {titulo}
          {feito ? <span className="sr-only"> (feito)</span> : null}
        </p>
        {children}
      </div>
    </div>
  );
}

/** Escolha de uma opção entre poucas, em botões (no lugar de uma lista suspensa sem rótulo). */
function Opcoes({ rotulo, valor, opcoes, onEscolher }: { rotulo: string; valor: string; opcoes: { valor: string; rotulo: string; dica?: string }[]; onEscolher: (valor: string) => void }) {
  return (
    <div role="radiogroup" aria-label={rotulo} className="inline-flex flex-wrap gap-1 rounded-lg border border-[#e6eef0] bg-[#f6f9fa] p-1">
      {opcoes.map((opcao) => {
        const ativa = opcao.valor === valor;
        return (
          <button
            key={opcao.valor}
            type="button"
            role="radio"
            aria-checked={ativa}
            onClick={() => onEscolher(opcao.valor)}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]",
              ativa ? "bg-white font-medium text-[#10293a] shadow-sm ring-1 ring-[#c9d9de]" : "text-muted-foreground hover:text-[#10293a]"
            )}
          >
            {opcao.rotulo}
            {opcao.dica ? <span className="ml-1 text-xs font-normal text-muted-foreground">· {opcao.dica}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{rotulo}</dt>
      <dd className="text-[#10293a]">{children}</dd>
    </div>
  );
}

/** O que falta para a coluna de prazos dizer algo: autos, leitura, ou o resultado da leitura. */
function SituacaoDaLeitura({ item }: { item: ItemDaEntrada }) {
  if (item.leitura?.erro) {
    return (
      <span className="text-amber-700" title={item.leitura.erro}>
        Não lido: {item.leitura.erro}
      </span>
    );
  }
  if (item.leitura) {
    return (
      <span className="text-muted-foreground" title={item.leitura.aviso ?? undefined}>
        Lido em {formatarDataHora(item.leitura.lidoEm)} · sem prazo em curso
      </span>
    );
  }
  if (item.autos.documentos > 0) return <span className="text-[#347796]">Autos baixados · a leitura vem em seguida</span>;
  if (item.autos.pedidoAberto) return <span className="text-muted-foreground">Autos na fila do robô</span>;
  if (item.autos.estado === "erro") return <span className="text-amber-700">O robô não trouxe os autos</span>;
  return <span className="text-muted-foreground">Autos não pedidos</span>;
}

/* ------------------------------------------------------------------ área da linha, explicada */

const JUSTICA: Record<string, string> = { "1": "STF", "2": "CNJ", "3": "STJ", "4": "Federal", "5": "do Trabalho", "6": "Eleitoral", "7": "Militar da União", "8": "Estadual", "9": "Militar estadual" };
const SEM_BASE = "A definir (sem classe)";

/** Sugerida pela regra sem a classe do processo: a regra cai no Cível por falta de base, não por decisão. */
function semBaseParaArea(item: ItemDaEntrada): boolean {
  return item.areaOrigem === "regra" && !item.classe && !item.areaConfirmadaEm;
}

function chaveDaArea(item: ItemDaEntrada): string {
  return semBaseParaArea(item) ? SEM_BASE : (item.area ?? "Sem área");
}

/** O motivo gravado é "regra. Classe: X. (conferir)": aqui só a frase da regra; classe e polo vão à parte. */
function explicacaoDaArea(item: ItemDaEntrada): { curta: string; porque: string; fonte: string } {
  const regra = (item.areaMotivo ?? "").split(/\s(?:Classe(?: \([^)]*\))?:|\()/)[0].trim();
  const fonte =
    item.areaOrigem === "manual" ? `Escolhida por ${item.areaConfirmadaPorNome ?? "uma pessoa"}` : item.areaOrigem === "ia" ? "Sugerida pela IA lendo os autos" : "Sugerida pela regra automática (classe, assunto, polo do cliente e justiça)";
  if (semBaseParaArea(item)) {
    return {
      curta: "Sem a classe do processo: a regra ainda não tem como decidir",
      porque: "A capa do DataJud não veio e os autos ainda não trouxeram a classe. Sem ela, a regra deixa Cível só por padrão.",
      fonte,
    };
  }
  return { curta: item.classe ? `Classe: ${item.classe}` : regra || "Sem motivo registrado", porque: regra || "Sem motivo registrado.", fonte };
}

function SeloDaArea({ item }: { item: ItemDaEntrada }) {
  if (semBaseParaArea(item)) return <Selo tom="alerta">Área a definir</Selo>;
  if (!item.area) return <Selo tom="neutro">Sem área</Selo>;
  if (item.areaConfirmadaEm) return <Selo tom="sucesso">{item.area} · confirmada</Selo>;
  return <Selo tom="ia">{item.area} · sugerida</Selo>;
}

function BlocoDaArea({ item, areas, pode, onAlterar }: { item: ItemDaEntrada; areas: string[]; pode: boolean; onAlterar: (corpo: Record<string, unknown>) => Promise<void> }) {
  const explicacao = explicacaoDaArea(item);
  const semBase = semBaseParaArea(item);
  const justica = JUSTICA[(item.cnj ?? "").replace(/\D/g, "")[13] ?? ""];
  const base = [
    `Classe: ${item.classe || "não veio ainda"}`,
    item.assuntos.length ? `Assuntos: ${item.assuntos.join(", ")}` : null,
    `Cliente no polo ${item.polo ?? "a conferir"}`,
    justica ? `Justiça ${justica}` : null,
  ].filter(Boolean);
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <SeloDaArea item={item} />
        <span className="text-xs text-muted-foreground">{explicacao.porque}</span>
      </div>
      <details className="group text-xs">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 font-medium text-[#347796] hover:underline">
          <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden /> Por que essa área
        </summary>
        <dl className="mt-1.5 space-y-1 border-l-2 border-[#e6eef0] pl-3">
          <div>
            <dt className="inline font-medium text-[#10293a]">Quem sugeriu: </dt>
            <dd className="inline text-muted-foreground">{explicacao.fonte}</dd>
          </div>
          <div>
            <dt className="inline font-medium text-[#10293a]">Com base em: </dt>
            <dd className="inline text-muted-foreground">{base.join(" · ")}</dd>
          </div>
          {item.areaConfirmadaEm ? (
            <div>
              <dt className="inline font-medium text-[#10293a]">Confirmada: </dt>
              <dd className="inline text-muted-foreground">
                por {item.areaConfirmadaPorNome ?? "—"} em {formatarDataHora(item.areaConfirmadaEm)}
              </dd>
            </div>
          ) : null}
        </dl>
      </details>
      {semBase ? <p className="text-xs text-amber-700">Antes de confirmar: rode &quot;1. Completar capas&quot; ou espere os autos (a classe do Jus.br entra sozinha), ou escolha a área abaixo.</p> : null}
      {pode ? (
        <div className="flex flex-wrap items-center gap-2">
          {item.area && !item.areaConfirmadaEm && !semBase ? (
            <Button size="sm" onClick={() => void onAlterar({ acao: "area", itens: [item.id], area: null })}>
              <Check /> Confirmar {item.area}
            </Button>
          ) : null}
          <select
            className={cn(campoClasse, "h-8 w-auto text-sm")}
            value=""
            onChange={(evento) => {
              if (evento.target.value) void onAlterar({ acao: "area", itens: [item.id], area: evento.target.value });
            }}
            aria-label="Escolher outra área para esta linha"
          >
            <option value="">{semBase || item.areaConfirmadaEm ? "Escolher a área…" : "Trocar para outra área…"}</option>
            {areas.map((nome) => (
              <option key={nome} value={nome}>
                {nome}
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </div>
  );
}
