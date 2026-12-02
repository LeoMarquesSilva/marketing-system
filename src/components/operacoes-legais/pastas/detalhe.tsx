"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Ban, Bot, ClipboardCheck, ExternalLink, FolderCheck, LoaderCircle, PencilLine, RotateCcw, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ciDoLink } from "@/lib/pastas/regras";
import { linkPastaVios } from "@/lib/vistagem/vios-links";
import { ERROS_DO_CHECK, type AcaoSolicitacao, type DadosDaSolicitacao, type EventoDaSolicitacao, type ListasDoFormulario, type Solicitacao } from "@/lib/pastas/tipos";
import { PASTAS_CHECK_PATH, PASTAS_SOLICITAR_PATH } from "@/lib/access-control";
import { CapaParaAberturaDePasta } from "../vistagem/capa-abertura-ui";
import { Seletor } from "../vistagem/seletor";
import { Aviso, Carregando, Selo } from "../vistagem/ui";
import { SeloStatus, SeloTipo, dataCurta, mensagemDeErro, pastasApi, quando } from "./comum";
import { FormularioPedido, type ModoDoFormulario } from "./formulario";
import { SituacaoNoRobo, TarefasDoPedido } from "./pedido-no-robo";

interface Detalhe {
  solicitacao: Solicitacao;
  historico: EventoDaSolicitacao[];
  acoes: AcaoSolicitacao[];
  linkCentral: string | null;
}

type Painel = "concluir" | "devolver" | "cancelar" | null;

/** Só o que o formulário edita (o resto do pedido não vai na gravação). */
function dadosDoPedido(s: Solicitacao): DadosDaSolicitacao {
  return {
    tipo: s.tipo,
    processo: s.processo,
    departamento: s.departamento,
    area: s.area,
    tipoAcao: s.tipoAcao,
    cliente: s.cliente,
    demandaRisco: s.demandaRisco,
    descricao: s.descricao,
    observacao: s.observacao,
    enviar: s.enviar,
    revisar: s.revisar,
    protocolo: s.protocolo,
  };
}

function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

function Etapa({ responsavel, data }: { responsavel: string | null; data: string | null }) {
  if (!responsavel && !data) return <span className="text-muted-foreground">—</span>;
  return (
    <span>
      {responsavel ?? "Sem responsável"}
      {data ? <span className="text-muted-foreground"> · {dataCurta(data)}</span> : null}
    </span>
  );
}

function LinkVios({ link }: { link: string }) {
  const ci = ciDoLink(link);
  return (
    <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-[#347796] hover:underline">
      {ci ? (ci.tipo === "pasta" ? `Pasta CI ${ci.ci}` : `Tarefa CI ${ci.ci}`) : "Abrir no VIOS"}
      <ExternalLink className="size-3.5" aria-hidden />
    </a>
  );
}

/**
 * O pedido inteiro: dados do formulário, andamento, histórico e as ações que cabem agora. A tela que abriu recarrega a
 * lista quando algo muda (`aoMudar`). O Check (A checar, Em revisão) se faz na aba Check, como na Vistagem.
 */
export function DetalhePedido({
  id,
  listas,
  aoFechar,
  aoMudar,
}: {
  id: string | null;
  listas: ListasDoFormulario | null;
  aoFechar: () => void;
  aoMudar: () => void;
}) {
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [painel, setPainel] = useState<Painel>(null);
  const [link, setLink] = useState("");
  const [motivo, setMotivo] = useState("");
  const [inconsistencia, setInconsistencia] = useState("");
  const [formulario, setFormulario] = useState<ModoDoFormulario | null>(null);
  const router = useRouter();

  const carregar = useCallback(async () => {
    if (!id) return;
    setErro(null);
    try {
      setDetalhe(await pastasApi.get<Detalhe>(`/${id}`));
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }, [id]);

  useEffect(() => {
    setDetalhe(null);
    setPainel(null);
    setLink("");
    setMotivo("");
    setInconsistencia("");
    void carregar();
  }, [carregar]);

  async function agir(acao: AcaoSolicitacao, extra: Record<string, unknown> = {}) {
    if (!id) return;
    setSalvando(true);
    setErro(null);
    try {
      setDetalhe(await pastasApi.patch<Detalhe>(`/${id}`, { acao, ...extra }));
      setPainel(null);
      setMotivo("");
      aoMudar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setSalvando(false);
    }
  }

  async function mandarAoRobo() {
    if (!id) return;
    setSalvando(true);
    setErro(null);
    try {
      setDetalhe(await pastasApi.post<Detalhe>(`/${id}/robo`));
      aoMudar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setSalvando(false);
    }
  }

  const s = detalhe?.solicitacao ?? null;
  // Pedido novo (com o editor da Vistagem): tarefas, robô e capa. Os da Central do SharePoint seguem o formulário antigo.
  const novo = Boolean(s?.escritorio);
  const editarNaPagina = (acao: "editar" | "corrigir") => router.push(`${PASTAS_SOLICITAR_PATH}?pedido=${id}&acao=${acao}`);
  const noCheck = Boolean(s && (s.status === "conferir" || s.status === "revisar") && (detalhe?.acoes.includes("conferir") ?? false));
  // Mesmo objeto enquanto o pedido não muda: o formulário só recomeça quando abre.
  const inicialDoFormulario = useMemo(() => (s ? dadosDoPedido(s) : null), [s]);
  const pode =(acao: AcaoSolicitacao) => Boolean(detalhe?.acoes.includes(acao));
  const abrirPainel = (p: Painel) => () => {
    setPainel((atual) => (atual === p ? null : p));
    setMotivo("");
    setErro(null);
  };

  return (
    <>
      <Dialog open={Boolean(id) && !formulario} onOpenChange={(v) => (!v && !salvando ? aoFechar() : null)}>
        <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
          <DialogHeader className="border-b border-[#e6eef0] px-5 py-4 pr-12 text-left">
            <DialogTitle className="flex flex-wrap items-center gap-2">
              {s ? <SeloTipo tipo={s.tipo} /> : null}
              <span className="font-mono text-base">{s?.processo ?? "Pedido"}</span>
            </DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {s ? (
                <>
                  <SeloStatus s={s} />
                  <span>
                    Pedido por {s.solicitante ?? "—"} em {quando(s.criadoEm)}
                  </span>
                  {detalhe?.linkCentral ? (
                    <a href={detalhe.linkCentral} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#347796] hover:underline">
                      Item {s.sharepointId} na Central
                      <ExternalLink className="size-3" aria-hidden />
                    </a>
                  ) : null}
                </>
              ) : (
                "Carregando o pedido"
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {!s && !erro ? <Carregando rotulo="Carregando o pedido" /> : null}
            {s?.status === "corrigir" ? (
              <Aviso tom="alerta" titulo={`Devolvido ao jurídico${s.devolvidoPor ? ` por ${s.devolvidoPor}` : ""}${s.devolvidoEm ? ` em ${quando(s.devolvidoEm)}` : ""}`}>
                {[s.inconsistencia, s.inconsistenciaMotivo].filter(Boolean).join(": ") || "Sem o motivo."}
              </Aviso>
            ) : null}
            {s?.status === "revisar" && s.checkErro ? (
              <Aviso tom="alerta" titulo={`Erro apontado no Check${s.checkErro.por ? ` por ${s.checkErro.por}` : ""} em ${quando(s.checkErro.em)}`}>
                <b className="font-medium">{ERROS_DO_CHECK.find((erro) => erro.valor === s.checkErro?.tipo)?.rotulo ?? "Erro"}:</b> {s.checkErro.descricao}
              </Aviso>
            ) : null}
            {s?.sharepointErro ? <Aviso tom="erro" titulo="A última gravação na Central do SharePoint falhou">{s.sharepointErro}</Aviso> : null}
            {s?.sharepointAnexos ? (
              <Aviso tom="info">
                Este pedido tem anexos na Central do SharePoint.{" "}
                {detalhe?.linkCentral ? (
                  <a href={detalhe.linkCentral} target="_blank" rel="noreferrer" className="font-medium underline">
                    Abrir o item
                  </a>
                ) : null}
              </Aviso>
            ) : null}

            {s ? (
              <>
                {novo ? (
                  <>
                    <dl className="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                      <Linha rotulo="Cliente">{s.cliente ?? "—"}</Linha>
                      <Linha rotulo="Ação">{s.tipoAcao ?? "—"}</Linha>
                      <Linha rotulo="Área">{s.escritorio ?? "—"}</Linha>
                      {s.pastaCi ? (
                        <Linha rotulo="Pasta no VIOS">
                          <LinkVios link={linkPastaVios(s.pastaCi)} />
                        </Linha>
                      ) : null}
                      <Linha rotulo="Demanda de risco">{s.demandaRisco ? <Selo tom="perigo">Demanda de risco</Selo> : "Não"}</Linha>
                      {s.dataReferencia ? <Linha rotulo="Intimação">{dataCurta(s.dataReferencia)}</Linha> : null}
                    </dl>
                    <section className="space-y-1.5">
                      <h3 className="text-xs font-semibold uppercase text-[#285f7a]">Tarefas pedidas</h3>
                      <TarefasDoPedido tarefas={s.tarefas ?? []} criadas={s.robo?.tarefas} />
                    </section>
                    {s.observacao ? (
                      <section className="space-y-1.5">
                        <h3 className="text-xs font-semibold uppercase text-[#285f7a]">Observação para a controladoria</h3>
                        <div className="whitespace-pre-wrap break-words rounded-md border border-[#dce9eb] bg-[#fbfdfd] p-3 text-sm">{s.observacao}</div>
                      </section>
                    ) : null}
                    <SituacaoNoRobo s={s} />
                    {s.status === "pendente" && !s.pastaCi && detalhe?.acoes.includes("concluir") ? (
                      <section className="space-y-1.5">
                        <h3 className="text-xs font-semibold uppercase text-[#285f7a]">Capa para a abertura no VIOS</h3>
                        <CapaParaAberturaDePasta key={s.id} publicacaoId={s.id} base={`/api/operacoes-legais/pastas/${s.id}/capa`} />
                      </section>
                    ) : null}
                  </>
                ) : (
                  <>
                    <dl className="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                      <Linha rotulo="Cliente">{s.cliente ?? "—"}</Linha>
                      <Linha rotulo="Tipo de ação">{s.tipoAcao ?? "—"}</Linha>
                      <Linha rotulo="Departamento">{s.departamento ?? "—"}</Linha>
                      <Linha rotulo="Área / equipe">{s.area ?? "—"}</Linha>
                      <Linha rotulo="Demanda de risco">{s.demandaRisco ? <Selo tom="perigo">Demanda de risco</Selo> : "Não"}</Linha>
                      <Linha rotulo="Descrição">{s.descricao || "—"}</Linha>
                      <Linha rotulo="Enviar">
                        <Etapa {...s.enviar} />
                      </Linha>
                      <Linha rotulo="Revisar">
                        <Etapa {...s.revisar} />
                      </Linha>
                      <Linha rotulo="Protocolo">
                        <Etapa {...s.protocolo} />
                      </Linha>
                    </dl>
    
                    <section className="space-y-1.5">
                      <h3 className="text-xs font-semibold uppercase text-[#285f7a]">Publicação / observação / fluxo de agendamento</h3>
                      <div className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-[#dce9eb] bg-[#fbfdfd] p-3 text-sm">
                        {s.observacao || "—"}
                      </div>
                    </section>
    
                  </>
                )}

                <dl className="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-4 gap-y-2 border-t border-[#e6eef0] pt-3 text-sm">
                  <Linha rotulo="No VIOS">{s.linkVios ? <LinkVios link={s.linkVios} /> : "—"}</Linha>
                  {s.feitoEm ? <Linha rotulo="Aberto no VIOS">{`${s.feitoPor ?? "—"} em ${quando(s.feitoEm)}`}</Linha> : null}
                  {s.conferidoEm ? <Linha rotulo="Check OK">{`${s.conferidoPor ?? "—"} em ${quando(s.conferidoEm)}${s.checkNota ? `: ${s.checkNota}` : ""}`}</Linha> : null}
                  {s.assumidoPor && s.origem === "sharepoint" ? <Linha rotulo="Na Central, com">{s.assumidoPor}</Linha> : null}
                  {s.canceladoEm ? <Linha rotulo="Cancelado">{`${s.canceladoPor ?? "—"} em ${quando(s.canceladoEm)}${s.canceladoMotivo ? `: ${s.canceladoMotivo}` : ""}`}</Linha> : null}
                  {s.sharepointStatus ? <Linha rotulo="Na Central">{`Status “${s.sharepointStatus}”`}</Linha> : null}
                </dl>

                {detalhe?.historico.length ? (
                  <section className="space-y-1.5 border-t border-[#e6eef0] pt-3">
                    <h3 className="text-xs font-semibold uppercase text-[#285f7a]">Histórico</h3>
                    <ol className="space-y-1.5 text-sm">
                      {detalhe.historico.map((h, i) => (
                        <li key={`${h.em}-${i}`} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3">
                          <span className="font-mono text-xs text-muted-foreground">{quando(h.em)}</span>
                          <span className="min-w-0 break-words">
                            <b className="font-medium">{h.acao}</b>
                            {h.por ? <span className="text-muted-foreground"> · {h.por}</span> : null}
                            {h.detalhe ? <span className="block text-xs text-muted-foreground">{h.detalhe}</span> : null}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </section>
                ) : null}
              </>
            ) : null}

            {painel === "concluir" ? (
              <div className="space-y-2 rounded-md border border-[#47cdd0]/40 bg-[#f2fbfb] p-3">
                <p className="text-sm font-medium">Abriu no VIOS? Cole o link da pasta (ou da tarefa) ou só o CI da pasta.</p>
                <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://bp.vios.com.br/… ou 61674" autoFocus />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={abrirPainel(null)}>
                    Voltar
                  </Button>
                  <Button size="sm" onClick={() => void agir("concluir", { link })} disabled={salvando || !link.trim()}>
                    <FolderCheck />
                    Enviar para o Check
                  </Button>
                </div>
              </div>
            ) : null}
            {painel === "devolver" ? (
              <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3">
                <p className="text-sm font-medium">O que o jurídico precisa corrigir?</p>
                <Seletor
                  rotulo="Motivo da devolução"
                  valor={inconsistencia}
                  onChange={setInconsistencia}
                  placeholder="Motivo"
                  opcoes={(listas?.inconsistencias ?? []).map((valor) => ({ valor, rotulo: valor }))}
                />
                <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} placeholder="Ex.: indicar a parte contrária para constar na pasta" autoFocus />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={abrirPainel(null)}>
                    Voltar
                  </Button>
                  <Button size="sm" onClick={() => void agir("devolver", { inconsistencia, motivo })} disabled={salvando || !inconsistencia || !motivo.trim()}>
                    <RotateCcw />
                    Devolver ao jurídico
                  </Button>
                </div>
              </div>
            ) : null}
            {painel === "cancelar" ? (
              <div className="space-y-2 rounded-md border border-[#dce9eb] bg-[#fbfdfd] p-3">
                <p className="text-sm font-medium">Por que cancelar este pedido?</p>
                <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} autoFocus />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={abrirPainel(null)}>
                    Voltar
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => void agir("cancelar", { motivo })} disabled={salvando || !motivo.trim()}>
                    <Ban />
                    Cancelar o pedido
                  </Button>
                </div>
              </div>
            ) : null}
            {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
          </div>

          {s && detalhe?.acoes.length ? (
            <DialogFooter className="flex-wrap gap-2 border-t border-[#e6eef0] px-5 py-3 sm:justify-between">
              <div className="flex flex-wrap gap-2">
                {pode("cancelar") ? (
                  <Button variant="ghost" size="sm" onClick={abrirPainel("cancelar")} disabled={salvando}>
                    <Ban />
                    Cancelar pedido
                  </Button>
                ) : null}
                {pode("editar") ? (
                  <Button variant="outline" size="sm" onClick={() => (novo ? editarNaPagina("editar") : setFormulario("editar"))} disabled={salvando}>
                    <PencilLine />
                    Editar
                  </Button>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {salvando ? <LoaderCircle className="size-5 animate-spin self-center text-[#3e84a8]" aria-label="Gravando" /> : null}
                {pode("reabrir") ? (
                  <Button variant="outline" size="sm" onClick={() => void agir("reabrir")} disabled={salvando}>
                    <RotateCcw />
                    Reabrir
                  </Button>
                ) : null}
                {noCheck ? (
                  <Button size="sm" onClick={() => router.push(`${PASTAS_CHECK_PATH}?aberto=${id}`)} disabled={salvando}>
                    <ClipboardCheck />
                    Abrir no Check
                  </Button>
                ) : null}
                {pode("tirar") ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void agir("tirar")}
                    disabled={salvando}
                    title="Volta às Pendências para seguir à mão (o que já estiver na fila do robô continua lá)"
                  >
                    <Undo2 />
                    Tirar do robô
                  </Button>
                ) : null}
                {pode("devolver") ? (
                  <Button variant="outline" size="sm" onClick={abrirPainel("devolver")} disabled={salvando}>
                    <RotateCcw />
                    Devolver ao jurídico
                  </Button>
                ) : null}
                {pode("concluir") && novo ? (
                  <Button variant="outline" size="sm" onClick={() => void mandarAoRobo()} disabled={salvando} title="Abre a pasta (se ainda não existe) e lança as tarefas pelo robô">
                    <Bot />
                    Mandar ao robô
                  </Button>
                ) : null}
                {pode("concluir") ? (
                  <Button size="sm" onClick={abrirPainel("concluir")} disabled={salvando}>
                    <FolderCheck />
                    Aberto no VIOS
                  </Button>
                ) : null}
                {pode("corrigir") ? (
                  <Button size="sm" onClick={() => (novo ? editarNaPagina("corrigir") : setFormulario("corrigir"))} disabled={salvando}>
                    <PencilLine />
                    Corrigir e reenviar
                  </Button>
                ) : null}
              </div>
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>

      {formulario && s ? (
        <FormularioPedido
          aberto
          modo={formulario}
          id={s.id}
          inicial={inicialDoFormulario}
          devolucao={formulario === "corrigir" ? [s.inconsistencia, s.inconsistenciaMotivo].filter(Boolean).join(": ") || null : null}
          listas={listas}
          aoFechar={() => setFormulario(null)}
          aoSalvar={() => {
            setFormulario(null);
            void carregar();
            aoMudar();
          }}
        />
      ) : null}
    </>
  );
}
