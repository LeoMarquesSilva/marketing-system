"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  FolderOpen,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Undo2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { EventoDoHistorico } from "@/lib/mala-direta/lotes-server";
import { avisoDaReferencia, dataCompleta, faltaOId, mesmaSaida, textoDaReferencia } from "@/lib/mala-direta/referencia";
import { alertasDoItem, chaveDeNome, cnjsRepetidos, ehDoResponsavel, itemParaORobo, motivoDeNaoIrAoRobo, progressoPorResponsavel, separarNomes } from "@/lib/mala-direta/regras";
import {
  MOTIVOS_NAO_RECEBE,
  ROTULO_DECISAO,
  ROTULO_JUSBR,
  ROTULO_ROTA,
  protocoloFeito,
  rotuloDasSituacoes,
  rotuloDoTipo,
  type Contagem,
  type Decisao,
  type Item,
  type LoteComItens,
  type Modelo,
  type SaidaDoProcesso,
  type SituacaoJusbr,
  type StatusLote,
} from "@/lib/mala-direta/tipos";
import { cn } from "@/lib/utils";
import { Seletor } from "../vistagem/seletor";
import { Aviso, BarraAba, Busca, Carregando, Indicador, Indicadores, Painel, PainelTopo, Secao, Selo, Vazio, type TomSelo } from "../vistagem/ui";
import { AcessoMalaDireta, Andamento, AvisosDoModelo, PdfPaginas, ROTA_MALA, SeloProtocolo, SeloStatusLote, abrirPdf, baixar, dataCurta, enviarArquivo, malaApi, mensagemDeErro, quando } from "./comum";

/**
 * Uma mala direta: a conferência do jurídico (cada advogado diz quais dos seus processos recebem), a validação da
 * controladoria (gera as peças em PDF, confere na prévia e valida), a pasta no SharePoint e o protocolo de cada
 * processo com o comprovante.
 */

const POR_BLOCO_PECAS = 6;
const POR_BLOCO_SHAREPOINT = 8;
const LIMITE_LINHAS = 200;

const ETAPAS: { status: StatusLote[]; rotulo: string; icone: typeof UserCheck }[] = [
  { status: ["conferencia"], rotulo: "Conferência do jurídico", icone: UserCheck },
  { status: ["validacao"], rotulo: "Validação da controladoria", icone: ShieldCheck },
  { status: ["validado"], rotulo: "SharePoint e protocolo", icone: Send },
  { status: ["concluido"], rotulo: "Concluída", icone: CircleCheck },
];

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function LoteMalaDireta({ id }: { id: string }) {
  return (
    <AcessoMalaDireta>
      <Lote id={id} />
    </AcessoMalaDireta>
  );
}

type Trabalho = { tipo: "pecas" | "sharepoint"; feito: number; total: number } | null;

function Lote({ id }: { id: string }) {
  const params = useSearchParams();
  const [dados, setDados] = useState<LoteComItens | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [trabalho, setTrabalho] = useState<Trabalho>(null);
  const parar = useRef(false);

  const [soMeus, setSoMeus] = useState(params.get("meus") === "1");
  const [responsavel, setResponsavel] = useState("");
  const [decisao, setDecisao] = useState("");
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(LIMITE_LINHAS);
  const [selecionado, setSelecionado] = useState<string | null>(null);

  const [dialogoNao, setDialogoNao] = useState<string[] | null>(null);
  const [dialogoCancelar, setDialogoCancelar] = useState(false);
  const [dialogoDevolver, setDialogoDevolver] = useState<Item | null>(null);
  const [dialogoProtocolo, setDialogoProtocolo] = useState<Item | null>(null);
  const [dialogoRobo, setDialogoRobo] = useState<Item[] | null>(null);
  const [historico, setHistorico] = useState<EventoDoHistorico[] | null>(null);

  const carregar = useCallback(async () => {
    try {
      const novo = await malaApi.get<LoteComItens>(`/${id}`);
      setDados(novo);
      setErro(null);
      return novo;
    } catch (e) {
      setErro(mensagemDeErro(e));
      return null;
    }
  }, [id]);

  useEffect(() => {
    void carregar().then((d) => {
      // Advogado (sem a chave da controladoria) com processos no lote: começa nos seus.
      if (d && !d.trata && !d.souSolicitante && d.meusResponsaveis.length) setSoMeus(true);
    });
  }, [carregar]);

  async function agir(corpo: Record<string, unknown>, sucesso?: string) {
    setSalvando(true);
    setAviso(null);
    try {
      setDados(await malaApi.patch<LoteComItens>(`/${id}`, corpo));
      setErro(null);
      if (sucesso) setAviso(sucesso);
      return true;
    } catch (e) {
      setErro(mensagemDeErro(e));
      return false;
    } finally {
      setSalvando(false);
    }
  }

  if (!dados) {
    return erro ? <Aviso tom="erro">{erro}</Aviso> : <Carregando rotulo="Carregando a mala direta" />;
  }

  return (
    <Tela
      dados={dados}
      setDados={setDados}
      erro={erro}
      setErro={setErro}
      aviso={aviso}
      setAviso={setAviso}
      salvando={salvando}
      agir={agir}
      carregar={carregar}
      trabalho={trabalho}
      setTrabalho={setTrabalho}
      parar={parar}
      filtros={{ soMeus, setSoMeus, responsavel, setResponsavel, decisao, setDecisao, busca, setBusca, limite, setLimite }}
      selecionado={selecionado}
      setSelecionado={setSelecionado}
      dialogos={{ dialogoNao, setDialogoNao, dialogoCancelar, setDialogoCancelar, dialogoDevolver, setDialogoDevolver, dialogoProtocolo, setDialogoProtocolo, dialogoRobo, setDialogoRobo }}
      historico={historico}
      setHistorico={setHistorico}
    />
  );
}

interface PropsTela {
  dados: LoteComItens;
  setDados: (d: LoteComItens) => void;
  erro: string | null;
  setErro: (e: string | null) => void;
  aviso: string | null;
  setAviso: (a: string | null) => void;
  salvando: boolean;
  agir: (corpo: Record<string, unknown>, sucesso?: string) => Promise<boolean>;
  carregar: () => Promise<LoteComItens | null>;
  trabalho: Trabalho;
  setTrabalho: (t: Trabalho) => void;
  parar: MutableRefObject<boolean>;
  filtros: {
    soMeus: boolean;
    setSoMeus: (v: boolean) => void;
    responsavel: string;
    setResponsavel: (v: string) => void;
    decisao: string;
    setDecisao: (v: string) => void;
    busca: string;
    setBusca: (v: string) => void;
    limite: number;
    setLimite: (v: number) => void;
  };
  selecionado: string | null;
  setSelecionado: (id: string | null) => void;
  dialogos: {
    dialogoNao: string[] | null;
    setDialogoNao: (v: string[] | null) => void;
    dialogoCancelar: boolean;
    setDialogoCancelar: (v: boolean) => void;
    dialogoDevolver: Item | null;
    setDialogoDevolver: (v: Item | null) => void;
    dialogoProtocolo: Item | null;
    setDialogoProtocolo: (v: Item | null) => void;
    /** Os processos que voltam ao robô do Jus.br para protocolar (erro, ou validados antes do robô). */
    dialogoRobo: Item[] | null;
    setDialogoRobo: (v: Item[] | null) => void;
  };
  historico: EventoDoHistorico[] | null;
  setHistorico: (h: EventoDoHistorico[] | null) => void;
}

function Tela(props: PropsTela) {
  const { dados, erro, aviso, salvando, agir, filtros, selecionado, setSelecionado, dialogos } = props;
  const { lote, itens, trata, souSolicitante, meusResponsaveis } = dados;
  const meus = useMemo(() => new Set(meusResponsaveis.map(chaveDeNome)), [meusResponsaveis]);
  const ehMeu = useCallback((item: Item) => ehDoResponsavel(item, meus), [meus]);

  const podeResponder = useCallback(
    (item: Item) => (lote.status === "conferencia" && (trata || souSolicitante || ehMeu(item))) || (lote.status === "validacao" && trata),
    [lote.status, trata, souSolicitante, ehMeu]
  );

  const repetidos = useMemo(() => cnjsRepetidos(itens), [itens]);
  const progresso = useMemo(() => progressoPorResponsavel(itens), [itens]);
  const responsaveis = useMemo(() => progresso.map((p) => p.responsavel).sort((a, b) => a.localeCompare(b, "pt-BR")), [progresso]);

  const visiveis = useMemo(() => {
    const termos = semAcento(filtros.busca).split(/\s+/).filter(Boolean);
    return itens.filter((item) => {
      // "Só os meus" (o link da Conferência jurídico liga) só vale para quem tem processo no lote: o admin ou a
      // controladoria sem processo próprio vê todos, em vez de uma lista vazia sem o botão para desligar o filtro.
      if (filtros.soMeus && meus.size > 0 && !ehMeu(item)) return false;
      if (filtros.responsavel) {
        const nomes = separarNomes(item.advogadoResponsavel);
        if (!(nomes.length ? nomes : ["Sem responsável no VIOS"]).includes(filtros.responsavel)) return false;
      }
      if (filtros.decisao && item.decisao !== filtros.decisao) return false;
      if (!termos.length) return true;
      const texto = semAcento(`${item.cnj ?? ""} ${(item.cnj ?? "").replace(/\D/g, "")} ${item.ci ?? ""} ${item.cliente ?? ""} ${item.clientePeca ?? ""} ${item.acao ?? ""}`);
      return termos.every((t) => texto.includes(t));
    });
  }, [itens, filtros.soMeus, filtros.responsavel, filtros.decisao, filtros.busca, ehMeu, meus]);

  const pendentesVisiveis = visiveis.filter((i) => i.decisao === "pendente" && podeResponder(i));
  const meusPendentes = itens.filter((i) => ehMeu(i) && i.decisao === "pendente").length;
  const recebem = useMemo(() => itens.filter((i) => i.decisao === "recebe"), [itens]);
  const mostraPrevia = lote.status !== "conferencia" || selecionado !== null;

  // Validação: começa mostrando a peça do primeiro que recebe.
  useEffect(() => {
    if (selecionado === null && (lote.status === "validacao" || lote.status === "validado") && recebem[0]) setSelecionado(recebem[0].id);
  }, [lote.status, recebem, selecionado, setSelecionado]);

  return (
    <div className="space-y-4">
      <BarraAba
        resumo={
          <Link href={ROTA_MALA} className="inline-flex items-center gap-1 text-sm text-[#347796] hover:underline">
            <ArrowLeft className="size-3.5" /> Malas diretas
          </Link>
        }
      >
        {lote.sharepoint?.webUrl ? (
          <Button variant="outline" asChild>
            <a href={lote.sharepoint.webUrl} target="_blank" rel="noreferrer">
              <FolderOpen />
              Pasta no SharePoint
            </a>
          </Button>
        ) : null}
        {(trata || (souSolicitante && lote.status === "conferencia")) && lote.status !== "concluido" && lote.status !== "cancelado" ? (
          <Button variant="ghost" onClick={() => dialogos.setDialogoCancelar(true)} disabled={salvando}>
            <Ban />
            Cancelar
          </Button>
        ) : null}
      </BarraAba>

      <Cabecalho dados={dados} />

      <Indicadores className="lg:grid-cols-4 xl:grid-cols-7">
        <Indicador icone={FileText} rotulo="Processos" valor={lote.contagem.total} />
        <Indicador icone={CircleDashed} rotulo="A responder" valor={lote.contagem.pendente} tom={lote.contagem.pendente ? "alerta" : undefined}>
          {meusResponsaveis.length ? `${meusPendentes} seus` : null}
        </Indicador>
        <Indicador icone={Check} rotulo="Recebem" valor={lote.contagem.recebe} tom={lote.contagem.recebe ? "sucesso" : undefined} />
        <Indicador icone={X} rotulo="Não recebem" valor={lote.contagem.naoRecebe} />
        <Indicador icone={FileCheck2} rotulo="Peças" valor={`${lote.contagem.pecas}/${lote.contagem.recebe}`} tom={lote.contagem.pecasComErro ? "perigo" : undefined}>
          {lote.contagem.pecasComErro ? `${lote.contagem.pecasComErro} com erro` : lote.dataPeca ? `data ${dataCurta(lote.dataPeca)}` : null}
        </Indicador>
        <Indicador icone={FolderOpen} rotulo="No SharePoint" valor={`${lote.contagem.noSharePoint}/${lote.contagem.recebe}`} />
        <Indicador icone={Send} rotulo="Protocolados" valor={`${lote.contagem.protocoladas}/${lote.contagem.recebe}`} tom={lote.contagem.recebe && lote.contagem.protocoladas === lote.contagem.recebe ? "sucesso" : undefined} />
      </Indicadores>

      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      {aviso ? <Aviso tom="sucesso">{aviso}</Aviso> : null}

      <AcoesDaEtapa {...props} recebem={recebem} />

      {lote.status === "conferencia" && progresso.length > 1 ? <ProgressoResponsaveis progresso={progresso} /> : null}

      <div className={cn("grid gap-6", mostraPrevia && "xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]")}>
        <Painel className="min-w-0">
          <PainelTopo
            titulo="Processos"
            descricao={
              lote.status === "conferencia"
                ? "Diga se a mala direta vai para cada processo. O nome em “Quem habilitar” é o que entra na peça; mude se precisar."
                : lote.status === "validacao"
                  ? "Confira as peças na prévia. A controladoria ainda pode mudar a resposta ou devolver um processo ao responsável."
                  : "Cada processo que recebe: a subpasta no SharePoint com a peça e, depois do protocolo, o comprovante."
            }
          />
          <div className="flex flex-wrap items-center gap-2 border-b border-[#e6eef0] px-4 py-3">
            {meusResponsaveis.length ? (
              <Button variant={filtros.soMeus ? "secondary" : "outline"} size="sm" onClick={() => filtros.setSoMeus(!filtros.soMeus)} aria-pressed={filtros.soMeus}>
                <UserCheck />
                Só os meus
              </Button>
            ) : null}
            <Seletor
              rotulo="Responsável"
              valor={filtros.responsavel}
              onChange={filtros.setResponsavel}
              todos={{ rotulo: "Todos os responsáveis" }}
              opcoes={responsaveis.map((r) => ({ valor: r, rotulo: r, contagem: progresso.find((p) => p.responsavel === r)?.total }))}
              className="sm:w-64"
            />
            <Seletor
              rotulo="Resposta"
              valor={filtros.decisao}
              onChange={filtros.setDecisao}
              todos={{ rotulo: "Todas as respostas" }}
              opcoes={(Object.keys(ROTULO_DECISAO) as Decisao[]).map((d) => ({ valor: d, rotulo: ROTULO_DECISAO[d], contagem: itens.filter((i) => i.decisao === d).length }))}
              className="sm:w-52"
            />
            <Busca value={filtros.busca} onChange={(e) => filtros.setBusca(e.target.value)} placeholder="CNJ, CI, cliente…" aria-label="Buscar processo" className="sm:w-56" />
          </div>
          {pendentesVisiveis.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2 border-b border-[#e6eef0] bg-[#f7fbfc] px-4 py-2 text-sm">
              <span className="text-muted-foreground">{pendentesVisiveis.length} a responder nesta lista:</span>
              <Button size="xs" variant="outline" disabled={salvando} onClick={() => void agir({ acao: "responder", itens: pendentesVisiveis.map((i) => ({ id: i.id, decisao: "recebe" })) })}>
                <Check />
                Todos recebem
              </Button>
              <Button size="xs" variant="outline" disabled={salvando} onClick={() => dialogos.setDialogoNao(pendentesVisiveis.map((i) => i.id))}>
                <X />
                Nenhum recebe…
              </Button>
            </div>
          ) : null}
          {visiveis.length === 0 ? (
            <Vazio icone={FileText} titulo="Nenhum processo com esses filtros" />
          ) : (
            <ul className="divide-y divide-[#e6eef0]">
              {visiveis.slice(0, filtros.limite).map((item) => (
                <LinhaProcesso
                  key={`${item.id}-${item.clientePeca ?? ""}`}
                  item={item}
                  status={lote.status}
                  trata={trata}
                  podeResponder={podeResponder(item)}
                  selecionado={selecionado === item.id}
                  alertas={lote.status === "conferencia" ? [] : item.decisao === "recebe" ? alertasDoItem(item, repetidos) : []}
                  salvando={salvando}
                  onSelecionar={() => setSelecionado(selecionado === item.id && lote.status === "conferencia" ? null : item.id)}
                  onResponder={(campos) => void agir({ acao: "responder", itens: [{ id: item.id, ...campos }] })}
                  onNaoRecebe={() => dialogos.setDialogoNao([item.id])}
                  onDevolver={() => dialogos.setDialogoDevolver(item)}
                  onProtocolo={() => dialogos.setDialogoProtocolo(item)}
                  onRobo={() => dialogos.setDialogoRobo([item])}
                  onTirarDaFila={() => void agir({ acao: "tirarDaFila", itemIds: [item.id] }, "Tirado da fila do robô.")}
                  onReenviarComprovante={() => void agir({ acao: "comprovante", itemId: item.id }, "Comprovante enviado ao SharePoint.")}
                  usaReferencia={dados.usaReferencia}
                  onEscolherReferencia={(saida) => void agir({ acao: "referencia", itemId: item.id, saida }, "Renúncia escolhida. A peça deste processo sai com ela.")}
                  onBuscarReferencia={() => void agir({ acao: "buscarReferencia", itemIds: [item.id] }, "O robô vai procurar a última renúncia de novo.")}
                  loteId={lote.id}
                  setErro={props.setErro}
                />
              ))}
            </ul>
          )}
          {visiveis.length > filtros.limite ? (
            <div className="border-t border-[#e6eef0] px-4 py-3 text-center">
              <Button variant="ghost" size="sm" onClick={() => filtros.setLimite(filtros.limite + LIMITE_LINHAS)}>
                Mostrar mais {Math.min(LIMITE_LINHAS, visiveis.length - filtros.limite)} de {visiveis.length - filtros.limite}
              </Button>
            </div>
          ) : null}
        </Painel>

        {mostraPrevia ? (
          <PreviaDaPeca
            loteId={lote.id}
            itens={lote.status === "conferencia" ? visiveis : visiveis.filter((i) => i.decisao === "recebe")}
            selecionado={selecionado}
            setSelecionado={setSelecionado}
            conversor={dados.conversor}
            versao={`${lote.dataPeca}-${itens.find((i) => i.id === selecionado)?.pecaGeradaEm ?? ""}-${itens.find((i) => i.id === selecionado)?.clientePeca ?? ""}-${chaveDaReferencia(itens.find((i) => i.id === selecionado))}`}
            podeFechar={lote.status === "conferencia"}
          />
        ) : null}
      </div>

      <Historico loteId={lote.id} historico={props.historico} setHistorico={props.setHistorico} />

      <Dialogos {...props} />
    </div>
  );
}

/* ------------------------------------------------------------------ cabeçalho */

function Cabecalho({ dados }: { dados: LoteComItens }) {
  const { lote } = dados;
  const atual = ETAPAS.findIndex((e) => e.status.includes(lote.status));
  return (
    <Painel>
      <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm text-muted-foreground">#{lote.numero}</span>
            <h1 className="text-lg font-semibold text-foreground">{lote.grupoCliente}</h1>
            <SeloStatusLote status={lote.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {lote.modeloNome} ({rotuloDoTipo(lote.tipo)}) · pedida por {lote.solicitanteNome ?? "—"} em {quando(lote.criadoEm)} · pastas {rotuloDasSituacoes(lote.situacoes)}
          </p>
          {lote.anexos.length ? (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              Anexos:
              {lote.anexos.map((a, i) => (
                <span key={a.path} className="inline-flex items-center gap-1">
                  <span className="font-mono text-xs">DOC{i + 1}</span> {a.nome}
                </span>
              ))}
            </p>
          ) : null}
          {lote.observacao ? <p className="whitespace-pre-wrap text-sm text-foreground">“{lote.observacao}”</p> : null}
          {lote.status === "cancelado" ? (
            <p className="text-sm text-red-700">
              Cancelada por {lote.canceladoPor} em {quando(lote.canceladoEm)}: {lote.motivoCancelamento}
            </p>
          ) : null}
        </div>
        {lote.status !== "cancelado" ? (
          <ol className="flex flex-wrap items-center gap-1.5" aria-label="Etapas">
            {ETAPAS.map((etapa, i) => {
              const Icone = etapa.icone;
              const feito = i < atual;
              const agora = i === atual;
              return (
                <li key={etapa.rotulo} className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
                      agora ? "bg-[#183f50] text-white ring-[#183f50]" : feito ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-white text-muted-foreground ring-[#dce9eb]"
                    )}
                  >
                    {feito ? <Check className="size-3" /> : <Icone className="size-3" />}
                    {etapa.rotulo}
                  </span>
                  {i < ETAPAS.length - 1 ? <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden /> : null}
                </li>
              );
            })}
          </ol>
        ) : null}
      </div>
    </Painel>
  );
}

function ProgressoResponsaveis({ progresso }: { progresso: ReturnType<typeof progressoPorResponsavel> }) {
  const [aberto, setAberto] = useState(false);
  const faltam = progresso.filter((p) => p.respondidos < p.total);
  const lista = aberto ? progresso : faltam.slice(0, 6);
  return (
    <Painel>
      <Secao
        titulo={`Conferência por responsável · ${faltam.length} ainda respondendo`}
        acao={
          progresso.length > 6 || faltam.length < progresso.length ? (
            <Button variant="ghost" size="xs" onClick={() => setAberto(!aberto)}>
              {aberto ? "Só quem falta" : `Ver todos (${progresso.length})`}
            </Button>
          ) : null
        }
      >
        {lista.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todos responderam.</p>
        ) : (
          <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
            {lista.map((p) => (
              <li key={p.responsavel} className="min-w-0">
                <p className="truncate text-sm">{p.responsavel}</p>
                <Andamento feito={p.respondidos} total={p.total} tom={p.respondidos === p.total ? "sucesso" : "marca"} rotulo={`respondidos · ${p.recebe} recebem`} />
              </li>
            ))}
          </ul>
        )}
      </Secao>
    </Painel>
  );
}

/* ------------------------------------------------------------------ consulta do Jus.br (robô, só leitura) */

const TOM_JUSBR: Record<SituacaoJusbr, TomSelo> = {
  pode: "sucesso",
  eproc: "neutro",
  stj: "alerta",
  nao_permite: "perigo",
  nao_encontrado: "alerta",
  erro: "alerta",
};

const ORDEM_JUSBR: readonly SituacaoJusbr[] = ["pode", "eproc", "stj", "nao_permite", "nao_encontrado", "erro"];

/** O texto da dica do selo: onde o processo está no Jus.br, o que o robô concluiu e quando. */
function dicaDoJusbr(jusbr: NonNullable<Item["jusbr"]>): string {
  const onde = [jusbr.tribunal, jusbr.grau, jusbr.orgao].filter(Boolean).join(" · ");
  return [onde, jusbr.mensagem, jusbr.sondadoEm ? `Consultado em ${quando(jusbr.sondadoEm)} (só leitura).` : null].filter(Boolean).join("\n");
}

function SeloJusbr({ item }: { item: Item }) {
  if (!item.jusbr) return null;
  return (
    <Selo tom={TOM_JUSBR[item.jusbr.situacao]} titulo={dicaDoJusbr(item.jusbr)}>
      {ROTULO_JUSBR[item.jusbr.situacao]}
      {item.jusbr.tribunal ? ` · ${item.jusbr.tribunal}${item.jusbr.grau ? ` ${item.jusbr.grau}` : ""}` : ""}
    </Selo>
  );
}

/** Quantos processos que recebem o robô já consultou no Jus.br e o que achou; a controladoria pede outra consulta. */
function ResumoJusbr({ recebem, salvando, onConsultar }: { recebem: Item[]; salvando: boolean; onConsultar: () => void }) {
  const comCnj = recebem.filter((i) => i.cnj);
  if (!comCnj.length) return null;
  const consultados = comCnj.filter((i) => i.jusbr);
  const contagem = ORDEM_JUSBR.map((s) => [s, consultados.filter((i) => i.jusbr?.situacao === s).length] as const).filter(([, n]) => n > 0);
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-[#e6eef0] px-5 py-2.5 text-xs text-muted-foreground">
      <span>
        Jus.br (robô, só leitura): {consultados.length} de {comCnj.length} consultado{comCnj.length === 1 ? "" : "s"}
        {consultados.length < comCnj.length ? "; o resto entra quando o robô do Jus.br estiver livre" : ""}.
      </span>
      {contagem.map(([s, n]) => (
        <Selo key={s} tom={TOM_JUSBR[s]}>
          {n} {ROTULO_JUSBR[s].replace(/^Jus\.br: /, "")}
        </Selo>
      ))}
      {consultados.length ? (
        <Button variant="ghost" size="xs" disabled={salvando} onClick={onConsultar} title="O robô consulta todos os processos de novo no Jus.br (só leitura)">
          <RotateCcw />
          Consultar de novo
        </Button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ última renúncia (robô, só leitura) */

const ROTULO_SAIDA: Record<SaidaDoProcesso["tipo"], string> = { renuncia: "renúncia", substabelecimento: "substabelecimento sem reserva" };

/** Muda quando a referência muda: a prévia da peça é lida de novo. */
function chaveDaReferencia(item: Item | undefined): string {
  return item?.referencia?.escolhida ? textoDaReferencia(item.referencia.escolhida) : "";
}

/** Quantos processos que recebem já têm a última renúncia; a controladoria pede outra busca dos que ficaram sem. */
function ResumoReferencia({ recebem, salvando, onBuscar, onAtualizar }: { recebem: Item[]; salvando: boolean; onBuscar: () => void; onAtualizar: () => void }) {
  if (!recebem.length) return null;
  const com = recebem.filter((i) => i.referencia?.escolhida).length;
  const procurando = recebem.filter((i) => i.cnj && !i.referencia).length;
  const sem = recebem.filter((i) => i.referencia && !i.referencia.escolhida).length;
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-[#e6eef0] px-5 py-2.5 text-xs text-muted-foreground">
      <span>
        Última renúncia (robô, só leitura): {com} de {recebem.length} processo{recebem.length === 1 ? "" : "s"} com referência.
      </span>
      {procurando ? <Selo>{procurando} na fila do robô</Selo> : null}
      {sem ? <Selo tom="alerta">{sem} sem referência</Selo> : null}
      {procurando ? (
        <Button variant="ghost" size="xs" disabled={salvando} onClick={onAtualizar}>
          <RefreshCw />
          Atualizar
        </Button>
      ) : null}
      {sem ? (
        <Button variant="ghost" size="xs" disabled={salvando} onClick={onBuscar} title="O robô procura de novo no Jus.br os processos que ficaram sem referência">
          <RotateCcw />
          Buscar de novo ({sem})
        </Button>
      ) : null}
    </div>
  );
}

/** A renúncia que a peça deste processo cita, com a troca por outra das que o robô achou. */
function ReferenciaDaPeca({
  item,
  podeMudar,
  salvando,
  onEscolher,
  onBuscar,
}: {
  item: Item;
  podeMudar: boolean;
  salvando: boolean;
  onEscolher: (saida: SaidaDoProcesso) => void;
  onBuscar: () => void;
}) {
  const r = item.referencia;
  const aviso = avisoDaReferencia(item);
  const escolhida = r?.escolhida ?? null;
  const podeEscolher = podeMudar && Boolean(r) && r!.saidas.length > (escolhida ? 1 : 0);
  return (
    <div className="mt-2 space-y-1">
      <p className="text-xs text-muted-foreground">Última renúncia (vai na peça)</p>
      {escolhida && !podeEscolher ? (
        <p className="text-sm" title={escolhida.documento}>
          conforme <span className="font-medium">{textoDaReferencia(escolhida)}</span>
        </p>
      ) : null}
      {podeEscolher ? (
        <Seletor
          rotulo="Última renúncia deste processo"
          valor={escolhida ? String(r!.saidas.findIndex((s) => mesmaSaida(s, escolhida))) : ""}
          onChange={(i) => {
            const saida = r!.saidas[Number(i)];
            if (saida && !mesmaSaida(saida, escolhida)) onEscolher(saida);
          }}
          placeholder="Escolha a renúncia"
          invalido={!escolhida}
          desabilitado={salvando}
          opcoes={r!.saidas.map((s, i) => ({
            valor: String(i),
            rotulo: textoDaReferencia(s),
            descricao: [`${ROTULO_SAIDA[s.tipo]} de ${dataCompleta(s.data)}`, s.documento, s.confirmada ? null : `não confirmada${s.motivo ? `: ${s.motivo}` : ""}`].filter(Boolean).join(" · "),
          }))}
          className="h-9"
        />
      ) : null}
      {escolhida ? (
        <p className="text-xs text-muted-foreground" title={escolhida.documento}>
          {escolhida.id || faltaOId(item) ? `${ROTULO_SAIDA[escolhida.tipo]} de ${dataCompleta(escolhida.data)}` : "Este tribunal não tem número para citar"}
          {escolhida.assinante ? ` · ${escolhida.assinante}` : ""}
          {r?.escolhidaPor ? ` · escolhida por ${r.escolhidaPor}` : ""}
        </p>
      ) : null}
      {!r && item.cnj ? (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <CircleDashed className="size-3 shrink-0" />
          Na fila do robô, que procura no Jus.br
        </p>
      ) : null}
      {aviso ? (
        <p className="flex items-start gap-1 text-xs text-amber-800">
          <AlertCircle className="mt-0.5 size-3 shrink-0" />
          {aviso}
        </p>
      ) : null}
      {podeMudar && r && (!escolhida || faltaOId(item)) ? (
        <Button variant="ghost" size="xs" onClick={onBuscar} disabled={salvando}>
          <RotateCcw />
          Buscar de novo
        </Button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ ações da etapa (controladoria) */

/** Os avisos do texto do modelo da mala (nome de parte, DOC1 escritos à mão), lidos uma vez para a validação. */
function useAvisosDoModelo(modeloId: string | null): string[] {
  const [avisos, setAvisos] = useState<{ modeloId: string; avisos: string[] } | null>(null);
  useEffect(() => {
    if (!modeloId) return;
    let vivo = true;
    malaApi
      .get<{ modelos: Modelo[] }>("/modelos")
      .then((r) => {
        if (vivo) setAvisos({ modeloId, avisos: r.modelos.find((m) => m.id === modeloId)?.avisos ?? [] });
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [modeloId]);
  return modeloId && avisos?.modeloId === modeloId ? avisos.avisos : [];
}

function AcoesDaEtapa(props: PropsTela & { recebem: Item[] }) {
  const { dados, salvando, trabalho, setTrabalho, parar, setErro, setAviso, carregar, recebem } = props;
  const { lote, trata } = dados;
  // A validação manda os processos ao robô do Jus.br protocolar: pede confirmação antes.
  const [confirmarValidacao, setConfirmarValidacao] = useState(false);
  const avisosDoModelo = useAvisosDoModelo(trata && lote.status === "validacao" ? lote.modeloId : null);
  if (!trata) {
    if (lote.status === "validacao") return <Aviso tom="info">A conferência terminou. A controladoria está gerando e validando as peças.</Aviso>;
    if (lote.status === "validado") return <Aviso tom="info">Validada pela controladoria em {quando(lote.validadoEm)}. Os protocolos aparecem em cada processo.</Aviso>;
    return null;
  }

  const semPeca = recebem.filter((i) => !i.pecaGeradaEm || i.pecaErro);
  // O modelo cita a última renúncia: a peça de quem está sem ela espera.
  const semReferencia = dados.usaReferencia ? recebem.filter((i) => !i.referencia?.escolhida) : [];
  const paraGerar = semPeca.filter((i) => !semReferencia.includes(i));
  const foraDoSharePoint = recebem.filter((i) => !i.sharepoint?.pecaId);

  async function emBlocos(tipo: "pecas" | "sharepoint", ids: string[]) {
    const tamanho = tipo === "pecas" ? POR_BLOCO_PECAS : POR_BLOCO_SHAREPOINT;
    parar.current = false;
    setErro(null);
    setAviso(null);
    setTrabalho({ tipo, feito: 0, total: ids.length });
    let contagem: Contagem | null = null;
    try {
      for (let i = 0; i < ids.length; i += tamanho) {
        if (parar.current) break;
        const r = await malaApi.post<{ itens: Item[]; contagem: Contagem }>(`/${lote.id}/${tipo === "pecas" ? "pecas" : "sharepoint"}`, { itemIds: ids.slice(i, i + tamanho) });
        contagem = r.contagem;
        setTrabalho({ tipo, feito: Math.min(ids.length, i + tamanho), total: ids.length });
      }
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setTrabalho(null);
      const novo = await carregar();
      if (novo && contagem) {
        const c = novo.lote.contagem;
        if (tipo === "pecas") setAviso(c.pecasComErro ? `${c.pecas} peças prontas; ${c.pecasComErro} com erro (veja nos processos).` : `${c.pecas} peças prontas.`);
        else setAviso(`${c.noSharePoint} de ${c.recebe} processos no SharePoint.`);
      }
    }
  }

  async function validarEEnviar() {
    if (lote.status === "validacao") {
      const ok = await props.agir({ acao: "validar" });
      if (!ok) return;
    }
    const pasta = await props.agir({ acao: "pasta" });
    if (!pasta) return;
    const atual = await carregar();
    const ids = (atual?.itens ?? []).filter((i) => i.decisao === "recebe" && !i.sharepoint?.pecaId).map((i) => i.id);
    if (ids.length) await emBlocos("sharepoint", ids);
  }

  if (trabalho) {
    return (
      <Painel>
        <div className="flex flex-wrap items-center gap-4 px-5 py-4">
          <Loader2 className="size-5 animate-spin text-[#3e84a8]" aria-hidden />
          <div className="min-w-56 flex-1">
            <p className="text-sm font-medium">{trabalho.tipo === "pecas" ? "Gerando as peças em PDF" : "Criando as subpastas e subindo as peças no SharePoint"}</p>
            <Andamento feito={trabalho.feito} total={trabalho.total} />
          </div>
          <Button variant="outline" size="sm" onClick={() => (parar.current = true)}>
            Parar
          </Button>
        </div>
      </Painel>
    );
  }

  if (lote.status === "conferencia") {
    return (
      <Aviso tom="info" titulo="Na conferência do jurídico">
        Quando todos os processos tiverem resposta, a mala direta vem para a validação da controladoria. A controladoria pode responder por qualquer responsável.
      </Aviso>
    );
  }

  if (lote.status === "validacao") {
    const prontas = lote.contagem.pecas === lote.contagem.recebe && !lote.contagem.pecasComErro && lote.contagem.recebe > 0;
    // Os que o robô protocola assim que a mala for validada (Jus.br ou eproc do TJSP; os outros ficam para o protocolo à mão).
    const vaoAoRobo = recebem.filter((i) => !motivoDeNaoIrAoRobo(itemParaORobo(i))).length;
    return (
      <Painel>
        <div className="flex flex-wrap items-center gap-3 px-5 py-4">
          <div className="min-w-64 flex-1">
            <p className="text-sm font-medium">Validação da controladoria</p>
            <p className="text-sm text-muted-foreground">
              {!dados.conversor
                ? "A conversão em PDF pelo SharePoint não está configurada: as peças não saem. Confira pelo .docx na prévia."
                : semReferencia.length
                  ? `${semReferencia.length} processo(s) sem a última renúncia: a peça deles só sai com ela. Espere o robô, escolha entre as que ele achou ou marque “Não recebe”.`
                  : semPeca.length
                  ? `Gere as peças (${semPeca.length} faltando), confira na prévia e valide. A validação cria a pasta no SharePoint.`
                  : vaoAoRobo
                    ? `Peças prontas. Confira na prévia e valide: o Orquestra cria a pasta no SharePoint com a base e as peças, e o robô protocola ${vaoAoRobo} processo(s) e traz os recibos.`
                    : "Peças prontas. Confira na prévia e valide: o Orquestra cria a pasta no SharePoint com a base e as peças. Nenhum processo vai ao robô: o protocolo é à mão."}
            </p>
          </div>
          {semPeca.length ? (
            <Button variant={prontas ? "outline" : "default"} disabled={salvando || !dados.conversor || !paraGerar.length} onClick={() => void emBlocos("pecas", paraGerar.map((i) => i.id))} title={paraGerar.length ? undefined : "Falta a última renúncia dos processos"}>
              <FileCheck2 />
              Gerar peças ({paraGerar.length})
            </Button>
          ) : (
            <Button
              variant="outline"
              disabled={salvando || !dados.conversor}
              title="Zera as peças e gera todas de novo com a data de hoje"
              onClick={async () => {
                try {
                  await malaApi.post(`/${lote.id}/pecas`, { refazer: true });
                  const atual = await carregar();
                  const ids = (atual?.itens ?? []).filter((i) => i.decisao === "recebe").map((i) => i.id);
                  await emBlocos("pecas", ids);
                } catch (e) {
                  setErro(mensagemDeErro(e));
                }
              }}
            >
              <RotateCcw />
              Refazer com a data de hoje
            </Button>
          )}
          <Button
            disabled={salvando || !prontas}
            onClick={() => (vaoAoRobo ? setConfirmarValidacao(true) : void validarEEnviar())}
            title={prontas ? undefined : "Gere todas as peças antes de validar"}
          >
            <ShieldCheck />
            {vaoAoRobo ? "Validar e protocolar" : "Validar e criar a pasta no SharePoint"}
          </Button>
        </div>
        {avisosDoModelo.length ? <AvisosDoModelo avisos={avisosDoModelo} className="mx-5 mb-4" /> : null}
        <Dialog open={confirmarValidacao} onOpenChange={(v) => (!v && !salvando ? setConfirmarValidacao(false) : null)}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Validar e protocolar</DialogTitle>
              <DialogDescription>
                O Orquestra cria a pasta no SharePoint e o robô protocola {vaoAoRobo === 1 ? "1 processo" : `${vaoAoRobo} processos`} com o login do escritório (no Jus.br, ou no eproc do TJSP), um por vez,
                usando a peça e os anexos desta mala direta. O recibo de cada um vai para a subpasta do processo.
              </DialogDescription>
            </DialogHeader>
            {recebem.length > vaoAoRobo ? (
              <Aviso tom="info">
                {recebem.length - vaoAoRobo} processo(s) não vão ao robô (eproc de outro tribunal, STJ, rota manual ou sem peça): o protocolo desses é à mão.
              </Aviso>
            ) : null}
            {avisosDoModelo.length ? <AvisosDoModelo avisos={avisosDoModelo} /> : null}
            <Aviso tom="alerta">Protocolo não se desfaz. Confira as peças na prévia antes.</Aviso>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setConfirmarValidacao(false)} disabled={salvando}>
                Voltar
              </Button>
              <Button
                variant="destructive"
                disabled={salvando}
                onClick={() => {
                  setConfirmarValidacao(false);
                  void validarEEnviar();
                }}
              >
                <ShieldCheck />
                Validar e protocolar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {dados.usaReferencia ? (
          <ResumoReferencia
            recebem={recebem}
            salvando={salvando}
            onBuscar={() => void props.agir({ acao: "buscarReferencia" }, "O robô vai procurar de novo a última renúncia dos processos sem referência.")}
            onAtualizar={() => void carregar()}
          />
        ) : null}
        <ResumoJusbr recebem={recebem} salvando={salvando} onConsultar={() => void props.agir({ acao: "jusbr" }, "O robô vai consultar o Jus.br de novo.")} />
      </Painel>
    );
  }

  if (lote.status === "validado" || lote.status === "concluido") {
    const paraORobo = recebem.filter((i) => !motivoDeNaoIrAoRobo(itemParaORobo(i)));
    const naFila = recebem.filter((i) => i.protocoloStatus === "fila");
    const comORobo = recebem.filter((i) => i.protocoloStatus === "fila" || i.protocoloStatus === "protocolando");
    const pendenteSharePoint = !lote.sharepoint?.pastaId || !lote.sharepoint.baseId || !lote.sharepoint.anexosId || foraDoSharePoint.length > 0;
    return (
      <Painel>
        <div className="flex flex-wrap items-center gap-3 px-5 py-4">
          <div className="min-w-64 flex-1">
            <p className="text-sm font-medium">
              Validada por {lote.validadoPor} em {quando(lote.validadoEm)}
              {lote.sharepoint ? ` · pasta ${lote.sharepoint.pastaNome}` : ""}
            </p>
            <p className="text-sm text-muted-foreground">
              {pendenteSharePoint
                ? `Falta completar o SharePoint${foraDoSharePoint.length ? ` (${foraDoSharePoint.length} processo(s) sem a peça lá)` : ""}.`
                : "O robô protocola os processos que saem direto no Jus.br e os do eproc do TJSP, e traz o comprovante. Os outros (eproc de outro tribunal, STJ, rota manual) e os que derem erro: protocole à mão e registre em “Protocolei”, ou mande de novo ao robô. O comprovante vai para a subpasta do processo."}
            </p>
            {lote.sharepointErro ? <p className="mt-1 text-sm text-red-700">SharePoint: {lote.sharepointErro}</p> : null}
          </div>
          {pendenteSharePoint ? (
            <Button disabled={salvando} onClick={() => void validarEEnviar()}>
              <Upload />
              Continuar o envio ao SharePoint
            </Button>
          ) : lote.status === "validado" ? (
            <>
              {naFila.length ? (
                <Button variant="ghost" disabled={salvando} onClick={() => void props.agir({ acao: "tirarDaFila" }, "Tirado da fila do robô.")} title="Os que o robô ainda não pegou">
                  <X />
                  Tirar da fila ({naFila.length})
                </Button>
              ) : null}
              <Button
                variant="outline"
                disabled={salvando || paraORobo.length === 0}
                onClick={() => props.dialogos.setDialogoRobo(paraORobo)}
                title={paraORobo.length ? "Mandar ao robô protocolar (os que deram erro ou ainda não foram)" : "Nenhum processo pode ir ao robô agora (já protocolado, na fila, sem peça, eproc de outro tribunal, STJ ou rota manual)"}
              >
                <Bot />
                Robô{paraORobo.length ? ` (${paraORobo.length})` : ""}
              </Button>
            </>
          ) : null}
        </div>
        {lote.status === "validado" && comORobo.length ? (
          <p className="px-5 pb-3 text-sm text-muted-foreground">
            Com o robô: {comORobo.length} processo(s). Ele protocola um por vez, em poucos minutos; a tela mostra o resultado em cada processo (Atualizar).
          </p>
        ) : null}
        {lote.status === "validado" ? (
          <ResumoJusbr recebem={recebem} salvando={salvando} onConsultar={() => void props.agir({ acao: "jusbr" }, "O robô vai consultar o Jus.br de novo.")} />
        ) : null}
      </Painel>
    );
  }
  return null;
}

/* ------------------------------------------------------------------ linha do processo */

function LinhaProcesso({
  item,
  status,
  trata,
  podeResponder,
  selecionado,
  alertas,
  salvando,
  onSelecionar,
  onResponder,
  onNaoRecebe,
  onDevolver,
  onProtocolo,
  onRobo,
  onTirarDaFila,
  onReenviarComprovante,
  usaReferencia,
  onEscolherReferencia,
  onBuscarReferencia,
  loteId,
  setErro,
}: {
  item: Item;
  status: StatusLote;
  trata: boolean;
  podeResponder: boolean;
  selecionado: boolean;
  alertas: string[];
  salvando: boolean;
  onSelecionar: () => void;
  onResponder: (campos: { decisao?: Decisao; clientePeca?: string }) => void;
  onNaoRecebe: () => void;
  onDevolver: () => void;
  onProtocolo: () => void;
  onRobo: () => void;
  onTirarDaFila: () => void;
  onReenviarComprovante: () => void;
  usaReferencia: boolean;
  onEscolherReferencia: (saida: SaidaDoProcesso) => void;
  onBuscarReferencia: () => void;
  loteId: string;
  setErro: (e: string | null) => void;
}) {
  // O pai troca a key quando o nome muda no servidor: o campo recomeça com o valor novo.
  const [nome, setNome] = useState(item.clientePeca ?? item.cliente ?? "");
  const posValidacao = status === "validado" || status === "concluido";
  const podeIrAoRobo = trata && status === "validado" && !motivoDeNaoIrAoRobo(itemParaORobo(item));
  const comORobo = item.protocoloStatus === "fila" || item.protocoloStatus === "protocolando";

  async function abrirComprovante() {
    try {
      const { url } = await malaApi.get<{ url: string }>(`/${loteId}/itens/${item.id}/comprovante`);
      window.open(url, "_blank", "noopener");
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }

  return (
    <li className={cn("relative px-4 py-3", selecionado && "bg-[#47cdd0]/10 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-[#347796]")}>
      <div className="grid gap-x-4 gap-y-2 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_auto] md:items-start">
        <div className="min-w-0">
          <button type="button" onClick={onSelecionar} className="text-left font-mono text-sm text-[#285f7a] hover:underline" title="Ver a peça deste processo">
            {item.cnj ?? `CI ${item.ci}`}
          </button>
          <p className="truncate text-xs text-muted-foreground" title={item.acao ?? undefined}>
            {item.ci?.includes(",") ? "CIs" : "CI"} {item.ci ?? "—"} · {item.advogadoResponsavel ?? "sem responsável"}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {item.situacao && item.situacao !== "Ativo" ? <Selo tom="alerta">{item.situacao}</Selo> : null}
            {item.incluidoManual ? <Selo tom="ia">Incluído à mão</Selo> : null}
            {item.rota && item.rota !== "jusbr" ? <Selo tom={item.rota === "manual" ? "alerta" : "neutro"}>{ROTULO_ROTA[item.rota]}</Selo> : null}
            <SeloJusbr item={item} />
          </div>
        </div>

        <div className="min-w-0">
          <label className="block text-xs text-muted-foreground" htmlFor={`cli-${item.id}`}>
            Quem habilitar (vai na peça)
          </label>
          {podeResponder ? (
            <Input
              id={`cli-${item.id}`}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              onBlur={() => {
                if (nome.trim() && nome.trim() !== (item.clientePeca ?? "")) onResponder({ clientePeca: nome.trim() });
                else setNome(item.clientePeca ?? item.cliente ?? "");
              }}
              className="h-9 text-sm"
            />
          ) : (
            <p id={`cli-${item.id}`} className="truncate text-sm">
              {item.clientePeca ?? item.cliente ?? "—"}
            </p>
          )}
          {item.clientePeca && item.cliente && item.clientePeca !== item.cliente ? <p className="truncate text-xs text-muted-foreground">Na pasta: {item.cliente}</p> : null}
          {usaReferencia && item.decisao !== "nao_recebe" ? (
            <ReferenciaDaPeca item={item} podeMudar={trata && !posValidacao && status !== "cancelado"} salvando={salvando} onEscolher={onEscolherReferencia} onBuscar={onBuscarReferencia} />
          ) : null}
          {alertas.length ? (
            <p className="mt-1 flex items-start gap-1 text-xs text-amber-800">
              <AlertCircle className="mt-0.5 size-3 shrink-0" />
              {alertas.join(" · ")}
            </p>
          ) : null}
          {item.decisao === "nao_recebe" && item.motivo ? <p className="mt-1 text-xs text-muted-foreground">Motivo: {item.motivo}</p> : null}
          {item.decisao === "pendente" && item.motivo ? (
            <p className="mt-1 flex items-start gap-1 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 size-3 shrink-0" />
              Devolvido pela controladoria: {item.motivo}
            </p>
          ) : null}
          {item.decididoPor ? (
            <p className="text-xs text-muted-foreground">
              {ROTULO_DECISAO[item.decisao]} · {item.decididoPor}, {quando(item.decididoEm)}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          {podeResponder && !posValidacao ? (
            <div className="inline-flex overflow-hidden rounded-md border border-[#3e84a8]/25" role="group" aria-label="Resposta">
              <button
                type="button"
                disabled={salvando}
                // Na conferência, clicar de novo desfaz (volta para "A responder"); na validação, não há volta para pendente.
                onClick={() => (item.decisao !== "recebe" ? onResponder({ decisao: "recebe" }) : status === "conferencia" ? onResponder({ decisao: "pendente" }) : undefined)}
                aria-pressed={item.decisao === "recebe"}
                className={cn("inline-flex h-8 items-center gap-1 px-2.5 text-xs font-medium", item.decisao === "recebe" ? "bg-emerald-600 text-white" : "bg-white text-[#285f7a] hover:bg-emerald-50")}
              >
                <Check className="size-3.5" />
                Recebe
              </button>
              <button
                type="button"
                disabled={salvando}
                onClick={() => (item.decisao !== "nao_recebe" ? onNaoRecebe() : status === "conferencia" ? onResponder({ decisao: "pendente" }) : undefined)}
                aria-pressed={item.decisao === "nao_recebe"}
                className={cn(
                  "inline-flex h-8 items-center gap-1 border-l border-[#3e84a8]/25 px-2.5 text-xs font-medium",
                  item.decisao === "nao_recebe" ? "bg-slate-600 text-white" : "bg-white text-[#285f7a] hover:bg-slate-50"
                )}
              >
                <X className="size-3.5" />
                Não recebe
              </button>
            </div>
          ) : (
            <Selo tom={item.decisao === "recebe" ? "sucesso" : item.decisao === "nao_recebe" ? "neutro" : "alerta"}>{ROTULO_DECISAO[item.decisao]}</Selo>
          )}

          {status === "validacao" && item.decisao === "recebe" ? (
            item.pecaErro ? (
              <Selo tom="perigo" titulo={item.pecaErro}>
                Peça com erro
              </Selo>
            ) : item.pecaGeradaEm ? (
              <Selo tom="sucesso">Peça pronta</Selo>
            ) : (
              <Selo>Sem peça</Selo>
            )
          ) : null}
          {status === "validacao" && trata && item.decisao !== "pendente" ? (
            <Button variant="ghost" size="xs" onClick={onDevolver} disabled={salvando} title="Devolver ao responsável para responder de novo">
              <Undo2 />
              Devolver
            </Button>
          ) : null}

          {posValidacao && item.decisao === "recebe" ? (
            <>
              {item.sharepoint?.webUrl ? (
                <Button variant="ghost" size="xs" asChild>
                  <a href={item.sharepoint.webUrl} target="_blank" rel="noreferrer" title="Subpasta do processo no SharePoint">
                    <FolderOpen />
                    SharePoint
                  </a>
                </Button>
              ) : item.sharepointErro ? (
                <Selo tom="perigo" titulo={item.sharepointErro}>
                  SharePoint com erro
                </Selo>
              ) : null}
              <SeloProtocolo status={item.protocoloStatus} />
              {item.protocoloStatus === "rascunho" && item.peticaoIdJusbr ? (
                <Selo tom="alerta" titulo="O robô montou a petição no Jus.br e parou (o motivo aparece abaixo): confira em “Minhas petições” no portal e protocole lá (depois registre em Protocolei), ou mande o robô protocolar.">
                  Petição {item.peticaoIdJusbr}
                </Selo>
              ) : null}
              {item.protocoloErro && !comORobo ? (
                <span className={cn("basis-full text-xs", item.protocoloStatus === "erro" ? "text-red-700" : "text-amber-700")}>{item.protocoloErro}</span>
              ) : null}
              {trata && status === "validado" && item.protocoloStatus === "fila" ? (
                <Button variant="ghost" size="xs" onClick={onTirarDaFila} disabled={salvando} title="O robô ainda não pegou este processo">
                  <X />
                  Tirar da fila
                </Button>
              ) : null}
              {podeIrAoRobo ? (
                <Button variant="outline" size="xs" onClick={onRobo} disabled={salvando} title="Mandar ao robô protocolar">
                  <Bot />
                  Robô
                </Button>
              ) : null}
              {protocoloFeito(item.protocoloStatus) ? (
                <>
                  <Button variant="ghost" size="xs" onClick={() => void abrirComprovante()} title={`Protocolo ${item.protocoloNumero ?? ""}`}>
                    <FileText />
                    {item.protocoloNumero ?? "Comprovante"}
                  </Button>
                  {trata && item.temRecibo && !item.sharepoint?.comprovanteId ? (
                    <Button variant="outline" size="xs" onClick={onReenviarComprovante} disabled={salvando}>
                      <Upload />
                      Comprovante ao SharePoint
                    </Button>
                  ) : null}
                </>
              ) : trata && status === "validado" && !comORobo ? (
                <Button variant="outline" size="xs" onClick={onProtocolo} disabled={salvando}>
                  <Send />
                  Protocolei
                </Button>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/* ------------------------------------------------------------------ prévia */

function PreviaDaPeca({
  loteId,
  itens,
  selecionado,
  setSelecionado,
  conversor,
  versao,
  podeFechar,
}: {
  loteId: string;
  itens: Item[];
  selecionado: string | null;
  setSelecionado: (id: string | null) => void;
  conversor: boolean;
  versao: string;
  podeFechar: boolean;
}) {
  const indice = itens.findIndex((i) => i.id === selecionado);
  const item = indice >= 0 ? itens[indice] : null;
  // A peça é do processo escolhido nesta versão (data, nome); o que chegou de outra escolha não aparece.
  const chave = selecionado && conversor ? `${selecionado}|${versao}` : null;
  const [lida, setLida] = useState<{ chave: string; bytes: Uint8Array | null; erro: string | null } | null>(null);
  const [erroLocal, setErroLocal] = useState<{ chave: string | null; mensagem: string } | null>(null);

  useEffect(() => {
    if (!chave || !selecionado) return;
    let cancelado = false;
    malaApi
      .arquivo(`/${loteId}/itens/${selecionado}/peca`)
      .then(({ bytes: b }) => !cancelado && setLida({ chave, bytes: b, erro: null }))
      .catch((e) => !cancelado && setLida({ chave, bytes: null, erro: mensagemDeErro(e) }));
    return () => {
      cancelado = true;
    };
  }, [loteId, selecionado, chave]);

  const atual = lida?.chave === chave ? lida : null;
  const bytes = atual?.bytes ?? null;
  const carregando = Boolean(chave && !atual);
  const erro = !conversor
    ? "A conversão em PDF pelo SharePoint não está configurada. Baixe o .docx preenchido para conferir."
    : (atual?.erro ?? (erroLocal && erroLocal.chave === chave ? erroLocal.mensagem : null));
  const setErro = (mensagem: string) => setErroLocal({ chave, mensagem });

  async function baixarDocx() {
    if (!selecionado) return;
    try {
      const { bytes: b, tipo } = await malaApi.arquivo(`/${loteId}/itens/${selecionado}/peca?formato=docx`);
      baixar(b, tipo, `${item?.cnj ?? "peca"}.docx`);
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }

  function mover(passo: number) {
    if (!itens.length) return;
    const proximo = ((indice < 0 ? 0 : indice) + passo + itens.length) % itens.length;
    setSelecionado(itens[proximo]!.id);
  }

  return (
    <aside className="min-w-0 xl:sticky xl:top-20 xl:self-start">
      <section aria-label="Prévia da peça" className="rounded-lg border border-[#dce9eb] bg-white p-4 shadow-[0_1px_2px_rgba(3,32,47,0.05)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="text-base font-semibold text-foreground">Peça</h2>
            {carregando ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Carregando a peça" /> : null}
          </div>
          <div className="flex min-w-0 items-center gap-1">
            <Button variant="ghost" size="icon-sm" aria-label="Processo anterior" onClick={() => mover(-1)} disabled={itens.length < 2}>
              <ChevronLeft />
            </Button>
            <span className="max-w-64 truncate font-mono text-sm text-muted-foreground">
              {indice >= 0 ? `${indice + 1}/${itens.length} · ` : ""}
              {item?.cnj ?? (item ? `CI ${item.ci}` : "—")}
            </span>
            <Button variant="ghost" size="icon-sm" aria-label="Próximo processo" onClick={() => mover(1)} disabled={itens.length < 2}>
              <ChevronRight />
            </Button>
            {podeFechar ? (
              <Button variant="ghost" size="icon-sm" aria-label="Fechar a prévia" onClick={() => setSelecionado(null)}>
                <X />
              </Button>
            ) : null}
          </div>
        </div>
        <div className="max-h-[calc(100dvh-14rem)] min-h-[20rem] overflow-y-auto rounded-md border border-[#e8f0f1] bg-[#f6fafb] p-3">
          {!selecionado ? (
            <Vazio icone={FileText} titulo="Escolha um processo para ver a peça" />
          ) : erro ? (
            <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
              <AlertCircle className="size-6 text-amber-600" />
              <p className="text-sm">{erro}</p>
            </div>
          ) : bytes ? (
            <PdfPaginas bytes={bytes} rotulo={`Peça ${item?.cnj ?? ""}`} onErro={() => setErro("Não foi possível mostrar a peça.")} />
          ) : (
            <Carregando rotulo="Gerando a peça" />
          )}
        </div>
        {selecionado ? (
          <div className="mt-2 flex flex-wrap gap-3">
            {bytes ? (
              <button type="button" onClick={() => abrirPdf(bytes)} className="inline-flex items-center gap-1 text-sm text-[#347796] hover:underline">
                <ExternalLink className="size-3.5" />
                Abrir em outra aba
              </button>
            ) : null}
            <button type="button" onClick={() => void baixarDocx()} className="inline-flex items-center gap-1 text-sm text-[#347796] hover:underline">
              <Download className="size-3.5" />
              Baixar .docx
            </button>
            {item && !item.pecaGeradaEm ? <span className="text-xs text-muted-foreground">Prévia: a peça definitiva sai na validação.</span> : null}
          </div>
        ) : null}
      </section>
    </aside>
  );
}

/* ------------------------------------------------------------------ histórico */

function Historico({ loteId, historico, setHistorico }: { loteId: string; historico: EventoDoHistorico[] | null; setHistorico: (h: EventoDoHistorico[] | null) => void }) {
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function abrir() {
    setCarregando(true);
    setErro(null);
    try {
      setHistorico(await malaApi.get<EventoDoHistorico[]>(`/${loteId}/historico`));
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setCarregando(false);
    }
  }
  return (
    <Painel>
      <Secao
        titulo="Histórico"
        acao={
          <Button variant="ghost" size="xs" onClick={() => (historico ? setHistorico(null) : void abrir())} disabled={carregando}>
            {carregando ? <Loader2 className="animate-spin" /> : <History />}
            {historico ? "Esconder" : "Ver o histórico"}
          </Button>
        }
      >
        {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
        {historico ? (
          historico.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nada registrado.</p>
          ) : (
            <ol className="space-y-2">
              {historico.map((h, i) => (
                <li key={i} className="grid gap-x-4 text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
                  <span className="text-xs tabular-nums text-muted-foreground">{quando(h.em)}</span>
                  <span className="min-w-0">
                    <span className="font-medium">{h.acao}</span>
                    {h.por ? <span className="text-muted-foreground"> · {h.por}</span> : null}
                    {h.detalhe ? <span className="block text-muted-foreground">{h.detalhe}</span> : null}
                  </span>
                </li>
              ))}
            </ol>
          )
        ) : null}
      </Secao>
    </Painel>
  );
}

/* ------------------------------------------------------------------ diálogos */

function Dialogos(props: PropsTela) {
  const { dialogos, agir, salvando } = props;
  return (
    <>
      <DialogoNaoRecebe
        key={`nao-${dialogos.dialogoNao?.join(",") ?? ""}`}
        ids={dialogos.dialogoNao}
        onFechar={() => dialogos.setDialogoNao(null)}
        salvando={salvando}
        onConfirmar={async (motivo) => {
          const ids = dialogos.dialogoNao ?? [];
          if (await agir({ acao: "responder", itens: ids.map((id) => ({ id, decisao: "nao_recebe", motivo })) })) dialogos.setDialogoNao(null);
        }}
      />
      <DialogoTexto
        key={`cancelar-${dialogos.dialogoCancelar}`}
        aberto={dialogos.dialogoCancelar}
        titulo="Cancelar a mala direta"
        descricao="Os processos não recebem a petição. A pasta no SharePoint, se já existir, fica como está."
        rotulo="Motivo do cancelamento"
        botao="Cancelar a mala direta"
        perigo
        salvando={salvando}
        onFechar={() => dialogos.setDialogoCancelar(false)}
        onConfirmar={async (motivo) => {
          if (await agir({ acao: "cancelar", motivo }, "Mala direta cancelada.")) dialogos.setDialogoCancelar(false);
        }}
      />
      <DialogoTexto
        key={`devolver-${dialogos.dialogoDevolver?.id ?? ""}`}
        aberto={Boolean(dialogos.dialogoDevolver)}
        titulo="Devolver ao responsável"
        descricao={
          dialogos.dialogoDevolver
            ? `${dialogos.dialogoDevolver.cnj ?? dialogos.dialogoDevolver.ci} volta para ${dialogos.dialogoDevolver.advogadoResponsavel ?? "o responsável"} responder de novo; a mala direta volta para a conferência.`
            : ""
        }
        rotulo="O que o responsável precisa rever"
        botao="Devolver"
        salvando={salvando}
        onFechar={() => dialogos.setDialogoDevolver(null)}
        onConfirmar={async (motivo) => {
          if (await agir({ acao: "reabrir", motivo, itemIds: [dialogos.dialogoDevolver!.id] }, "Devolvido à conferência.")) dialogos.setDialogoDevolver(null);
        }}
      />
      <DialogoRobo
        key={`robo-${dialogos.dialogoRobo?.map((i) => i.id).join(",") ?? ""}`}
        itens={dialogos.dialogoRobo}
        salvando={salvando}
        onFechar={() => dialogos.setDialogoRobo(null)}
        onConfirmar={async () => {
          const itens = dialogos.dialogoRobo ?? [];
          const ok = await agir({ acao: "robo", itemIds: itens.map((i) => i.id) }, "Na fila do robô para protocolar.");
          if (ok) dialogos.setDialogoRobo(null);
        }}
      />
      <DialogoProtocolo
        key={`protocolo-${dialogos.dialogoProtocolo?.id ?? ""}`}
        item={dialogos.dialogoProtocolo}
        salvando={salvando}
        onFechar={() => dialogos.setDialogoProtocolo(null)}
        onConfirmar={async (numero, path) => {
          if (await agir({ acao: "protocolo", itemId: dialogos.dialogoProtocolo!.id, numero, path }, "Protocolo registrado; o comprovante foi para a subpasta do processo.")) dialogos.setDialogoProtocolo(null);
        }}
      />
    </>
  );
}

function DialogoNaoRecebe({ ids, onFechar, onConfirmar, salvando }: { ids: string[] | null; onFechar: () => void; onConfirmar: (motivo: string) => void; salvando: boolean }) {
  const [motivo, setMotivo] = useState("");
  const [outro, setOutro] = useState("");
  const final = motivo === "Outro" ? (outro.trim() ? `Outro: ${outro.trim()}` : "") : motivo;
  return (
    <Dialog open={Boolean(ids)} onOpenChange={(v) => (!v && !salvando ? onFechar() : null)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{ids && ids.length > 1 ? `${ids.length} processos não recebem` : "O processo não recebe"}</DialogTitle>
          <DialogDescription>O motivo vai para a base validada (aba NÃO RECEBEM).</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-2">
            {MOTIVOS_NAO_RECEBE.map((m) => (
              <label key={m} className="flex items-center gap-2 text-sm">
                <input type="radio" name="motivo" checked={motivo === m} onChange={() => setMotivo(m)} className="size-4 accent-[#347796]" />
                {m}
              </label>
            ))}
          </div>
          {motivo === "Outro" ? <Input value={outro} onChange={(e) => setOutro(e.target.value)} placeholder="Qual o motivo?" maxLength={250} autoFocus /> : null}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onFechar} disabled={salvando}>
            Voltar
          </Button>
          <Button onClick={() => onConfirmar(final)} disabled={!final || salvando}>
            {salvando ? <Loader2 className="animate-spin" /> : <X />}
            Não recebe
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DialogoTexto({
  aberto,
  titulo,
  descricao,
  rotulo,
  botao,
  perigo = false,
  salvando,
  onFechar,
  onConfirmar,
}: {
  aberto: boolean;
  titulo: string;
  descricao: ReactNode;
  rotulo: string;
  botao: string;
  perigo?: boolean;
  salvando: boolean;
  onFechar: () => void;
  onConfirmar: (texto: string) => void;
}) {
  const [texto, setTexto] = useState("");
  return (
    <Dialog open={aberto} onOpenChange={(v) => (!v && !salvando ? onFechar() : null)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{descricao}</DialogDescription>
        </DialogHeader>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">{rotulo}</span>
          <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} maxLength={500} autoFocus />
        </label>
        <DialogFooter>
          <Button variant="ghost" onClick={onFechar} disabled={salvando}>
            Voltar
          </Button>
          <Button variant={perigo ? "destructive" : "default"} onClick={() => onConfirmar(texto.trim())} disabled={!texto.trim() || salvando}>
            {salvando ? <Loader2 className="animate-spin" /> : null}
            {botao}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DialogoProtocolo({ item, salvando, onFechar, onConfirmar }: { item: Item | null; salvando: boolean; onFechar: () => void; onConfirmar: (numero: string, path: string) => void }) {
  const [numero, setNumero] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function confirmar() {
    if (!arquivo || !numero.trim()) return;
    setEnviando(true);
    setErro(null);
    try {
      const path = await enviarArquivo("comprovante", arquivo);
      onConfirmar(numero.trim(), path);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open={Boolean(item)} onOpenChange={(v) => (!v && !salvando && !enviando ? onFechar() : null)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Protocolei à mão</DialogTitle>
          <DialogDescription>
            {item?.cnj ?? item?.ci}: o número do protocolo e o comprovante (PDF). O comprovante vai para a subpasta do processo no SharePoint.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">Número do protocolo</span>
            <Input value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Ex.: 202612021234567" autoFocus />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">Comprovante (PDF)</span>
            <Input type="file" accept="application/pdf,.pdf" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
          </label>
          {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onFechar} disabled={salvando || enviando}>
            Voltar
          </Button>
          <Button onClick={() => void confirmar()} disabled={!numero.trim() || !arquivo || salvando || enviando}>
            {salvando || enviando ? <Loader2 className="animate-spin" /> : <Send />}
            Registrar o protocolo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ robô do Jus.br (fase 2) */

function DialogoRobo({
  itens,
  salvando,
  onFechar,
  onConfirmar,
}: {
  itens: Item[] | null;
  salvando: boolean;
  onFechar: () => void;
  onConfirmar: () => void;
}) {
  const lista = itens ?? [];
  const quais = lista.length === 1 ? (lista[0]!.cnj ?? lista[0]!.ci ?? "1 processo") : `${lista.length} processos`;
  return (
    <Dialog open={Boolean(itens)} onOpenChange={(v) => (!v && !salvando ? onFechar() : null)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Protocolar pelo robô</DialogTitle>
          <DialogDescription>
            {quais}: o robô protocola com o login do escritório (no Jus.br, ou no eproc do TJSP), usando a peça e os anexos desta mala direta, e traz o recibo para o Orquestra e para a
            subpasta do SharePoint. Se ele já tiver montado a petição numa volta anterior, protocola essa mesma (não cria outra).
          </DialogDescription>
        </DialogHeader>
        <Aviso tom="alerta">Protocolo não se desfaz. Confira as peças antes.</Aviso>
        <DialogFooter>
          <Button variant="ghost" onClick={onFechar} disabled={salvando}>
            Voltar
          </Button>
          <Button variant="destructive" onClick={onConfirmar} disabled={salvando || lista.length === 0}>
            {salvando ? <Loader2 className="animate-spin" /> : <Bot />}
            Protocolar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
