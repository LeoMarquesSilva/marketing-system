"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  FileSpreadsheet,
  FileText,
  FileUp,
  Handshake,
  History,
  LoaderCircle,
  Mail,
  MailCheck,
  MailSearch,
  PencilLine,
  RefreshCw,
  Scale,
  Send,
  Settings2,
  Sparkles,
  UserCheck,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ETAPAS_DO_ACORDO,
  STATUS_NEGOCIACAO,
  agruparPorAdvogado,
  comCopiaObrigatoria,
  etapaDoAcordo,
  gerarEml,
  nomeLegivel,
  montarEmailDeAcordo,
  rotuloDaEtapa,
  rotuloDoStatus,
  saudacaoPelaHora,
  type EtapaDoAcordo,
  type EventoNegociacao,
  type GrupoDeAdvogado,
  type LinhaNegociacao,
  type Negociacao,
  type StatusNegociacao,
} from "@/lib/processos/negociacao";
import type { AutosDoProcesso, DocumentoAutos } from "@/lib/processos/autos-types";
import type { PedidoTrabalhista } from "@/lib/processos/trabalhista";
import { RESULTADOS_PEDIDO } from "@/lib/processos/trabalhista-opcoes";
import type { ConfiguracaoDosAcordos, PainelDeNegociacao, ResultadoImportacao } from "@/lib/processos/negociacao-server";
import type { ResultadoDaConferencia } from "@/lib/processos/negociacao-conversa-server";
import { formatarReais } from "@/lib/processos/trabalhista";
import { cn } from "@/lib/utils";
import { CampoData } from "../vistagem/campo-data";
import { DialogoAcao } from "../vistagem/dialogo-acao";
import { Seletor, type OpcaoSeletor } from "../vistagem/seletor";
import { Aviso, Busca, Campo, Carregando, Painel, PainelTopo, Selo, Vazio, type TomSelo } from "../vistagem/ui";
import { CompositorDeEmail, ConversaDoAcordo, DialogoConfiguracaoDoEnvio, ResumoDoEnvio, listaDeEmails } from "./acordos-conversa";
import { abrirAutos, formatarDataHora, mensagemDeErro, processosApi } from "./processos-api";
import { VisualizadorAutos } from "./visualizador-autos";

const BASE = "/acordos-trabalhistas";

const TOM_STATUS: Record<StatusNegociacao, TomSelo> = {
  a_enviar: "neutro",
  enviado: "marca",
  respondido: "ia",
  proposta_recebida: "alerta",
  contraproposta: "alerta",
  acordo_fechado: "sucesso",
  sem_interesse: "perigo",
};

const real = (valor: number | null) => (valor === null ? "—" : formatarReais(valor));
const dia = (iso: string | null) => (iso ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(iso)) : "");

type Dialogo =
  | { tipo: "email"; grupo: GrupoDeAdvogado; processoIds: string[] }
  | { tipo: "negociacao"; linha: LinhaNegociacao }
  | { tipo: "configuracao" }
  | { tipo: "retirar"; linhas: LinhaNegociacao[] }
  | null;

const ICONE_DA_ETAPA: Record<EtapaDoAcordo, LucideIcon> = { preparar: Send, aguardando: MailCheck, negociando: Handshake, encerrado: CheckCheck };

/**
 * Aba Acordos da Carteira Trabalhista, em esteira: os processos que a advogada mandou para acordos (pela Carteira ou
 * pela ficha) passam por Preparar e enviar → Aguardando resposta → Em negociação → Encerrados. Em cada etapa, os
 * processos ficam agrupados pelo advogado do reclamante (um e-mail por advogado, com os processos dele).
 */
export function PainelDeAcordos({
  atualizacao = 0,
  processoInicial = null,
  onIrParaCarteira,
}: {
  atualizacao?: number;
  /** Processo a abrir (vindo da ficha): abre a negociação dele na etapa em que está. */
  processoInicial?: string | null;
  onIrParaCarteira?: () => void;
}) {
  const [dados, setDados] = useState<PainelDeNegociacao | null>(null);
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [busca, setBusca] = useState("");
  const [etapa, setEtapa] = useState<EtapaDoAcordo>("preparar");
  const [grupoCliente, setGrupoCliente] = useState("");
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [baixando, setBaixando] = useState(false);
  const [importando, setImportando] = useState(false);
  const [conferindo, setConferindo] = useState(false);
  const [avisoConversa, setAvisoConversa] = useState("");
  const [confirmando, setConfirmando] = useState("");
  const [retirando, setRetirando] = useState(false);
  // Em "Preparar e enviar", todo processo do advogado vem marcado; a advogada desmarca o que não vai no e-mail.
  const [desmarcados, setDesmarcados] = useState<string[]>([]);
  const arquivo = useRef<HTMLInputElement>(null);
  const conferiuAoAbrir = useRef(false);
  const abriuInicial = useRef(false);

  useEffect(() => {
    let ativo = true;
    processosApi.get<PainelDeNegociacao>(BASE).then(
      (resposta) => {
        if (!ativo) return;
        setDados(resposta);
        setErro("");
      },
      (falha: unknown) => {
        if (ativo) setErro(mensagemDeErro(falha));
      }
    );
    return () => {
      ativo = false;
    };
  }, [tentativa, atualizacao]);

  // Ao abrir, uma conferência das respostas na caixa (sem travar a tela); a pessoa confere de novo pelo botão.
  useEffect(() => {
    if (!dados || conferiuAoAbrir.current) return;
    conferiuAoAbrir.current = true;
    void conferirRespostas(true);
  }, [dados]);

  // Vindo da ficha: a etapa do processo e a negociação dele abertas.
  useEffect(() => {
    if (!dados || !processoInicial || abriuInicial.current) return;
    abriuInicial.current = true;
    const linha = dados.linhas.find((item) => item.processoId === processoInicial);
    if (!linha) return;
    setEtapa(etapaDoAcordo(linha.negociacao.status));
    setDialogo({ tipo: "negociacao", linha });
  }, [dados, processoInicial]);

  const todas = useMemo(() => dados?.linhas ?? [], [dados]);
  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = busca.replace(/\D/g, "");
    return todas.filter((linha) => {
      if (grupoCliente && linha.grupoCliente !== grupoCliente) return false;
      if (!termo) return true;
      if (digitos.length >= 4 && ((linha.cnj ?? "").replace(/\D/g, "").includes(digitos) || (linha.ci ?? "").includes(digitos))) return true;
      return [linha.reclamante, linha.cliente, ...linha.advogados.map((item) => item.nome), ...linha.advogados.flatMap((item) => item.emails)].some((campo) => campo?.toLowerCase().includes(termo));
    });
  }, [todas, busca, grupoCliente]);
  const daEtapa = useMemo(() => filtradas.filter((linha) => etapaDoAcordo(linha.negociacao.status) === etapa), [filtradas, etapa]);
  const grupos = useMemo(() => agruparPorAdvogado(daEtapa), [daEtapa]);

  if (!dados && !erro) return <Carregando rotulo="Carregando os acordos trabalhistas" />;

  const contarEtapa = (valor: EtapaDoAcordo) => filtradas.filter((linha) => etapaDoAcordo(linha.negociacao.status) === valor).length;
  const somaRisco = daEtapa.reduce((total, linha) => total + (linha.riscoTotal ?? 0), 0);
  const somaMaximo = daEtapa.reduce((total, linha) => total + (linha.negociacao.valorMaximoCliente ?? 0), 0);
  const opcoesGrupo: OpcaoSeletor[] = [...new Set(todas.map((linha) => linha.grupoCliente).filter((valor): valor is string => Boolean(valor)))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"))
    .map((valor) => ({ valor, rotulo: valor, contagem: todas.filter((linha) => linha.grupoCliente === valor).length }));
  const marcadosDoGrupo = (grupo: GrupoDeAdvogado) => grupo.linhas.filter((linha) => !desmarcados.includes(linha.processoId)).map((linha) => linha.processoId);

  async function conferirRespostas(silencioso = false) {
    setConferindo(true);
    if (!silencioso) setAvisoConversa("");
    try {
      const resultado = await processosApi.post<ResultadoDaConferencia>(`${BASE}/respostas`, {});
      if (resultado.novas) setTentativa((atual) => atual + 1);
      const resumo = resultado.novas
        ? `${resultado.novas} e-mail${resultado.novas === 1 ? "" : "s"} novo${resultado.novas === 1 ? "" : "s"} nas conversas${resultado.respondidos ? `; ${resultado.respondidos} processo${resultado.respondidos === 1 ? "" : "s"} passou${resultado.respondidos === 1 ? "" : "aram"} para Em negociação` : ""}.`
        : silencioso
          ? ""
          : resultado.conversas
            ? `Nada novo nas ${resultado.conversas} conversa${resultado.conversas === 1 ? "" : "s"} acompanhada${resultado.conversas === 1 ? "" : "s"}.`
            : "Nenhuma conversa acompanhada ainda: os e-mails enviados pelo Outlook entram aqui.";
      setAvisoConversa([resultado.aviso, resumo].filter(Boolean).join(" "));
    } catch (falha) {
      if (!silencioso) setAvisoConversa(mensagemDeErro(falha));
    } finally {
      setConferindo(false);
    }
  }

  /** Aprova as sugestões da leitura que trazem os advogados do grupo: eles entram nas partes de cada processo. */
  async function confirmarAdvogados(grupo: GrupoDeAdvogado) {
    const ids = [...new Set(grupo.advogados.flatMap((item) => item.sugestaoIds ?? []))];
    if (!ids.length) return;
    setConfirmando(grupo.chave);
    setErro("");
    setFeito("");
    let aprovados = 0;
    try {
      for (const id of ids) {
        await processosApi.post(`/autos/sugestoes/${id}`, { acao: "aprovar" });
        aprovados += 1;
      }
      setFeito(`${aprovados} advogado${aprovados === 1 ? "" : "s"} confirmado${aprovados === 1 ? "" : "s"} nas partes dos processos.`);
    } catch (falha) {
      setErro(`${aprovados ? `${aprovados} confirmado${aprovados === 1 ? "" : "s"}; ` : ""}${mensagemDeErro(falha)}`);
    } finally {
      setConfirmando("");
      setTentativa((atual) => atual + 1);
    }
  }

  async function retirar(linhas: LinhaNegociacao[]) {
    setRetirando(true);
    setErro("");
    setFeito("");
    try {
      const resultado = await processosApi.post<{ retirados: number }>(BASE, { acao: "retirar", processoIds: linhas.map((linha) => linha.processoId) });
      setDialogo(null);
      setFeito(`${resultado.retirados} processo${resultado.retirados === 1 ? "" : "s"} saiu de acordos. A negociação e o histórico ficam guardados; dá para incluir de novo pela Carteira ou pela ficha.`);
      setTentativa((atual) => atual + 1);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
      setDialogo(null);
    } finally {
      setRetirando(false);
    }
  }

  function atualizarConfiguracao(configuracao: ConfiguracaoDosAcordos) {
    setDados((atual) => (atual ? { ...atual, configuracao, remetente: configuracao.remetente ?? atual.remetente } : atual));
  }

  function atualizarLinha(processoId: string, negociacao: Negociacao) {
    setDados((atual) => (atual ? { ...atual, linhas: atual.linhas.map((linha) => (linha.processoId === processoId ? { ...linha, negociacao } : linha)) } : atual));
  }

  async function baixar() {
    setBaixando(true);
    setErro("");
    try {
      await processosApi.baixarAcordosTrabalhistas(filtradas.map((linha) => linha.processoId));
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setBaixando(false);
    }
  }

  async function importar(escolhido: File | undefined) {
    if (!escolhido) return;
    setImportando(true);
    setErro("");
    setFeito("");
    try {
      const resultado = await processosApi.importarAcordosTrabalhistas<ResultadoImportacao>(escolhido);
      setFeito(
        [
          `Planilha lida: ${resultado.lidos} linha${resultado.lidos === 1 ? "" : "s"} com valor, ${resultado.atualizados} processo${resultado.atualizados === 1 ? "" : "s"} atualizado${resultado.atualizados === 1 ? "" : "s"}.`,
          resultado.semProcesso.length ? `${resultado.semProcesso.length} número${resultado.semProcesso.length === 1 ? "" : "s"} não ${resultado.semProcesso.length === 1 ? "está" : "estão"} entre os processos trabalhistas.` : "",
          resultado.avisos.slice(0, 5).join(" "),
        ]
          .filter(Boolean)
          .join(" ")
      );
      setTentativa((atual) => atual + 1);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setImportando(false);
      if (arquivo.current) arquivo.current.value = "";
    }
  }

  const descricaoDaEtapa = ETAPAS_DO_ACORDO.find((item) => item.valor === etapa)?.descricao ?? "";

  return (
    <div className="space-y-4">
      {/* A esteira: cada etapa com quantos processos estão nela; clicar mostra os processos da etapa. */}
      <nav aria-label="Etapas dos acordos" className="rounded-xl border border-[#cfe0e4] bg-white p-2 shadow-sm">
        <ol className="grid gap-1 sm:grid-cols-2 lg:grid-cols-4">
          {ETAPAS_DO_ACORDO.map((item, indice) => {
            const Icone = ICONE_DA_ETAPA[item.valor];
            const ativa = etapa === item.valor;
            const quantos = contarEtapa(item.valor);
            return (
              <li key={item.valor} className="relative">
                <button
                  type="button"
                  onClick={() => setEtapa(item.valor)}
                  aria-current={ativa ? "step" : undefined}
                  className={cn(
                    "flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors",
                    ativa ? "bg-[#183f50] text-white" : "hover:bg-[#f2f8f9]"
                  )}
                >
                  <span
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                      ativa ? "bg-white text-[#183f50]" : "bg-[#e8f1f4] text-[#285f7a]"
                    )}
                  >
                    {indice + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      <Icone className="size-3.5 shrink-0" aria-hidden /> {item.rotulo}
                    </span>
                    <span className={cn("block text-xs", ativa ? "text-white/80" : "text-muted-foreground")}>
                      {quantos} processo{quantos === 1 ? "" : "s"}
                    </span>
                  </span>
                </button>
                {indice < ETAPAS_DO_ACORDO.length - 1 ? (
                  <ChevronRight className="absolute -right-2.5 top-1/2 z-10 hidden size-4 -translate-y-1/2 text-[#9fbcc6] lg:block" aria-hidden />
                ) : null}
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Os autos abrem aqui, por cima da negociação (o navegador embutido do app não abre aba nova). */}
      <VisualizadorAutos />
      {dados && !dados.esteira ? (
        <Aviso tom="alerta" titulo="Falta a migration da esteira de acordos">
          Enquanto ela não for aplicada (20261129120000), aparecem aqui todos os processos trabalhistas, e não dá para escolher quais vão para acordos.
        </Aviso>
      ) : null}
      {feito ? <Aviso tom="sucesso">{feito}</Aviso> : null}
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
      {dados && !dados.envioPeloOutlook ? (
        <Aviso tom="alerta" titulo="Envio pelo Outlook indisponível">
          {dados.remetente ? "O envio pelo Microsoft 365 não está configurado neste ambiente." : "Sem caixa para enviar: configure a caixa que envia em Envio."} Baixe o rascunho (.eml), envie pelo seu Outlook e marque como enviado.
        </Aviso>
      ) : null}
      {dados && dados.configuracao.disponivel && !dados.configuracao.cc.length ? (
        <Aviso tom="alerta" titulo="A equipe trabalhista não está em cópia">
          Preencha &quot;Sempre em cópia&quot; em Envio com o e-mail do grupo da equipe: ele vai em todo e-mail de acordo e em toda resposta.
        </Aviso>
      ) : null}
      {avisoConversa ? <Aviso tom={/permiss|migration|não está configurado|não foi encontrada/i.test(avisoConversa) ? "alerta" : "sucesso"}>{avisoConversa}</Aviso> : null}

      <Painel>
        <PainelTopo titulo={ETAPAS_DO_ACORDO.find((item) => item.valor === etapa)?.rotulo ?? "Acordos"} descricao={descricaoDaEtapa}>
          <Button size="sm" variant="outline" onClick={() => void conferirRespostas()} disabled={conferindo} title="Busca na caixa do Outlook as respostas dos e-mails enviados">
            {conferindo ? <LoaderCircle className="animate-spin" /> : <MailSearch />} Conferir respostas
          </Button>
          <Button size="sm" variant="outline" onClick={() => setDialogo({ tipo: "configuracao" })} title="A caixa que envia, a equipe em cópia e a assinatura">
            <Settings2 /> Envio
          </Button>
          <Button size="sm" variant="outline" onClick={() => void baixar()} disabled={baixando || !filtradas.length} title="Planilha dos processos em acordos; o cliente preenche o valor máximo para acordo e devolve">
            {baixando ? <LoaderCircle className="animate-spin" /> : <FileSpreadsheet />} Exportar planilha
          </Button>
          <Button size="sm" variant="outline" onClick={() => arquivo.current?.click()} disabled={importando} title="A planilha devolvida pelo cliente: grava o valor máximo de cada processo pelo número">
            {importando ? <LoaderCircle className="animate-spin" /> : <FileUp />} Importar planilha
          </Button>
          <input ref={arquivo} type="file" accept=".xlsx,.xls" className="hidden" onChange={(evento) => void importar(evento.target.files?.[0])} />
        </PainelTopo>

        {etapa === "preparar" ? (
          <ol className="grid gap-2 border-b border-[#e6eef0] bg-[#f7fbfc] px-4 py-3 text-xs text-[#24323d] md:grid-cols-3">
            <li className="flex gap-2">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#285f7a] text-[11px] font-bold text-white">1</span>
              <span>
                <strong>Confira o advogado do reclamante.</strong> Os achados pela leitura dos autos vêm &quot;a confirmar&quot;: confira e clique em Confirmar no cadastro.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#285f7a] text-[11px] font-bold text-white">2</span>
              <span>
                <strong>Marque os processos do e-mail.</strong> Cada cartão junta os processos do mesmo advogado; desmarque o que não vai agora.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#285f7a] text-[11px] font-bold text-white">3</span>
              <span>
                <strong>Escreva e envie.</strong> Confira Para, Cc, assunto e texto; o e-mail só sai depois da confirmação, e o processo vai para Aguardando resposta.
              </span>
            </li>
          </ol>
        ) : null}

        <div className="flex flex-wrap items-center gap-2 border-b border-[#e6eef0] px-4 py-3">
          <Busca value={busca} onChange={(evento) => setBusca(evento.target.value)} placeholder="Processo, reclamante, advogado, e-mail" aria-label="Buscar" className="sm:w-80" />
          {opcoesGrupo.length > 1 ? <Seletor valor={grupoCliente} onChange={setGrupoCliente} opcoes={opcoesGrupo} todos={{ rotulo: "Todos os clientes" }} rotulo="Grupo do cliente" className="sm:w-56" /> : null}
          {daEtapa.length ? (
            <span className="ml-auto text-xs text-muted-foreground">
              Risco da etapa: <strong className="font-semibold text-foreground">{formatarReais(somaRisco)}</strong>
              {somaMaximo ? <> · máximo do cliente: {formatarReais(somaMaximo)}</> : null}
            </span>
          ) : null}
        </div>
        {grupos.length ? (
          <ul className="space-y-4 bg-[#f3f7f8] p-4">
            {grupos.map((grupo) => (
              <GrupoNaLista
                key={`${grupo.empresa}|${grupo.chave}`}
                grupo={grupo}
                etapa={etapa}
                marcados={marcadosDoGrupo(grupo)}
                onMarcar={(processoId, sim) => setDesmarcados((atual) => (sim ? atual.filter((id) => id !== processoId) : [...new Set([...atual, processoId])]))}
                confirmando={confirmando === grupo.chave}
                onConfirmar={() => void confirmarAdvogados(grupo)}
                onEmail={() => setDialogo({ tipo: "email", grupo, processoIds: marcadosDoGrupo(grupo) })}
                onAbrir={(linha) => setDialogo({ tipo: "negociacao", linha })}
                onRetirar={(linhas) => setDialogo({ tipo: "retirar", linhas })}
              />
            ))}
          </ul>
        ) : !todas.length && dados?.esteira ? (
          <Vazio icone={Handshake} titulo="Nenhum processo em acordos ainda">
            <p className="text-sm text-muted-foreground">Na aba Carteira, marque os processos que vão para acordo e clique em &quot;Enviar para acordos&quot;. Também dá para incluir pela ficha do processo.</p>
            {onIrParaCarteira ? (
              <Button size="sm" className="mt-3" onClick={onIrParaCarteira}>
                <ArrowLeft /> Ir para a Carteira
              </Button>
            ) : null}
          </Vazio>
        ) : (
          <Vazio icone={Users} titulo={filtradas.length ? `Nenhum processo em ${rotuloDaEtapa(etapa)}` : "Nenhum processo com esses filtros"} />
        )}
      </Painel>

      {dialogo?.tipo === "email" && dados ? (
        <DialogoEmail
          grupo={dialogo.grupo}
          processoIds={dialogo.processoIds}
          painel={dados}
          onFechar={() => setDialogo(null)}
          onFeito={(mensagem) => {
            setDialogo(null);
            setFeito(`${mensagem} Os processos passaram para Aguardando resposta.`);
            setTentativa((atual) => atual + 1);
          }}
        />
      ) : null}
      {dialogo?.tipo === "configuracao" && dados ? (
        <DialogoConfiguracaoDoEnvio
          configuracao={dados.configuracao}
          assinaturaAtual={dados.assinatura}
          caixaAtual={dados.remetente}
          onFechar={() => setDialogo(null)}
          onSalvo={(configuracao) => {
            atualizarConfiguracao(configuracao);
            setDialogo(null);
            setFeito("Envio dos e-mails de acordo salvo.");
            setTentativa((atual) => atual + 1);
          }}
        />
      ) : null}
      {dialogo?.tipo === "negociacao" && dados ? (
        <DialogoNegociacao
          linha={dialogo.linha}
          painel={dados}
          onFechar={() => setDialogo(null)}
          onSalvo={(negociacao) => {
            atualizarLinha(dialogo.linha.processoId, negociacao);
            setDialogo(null);
            const nova = etapaDoAcordo(negociacao.status);
            setFeito(nova === etapaDoAcordo(dialogo.linha.negociacao.status) ? "Negociação salva." : `Negociação salva: o processo passou para ${rotuloDaEtapa(nova)}.`);
          }}
        />
      ) : null}
      {dialogo?.tipo === "retirar" ? (
        <DialogoAcao
          aberto
          onFechar={() => setDialogo(null)}
          ocupado={retirando}
          icone={X}
          titulo={dialogo.linhas.length === 1 ? "Retirar o processo de acordos?" : `Retirar ${dialogo.linhas.length} processos de acordos?`}
          descricao="Ele sai da esteira; a negociação, os e-mails e o histórico ficam guardados. Dá para incluir de novo pela Carteira ou pela ficha."
          rodape={
            <>
              <Button variant="outline" onClick={() => setDialogo(null)} disabled={retirando}>
                Cancelar
              </Button>
              <Button variant="destructive" onClick={() => void retirar(dialogo.linhas)} disabled={retirando}>
                {retirando ? <LoaderCircle className="animate-spin" /> : <X />} Retirar de acordos
              </Button>
            </>
          }
        >
          <ul className="space-y-1 text-sm">
            {dialogo.linhas.map((linha) => (
              <li key={linha.processoId} className="tabular-nums">
                {linha.cnj ?? linha.ci} <span className="text-muted-foreground">· {linha.reclamante ?? "reclamante não cadastrado"}</span>
              </li>
            ))}
          </ul>
        </DialogoAcao>
      ) : null}
    </div>
  );
}

/** Quantos advogados aparecem no grupo antes de "ver os outros". */
const ADVOGADOS_VISIVEIS = 6;

/** Um passo do cartão em "Preparar e enviar": feito (verde), a fazer (âmbar). */
function PassoDoGrupo({ numero, feito, children }: { numero: number; feito: boolean; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset", feito ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-amber-50 text-amber-900 ring-amber-200")}>
      {feito ? <CheckCheck className="size-3.5" aria-hidden /> : <span className="flex size-4 items-center justify-center rounded-full bg-amber-200 text-[10px] font-bold">{numero}</span>}
      {children}
    </span>
  );
}

function GrupoNaLista({
  grupo,
  etapa,
  marcados,
  onMarcar,
  confirmando,
  onConfirmar,
  onEmail,
  onAbrir,
  onRetirar,
}: {
  grupo: GrupoDeAdvogado;
  etapa: EtapaDoAcordo;
  marcados: string[];
  onMarcar: (processoId: string, sim: boolean) => void;
  confirmando: boolean;
  onConfirmar: () => void;
  onEmail: () => void;
  onAbrir: (linha: LinhaNegociacao) => void;
  onRetirar: (linhas: LinhaNegociacao[]) => void;
}) {
  const preparar = etapa === "preparar";
  const aConfirmar = grupo.advogados.filter((item) => item.sugestaoIds?.length).length;
  const todosAConfirmar = aConfirmar > 0 && aConfirmar === grupo.advogados.length;
  // Primeiro quem tem e-mail (é para quem o e-mail vai); os demais ficam atrás de "ver todos".
  const advogados = [...grupo.advogados].sort((a, b) => Number(b.emails.length > 0) - Number(a.emails.length > 0));
  const [aberto, setAberto] = useState(false);
  const visiveis = aberto ? advogados : advogados.slice(0, ADVOGADOS_VISIVEIS);
  const escondidos = advogados.length - visiveis.length;
  const comEmail = grupo.advogados.filter((item) => item.emails.length).length;
  const marcadosAqui = grupo.linhas.filter((linha) => marcados.includes(linha.processoId)).length;
  return (
    <li className="overflow-hidden rounded-xl border border-[#cfe0e4] bg-white shadow-sm">
      <header className="space-y-2.5 border-b border-[#dce9eb] bg-[#f7fbfc] px-4 py-3">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-[#10293a]">
              <Scale className="size-4 shrink-0 text-[#285f7a]" aria-hidden />
              {advogados.length
                ? `${nomeLegivel(advogados[0].nome)}${advogados.length > 1 ? ` e mais ${advogados.length - 1}` : ""}`
                : "Sem advogado do reclamante"}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Cliente: {grupo.empresa || "sem cliente no cadastro"} · {grupo.linhas.length} processo{grupo.linhas.length === 1 ? "" : "s"}
              {grupo.advogados.length
                ? ` · ${comEmail ? `${grupo.emails.length} e-mail${grupo.emails.length === 1 ? "" : "s"} para envio` : "nenhum advogado com e-mail"}`
                : ""}
            </p>
          </div>
          {preparar ? (
            <div className="flex flex-wrap gap-2">
              {aConfirmar ? (
                <Button size="sm" variant="outline" onClick={onConfirmar} disabled={confirmando} title="Aprova as sugestões da leitura: os advogados entram nas partes de cada processo do grupo">
                  {confirmando ? <LoaderCircle className="animate-spin" /> : <UserCheck />} Confirmar no cadastro
                </Button>
              ) : null}
              <Button size="sm" onClick={onEmail} disabled={!marcadosAqui} title={marcadosAqui ? "Escreve o e-mail com os processos marcados" : "Marque ao menos um processo"}>
                <Send /> Escrever e-mail ({marcadosAqui})
              </Button>
            </div>
          ) : null}
        </div>

        {preparar ? (
          <div className="flex flex-wrap gap-1.5" aria-label="Passos deste advogado">
            <PassoDoGrupo numero={1} feito={grupo.advogados.length > 0 && !aConfirmar}>
              {!grupo.advogados.length ? "Advogado não identificado" : aConfirmar ? "Advogado a confirmar" : "Advogado confirmado"}
            </PassoDoGrupo>
            <PassoDoGrupo numero={1} feito={comEmail > 0}>
              {comEmail ? "Com e-mail" : "Sem e-mail: digite no e-mail"}
            </PassoDoGrupo>
            <PassoDoGrupo numero={2} feito={marcadosAqui > 0}>
              {marcadosAqui} de {grupo.linhas.length} processo{grupo.linhas.length === 1 ? "" : "s"} marcado{grupo.linhas.length === 1 ? "" : "s"}
            </PassoDoGrupo>
          </div>
        ) : null}

        {grupo.advogados.length ? (
          <div className="rounded-lg border border-[#dce9eb] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef3f5] px-3 py-1.5">
              <p className="flex items-center gap-1.5 text-xs font-medium text-[#10293a]">
                <Users className="size-3.5 text-muted-foreground" aria-hidden /> Advogados do reclamante
              </p>
              {aConfirmar ? (
                <Selo tom="ia" icone={Sparkles} titulo="Achados pela leitura dos autos; ainda não estão nas partes do processo. Confira e use Confirmar no cadastro.">
                  {todosAConfirmar ? "Achados pela leitura · a confirmar" : `${aConfirmar} achado${aConfirmar === 1 ? "" : "s"} pela leitura · a confirmar`}
                </Selo>
              ) : null}
            </div>
            <ul className="grid gap-x-4 gap-y-1.5 px-3 py-2 sm:grid-cols-2 xl:grid-cols-3">
              {visiveis.map((item) => (
                <li key={`${item.nome}|${item.oab ?? ""}`} className="min-w-0 text-sm">
                  <p className="flex items-center gap-1 truncate font-medium text-[#10293a]" title={item.nome}>
                    <span className="truncate">{nomeLegivel(item.nome)}</span>
                    {item.sugestaoIds?.length && !todosAConfirmar ? <Sparkles className="size-3 shrink-0 text-[#48466e]" aria-label="a confirmar" /> : null}
                  </p>
                  <p className="truncate text-xs text-muted-foreground" title={item.emails.join(", ") || undefined}>
                    {item.oab ? `OAB ${item.oab}` : "OAB não informada"}
                    {item.emails.length ? (
                      <>
                        {" · "}
                        <span className="text-[#285f7a]">{item.emails.join(", ")}</span>
                      </>
                    ) : (
                      " · sem e-mail"
                    )}
                  </p>
                </li>
              ))}
            </ul>
            {advogados.length > ADVOGADOS_VISIVEIS ? (
              <button
                type="button"
                onClick={() => setAberto((valor) => !valor)}
                className="flex w-full items-center justify-center gap-1 border-t border-[#eef3f5] py-1 text-xs font-medium text-[#285f7a] hover:bg-[#f7fbfc]"
              >
                {aberto ? (
                  <>
                    <ChevronUp className="size-3.5" /> Mostrar menos
                  </>
                ) : (
                  <>
                    <ChevronDown className="size-3.5" /> Ver os outros {escondidos} advogado{escondidos === 1 ? "" : "s"}
                  </>
                )}
              </button>
            ) : null}
          </div>
        ) : (
          <Aviso tom="alerta">Nenhum advogado do reclamante no cadastro nem na leitura dos autos. Dá para escrever o e-mail e digitar o destinatário.</Aviso>
        )}
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[52rem] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b border-[#eef3f5]">
              {preparar ? (
                <th className="w-10 px-4 py-2">
                  <span className="sr-only">No e-mail</span>
                </th>
              ) : null}
              <th className={cn("py-2 font-medium", preparar ? "px-2" : "px-4")}>Processo</th>
              <th className="px-3 py-2 font-medium">{preparar ? "Incluído em acordos" : "Situação"}</th>
              <th className="px-3 py-2 text-right font-medium">Risco (valor + reflexos)</th>
              {!preparar ? <th className="px-3 py-2 text-right font-medium">Proposta</th> : null}
              <th className="px-3 py-2 text-right font-medium">Máximo do cliente</th>
              <th className="px-3 py-2">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef3f5]">
            {grupo.linhas.map((linha) => {
              const n = linha.negociacao;
              const acima = n.propostaValor !== null && n.valorMaximoCliente !== null && n.propostaValor > n.valorMaximoCliente;
              const marcado = marcados.includes(linha.processoId);
              return (
                <tr key={linha.processoId} className={cn("align-top", preparar && !marcado && "bg-[#fafafa] text-muted-foreground")}>
                  {preparar ? (
                    <td className="px-4 py-2">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 accent-[#183f50]"
                        checked={marcado}
                        onChange={(evento) => onMarcar(linha.processoId, evento.target.checked)}
                        aria-label={`Incluir ${linha.cnj ?? linha.ci ?? "processo"} no e-mail`}
                      />
                    </td>
                  ) : null}
                  <td className={cn("py-2", preparar ? "px-2" : "px-4")}>
                    <Link href={`/operacoes-legais/processos/${linha.processoId}?de=trabalhista`} className="font-medium tabular-nums text-[#285f7a] underline-offset-4 hover:underline">
                      {linha.cnj ?? linha.ci ?? "sem número"}
                    </Link>
                    <p className="text-xs text-muted-foreground">{linha.reclamante ?? "Reclamante não cadastrado"}</p>
                  </td>
                  <td className="px-3 py-2">
                    {preparar ? (
                      <p className="text-xs text-muted-foreground">
                        {n.incluidoEm ? dia(n.incluidoEm) : "—"}
                        {n.incluidoPorNome ? ` · ${n.incluidoPorNome}` : ""}
                      </p>
                    ) : (
                      <>
                        <Selo tom={TOM_STATUS[n.status]}>{rotuloDoStatus(n.status)}</Selo>
                        {n.enviadoEm ? <p className="mt-0.5 text-[11px] text-muted-foreground">enviado {dia(n.enviadoEm)}</p> : null}
                        {n.respondidoEm ? <p className="text-[11px] text-muted-foreground">respondido {dia(n.respondidoEm)}</p> : null}
                      </>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    <p className="font-medium">{real(linha.riscoTotal)}</p>
                    {linha.riscoValor !== null ? (
                      <p className="text-[11px] text-muted-foreground">
                        {real(linha.riscoValor)} + {real(linha.riscoReflexos)}
                      </p>
                    ) : null}
                  </td>
                  {!preparar ? (
                    <td className={cn("px-3 py-2 text-right tabular-nums", acima && "text-red-700")}>
                      {real(n.propostaValor)}
                      {n.contrapropostaValor !== null ? <p className="text-[11px] text-muted-foreground">contraproposta {real(n.contrapropostaValor)}</p> : null}
                    </td>
                  ) : null}
                  <td className="px-3 py-2 text-right tabular-nums">{real(n.valorMaximoCliente)}</td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="xs" variant="outline" onClick={() => onAbrir(linha)} title="Dados do processo, autos, conversa e valores">
                        <PencilLine /> {preparar ? "Abrir" : "Negociação"}
                      </Button>
                      <Button size="xs" variant="ghost" onClick={() => onRetirar([linha])} title="Tira o processo de acordos (a negociação fica guardada)">
                        <X />
                        <span className="sr-only">Retirar de acordos</span>
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </li>
  );
}

/* ------------------------------------------------------------ e-mail */

function baixarArquivo(conteudo: string, nome: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * O e-mail de um advogado: escolher os processos, conferir destinatários, título e texto (editáveis) e enviar
 * pelo Outlook de quem está logado, com uma segunda tela de confirmação; ou baixar o rascunho (.eml) e marcar como
 * enviado.
 */
/** O nome no fim do texto: com a assinatura do Outlook (que já traz o nome), nenhum; sem ela, o texto de Envio ou o nome. */
function assinaturaEmTexto(painel: PainelDeNegociacao): string | null {
  return painel.assinatura?.origem === "outlook" ? null : painel.configuracao.assinatura || painel.remetenteNome;
}

function DialogoEmail({
  grupo,
  processoIds,
  painel,
  onFechar,
  onFeito,
}: {
  grupo: GrupoDeAdvogado;
  /** Os processos marcados no cartão do advogado. */
  processoIds: string[];
  painel: PainelDeNegociacao;
  onFechar: () => void;
  onFeito: (mensagem: string) => void;
}) {
  const [escolhidos, setEscolhidos] = useState<string[]>(processoIds.length ? processoIds : grupo.linhas.map((linha) => linha.processoId));
  const [para, setPara] = useState(grupo.emails.join("; "));
  // A equipe (Sempre em cópia, de Envio) fica travada no Cc; aqui só os outros em cópia.
  const [cc, setCc] = useState("");
  const [verProcessos, setVerProcessos] = useState(grupo.linhas.length <= 6);
  const [editado, setEditado] = useState(false);
  const [assunto, setAssunto] = useState("");
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [rascunhoBaixado, setRascunhoBaixado] = useState(false);

  // Com a assinatura do Outlook, o texto termina no "Atenciosamente,"; sem ela, leva o texto de Envio ou o nome.
  const assinatura = assinaturaEmTexto(painel);
  const linhasEscolhidas = grupo.linhas.filter((linha) => escolhidos.includes(linha.processoId));
  const numeros = linhasEscolhidas.map((linha) => linha.cnj ?? linha.ci ?? "").filter(Boolean);
  const chaveDosNumeros = numeros.join("|");

  // O texto acompanha os processos escolhidos até a pessoa editar.
  useEffect(() => {
    if (editado) return;
    try {
      const email = montarEmailDeAcordo({ empresa: grupo.empresa, processos: chaveDosNumeros ? chaveDosNumeros.split("|") : [], saudacao: saudacaoPelaHora(), assinatura });
      setAssunto(email.assunto);
      setTexto(email.texto);
      setErro("");
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    }
  }, [chaveDosNumeros, editado, grupo.empresa, assinatura]);

  const destinatarios = listaDeEmails(para);
  const copias = comCopiaObrigatoria(destinatarios, listaDeEmails(cc), painel.configuracao.cc);
  const equipeEmCopia = painel.configuracao.cc.filter((item) => !destinatarios.includes(item));
  const pronto = escolhidos.length > 0 && destinatarios.length > 0 && assunto.trim() && texto.trim();
  const corpo = { processoIds: escolhidos, para: destinatarios, cc: copias, assunto, texto };

  async function enviar() {
    setOcupado("enviar");
    setErro("");
    try {
      const resultado = await processosApi.post<{ enviados: number; remetente: string }>(`${BASE}/email`, { acao: "enviar", confirmado: true, ...corpo });
      onFeito(`E-mail enviado pela caixa ${resultado.remetente} (${resultado.enviados} processo${resultado.enviados === 1 ? "" : "s"} marcado${resultado.enviados === 1 ? "" : "s"} como enviado${resultado.enviados === 1 ? "" : "s"}).`);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
      setConfirmando(false);
    } finally {
      setOcupado("");
    }
  }

  async function marcarEnviado() {
    setOcupado("marcar");
    setErro("");
    try {
      const resultado = await processosApi.post<{ marcados: number }>(`${BASE}/email`, { acao: "marcar_enviado", ...corpo });
      onFeito(`${resultado.marcados} processo${resultado.marcados === 1 ? "" : "s"} marcado${resultado.marcados === 1 ? "" : "s"} como enviado${resultado.marcados === 1 ? "" : "s"}.`);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setOcupado("");
    }
  }

  function baixarRascunho() {
    baixarArquivo(gerarEml({ para: destinatarios, cc: copias, assunto, texto, de: painel.remetente, assinatura: painel.assinatura }), `pretensao-acordo-${(numeros[0] ?? "processo").replace(/\D/g, "")}.eml`, "message/rfc822");
    setRascunhoBaixado(true);
  }

  if (confirmando) {
    return (
      <DialogoAcao
        aberto
        onFechar={() => setConfirmando(false)}
        ocupado={ocupado === "enviar"}
        icone={Send}
        titulo="Confirmar o envio"
        descricao={`O e-mail sai agora da caixa ${painel.remetente ?? ""} do Outlook, com cópia nos Itens Enviados dela. As respostas são acompanhadas aqui.`}
        rodape={
          <>
            <Button variant="outline" onClick={() => setConfirmando(false)} disabled={ocupado === "enviar"}>
              Voltar
            </Button>
            <Button onClick={() => void enviar()} disabled={ocupado === "enviar"}>
              {ocupado === "enviar" ? <LoaderCircle className="animate-spin" /> : <Send />} Confirmar e enviar
            </Button>
          </>
        }
      >
        {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
        <ResumoDoEnvio
          de={painel.remetente}
          para={destinatarios}
          cc={copias}
          assunto={assunto}
          texto={texto}
          assinatura={painel.assinatura}
          extra={
            <div className="flex gap-3">
              <dt className="w-16 shrink-0 text-xs text-muted-foreground">Processos</dt>
              <dd className="min-w-0 flex-1 tabular-nums">{numeros.join(", ")}</dd>
            </div>
          }
        />
      </DialogoAcao>
    );
  }

  return (
    <DialogoAcao
      aberto
      onFechar={onFechar}
      ocupado={Boolean(ocupado)}
      icone={Mail}
      titulo="Pretensão para acordo"
      descricao={
        grupo.advogados.length
          ? `${nomeLegivel(grupo.advogados[0].nome)}${grupo.advogados.length > 1 ? ` e mais ${grupo.advogados.length - 1}` : ""} · ${grupo.empresa || "sem cliente no cadastro"}`
          : grupo.empresa || undefined
      }
      className="sm:max-w-3xl"
      aviso={!destinatarios.length ? "Sem destinatário: digite o e-mail do advogado em Para (ou complete nas partes da ficha)." : undefined}
      rodape={
        <>
          <Button variant="outline" onClick={baixarRascunho} disabled={!pronto || Boolean(ocupado)} title="Abre no Outlook como rascunho, para enviar da sua caixa">
            <Download /> Baixar rascunho (.eml)
          </Button>
          {rascunhoBaixado ? (
            <Button variant="outline" onClick={() => void marcarEnviado()} disabled={!pronto || Boolean(ocupado)}>
              {ocupado === "marcar" ? <LoaderCircle className="animate-spin" /> : <CheckCheck />} Marcar como enviado
            </Button>
          ) : null}
          <Button
            onClick={() => setConfirmando(true)}
            disabled={!pronto || Boolean(ocupado) || !painel.envioPeloOutlook}
            title={painel.envioPeloOutlook ? `Sai da caixa ${painel.remetente ?? ""}` : "O envio pelo Microsoft 365 não está ligado neste ambiente: baixe o rascunho"}
          >
            <Send /> Enviar
          </Button>
        </>
      }
    >
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      <CompositorDeEmail
        de={painel.remetente}
        para={para}
        onPara={setPara}
        cc={cc}
        onCc={setCc}
        assunto={assunto}
        onAssunto={(valor) => {
          setEditado(true);
          setAssunto(valor);
        }}
        texto={texto}
        onTexto={(valor) => {
          setEditado(true);
          setTexto(valor);
        }}
        assinatura={painel.assinatura}
        contatos={painel.contatos}
        ccFixos={equipeEmCopia}
        dicaDoTexto={editado ? "Editado à mão: trocar os processos não refaz o texto." : painel.assinatura?.origem === "outlook" ? "O nome da empresa vem do cliente do processo; a assinatura do Outlook vai embaixo do texto." : "O nome da empresa vem do cliente do processo. Sem assinatura do Outlook: vai o texto de Envio (ou o seu nome)."}
        antesDoTexto={
          <fieldset className="rounded-md border border-[#e6eef0] bg-[#f7fbfc] px-3 py-2">
            <legend className="sr-only">Processos no e-mail</legend>
            <button type="button" className="flex w-full items-center gap-2 text-left text-xs font-medium text-[#285f7a]" onClick={() => setVerProcessos((atual) => !atual)}>
              {verProcessos ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />}
              {escolhidos.length} de {grupo.linhas.length} processo{grupo.linhas.length === 1 ? "" : "s"} no e-mail
            </button>
            {verProcessos ? (
              <ul className="mt-1.5 max-h-40 space-y-1 overflow-y-auto">
                {grupo.linhas.map((linha) => (
                  <li key={linha.processoId}>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 accent-[#285f7a]"
                        checked={escolhidos.includes(linha.processoId)}
                        onChange={(evento) => setEscolhidos((atual) => (evento.target.checked ? [...atual, linha.processoId] : atual.filter((id) => id !== linha.processoId)))}
                      />
                      <span className="tabular-nums">{linha.cnj ?? linha.ci}</span>
                      <span className="truncate text-xs text-muted-foreground">{linha.reclamante}</span>
                      <Selo tom={TOM_STATUS[linha.negociacao.status]} className="ml-auto shrink-0">
                        {rotuloDoStatus(linha.negociacao.status)}
                      </Selo>
                    </label>
                  </li>
                ))}
              </ul>
            ) : null}
          </fieldset>
        }
      />
    </DialogoAcao>
  );
}

/* ------------------------------------------------------- negociação */

/**
 * Abre os autos do processo (o PDF guardado no ORQESTRAI) no visualizador, sem sair da negociação. Com mais de um
 * PDF, mostra a lista para escolher.
 */
function BotaoDosAutos({ processoId }: { processoId: string }) {
  const [estado, setEstado] = useState<{ carregando: boolean; documentos: DocumentoAutos[] | null; erro: string }>({ carregando: false, documentos: null, erro: "" });

  async function abrir(documentoId: string) {
    try {
      await abrirAutos(documentoId);
    } catch (falha) {
      setEstado((atual) => ({ ...atual, erro: mensagemDeErro(falha) }));
    }
  }

  async function verAutos() {
    if (estado.documentos) return setEstado({ carregando: false, documentos: null, erro: "" });
    setEstado({ carregando: true, documentos: null, erro: "" });
    try {
      const { autos } = await processosApi.get<{ autos: AutosDoProcesso }>(`/${processoId}/autos`);
      const documentos = autos.documentos.filter((documento) => !documento.arquivoRemovidoEm).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
      if (documentos.length === 1) {
        setEstado({ carregando: false, documentos: null, erro: "" });
        await abrir(documentos[0].id);
        return;
      }
      setEstado({ carregando: false, documentos, erro: documentos.length ? "" : "Nenhum PDF dos autos guardado: peça ao robô ou anexe na ficha." });
    } catch (falha) {
      setEstado({ carregando: false, documentos: null, erro: mensagemDeErro(falha) });
    }
  }

  return (
    <div className="relative">
      <Button size="xs" variant="outline" onClick={() => void verAutos()} disabled={estado.carregando}>
        {estado.carregando ? <LoaderCircle className="animate-spin" /> : <FileText />} Ver os autos
      </Button>
      {estado.erro || estado.documentos?.length ? (
        <div className="absolute right-0 top-full z-10 mt-1 w-80 rounded-md border border-[#dce9eb] bg-white p-2 shadow-lg">
          {estado.erro ? <p className="text-xs text-amber-800">{estado.erro}</p> : null}
          {estado.documentos?.length ? (
            <ul className="space-y-1">
              {estado.documentos.map((documento) => (
                <li key={documento.id}>
                  <button type="button" onClick={() => void abrir(documento.id)} className="w-full rounded px-2 py-1 text-left text-xs hover:bg-[#f2f8f9]">
                    <span className="block truncate font-medium text-[#10293a]">{documento.nome}</span>
                    <span className="text-muted-foreground">
                      {documento.paginas ? `${documento.paginas} páginas · ` : ""}
                      {dia(documento.criadoEm)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** O ponto em que a negociação está: status, quando o e-mail saiu e quando veio a resposta. */
function SituacaoDaNegociacao({ status, enviadoEm, respondidoEm, emails }: { status: StatusNegociacao; enviadoEm: string | null; respondidoEm: string | null; emails: number }) {
  const item = (rotulo: string, valor: ReactNode, destaque = false) => (
    <div className="min-w-0">
      <dt className="text-[11px] text-muted-foreground">{rotulo}</dt>
      <dd className={cn("truncate text-sm font-medium tabular-nums", destaque ? "text-[#10293a]" : "text-muted-foreground")}>{valor}</dd>
    </div>
  );
  return (
    <dl className="grid grid-cols-2 gap-3 rounded-lg border border-[#dce9eb] bg-[#f7fbfc] px-3 py-2 sm:grid-cols-4">
      {item("Status", <Selo tom={TOM_STATUS[status]}>{rotuloDoStatus(status)}</Selo>, true)}
      {item("E-mail enviado em", enviadoEm ? formatarDataHora(enviadoEm) : "Ainda não", Boolean(enviadoEm))}
      {item("Respondido em", respondidoEm ? formatarDataHora(respondidoEm) : "Sem resposta", Boolean(respondidoEm))}
      {item("E-mails na conversa", emails, emails > 0)}
    </dl>
  );
}

/** O que a pessoa precisa do processo para negociar: partes, órgão, datas, valores e os pedidos. */
function DadosDoProcesso({ linha, pedidos }: { linha: LinhaNegociacao; pedidos: PedidoTrabalhista[] | null }) {
  const [todos, setTodos] = useState(false);
  const capa = linha.capa;
  const local = [capa?.orgaoJulgador, capa?.comarca ?? [capa?.cidade, capa?.uf].filter(Boolean).join("/")].filter(Boolean).join(" · ");
  const item = (rotulo: string, valor: ReactNode, classe?: string) => (
    <div className={cn("min-w-0", classe)}>
      <dt className="text-[11px] text-muted-foreground">{rotulo}</dt>
      <dd className="break-words text-sm text-[#10293a]">{valor || "—"}</dd>
    </div>
  );
  const visiveis = pedidos ? (todos ? pedidos : pedidos.slice(0, 6)) : [];
  const resultado = (pedido: PedidoTrabalhista) => {
    const valor = pedido.resultadoRr ?? pedido.resultadoAcordao ?? pedido.resultadoSentenca;
    return valor ? RESULTADOS_PEDIDO.find((item) => item.valor === valor)?.rotulo ?? valor : null;
  };
  return (
    <section aria-label="Dados do processo" className="overflow-hidden rounded-lg border border-[#dce9eb] bg-white">
      <header className="flex flex-wrap items-center gap-2 border-b border-[#eef3f5] px-3 py-1.5">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase text-[#285f7a]">
          <Scale className="size-3.5" aria-hidden /> Processo
        </p>
        <div className="ml-auto flex items-center gap-2">
          <BotaoDosAutos processoId={linha.processoId} />
          <Link href={`/operacoes-legais/processos/${linha.processoId}?de=trabalhista`} target="_blank" className="text-xs font-medium text-[#285f7a] underline-offset-4 hover:underline">
            Abrir a ficha
          </Link>
        </div>
      </header>
      <dl className="grid gap-x-4 gap-y-2 px-3 py-2 sm:grid-cols-3">
        {item("Reclamante", linha.reclamante)}
        {item("Cliente (reclamada)", linha.cliente)}
        {item("Ação", capa?.acao)}
        {item("Vara / comarca", local)}
        {item("Distribuição", capa?.dataDistribuicao ? dia(capa.dataDistribuicao) : null)}
        {item("Fase / situação", [linha.fase, capa?.situacao].filter(Boolean).join(" · "))}
        {item("Valor da ação", capa?.valorAcao !== null && capa?.valorAcao !== undefined ? real(capa.valorAcao) : null)}
        {item(
          "Risco (valor + reflexos)",
          linha.riscoTotal !== null ? (
            <>
              <span className="font-semibold">{real(linha.riscoTotal)}</span>
              {linha.riscoValor !== null ? <span className="text-xs text-muted-foreground"> ({real(linha.riscoValor)} + {real(linha.riscoReflexos)})</span> : null}
            </>
          ) : null
        )}
        {item("Advogado responsável", linha.advogadoResponsavel)}
      </dl>
      <div className="border-t border-[#eef3f5] px-3 py-2">
        <p className="mb-1 text-[11px] text-muted-foreground">Pedidos{pedidos?.length ? ` (${pedidos.length})` : ""}</p>
        {pedidos === null ? (
          <p className="text-xs text-muted-foreground">Carregando…</p>
        ) : pedidos.length ? (
          <>
            <ul className="divide-y divide-[#f1f5f6] text-sm">
              {visiveis.map((pedido) => (
                <li key={pedido.id} className="flex flex-wrap items-baseline gap-x-3 py-1">
                  <span className="min-w-0 flex-1 text-[#10293a]">{pedido.pedido}</span>
                  {resultado(pedido) ? <span className="text-xs text-muted-foreground">{resultado(pedido)}</span> : null}
                  <span className="w-28 shrink-0 text-right tabular-nums">{pedido.valorPedido !== null ? real(pedido.valorPedido) : "—"}</span>
                </li>
              ))}
            </ul>
            {pedidos.length > 6 ? (
              <button type="button" onClick={() => setTodos((atual) => !atual)} className="mt-1 text-xs font-medium text-[#285f7a] hover:underline">
                {todos ? "Mostrar menos" : `Ver os outros ${pedidos.length - 6} pedidos`}
              </button>
            ) : null}
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Nenhum pedido lançado no saneamento.</p>
        )}
      </div>
    </section>
  );
}

/** O histórico mostra o que não está na conversa: status, propostas, valores e e-mails sem a conversa do Outlook. */
const noHistorico = (evento: EventoNegociacao) => evento.tipo !== "email_recebido" && !(evento.tipo === "email_enviado" && evento.mensagemId);

function DialogoNegociacao({ linha, painel, onFechar, onSalvo }: { linha: LinhaNegociacao; painel: PainelDeNegociacao; onFechar: () => void; onSalvo: (negociacao: Negociacao) => void }) {
  const n = linha.negociacao;
  const valor = (numero: number | null) => (numero === null ? "" : numero.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const [f, setF] = useState<Record<string, string>>({
    status: n.status,
    enviado_em: n.enviadoEm?.slice(0, 10) ?? "",
    respondido_em: n.respondidoEm?.slice(0, 10) ?? "",
    proposta_valor: valor(n.propostaValor),
    proposta_condicoes: n.propostaCondicoes ?? "",
    contraproposta_valor: valor(n.contrapropostaValor),
    contraproposta_condicoes: n.contrapropostaCondicoes ?? "",
    acordo_valor: valor(n.acordoValor),
    acordo_condicoes: n.acordoCondicoes ?? "",
    valor_maximo_cliente: valor(n.valorMaximoCliente),
    observacoes: n.observacoes ?? "",
  });
  const [eventos, setEventos] = useState<EventoNegociacao[] | null>(null);
  const [pedidos, setPedidos] = useState<PedidoTrabalhista[] | null>(null);
  const [versaoEventos, setVersaoEventos] = useState(0);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const mudar = (chave: string) => (novo: string) => setF((atual) => ({ ...atual, [chave]: novo }));

  useEffect(() => {
    processosApi.get<{ eventos: EventoNegociacao[] }>(`${BASE}/${linha.processoId}`).then(
      (resposta) => setEventos(resposta.eventos),
      () => setEventos([])
    );
  }, [linha.processoId, versaoEventos]);

  useEffect(() => {
    processosApi.get<{ trabalhista: { pedidos: PedidoTrabalhista[] } }>(`/${linha.processoId}/trabalhista`).then(
      (resposta) => setPedidos(resposta.trabalhista.pedidos),
      () => setPedidos([])
    );
  }, [linha.processoId]);

  // As datas de envio e de resposta vêm da conversa quando ela é mais nova que a da negociação.
  const emails = (eventos ?? []).filter((evento) => evento.tipo === "email_enviado" || evento.tipo === "email_rascunho" || evento.tipo === "email_recebido");
  const primeiroEnvio = emails.filter((evento) => evento.tipo !== "email_recebido").map((evento) => evento.mensagemEm ?? evento.quando).sort()[0] ?? n.enviadoEm;
  const primeiraResposta = emails.filter((evento) => evento.tipo === "email_recebido").map((evento) => evento.mensagemEm ?? evento.quando).sort()[0] ?? n.respondidoEm;

  async function salvar() {
    setSalvando(true);
    setErro("");
    try {
      const corpo = Object.fromEntries(Object.entries(f).map(([chave, texto]) => [chave, texto.trim() || null]));
      const resposta = await processosApi.put<{ negociacao: Negociacao }>(`${BASE}/${linha.processoId}`, corpo);
      onSalvo(resposta.negociacao);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setSalvando(false);
    }
  }

  const dinheiro = (chave: string, titulo: string) => (
    <Campo rotulo={titulo}>
      <Input value={f[chave]} onChange={(evento) => mudar(chave)(evento.target.value)} inputMode="decimal" placeholder="0,00" />
    </Campo>
  );

  return (
    <DialogoAcao
      aberto
      onFechar={onFechar}
      ocupado={salvando}
      icone={Handshake}
      titulo={`Negociação — ${linha.cnj ?? linha.ci ?? ""}`}
      descricao={`${linha.reclamante ?? "Reclamante não cadastrado"} × ${linha.cliente ?? "cliente não cadastrado"}`}
      className="sm:max-w-4xl"
      rodape={
        <>
          <Button variant="outline" onClick={onFechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={() => void salvar()} disabled={salvando}>
            {salvando ? <LoaderCircle className="animate-spin" /> : null} Salvar
          </Button>
        </>
      }
    >
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      <SituacaoDaNegociacao status={n.status} enviadoEm={primeiroEnvio} respondidoEm={primeiraResposta} emails={emails.length} />
      <DadosDoProcesso linha={linha} pedidos={pedidos} />
      <h3 className="flex items-center gap-1 text-xs font-semibold uppercase text-[#285f7a]">
        <PencilLine className="size-3.5" aria-hidden /> Negociação
      </h3>
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo rotulo="Status">
          <Seletor valor={f.status} onChange={mudar("status")} opcoes={STATUS_NEGOCIACAO} rotulo="Status da negociação" />
        </Campo>
        <Campo rotulo="Enviado em">
          <CampoData valor={f.enviado_em} onChange={mudar("enviado_em")} rotulo="Data do envio" permitirVazio />
        </Campo>
        <Campo rotulo="Respondido em">
          <CampoData valor={f.respondido_em} onChange={mudar("respondido_em")} rotulo="Data da resposta" permitirVazio />
        </Campo>
        {dinheiro("proposta_valor", "Proposta recebida (R$)")}
        <Campo rotulo="Condições da proposta" className="sm:col-span-2">
          <Input value={f.proposta_condicoes} onChange={(evento) => mudar("proposta_condicoes")(evento.target.value)} placeholder="Ex.: 3 parcelas mensais" />
        </Campo>
        {dinheiro("contraproposta_valor", "Contraproposta (R$)")}
        <Campo rotulo="Condições da contraproposta" className="sm:col-span-2">
          <Input value={f.contraproposta_condicoes} onChange={(evento) => mudar("contraproposta_condicoes")(evento.target.value)} />
        </Campo>
        {dinheiro("acordo_valor", "Acordo fechado (R$)")}
        <Campo rotulo="Condições do acordo" className="sm:col-span-2" dica="Lance as parcelas em Acordos, na ficha do processo.">
          <Input value={f.acordo_condicoes} onChange={(evento) => mudar("acordo_condicoes")(evento.target.value)} />
        </Campo>
        {dinheiro("valor_maximo_cliente", "Valor máximo do cliente (R$)")}
        <Campo rotulo="Observações" className="sm:col-span-2">
          <Textarea value={f.observacoes} onChange={(evento) => mudar("observacoes")(evento.target.value)} rows={2} />
        </Campo>
      </div>
      <ConversaDoAcordo
        processoId={linha.processoId}
        eventos={eventos}
        ccPadrao={painel.configuracao.cc}
        assinatura={assinaturaEmTexto(painel)}
        assinaturaDoEmail={painel.assinatura}
        contatos={painel.contatos}
        envioPeloOutlook={painel.envioPeloOutlook}
        onAtualizar={() => setVersaoEventos((atual) => atual + 1)}
      />
      <section aria-label="Histórico" className="space-y-1.5">
        <h3 className="flex items-center gap-1 text-xs font-semibold uppercase text-[#285f7a]">
          <History className="size-3.5" aria-hidden /> Histórico
        </h3>
        {eventos === null ? (
          <p className="text-xs text-muted-foreground">Carregando…</p>
        ) : eventos.some(noHistorico) ? (
          <ul className="max-h-48 divide-y divide-[#eef3f5] overflow-y-auto rounded-md border border-[#e6eef0]">
            {eventos.filter(noHistorico).map((evento) => (
              <li key={evento.id} className="px-3 py-1.5">
                <p className="text-sm">{evento.descricao}</p>
                {evento.assunto ? <p className="text-xs text-muted-foreground">{evento.assunto}</p> : null}
                <p className="text-[11px] text-muted-foreground">
                  {formatarDataHora(evento.quando)}
                  {evento.autor ? ` · ${evento.autor}` : ""}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">Nada registrado ainda.</p>
        )}
      </section>
    </DialogoAcao>
  );
}
