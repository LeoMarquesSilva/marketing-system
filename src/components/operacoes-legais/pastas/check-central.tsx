"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeft,
  CalendarClock,
  CircleCheck,
  ClipboardList,
  ExternalLink,
  FileText,
  FolderOpen,
  Info,
  Layers,
  ListChecks,
  LoaderCircle,
  RefreshCw,
  SearchX,
  ShieldAlert,
  TriangleAlert,
  Undo2,
  UserRound,
  Workflow,
  X,
} from "lucide-react";
import { Segmented } from "@/components/facilities/form-parts";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { avisosDaAbertura, divergenciasDoPedido, situacaoNoCheck, tarefasParaOCheck } from "@/lib/pastas/check";
import type { DadosDaLista, DetalheDaSolicitacao } from "@/lib/pastas/solicitacoes-server";
import { ERROS_DO_CHECK, type Solicitacao } from "@/lib/pastas/tipos";
import { cn } from "@/lib/utils";
import type { SituacaoCheck } from "@/lib/vistagem/check";
import { lerCnj } from "@/lib/vistagem/capa-abertura";
import { linkPastaVios, linkTarefaVios } from "@/lib/vistagem/vios-links";
import { DialogoAcao, EscolhaEmCartoes, type OpcaoEmCartao } from "../vistagem/dialogo-acao";
import { AutoriaNaFaixa, BOTAO_FAIXA, BOTAO_FAIXA_PRINCIPAL, FaixaDoProcesso, SetasDaFila, type NavegacaoNaFila } from "../vistagem/faixa-processo";
import { IconeArea } from "../vistagem/marcas";
import { IconeOpcao, Seletor } from "../vistagem/seletor";
import { CartoesCheck, SeloSituacao } from "../vistagem/tarefas-check";
import { Aviso, BarraAba, Busca, Carregando, Painel, Secao, Selo, Vazio, linhaLista } from "../vistagem/ui";
import { AcessoPastas, SeloTipo, dataCurta, idade, mensagemDeErro, pastasApi, quando, semAcento } from "./comum";

/**
 * Check da Central de Solicitações (02/12/2026), na esteira da Vistagem: o que o robô fez (a pasta aberta no VIOS, a
 * ATUALIZAÇÃO DE CADASTRO e as tarefas pedidas, com o pedido × o que ficou no VIOS) e o que a controladoria abriu à
 * mão. Mesmas listas do Check da Vistagem: A checar, Em revisão (erro apontado) e Checadas (30 dias).
 */

type Aba = "aChecar" | "revisar" | "checadas";

const ABAS: { valor: Aba; rotulo: string }[] = [
  { valor: "aChecar", rotulo: "A checar" },
  { valor: "revisar", rotulo: "Em revisão" },
  { valor: "checadas", rotulo: "Checadas" },
];

const STATUS_DA_ABA: Record<Aba, Solicitacao["status"]> = { aChecar: "conferir", revisar: "revisar", checadas: "cumprido" };

const VAZIO: Record<Aba, { titulo: string; texto: string }> = {
  aChecar: { titulo: "Nada aguardando o check.", texto: "O que o robô abrir no VIOS (e o que a controladoria abrir à mão) aparece aqui para conferir." },
  revisar: { titulo: "Nada em revisão.", texto: "Pedidos com erro apontado no check ficam aqui até o novo check." },
  checadas: { titulo: "Nenhum pedido checado nos últimos 30 dias.", texto: "Os pedidos com Check OK aparecem aqui." },
};

/** Filtro "Pedido × VIOS", na ordem de gravidade, como no Check da Vistagem. */
const FILTRO_SITUACAO: { valor: SituacaoCheck; rotulo: string; descricao: string; icone: LucideIcon; cor: string }[] = [
  { valor: "diverge", rotulo: "Com divergência", descricao: "Data, horário ou responsável diferente", icone: TriangleAlert, cor: "bg-amber-50 text-amber-800 ring-amber-200" },
  { valor: "conferir", rotulo: "Conferir no VIOS", descricao: "Só a pasta, ou o robô não devolveu algum dado", icone: Info, cor: "" },
  { valor: "confere", rotulo: "Conferem", descricao: "O que o robô devolveu bate com o pedido", icone: CircleCheck, cor: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
];

const ICONE_DO_ERRO: Record<(typeof ERROS_DO_CHECK)[number]["valor"], LucideIcon> = {
  capa: FolderOpen,
  cadastro: ClipboardList,
  data: CalendarClock,
  responsavel: UserRound,
  tarefa: Workflow,
  pedido: FileText,
  outro: TriangleAlert,
};

const OPCOES_DE_ERRO: OpcaoEmCartao[] = ERROS_DO_CHECK.map((erro) => ({ valor: erro.valor, rotulo: erro.rotulo, descricao: erro.descricao, icone: ICONE_DO_ERRO[erro.valor] }));

const ROTULO_DO_ERRO = Object.fromEntries(ERROS_DO_CHECK.map((erro) => [erro.valor, erro.rotulo])) as Record<string, string>;

const SEM_AREA = "Sem área";
const areaDe = (s: Solicitacao) => s.escritorio?.trim() || s.area?.trim() || SEM_AREA;
const FEITO_PELO_ROBO = "Robô do ORQESTRAI";
const ROTULOS_DO_PEDIDO = { anterior: "Pedido anterior", proxima: "Próximo pedido" };
const hojeDoNavegador = () => new Date().toISOString().slice(0, 10);

/** A ordem de cada lista: A checar e Em revisão, o mais antigo primeiro; Checadas, a mais recente primeiro. */
function ordenar(lista: Solicitacao[], aba: Aba): Solicitacao[] {
  const chave = (s: Solicitacao) =>
    aba === "checadas" ? (s.conferidoEm ?? s.atualizadoEm) : aba === "revisar" ? (s.checkErro?.em ?? s.atualizadoEm) : (s.feitoEm ?? s.atualizadoEm);
  return [...lista].sort((a, b) => (aba === "checadas" ? chave(b).localeCompare(chave(a)) : chave(a).localeCompare(chave(b))));
}

function textoDaBusca(s: Solicitacao): string {
  return semAcento(
    [s.processo, s.cliente, s.solicitante, s.feitoPor, s.pastaCi, s.tipoAcao, areaDe(s), ...(s.tarefas ?? []).map((tarefa) => tarefa.tarefa), ...(s.robo?.tarefas ?? []).map((tarefa) => tarefa.ci)]
      .filter(Boolean)
      .join(" ")
  );
}

function LinkVios({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-[#347796] hover:underline">
      {children}
      <ExternalLink className="size-3.5" aria-hidden />
    </a>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd className="min-w-0 break-words text-foreground">{children}</dd>
    </>
  );
}

/* ------------------------------------------------------------ pedido aberto */

type Modo = "nenhum" | "ok" | "erro" | "devolver";

function ItemCheck({
  s,
  aba,
  hoje,
  navegacao,
  onAbrir,
  onVoltar,
  onConcluido,
}: {
  s: Solicitacao;
  aba: Aba;
  hoje: string;
  navegacao: NavegacaoNaFila | null;
  onAbrir: (id: string) => void;
  onVoltar: () => void;
  onConcluido: (id: string, mensagem: string) => void;
}) {
  const [detalhe, setDetalhe] = useState<DetalheDaSolicitacao | null>(null);
  const [modo, setModo] = useState<Modo>("nenhum");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [nota, setNota] = useState("");
  const [tipoDoErro, setTipoDoErro] = useState("");
  const [descricao, setDescricao] = useState("");
  const [motivo, setMotivo] = useState("");

  useEffect(() => {
    let vivo = true;
    pastasApi
      .get<DetalheDaSolicitacao>(`/${s.id}`)
      .then((resposta) => vivo && setDetalhe(resposta))
      .catch((e) => vivo && setErro(mensagemDeErro(e)));
    return () => {
      vivo = false;
    };
  }, [s.id]);

  const checada = aba === "checadas";
  const agendamentos = useMemo(() => tarefasParaOCheck(s), [s]);
  const divergencias = useMemo(() => divergenciasDoPedido(s), [s]);
  const avisos = avisosDaAbertura(s.robo);
  const daPastaNova = s.robo?.abertura?.tarefas ?? [];
  const peloRobo = s.feitoPor === FEITO_PELO_ROBO;
  const tribunal = lerCnj(s.processo)?.tribunal ?? null;
  const base = `ck-pasta-${s.id}`;

  function fechar() {
    if (ocupado) return;
    setModo("nenhum");
    setErro("");
  }

  function apontarErro() {
    setTipoDoErro(divergencias.length ? "data" : "");
    setDescricao(divergencias.join("\n"));
    setErro("");
    setModo("erro");
  }

  async function agir(corpo: Record<string, unknown>, mensagem: string) {
    setOcupado(true);
    setErro("");
    try {
      await pastasApi.patch(`/${s.id}`, corpo);
      setModo("nenhum");
      onConcluido(s.id, mensagem);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  const spinner = <LoaderCircle className="animate-spin" />;

  return (
    <Painel aria-labelledby={`${base}-titulo`} className="@container lg:flex lg:h-full lg:flex-col">
      <Button variant="ghost" size="sm" className="m-2 self-start lg:hidden" onClick={onVoltar}>
        <ArrowLeft />
        Voltar à lista
      </Button>
      <FaixaDoProcesso
        numero={s.processo}
        tribunal={tribunal}
        tituloId={`${base}-titulo`}
        risco={s.demandaRisco}
        selos={
          <>
            <AutoriaNaFaixa papel="Pedido por" nome={s.solicitante} quando={s.criadoEm} fotos={{}} />
            <AutoriaNaFaixa papel={peloRobo ? "Aberto pelo robô" : "Aberto por"} nome={s.feitoPor} quando={s.feitoEm} fotos={{}} />
            {checada ? <AutoriaNaFaixa papel="Check por" nome={s.conferidoPor} quando={s.conferidoEm} fotos={{}} /> : null}
          </>
        }
      >
        {!checada ? (
          <div className="flex flex-wrap items-center gap-2">
            {aba === "aChecar" ? (
              <Button size="sm" variant="outline" className={BOTAO_FAIXA} onClick={apontarErro} disabled={ocupado}>
                <TriangleAlert />
                Encontrei erro
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className={BOTAO_FAIXA}
                onClick={() => {
                  setMotivo(s.checkErro ? `${ROTULO_DO_ERRO[s.checkErro.tipo] ?? "Erro"}: ${s.checkErro.descricao}\n` : "");
                  setErro("");
                  setModo("devolver");
                }}
                disabled={ocupado}
              >
                <Undo2 />
                Devolver para as Pendências
              </Button>
            )}
            <Button
              size="sm"
              className={BOTAO_FAIXA_PRINCIPAL}
              onClick={() => {
                setNota("");
                setErro("");
                setModo("ok");
              }}
              disabled={ocupado}
            >
              <CircleCheck />
              {aba === "revisar" ? "Corrigido: dar check" : "Check OK"}
            </Button>
          </div>
        ) : null}
        {navegacao ? <SetasDaFila navegacao={navegacao} onAbrir={onAbrir} separada={!checada} rotulos={ROTULOS_DO_PEDIDO} /> : null}
      </FaixaDoProcesso>

      {erro && modo === "nenhum" ? (
        <Secao className="shrink-0">
          <Aviso tom="erro">{erro}</Aviso>
        </Secao>
      ) : null}

      {/* Com espaço, a pasta fica à esquerda e o pedido × VIOS à direita, cada um rolando sozinho (como na Vistagem). */}
      <div className="grid lg:min-h-0 lg:flex-1 @max-4xl:overflow-y-auto @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] @4xl:grid-rows-[minmax(0,1fr)] @4xl:divide-x @4xl:divide-[#e6eef0]">
        <section aria-label="A pasta no VIOS" className="min-w-0 overflow-y-auto max-lg:max-h-[75dvh]">
          {s.status === "revisar" && s.checkErro ? (
            <Secao>
              <Aviso tom="alerta" titulo={`Erro apontado${s.checkErro.por ? ` por ${s.checkErro.por}` : ""} em ${quando(s.checkErro.em)}`}>
                <b className="font-medium">{ROTULO_DO_ERRO[s.checkErro.tipo] ?? "Erro"}:</b> <span className="whitespace-pre-wrap">{s.checkErro.descricao}</span>
                <span className="mt-1 block text-xs">Corrija no VIOS e dê o check, ou devolva às Pendências para refazer.</span>
              </Aviso>
            </Secao>
          ) : null}

          <Secao titulo="A pasta no VIOS" id={`${base}-pasta`}>
            <dl className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              <Dado rotulo="Pasta">
                {s.pastaCi ? <LinkVios href={linkPastaVios(s.pastaCi)}>CI {s.pastaCi}</LinkVios> : s.linkVios ? <LinkVios href={s.linkVios}>Abrir no VIOS</LinkVios> : "—"}
              </Dado>
              <Dado rotulo="Pedido">
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <SeloTipo tipo={s.tipo} />
                  {s.robo?.pastaJaExistia ? <Selo tom="neutro">A pasta já existia</Selo> : null}
                  {s.demandaRisco ? (
                    <Selo tom="perigo" icone={ShieldAlert}>
                      Demanda de risco
                    </Selo>
                  ) : null}
                </span>
              </Dado>
              <Dado rotulo="Cliente">{s.cliente ?? "—"}</Dado>
              <Dado rotulo="Ação">{s.tipoAcao ?? "—"}</Dado>
              <Dado rotulo="Área">{areaDe(s)}</Dado>
              {s.dataReferencia ? <Dado rotulo="Intimação">{dataCurta(s.dataReferencia)}</Dado> : null}
              <Dado rotulo="Pedido feito">{`${quando(s.criadoEm)} (${idade(s.criadoEm)})`}</Dado>
            </dl>
            {!peloRobo && s.feitoPor ? (
              <p className="text-xs text-muted-foreground">Aberto à mão por {s.feitoPor}: confira a capa, a ATUALIZAÇÃO DE CADASTRO e as tarefas no VIOS.</p>
            ) : s.robo?.pastaJaExistia ? (
              <p className="text-xs text-muted-foreground">O processo já tinha pasta no VIOS: o robô só lançou as tarefas nela.</p>
            ) : null}
          </Secao>

          {daPastaNova.length || avisos.length ? (
            <Secao titulo="Cadastro da pasta nova" id={`${base}-cadastro`}>
              {daPastaNova.length ? (
                <ul className="space-y-1.5">
                  {daPastaNova.map((tarefa, indice) => (
                    <li key={`${tarefa.tarefa}-${indice}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-[#dce9eb] bg-white px-3 py-2 text-sm">
                      <ClipboardList className="size-4 shrink-0 text-[#3e84a8]" aria-hidden />
                      <span className="font-medium">{tarefa.tarefa}</span>
                      {tarefa.data ? <span className="text-xs text-muted-foreground">{tarefa.data}</span> : null}
                      {tarefa.ci ? (
                        <span className="ml-auto text-xs">
                          <LinkVios href={linkTarefaVios(tarefa.ci)}>CI {tarefa.ci}</LinkVios>
                        </span>
                      ) : (
                        <Selo tom="perigo" className="ml-auto">
                          {tarefa.erro ? `Não criada: ${tarefa.erro}` : "Não criada"}
                        </Selo>
                      )}
                    </li>
                  ))}
                </ul>
              ) : null}
              {avisos.length ? (
                <Aviso tom="alerta" titulo="O robô avisa: conferir à mão">
                  <ul className="list-disc space-y-0.5 pl-4 text-xs">
                    {avisos.map((aviso, indice) => (
                      <li key={indice}>{aviso}</li>
                    ))}
                  </ul>
                </Aviso>
              ) : null}
            </Secao>
          ) : null}

          {detalhe?.solicitacao.observacao ? (
            <Secao titulo="Observação do jurídico" id={`${base}-observacao`}>
              <p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words text-sm text-foreground">{detalhe.solicitacao.observacao}</p>
            </Secao>
          ) : null}

          {checada && s.checkNota ? (
            <Secao titulo="Observação do check" id={`${base}-nota`}>
              <p className="whitespace-pre-wrap break-words text-sm text-foreground">{s.checkNota}</p>
            </Secao>
          ) : null}

          <Secao titulo="Histórico" id={`${base}-historico`}>
            {!detalhe ? (
              <Carregando rotulo="Carregando o histórico" className="py-2" />
            ) : (
              <ol className="space-y-1.5 text-sm">
                {detalhe.historico.map((h, indice) => (
                  <li key={`${h.em}-${indice}`} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3">
                    <span className="font-mono text-xs text-muted-foreground">{quando(h.em)}</span>
                    <span className="min-w-0 break-words">
                      <b className="font-medium">{h.acao}</b>
                      {h.por ? <span className="text-muted-foreground"> · {h.por}</span> : null}
                      {h.detalhe ? <span className="block text-xs text-muted-foreground">{h.detalhe}</span> : null}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Secao>
        </section>

        {/* A coluna inteira tem o fundo das tarefas, até o fim da tela. */}
        <div className="min-w-0 border-t border-[#e6eef0] bg-[#f2f6f7] @4xl:overflow-y-auto @4xl:border-t-0 max-lg:@4xl:max-h-[75dvh]">
          {divergencias.length && !checada ? (
            <div className="px-3 pt-3">
              <Aviso
                tom="alerta"
                titulo={`${divergencias.length === 1 ? "1 divergência" : `${divergencias.length} divergências`} entre o pedido e o VIOS`}
                acao={
                  aba === "aChecar" ? (
                    <Button size="xs" variant="outline" className="border-amber-300 bg-white text-amber-900 hover:bg-amber-100" onClick={apontarErro}>
                      Apontar erro
                    </Button>
                  ) : undefined
                }
              >
                <ul className="space-y-0.5 text-xs">
                  {divergencias.map((texto, indice) => (
                    <li key={indice}>{texto}</li>
                  ))}
                </ul>
              </Aviso>
            </div>
          ) : null}
          <h3 className="px-4 pb-2 pt-4 text-xs font-semibold uppercase text-[#285f7a]">Pedido × no VIOS</h3>
          {agendamentos.length ? (
            <CartoesCheck agendamentos={agendamentos} fotos={{}} hoje={hoje} area={s.escritorio} />
          ) : (
            <p className="px-4 pb-4 text-sm text-muted-foreground">
              {s.tipo === "abertura_agendamentos"
                ? "As tarefas foram pedidas por escrito (veja a observação do jurídico), não pelo editor: confira no VIOS se foram agendadas, com a capa e a ATUALIZAÇÃO DE CADASTRO."
                : "Só abrir a pasta: o jurídico não pediu tarefas. Confira a capa e a ATUALIZAÇÃO DE CADASTRO no VIOS."}
            </p>
          )}
        </div>
      </div>

      <DialogoAcao
        aberto={modo === "ok"}
        onFechar={fechar}
        ocupado={ocupado}
        icone={CircleCheck}
        titulo={aba === "revisar" ? "Corrigido: dar check" : "Check OK"}
        descricao="A pasta e as tarefas estão certas no VIOS. O pedido fica como Cumprido para quem pediu."
        rodape={
          <>
            <Button variant="outline" onClick={fechar} disabled={ocupado}>
              Cancelar
            </Button>
            <Button onClick={() => void agir({ acao: "conferir", nota }, `Check OK: ${s.processo}.`)} disabled={ocupado}>
              {ocupado ? spinner : <CircleCheck />}
              {aba === "revisar" ? "Dar check" : "Check OK"}
            </Button>
          </>
        }
      >
        {divergencias.length ? (
          <Aviso tom="alerta" titulo="Há divergência entre o pedido e o VIOS">
            Dê o check só se já corrigiu no VIOS (ou se a diferença está certa). Senão, aponte o erro.
          </Aviso>
        ) : null}
        <div className="space-y-1.5">
          <label htmlFor={`${base}-nota-ok`} className="text-sm font-medium">
            Observação (opcional)
          </label>
          <Textarea id={`${base}-nota-ok`} value={nota} onChange={(e) => setNota(e.target.value)} rows={3} placeholder="Ex.: completei as partes e o valor da causa" />
        </div>
        {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      </DialogoAcao>

      <DialogoAcao
        aberto={modo === "erro"}
        onFechar={fechar}
        ocupado={ocupado}
        icone={TriangleAlert}
        tom="alerta"
        titulo="Encontrei erro"
        descricao="O pedido vai para Em revisão: corrija no VIOS e dê o check, ou devolva às Pendências para refazer."
        aviso={!tipoDoErro ? "Escolha o tipo do erro." : !descricao.trim() ? "Escreva o que está errado." : null}
        className="sm:max-w-2xl"
        rodape={
          <>
            <Button variant="outline" onClick={fechar} disabled={ocupado}>
              Cancelar
            </Button>
            <Button
              onClick={() => void agir({ acao: "apontar", tipo: tipoDoErro, descricao }, `Erro registrado: ${s.processo} está Em revisão.`)}
              disabled={ocupado || !tipoDoErro || !descricao.trim()}
            >
              {ocupado ? spinner : <TriangleAlert />}
              Registrar erro
            </Button>
          </>
        }
      >
        <EscolhaEmCartoes rotulo="Tipo do erro" opcoes={OPCOES_DE_ERRO} valor={tipoDoErro} onChange={setTipoDoErro} desabilitado={ocupado} />
        <div className="space-y-1.5">
          <label htmlFor={`${base}-descricao`} className="text-sm font-medium">
            O que está errado
          </label>
          <Textarea id={`${base}-descricao`} value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={4} placeholder="Ex.: a vara ficou 1ª Vara Cível; o certo é 2ª Vara Cível" />
        </div>
        {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      </DialogoAcao>

      <DialogoAcao
        aberto={modo === "devolver"}
        onFechar={fechar}
        ocupado={ocupado}
        icone={Undo2}
        tom="alerta"
        titulo="Devolver para as Pendências?"
        descricao="O pedido volta às Pendências da controladoria, com o motivo, para mandar ao robô de novo ou abrir à mão no VIOS."
        aviso={!motivo.trim() ? "Escreva o que falta." : null}
        rodape={
          <>
            <Button variant="outline" onClick={fechar} disabled={ocupado}>
              Cancelar
            </Button>
            <Button onClick={() => void agir({ acao: "voltar", motivo }, `${s.processo} voltou às Pendências.`)} disabled={ocupado || !motivo.trim()}>
              {ocupado ? spinner : <Undo2 />}
              Devolver
            </Button>
          </>
        }
      >
        <div className="space-y-1.5">
          <label htmlFor={`${base}-motivo`} className="text-sm font-medium">
            O que falta
          </label>
          <Textarea id={`${base}-motivo`} value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} />
        </div>
        {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      </DialogoAcao>
    </Painel>
  );
}

/* ------------------------------------------------------------ fila */

function LinhaDoCheck({ s, situacao, checada, aberta, onAbrir }: { s: Solicitacao; situacao: SituacaoCheck; checada: boolean; aberta: boolean; onAbrir: () => void }) {
  const tarefas = s.tarefas?.length ?? 0;
  const quem = checada ? s.conferidoPor : s.feitoPor;
  return (
    <button type="button" onClick={onAbrir} aria-current={aberta ? "true" : undefined} className={cn(linhaLista(aberta), "space-y-1")}>
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-xs font-semibold tabular-nums text-foreground">{s.processo}</span>
        {s.demandaRisco ? (
          <Selo tom="perigo" icone={ShieldAlert}>
            Risco
          </Selo>
        ) : null}
        <SeloSituacao situacao={situacao} />
      </span>
      <span className="block truncate text-sm text-foreground">{s.cliente ?? "—"}</span>
      <span className="block truncate text-xs text-muted-foreground">
        {[
          quem ? `${checada ? "check por" : quem === FEITO_PELO_ROBO ? "aberto pelo robô" : "aberto por"} ${quem === FEITO_PELO_ROBO ? "" : quem}`.trim() : null,
          tarefas ? `${tarefas} ${tarefas === 1 ? "tarefa" : "tarefas"}` : s.tipo === "abertura_agendamentos" ? "tarefas por escrito" : "só a pasta",
          s.pastaCi ? `CI ${s.pastaCi}` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
    </button>
  );
}

/* ------------------------------------------------------------ tela */

type Retorno = { tom: "sucesso" | "erro"; texto: string };

function CheckCentral() {
  const parametros = useSearchParams();
  const pedidoDoLink = parametros.get("aberto");
  const [dados, setDados] = useState<DadosDaLista | null>(null);
  const [erro, setErro] = useState("");
  const [retorno, setRetorno] = useState<Retorno | null>(null);
  const [atualizando, setAtualizando] = useState(false);
  const [aba, setAba] = useState<Aba>("aChecar");
  const [busca, setBusca] = useState("");
  const [area, setArea] = useState("");
  const [situacao, setSituacao] = useState("");
  const [selecionada, setSelecionada] = useState<string | null>(pedidoDoLink);
  const [listaNoCelular, setListaNoCelular] = useState(false);
  const rolagemDaFila = useRef<HTMLDivElement>(null);

  const carregar = useCallback(async (comRobo: boolean) => {
    setErro("");
    try {
      setDados(await pastasApi.get<DadosDaLista>(comRobo ? "?robo=1" : ""));
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }, []);

  // Ao abrir, traz antes o andamento do robô. Veio de um link (?aberto=…): abre a lista em que o pedido está.
  useEffect(() => {
    let vivo = true;
    pastasApi
      .get<DadosDaLista>("?robo=1")
      .then((resposta) => {
        if (!vivo) return;
        setDados(resposta);
        const pedido = pedidoDoLink ? resposta.solicitacoes.find((s) => s.id === pedidoDoLink) : null;
        const lista = pedido ? ABAS.find((item) => STATUS_DA_ABA[item.valor] === pedido.status) : null;
        if (lista) setAba(lista.valor);
      })
      .catch((e) => vivo && setErro(mensagemDeErro(e)));
    return () => {
      vivo = false;
    };
  }, [pedidoDoLink]);

  async function atualizar() {
    setAtualizando(true);
    await carregar(true);
    setAtualizando(false);
  }

  const porAba = useMemo(() => {
    const todos = dados?.solicitacoes ?? [];
    return Object.fromEntries(ABAS.map((item) => [item.valor, ordenar(todos.filter((s) => s.status === STATUS_DA_ABA[item.valor]), item.valor)])) as Record<Aba, Solicitacao[]>;
  }, [dados]);
  const lista = dados ? porAba[aba] : undefined;
  const situacoes = useMemo(() => new Map((dados?.solicitacoes ?? []).map((s) => [s.id, situacaoNoCheck(s)])), [dados]);
  const situacaoDe = (s: Solicitacao): SituacaoCheck => situacoes.get(s.id) ?? "conferir";

  const areasDaLista = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const s of lista ?? []) mapa.set(areaDe(s), (mapa.get(areaDe(s)) ?? 0) + 1);
    return [...mapa.entries()].sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  }, [lista]);
  const areaAtiva = areasDaLista.some(([nome]) => nome === area) ? area : "";
  const contagemSituacao = new Map<string, number>();
  for (const s of lista ?? []) contagemSituacao.set(situacaoDe(s), (contagemSituacao.get(situacaoDe(s)) ?? 0) + 1);

  const termo = semAcento(busca.trim());
  const filtrada = (lista ?? []).filter(
    (s) => (!areaAtiva || areaDe(s) === areaAtiva) && (!situacao || situacaoDe(s) === situacao) && (!termo || textoDaBusca(s).includes(termo))
  );
  // A fila por área (ordem alfabética), cada área na ordem da lista: é por ela que as setas andam.
  const grupos = [...new Set(filtrada.map(areaDe))].sort((a, b) => a.localeCompare(b, "pt-BR")).map((nome) => ({ area: nome, itens: filtrada.filter((s) => areaDe(s) === nome) }));
  const ordem = grupos.flatMap((grupo) => grupo.itens);
  const ids = ordem.map((s) => s.id);
  const indiceAberta = selecionada && ids.includes(selecionada) ? ids.indexOf(selecionada) : ids.length ? 0 : -1;
  const aberta = indiceAberta >= 0 ? ordem[indiceAberta] : null;
  const navegacao: NavegacaoNaFila | null = aberta
    ? { posicao: indiceAberta + 1, total: ids.length, anterior: ids[indiceAberta - 1] ?? null, proxima: ids[indiceAberta + 1] ?? null }
    : null;

  useEffect(() => {
    rolagemDaFila.current?.querySelector("[aria-current=true]")?.scrollIntoView({ block: "nearest" });
  }, [aberta?.id]);

  function abrir(id: string) {
    setSelecionada(id);
    setListaNoCelular(false);
  }

  function mudarAba(nova: Aba) {
    setAba(nova);
    setSelecionada(null);
  }

  function limparFiltros() {
    setBusca("");
    setArea("");
    setSituacao("");
  }

  function concluido(id: string, mensagem: string) {
    const posicao = ids.indexOf(id);
    if (posicao >= 0) setSelecionada(ids[posicao + 1] ?? ids[posicao - 1] ?? null);
    setRetorno({ tom: "sucesso", texto: mensagem });
    void carregar(false);
  }

  const hoje = hojeDoNavegador();

  return (
    <div className="space-y-4">
      <BarraAba
        resumo={
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="Situação do check"
              value={aba}
              options={ABAS.map((item) => ({ value: item.valor, label: dados ? `${item.rotulo} ${porAba[item.valor].length}` : item.rotulo }))}
              onChange={mudarAba}
            />
            <Seletor
              rotulo="Pedido × VIOS"
              className="sm:w-56"
              valor={situacao}
              onChange={setSituacao}
              todos={{ rotulo: "Todas as situações", contagem: lista?.length, icone: <IconeOpcao icone={ListChecks} /> }}
              opcoes={FILTRO_SITUACAO.map((opcao) => ({
                valor: opcao.valor,
                rotulo: opcao.rotulo,
                descricao: opcao.descricao,
                contagem: contagemSituacao.get(opcao.valor) ?? 0,
                icone: <IconeOpcao icone={opcao.icone} className={opcao.cor || undefined} />,
              }))}
            />
            <Button variant="outline" onClick={() => void atualizar()} disabled={atualizando || !dados} title="Traz o andamento do robô e recarrega a lista">
              {atualizando ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
              Atualizar
            </Button>
          </div>
        }
      >
        <Busca
          value={busca}
          onChange={(evento) => {
            setBusca(evento.target.value);
            if (evento.target.value.trim()) setListaNoCelular(true);
          }}
          onKeyDown={(evento) => {
            if (evento.key === "Enter" && ids[0]) abrir(ids[0]);
            if (evento.key === "Escape") setBusca("");
          }}
          placeholder="Buscar processo, cliente, pessoa, tarefa ou CI"
          aria-label="Buscar pedido"
        />
        <Seletor
          rotulo="Área"
          className="sm:w-60"
          valor={areaAtiva}
          onChange={setArea}
          todos={{ rotulo: "Todas as áreas", contagem: lista?.length, icone: <IconeOpcao icone={Layers} /> }}
          opcoes={areasDaLista.map(([nome, quantidade]) => ({ valor: nome, rotulo: nome, contagem: quantidade, icone: <IconeArea area={nome} /> }))}
        />
      </BarraAba>

      {retorno ? (
        <Aviso
          tom={retorno.tom}
          acao={
            <Button variant="ghost" size="icon-xs" className="-my-1 -mr-1" aria-label="Fechar aviso" onClick={() => setRetorno(null)}>
              <X />
            </Button>
          }
        >
          {retorno.texto}
        </Aviso>
      ) : null}
      {erro ? (
        <Aviso
          tom="erro"
          acao={
            <Button size="xs" variant="outline" onClick={() => void atualizar()} disabled={atualizando}>
              Tentar de novo
            </Button>
          }
        >
          {erro}
        </Aviso>
      ) : null}

      {lista === undefined ? (
        erro ? null : (
          <Painel>
            <Carregando rotulo="Carregando o check" />
          </Painel>
        )
      ) : lista.length === 0 ? (
        <Painel>
          <Vazio icone={ListChecks} titulo={VAZIO[aba].titulo}>
            {VAZIO[aba].texto}
          </Vazio>
        </Painel>
      ) : filtrada.length === 0 ? (
        <Painel>
          <Vazio icone={SearchX} titulo="Nenhum pedido com esses filtros.">
            <Button variant="link" className="h-auto p-0" onClick={limparFiltros}>
              Limpar filtros
            </Button>
          </Vazio>
        </Painel>
      ) : (
        <div className="grid gap-4 lg:h-[calc(100dvh-10.5rem)] lg:min-h-[30rem] lg:grid-cols-[minmax(260px,320px)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
          <Painel aria-label="Fila do check" className={cn("lg:flex lg:h-full lg:flex-col", aberta && !listaNoCelular && "hidden lg:flex")}>
            <div className="border-b border-[#e6eef0] px-4 py-2 text-xs font-medium text-muted-foreground">
              {busca.trim() ? `${ordem.length} ${ordem.length === 1 ? "resultado" : "resultados"} para “${busca.trim()}”` : <>Fila · <span className="tabular-nums">{ordem.length}</span></>}
            </div>
            <div ref={rolagemDaFila} className="max-h-[70vh] overflow-auto lg:max-h-none lg:flex-1">
              {grupos.map((grupo) => (
                <section key={grupo.area} aria-label={grupo.area}>
                  <h3 className="sticky top-0 z-10 flex items-center gap-2 border-b border-[#e6eef0] bg-[#f7fbfc] px-4 py-2 text-xs font-semibold text-[#285f7a]">
                    <IconeArea area={grupo.area} />
                    <span className="truncate">{grupo.area}</span>
                    <span className="font-normal tabular-nums text-muted-foreground">{grupo.itens.length}</span>
                  </h3>
                  <ul>
                    {grupo.itens.map((s) => (
                      <li key={s.id} className="border-b border-[#eef3f5] last:border-b-0">
                        <LinhaDoCheck s={s} situacao={situacaoDe(s)} checada={aba === "checadas"} aberta={s.id === aberta?.id} onAbrir={() => abrir(s.id)} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </Painel>

          <div className={cn("min-w-0 lg:h-full lg:min-h-0", (!aberta || listaNoCelular) && "hidden lg:block")}>
            {aberta ? (
              <ItemCheck
                key={aberta.id}
                s={aberta}
                aba={aba}
                hoje={hoje}
                navegacao={navegacao}
                onAbrir={abrir}
                onVoltar={() => setListaNoCelular(true)}
                onConcluido={concluido}
              />
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

export function CheckCentralClient() {
  return (
    <AcessoPastas>
      <CheckCentral />
    </AcessoPastas>
  );
}
