"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowRight,
  BellRing,
  CircleCheck,
  CircleHelp,
  ClipboardCheck,
  FileSpreadsheet,
  FileWarning,
  FolderSearch,
  Handshake,
  LoaderCircle,
  OctagonAlert,
  RefreshCw,
  Scale,
  SearchX,
  TriangleAlert,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { etapaDoAcordo, rotuloDaEtapa, rotuloDoStatus, type StatusNegociacao } from "@/lib/processos/negociacao";
import { SITUACOES_DA_ATUALIZACAO, diaEmBrasilia, situacaoDaAtualizacao } from "@/lib/processos/rec-credito";
import type { CorTriagem } from "@/lib/processos/rescisao-indireta";
import type { LinhaCarteiraTrabalhista } from "@/lib/processos/trabalhista-carteira";
import { formatarReais } from "@/lib/processos/trabalhista";
import { cn } from "@/lib/utils";
import { LogoGrupo } from "../vistagem/marcas";
import { Seletor, SeletorBusca, type OpcaoSeletor } from "../vistagem/seletor";
import { Aviso, BarraAba, Busca, Carregando, Indicador, Indicadores, Painel, Selo, Vazio, type TomSelo } from "../vistagem/ui";
import { AcessoProcessos } from "./acesso-processos";
import { PainelDeAcordos } from "./acordos-trabalhistas-painel";
import { AtualizacaoDosAutosNaLinha } from "./carteira-client";
import { BarraPreenchimento } from "./preenchimento-ui";
import { SeloDaTriagem } from "./triagem-rescisao";
import { mensagemDeErro, processosApi } from "./processos-api";

type Aba = "carteira" | "acordos";

const ABAS: { valor: Aba; rotulo: string }[] = [
  { valor: "carteira", rotulo: "Carteira" },
  { valor: "acordos", rotulo: "Acordos" },
];

/** Carteira Trabalhista, como a de Rec. Crédito: a lista dos processos da área e, numa aba, a tentativa de acordo. */
export function CarteiraTrabalhistaClient({ aba, processo = null }: { aba: Aba; processo?: string | null }) {
  return (
    <AcessoProcessos>
      <CarteiraTrabalhista abaInicial={aba} processo={processo} />
    </AcessoProcessos>
  );
}

function CarteiraTrabalhista({ abaInicial, processo }: { abaInicial: Aba; processo: string | null }) {
  const [aba, setAba] = useState<Aba>(abaInicial);
  const router = useRouter();
  const caminho = usePathname();
  const ir = (nova: Aba) => {
    setAba(nova);
    // A aba fica no endereço: voltar da ficha cai nela.
    router.replace(nova === "carteira" ? caminho : `${caminho}?aba=${nova}`, { scroll: false });
  };
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Carteira Trabalhista" className="inline-flex rounded-md border border-[#c9dde6] bg-white p-0.5">
        {ABAS.map((item) => (
          <button
            key={item.valor}
            type="button"
            role="tab"
            aria-selected={aba === item.valor}
            onClick={() => ir(item.valor)}
            className={cn(
              "flex items-center gap-1.5 rounded px-4 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]/50",
              aba === item.valor ? "bg-[#183f50] text-white" : "text-[#285f7a] hover:bg-[#e8f8f8]"
            )}
          >
            {item.valor === "carteira" ? <Scale className="size-4" aria-hidden /> : <Handshake className="size-4" aria-hidden />}
            {item.rotulo}
          </button>
        ))}
      </div>
      {aba === "carteira" ? <Carteira onIrParaAcordos={() => ir("acordos")} /> : <PainelDeAcordos processoInicial={processo} onIrParaCarteira={() => ir("carteira")} />}
    </div>
  );
}

const SITUACOES: OpcaoSeletor[] = [
  { valor: "ativos", rotulo: "Ativos" },
  { valor: "encerrados", rotulo: "Encerrados" },
];
const ATUALIZACOES: OpcaoSeletor[] = SITUACOES_DA_ATUALIZACAO.map((item) => ({ valor: item.valor, rotulo: item.rotulo }));
const SANEAMENTO: OpcaoSeletor[] = [
  { valor: "completo", rotulo: "Saneamento completo" },
  { valor: "incompleto", rotulo: "Saneamento incompleto" },
  { valor: "sem_email", rotulo: "Sem e-mail do advogado" },
  { valor: "causa_diverge", rotulo: "Soma dos pedidos ≠ valor da causa" },
];
const TRIAGENS: OpcaoSeletor[] = [
  { valor: "vermelho", rotulo: "Vermelho" },
  { valor: "amarelo", rotulo: "Amarelo" },
  { valor: "verde", rotulo: "Verde" },
  { valor: "sem_cor", rotulo: "Sem cor (revisar)" },
  { valor: "nao_lido", rotulo: "Triagem sem leitura" },
  { valor: "com_alerta", rotulo: "Com alerta (RI, tutela, audiência)" },
  { valor: "com_ri", rotulo: "Com pedido de RI" },
];
const ORDEM_COR: Record<CorTriagem, number> = { vermelho: 0, amarelo: 1, verde: 2, sem_cor: 3 };

/** O filtro "Triagem" da carteira. */
function passaNaTriagem(linha: LinhaCarteiraTrabalhista, filtro: string): boolean {
  if (!filtro) return true;
  const triagem = linha.triagem;
  if (filtro === "com_alerta") return Boolean(triagem?.alertas.length);
  if (filtro === "com_ri") return triagem?.pedidoRi === true;
  if (filtro === "nao_lido") return Boolean(triagem) && triagem?.cor === null;
  return triagem?.cor === filtro;
}

const TOM_STATUS: Record<StatusNegociacao, TomSelo> = {
  a_enviar: "neutro",
  enviado: "marca",
  respondido: "ia",
  proposta_recebida: "alerta",
  contraproposta: "alerta",
  acordo_fechado: "sucesso",
  sem_interesse: "perigo",
};

type Valor = string | number | null;
const COLUNAS: { titulo: string; valor: (linha: LinhaCarteiraTrabalhista) => Valor }[] = [
  { titulo: "Processo", valor: (linha) => linha.cnj ?? linha.ci },
  { titulo: "Triagem RI", valor: (linha) => (linha.triagem?.cor ? `${ORDEM_COR[linha.triagem.cor]}${linha.triagem.alertas.length ? "0" : "1"}` : null) },
  { titulo: "Advogado do reclamante", valor: (linha) => linha.advogadosReclamante[0]?.nome ?? null },
  { titulo: "Robô e IA", valor: (linha) => linha.autos.roboEm },
  { titulo: "Situação", valor: (linha) => `${linha.encerrado ? "1" : "0"} ${linha.fase ?? ""}` },
  { titulo: "Contrato", valor: (linha) => linha.admissao },
  { titulo: "Laudo", valor: (linha) => linha.laudo },
  { titulo: "Decisão", valor: (linha) => linha.decisao },
  { titulo: "Pedidos", valor: (linha) => linha.pedidos || null },
  { titulo: "Risco total", valor: (linha) => linha.riscoTotal },
  { titulo: "Acordo", valor: (linha) => (linha.emAcordos ? `0 ${rotuloDoStatus(linha.negociacao)}` : "1") },
  { titulo: "Saneamento", valor: (linha) => linha.saneamento.percentual },
];

function compararValores(a: Valor, b: Valor, sentido: 1 | -1): number {
  if (a === null || a === "") return b === null || b === "" ? 0 : 1;
  if (b === null || b === "") return -1;
  const resultado = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "pt-BR", { numeric: true });
  return resultado * sentido;
}

const br = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);
const real = (valor: number | null) => (valor === null ? "—" : formatarReais(valor));

function Carteira({ onIrParaAcordos }: { onIrParaAcordos: () => void }) {
  const [linhas, setLinhas] = useState<LinhaCarteiraTrabalhista[] | null>(null);
  // Processos marcados para ir para acordos (passo 1 da esteira).
  const [marcados, setMarcados] = useState<string[]>([]);
  const [incluindo, setIncluindo] = useState(false);
  const [incluidos, setIncluidos] = useState(0);
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [busca, setBusca] = useState("");
  const [grupo, setGrupo] = useState("");
  const [advogado, setAdvogado] = useState("");
  const [situacao, setSituacao] = useState("");
  const [atualizacao, setAtualizacao] = useState("");
  const [saneamento, setSaneamento] = useState("");
  const [triagem, setTriagem] = useState("");
  const [baixandoRelatorio, setBaixandoRelatorio] = useState(false);
  const [ordem, setOrdem] = useState<{ coluna: string; sentido: 1 | -1 } | null>(null);
  const [baixando, setBaixando] = useState(false);
  const [atualizando, setAtualizando] = useState(false);

  useEffect(() => {
    let ativo = true;
    processosApi.get<{ linhas: LinhaCarteiraTrabalhista[] }>("/trabalhista").then(
      (resposta) => {
        if (!ativo) return;
        setLinhas(resposta.linhas);
        setErro("");
      },
      (falha: unknown) => {
        if (ativo) setErro(mensagemDeErro(falha));
      }
    );
    return () => {
      ativo = false;
    };
  }, [tentativa]);

  const todas = useMemo(() => linhas ?? [], [linhas]);
  const hoje = diaEmBrasilia(new Date());
  // Enquanto o robô ou a IA trabalham em algum processo, a carteira se recarrega sozinha a cada 30 s.
  const trabalhando = todas.some((linha) => situacaoDaAtualizacao(linha.autos, hoje) === "em_andamento");
  useEffect(() => {
    if (!trabalhando) return;
    const relogio = window.setInterval(() => setTentativa((atual) => atual + 1), 30_000);
    return () => window.clearInterval(relogio);
  }, [trabalhando]);

  const contar = (filtro: (linha: LinhaCarteiraTrabalhista) => boolean) => todas.filter(filtro).length;
  const opcoesGrupo: OpcaoSeletor[] = [...new Set(todas.map((linha) => linha.grupoCliente).filter((valor): valor is string => Boolean(valor)))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"))
    .map((valor) => ({ valor, rotulo: valor, contagem: contar((linha) => linha.grupoCliente === valor) }));
  const opcoesAdvogado: OpcaoSeletor[] = [...new Set(todas.map((linha) => linha.advogadoResponsavel).filter((valor): valor is string => Boolean(valor)))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"))
    .map((valor) => ({ valor, rotulo: valor, contagem: contar((linha) => linha.advogadoResponsavel === valor) }));

  const filtradas = useMemo(() => {
    const digitos = busca.replace(/\D/g, "");
    const termo = busca.trim().toLowerCase();
    return todas.filter((linha) => {
      if (grupo && linha.grupoCliente !== grupo) return false;
      if (advogado && linha.advogadoResponsavel !== advogado) return false;
      if (situacao === "ativos" && linha.encerrado) return false;
      if (situacao === "encerrados" && !linha.encerrado) return false;
      if (atualizacao && situacaoDaAtualizacao(linha.autos, hoje) !== atualizacao) return false;
      if (saneamento === "completo" && linha.saneamento.percentual < 100) return false;
      if (saneamento === "incompleto" && linha.saneamento.percentual >= 100) return false;
      if (saneamento === "sem_email" && linha.advogadosReclamante.some((item) => item.emails.length)) return false;
      if (saneamento === "causa_diverge" && linha.pedidosConferemComACausa !== false) return false;
      if (!passaNaTriagem(linha, triagem)) return false;
      if (!termo) return true;
      if (digitos.length >= 4 && ((linha.cnj ?? "").replace(/\D/g, "").includes(digitos) || (linha.ci ?? "").includes(digitos))) return true;
      return [linha.reclamante, linha.cliente, linha.advogadoResponsavel, ...linha.advogadosReclamante.map((item) => item.nome)].some((campo) => campo?.toLowerCase().includes(termo));
    });
  }, [todas, busca, grupo, advogado, situacao, atualizacao, saneamento, triagem, hoje]);

  const ordenadas = useMemo(() => {
    const coluna = ordem ? COLUNAS.find((item) => item.titulo === ordem.coluna) : null;
    if (!coluna || !ordem) return filtradas;
    return [...filtradas].sort((a, b) => compararValores(coluna.valor(a), coluna.valor(b), ordem.sentido));
  }, [filtradas, ordem]);
  const ordenarPor = (titulo: string) =>
    setOrdem((atual) => (atual?.coluna !== titulo ? { coluna: titulo, sentido: 1 } : atual.sentido === 1 ? { coluna: titulo, sentido: -1 } : null));

  if (!linhas && !erro) return <Carregando rotulo="Montando a carteira trabalhista" />;

  const risco = filtradas.reduce((total, linha) => total + (linha.riscoTotal ?? 0), 0);
  const comRisco = filtradas.filter((linha) => linha.riscoTotal !== null).length;
  const saneados = filtradas.filter((linha) => linha.saneamento.percentual >= 100).length;
  const mediaSaneamento = filtradas.length ? Math.round(filtradas.reduce((total, linha) => total + linha.saneamento.percentual, 0) / filtradas.length) : 0;
  const semEmail = filtradas.filter((linha) => !linha.advogadosReclamante.some((item) => item.emails.length)).length;
  const fechados = filtradas.filter((linha) => linha.negociacao === "acordo_fechado").length;
  const emConversa = filtradas.filter((linha) => ["respondido", "proposta_recebida", "contraproposta"].includes(linha.negociacao)).length;
  const filtrado = Boolean(busca || grupo || advogado || situacao || atualizacao || saneamento || triagem);
  // Triagem de rescisão indireta: só aparece com a migration aplicada (a linha traz a triagem).
  const comTriagem = todas.some((linha) => linha.triagem);
  const porCor = (cor: CorTriagem) => filtradas.filter((linha) => linha.triagem?.cor === cor).length;
  const semLeitura = filtradas.filter((linha) => linha.triagem && linha.triagem.cor === null).length;
  const comAlerta = filtradas.filter((linha) => linha.triagem?.alertas.length).length;
  const alternarTriagem = (valor: string) => setTriagem((atual) => (atual === valor ? "" : valor));

  async function atualizarAutos() {
    setAtualizando(true);
    setErro("");
    setFeito("");
    try {
      const { resultado } = await processosApi.post<{ resultado: { pedidos: number; emAndamento: number; semRobo: number; semArea?: number } }>("/autos/atualizar", { ids: filtradas.map((linha) => linha.id) });
      setFeito(
        [
          `${resultado.pedidos} processo${resultado.pedidos === 1 ? "" : "s"} na fila do robô para atualizar os autos.`,
          resultado.emAndamento ? `${resultado.emAndamento} já estava${resultado.emAndamento === 1 ? "" : "m"} na fila.` : "",
          resultado.semRobo ? `${resultado.semRobo} sem robô para o tribunal (ou em segredo de justiça): anexe o PDF na ficha.` : "",
          resultado.semArea ? `${resultado.semArea} sem área no cadastro ficaram de fora: defina a área antes (ela paga a leitura pela IA).` : "",
        ]
          .filter(Boolean)
          .join(" ")
      );
      setTentativa((atual) => atual + 1);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setAtualizando(false);
    }
  }

  const marcaveis = ordenadas.filter((linha) => !linha.emAcordos);
  const todosMarcados = marcaveis.length > 0 && marcaveis.every((linha) => marcados.includes(linha.id));
  const marcar = (id: string, sim: boolean) => setMarcados((atual) => (sim ? [...new Set([...atual, id])] : atual.filter((item) => item !== id)));

  async function enviarParaAcordos() {
    setIncluindo(true);
    setErro("");
    setFeito("");
    setIncluidos(0);
    try {
      const resultado = await processosApi.post<{ incluidos: number }>("/acordos-trabalhistas", { acao: "incluir", processoIds: marcados });
      setIncluidos(resultado.incluidos);
      setMarcados([]);
      setTentativa((atual) => atual + 1);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setIncluindo(false);
    }
  }

  async function baixarRelatorio() {
    setBaixandoRelatorio(true);
    try {
      await processosApi.baixarRelatorioRescisao(filtrado ? filtradas.map((linha) => linha.id) : null, grupo || null);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setBaixandoRelatorio(false);
    }
  }

  async function baixar() {
    setBaixando(true);
    try {
      await processosApi.baixarCarteiraTrabalhista(filtrado ? filtradas.map((linha) => linha.id) : null);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setBaixando(false);
    }
  }

  return (
    <div className="space-y-4">
      <Indicadores>
        <Indicador icone={Scale} rotulo="Risco total" valor={formatarReais(risco)}>
          {comRisco} de {filtradas.length} processo{filtradas.length === 1 ? "" : "s"} com risco calculado
        </Indicador>
        <Indicador icone={ClipboardCheck} rotulo="Saneamento" valor={`${mediaSaneamento}%`} tom={mediaSaneamento >= 100 ? "sucesso" : "neutro"} ativo={saneamento === "incompleto"} onClick={() => setSaneamento((atual) => (atual === "incompleto" ? "" : "incompleto"))}>
          {saneados} completo{saneados === 1 ? "" : "s"} · {filtradas.length - saneados} por completar
        </Indicador>
        <Indicador icone={TriangleAlert} rotulo="Sem e-mail do advogado" valor={semEmail} tom={semEmail ? "alerta" : "sucesso"} ativo={saneamento === "sem_email"} onClick={() => setSaneamento((atual) => (atual === "sem_email" ? "" : "sem_email"))}>
          precisam do e-mail para o acordo
        </Indicador>
        <Indicador icone={Handshake} rotulo="Acordos fechados" valor={fechados} tom={fechados ? "sucesso" : "neutro"}>
          {emConversa} em conversa
        </Indicador>
      </Indicadores>

      {comTriagem ? (
        <Indicadores className="lg:grid-cols-5">
          <Indicador icone={OctagonAlert} rotulo="Triagem RI: vermelho" valor={porCor("vermelho")} tom={porCor("vermelho") ? "perigo" : "neutro"} ativo={triagem === "vermelho"} onClick={() => alternarTriagem("vermelho")} dica="Estabilidade, doença, acidente, gestação, afastamento INSS, RI procedente ou tutela de RI deferida">
            estabilidade ou RI reconhecida
          </Indicador>
          <Indicador icone={TriangleAlert} rotulo="Amarelo" valor={porCor("amarelo")} tom={porCor("amarelo") ? "alerta" : "neutro"} ativo={triagem === "amarelo"} onClick={() => alternarTriagem("amarelo")} dica="Assédio, dano moral ou discriminação; ou alínea diversa de d/g e continua trabalhando">
            assédio/dano moral ou §3º
          </Indicador>
          <Indicador icone={CircleCheck} rotulo="Verde" valor={porCor("verde")} tom={porCor("verde") ? "sucesso" : "neutro"} ativo={triagem === "verde"} onClick={() => alternarTriagem("verde")} dica="RI só em d/g e demais pedidos patrimoniais">
            RI só em d/g, pedidos patrimoniais
          </Indicador>
          <Indicador icone={CircleHelp} rotulo="Sem cor (revisar)" valor={porCor("sem_cor")} ativo={triagem === "sem_cor"} onClick={() => alternarTriagem("sem_cor")} dica="Nenhuma regra se aplica: revisão humana">
            {semLeitura} sem leitura dos autos
          </Indicador>
          <Indicador icone={BellRing} rotulo="Alertas" valor={comAlerta} tom={comAlerta ? "alerta" : "neutro"} ativo={triagem === "com_alerta"} onClick={() => alternarTriagem("com_alerta")} dica="RI julgada ou tutela decidida nos últimos dias; audiência ou ato nos próximos 7 dias">
            RI julgada, tutela, audiência
          </Indicador>
        </Indicadores>
      ) : null}

      {feito ? <Aviso tom="sucesso">{feito}</Aviso> : null}
      {incluidos ? (
        <Aviso
          tom="sucesso"
          acao={
            <Button size="sm" className="-my-1 shrink-0" onClick={onIrParaAcordos}>
              Ir para Acordos <ArrowRight />
            </Button>
          }
        >
          {incluidos} processo{incluidos === 1 ? "" : "s"} em acordos. O próximo passo é na aba Acordos: conferir o advogado do reclamante e enviar o e-mail.
        </Aviso>
      ) : null}
      {marcados.length ? (
        <div className="fixed bottom-4 left-1/2 z-40 flex w-[min(44rem,calc(100vw-2rem))] -translate-x-1/2 flex-wrap items-center gap-3 rounded-xl border border-[#183f50] bg-[#183f50] px-4 py-2.5 text-sm text-white shadow-2xl">
          <Handshake className="size-4 shrink-0" aria-hidden />
          <span>
            <strong className="tabular-nums">{marcados.length}</strong> processo{marcados.length === 1 ? "" : "s"} marcado{marcados.length === 1 ? "" : "s"} para acordos
          </span>
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => setMarcados([])} disabled={incluindo}>
              <X /> Desmarcar
            </Button>
            <Button size="sm" className="bg-white text-[#183f50] hover:bg-white/90" onClick={() => void enviarParaAcordos()} disabled={incluindo}>
              {incluindo ? <LoaderCircle className="animate-spin" /> : <Handshake />} Enviar para acordos
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          <strong className="font-medium text-[#285f7a]">Acordos, passo 1:</strong> marque na primeira coluna os processos que vão para acordo e clique em &quot;Enviar para acordos&quot;. Depois, na aba Acordos, confira o advogado e envie o e-mail.
        </p>
      )}
      {erro ? (
        <Aviso
          tom="erro"
          acao={
            <Button size="sm" variant="outline" className="-my-1 shrink-0" onClick={() => setTentativa((atual) => atual + 1)}>
              <RefreshCw /> Tentar de novo
            </Button>
          }
        >
          {erro}
        </Aviso>
      ) : null}

      <BarraAba
        resumo={
          <span>
            <strong className="font-semibold tabular-nums text-foreground">{filtradas.length}</strong> {filtradas.length === 1 ? "processo" : "processos"}
          </span>
        }
      >
        <Busca value={busca} onChange={(evento) => setBusca(evento.target.value)} placeholder="CNJ, CI, reclamante, cliente ou advogado" aria-label="Buscar processo" />
        {opcoesGrupo.length > 1 ? <SeletorBusca valor={grupo} onChange={setGrupo} opcoes={opcoesGrupo} todos={{ rotulo: "Todos os grupos" }} rotulo="Grupo do cliente" className="sm:w-52" /> : null}
        <SeletorBusca valor={advogado} onChange={setAdvogado} opcoes={opcoesAdvogado} todos={{ rotulo: "Todos os advogados" }} rotulo="Advogado responsável" className="sm:w-56" />
        <Seletor valor={situacao} onChange={setSituacao} opcoes={SITUACOES} todos={{ rotulo: "Ativos e encerrados" }} rotulo="Situação" className="sm:w-48" />
        <Seletor valor={atualizacao} onChange={setAtualizacao} opcoes={ATUALIZACOES} todos={{ rotulo: "Toda atualização" }} rotulo="Atualização dos autos" className="sm:w-56" />
        <Seletor valor={saneamento} onChange={setSaneamento} opcoes={SANEAMENTO} todos={{ rotulo: "Todo saneamento" }} rotulo="Saneamento" className="sm:w-56" />
        {comTriagem ? <Seletor valor={triagem} onChange={setTriagem} opcoes={TRIAGENS} todos={{ rotulo: "Toda triagem" }} rotulo="Triagem" className="sm:w-56" /> : null}
        <Button variant="outline" onClick={() => void atualizarAutos()} disabled={atualizando || !filtradas.length} title="Pede ao robô os autos dos processos filtrados: só o que entrou desde o último download, e a IA lê só o novo">
          {atualizando ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} Atualizar autos ({filtradas.length})
        </Button>
        <Button variant="outline" onClick={() => void baixar()} disabled={baixando || !filtradas.length}>
          {baixando ? <LoaderCircle className="animate-spin" /> : <FileSpreadsheet />} Excel
        </Button>
        {comTriagem ? (
          <Button
            variant="outline"
            onClick={() => void baixarRelatorio()}
            disabled={baixandoRelatorio || !filtradas.length}
            title="Relatório de rescisão indireta (.xlsx): colunas A–S lidas nos autos, T–V para o cliente, resumo e legenda. Sai com os filtros da tela (e o grupo escolhido)."
          >
            {baixandoRelatorio ? <LoaderCircle className="animate-spin" /> : <FileWarning />} Relatório de RI
          </Button>
        ) : null}
      </BarraAba>

      <Painel>
        {!todas.length ? (
          <Vazio icone={FolderSearch} titulo="Nenhum processo da área Trabalhista no cadastro" />
        ) : !filtradas.length ? (
          <Vazio icone={SearchX} titulo="Nenhum processo com esses filtros" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[96rem] text-left text-sm">
              <thead className="border-b border-[#e6eef0] bg-[#f7fbfc] text-xs font-medium text-muted-foreground">
                <tr>
                  <th scope="col" className="w-10 px-3 py-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-[#183f50]"
                      aria-label="Marcar todos os processos da lista para acordos"
                      title="Marcar os processos da lista (os que ainda não estão em acordos)"
                      checked={todosMarcados}
                      disabled={!marcaveis.length}
                      onChange={(evento) => setMarcados(evento.target.checked ? marcaveis.map((linha) => linha.id) : [])}
                    />
                  </th>
                  {COLUNAS.map(({ titulo }) => {
                    const ativa = ordem?.coluna === titulo ? ordem : null;
                    const Seta = !ativa ? ArrowUpDown : ativa.sentido === 1 ? ArrowUp : ArrowDown;
                    return (
                      <th key={titulo} scope="col" className="whitespace-nowrap px-3 py-2 font-medium" aria-sort={!ativa ? "none" : ativa.sentido === 1 ? "ascending" : "descending"}>
                        <button type="button" onClick={() => ordenarPor(titulo)} className={cn("inline-flex items-center gap-1 hover:text-[#10293a]", ativa && "text-[#10293a]")}>
                          {titulo}
                          <Seta className={cn("size-3.5", !ativa && "opacity-40")} aria-hidden />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6eef0] align-top">
                {ordenadas.map((linha) => (
                  <tr key={linha.id} className={cn("hover:bg-[#f6fafb]", marcados.includes(linha.id) && "bg-[#eef6f8]")}>
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        className="size-4 accent-[#183f50] disabled:opacity-30"
                        aria-label={`Marcar ${linha.cnj ?? linha.ci ?? "processo"} para acordos`}
                        title={linha.emAcordos ? "Já está em acordos" : "Marcar para enviar para acordos"}
                        checked={marcados.includes(linha.id)}
                        disabled={linha.emAcordos}
                        onChange={(evento) => marcar(linha.id, evento.target.checked)}
                      />
                    </td>
                    <td className="min-w-[16rem] px-3 py-2.5">
                      <Link href={`/operacoes-legais/processos/${linha.id}?de=trabalhista`} className="flex min-w-0 max-w-[24rem] items-start gap-2.5 hover:underline">
                        <LogoGrupo grupo={linha.grupoCliente} tamanho="md" />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold tabular-nums text-[#10293a]">{linha.cnj ?? "Sem número CNJ"}</span>
                          <span className="line-clamp-2 text-xs text-muted-foreground" title={linha.reclamante ?? undefined}>
                            CI {linha.ci ?? "—"} · {linha.reclamante ?? "reclamante não cadastrado"}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="min-w-[10rem] max-w-[16rem] px-3 py-2.5 text-xs">
                      {linha.triagem ? (
                        <>
                          <SeloDaTriagem cor={linha.triagem.cor} motivos={linha.triagem.motivos} />
                          {linha.triagem.alertas.map((alerta) => (
                            <p key={alerta.tipo} className="mt-1 flex items-start gap-1 font-medium text-amber-800">
                              <BellRing className="mt-0.5 size-3 shrink-0" aria-hidden /> {alerta.texto}
                            </p>
                          ))}
                        </>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="min-w-[13rem] max-w-[18rem] px-3 py-2.5 text-xs">
                      {linha.advogadosReclamante.length ? (
                        <ul className="space-y-1">
                          {linha.advogadosReclamante.map((item) => (
                            <li key={item.nome}>
                              <span className="font-medium text-foreground">{item.nome}</span>
                              {item.oab ? <span className="text-muted-foreground"> · OAB {item.oab}</span> : null}
                              <p className={item.emails.length ? "break-all text-muted-foreground" : "text-amber-700"}>{item.emails.join(", ") || "sem e-mail"}</p>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className="text-amber-700">não cadastrado</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs">
                      <AtualizacaoDosAutosNaLinha autos={linha.autos} hoje={hoje} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <Selo tom={linha.encerrado ? "neutro" : "marca"}>{linha.encerrado ? "Encerrado" : "Ativo"}</Selo>
                      {linha.fase ? <p className="mt-1 text-xs text-muted-foreground">{linha.fase}</p> : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs">
                      {linha.admissao || linha.termino ? (
                        <p className="tabular-nums">
                          {br(linha.admissao) ?? "?"} a {br(linha.termino) ?? "?"}
                        </p>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                      {linha.tipoTermino ? <p className="text-muted-foreground">{linha.tipoTermino}</p> : null}
                      {linha.afastamentos ? <p className="text-muted-foreground">{linha.afastamentos} afastamento{linha.afastamentos === 1 ? "" : "s"} INSS</p> : null}
                    </td>
                    <td className="px-3 py-2.5 text-xs">{linha.laudo ?? <span className="text-muted-foreground">—</span>}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs">
                      {linha.decisao ?? <span className="text-muted-foreground">—</span>}
                      {linha.transito ? <p className="text-muted-foreground">trânsito {br(linha.transito)}</p> : null}
                      {linha.prescricao ? <p className="max-w-[14rem] whitespace-normal text-muted-foreground">Prescrição: {linha.prescricao}</p> : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs tabular-nums">
                      {linha.pedidos ? (
                        <>
                          {linha.pedidos} pedido{linha.pedidos === 1 ? "" : "s"}
                          <p className={linha.pedidosDeferidos ? "text-red-700" : "text-muted-foreground"}>{linha.pedidosDeferidos} com condenação</p>
                          {linha.pedidosConferemComACausa === false && linha.diferencaDaCausa !== null ? (
                            <p
                              className="flex items-center gap-1 text-amber-800"
                              title={`Soma dos pedidos ${real(linha.somaDosPedidos)} x valor da causa ${real(linha.valorDaCausa)} (só aviso)`}
                            >
                              <TriangleAlert className="size-3" aria-hidden /> ≠ causa ({real(Math.abs(linha.diferencaDaCausa))})
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                      <span className="font-medium text-[#10293a]">{real(linha.riscoTotal)}</span>
                      {linha.riscoValor !== null ? (
                        <p className="text-xs text-muted-foreground">
                          {real(linha.riscoValor)} + {real(linha.riscoReflexos)}
                        </p>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {linha.emAcordos ? (
                        <>
                          <Selo tom={TOM_STATUS[linha.negociacao]} icone={Handshake} titulo={rotuloDoStatus(linha.negociacao)}>
                            {rotuloDaEtapa(etapaDoAcordo(linha.negociacao))}
                          </Selo>
                          <p className="mt-1 text-[11px] text-muted-foreground">em acordos</p>
                        </>
                      ) : (
                        <span className="text-xs text-muted-foreground">fora de acordos</span>
                      )}
                      {linha.valorMaximoCliente !== null ? <p className="mt-1 text-xs tabular-nums text-muted-foreground">máx. {real(linha.valorMaximoCliente)}</p> : null}
                    </td>
                    <td className="min-w-[11rem] px-3 py-2.5">
                      <BarraPreenchimento feitos={linha.saneamento.feitos} total={linha.saneamento.total} percentual={linha.saneamento.percentual} />
                      {linha.saneamento.faltando.length ? (
                        <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground" title={linha.saneamento.faltando.join("\n")}>
                          Falta: {linha.saneamento.faltando.join(", ")}
                        </p>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Painel>
    </div>
  );
}
