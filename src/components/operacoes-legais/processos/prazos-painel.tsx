"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CalendarClock, Check, ChevronDown, ChevronRight, History, LoaderCircle, PencilLine, Plus, Quote, TriangleAlert, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ROTULO_ORIGEM_DIAS, ROTULO_SITUACAO_PRAZO, type SituacaoPrazo } from "@/lib/processos/prazos";
import type { PrazoDoProcesso } from "@/lib/processos/prazos-server";
import { cn } from "@/lib/utils";
import { SeletorBusca, type OpcaoSeletor } from "../vistagem/seletor";
import { Aviso, Campo, Painel, PainelTopo, Selo, campoClasse, type TomSelo } from "../vistagem/ui";
import { mensagemDeErro, processosApi } from "./processos-api";

/**
 * Prazos em curso do processo. O que a IA achou nos autos chega como sugestão, com o porquê (a intimação, a página e o
 * trecho, por que não houve manifestação, de onde vêm os dias) e o fluxo do tipo de tarefa da área no VIOS (Enviar,
 * Revisar, Protocolar), contado pelo motor da vistagem. A pessoa ajusta, aceita ou recusa; o aceito vai ao robô de
 * agendamento junto com a abertura da pasta (sem publicação).
 */

export interface OpcoesDePrazo {
  area: string | null;
  areaDoCatalogo: string | null;
  contagemPadrao: "uteis" | "corridos";
  tribunal: string | null;
  tarefas: { id: string; nome: string; nomeVios: string | null }[];
  usuarios: { id: string; nome: string }[];
}

interface Simulacao {
  fatal: string;
  enviar: string | null;
  revisar: string | null;
  protocolar: string | null;
  faixa: string;
  explicacao: string[];
  contagem: "uteis" | "corridos";
  tarefa: { id: string; nome: string; nomeVios?: string | null } | null;
}

interface Formulario {
  ato: string;
  tarefaId: string;
  dataIntimacao: string;
  formaIntimacao: string;
  dias: string;
  contagem: "" | "uteis" | "corridos";
  fundamento: string;
  responsavel: string;
  revisor: string;
}

const TOM_SITUACAO: Record<SituacaoPrazo, TomSelo> = { sugerido: "ia", aceito: "sucesso", recusado: "neutro", cumprido: "marca", perdido: "perigo", cancelado: "neutro" };
const FAIXA: Record<string, { rotulo: string; tom: TomSelo }> = {
  vencido: { rotulo: "Vencido", tom: "perigo" },
  ate_5_dias: { rotulo: "Em até 5 dias úteis", tom: "alerta" },
  em_curso: { rotulo: "Em curso", tom: "neutro" },
};
const CONFIANCA: Record<string, string> = { alta: "confiança alta", media: "confiança média", baixa: "confiança baixa" };
const ENVIO: Record<string, { rotulo: string; tom: TomSelo }> = {
  fila: { rotulo: "Na fila do robô", tom: "alerta" },
  feito: { rotulo: "Agendado no VIOS", tom: "sucesso" },
  erro: { rotulo: "Erro no envio", tom: "perigo" },
  pendente: { rotulo: "Com o cadastro (Central)", tom: "marca" },
};

export function dataBr(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return `${dia}/${mes}/${ano}`;
}

const VAZIO: Formulario = { ato: "", tarefaId: "", dataIntimacao: "", formaIntimacao: "", dias: "", contagem: "", fundamento: "", responsavel: "", revisor: "" };

const doPrazo = (prazo: PrazoDoProcesso): Formulario => ({
  ato: prazo.ato,
  tarefaId: prazo.tarefaId ?? "",
  dataIntimacao: prazo.dataIntimacao ?? "",
  formaIntimacao: prazo.formaIntimacao ?? "",
  dias: prazo.dias ? String(prazo.dias) : "",
  contagem: prazo.contagem ?? "",
  fundamento: prazo.fundamento ?? "",
  responsavel: prazo.responsavel ?? "",
  revisor: prazo.revisor ?? "",
});

function corpoDoFormulario(form: Formulario) {
  return {
    ato: form.ato.trim(),
    tarefaId: form.tarefaId || null,
    dataIntimacao: form.dataIntimacao || null,
    formaIntimacao: form.formaIntimacao.trim() || null,
    dias: form.dias ? Number(form.dias) : null,
    contagem: form.contagem || null,
    fundamento: form.fundamento.trim() || null,
    responsavel: form.responsavel || null,
    revisor: form.revisor || null,
  };
}

/** As datas do fluxo, lado a lado. */
function Fluxo({ fatal, enviar, revisar, protocolar }: { fatal: string | null; enviar: string | null; revisar: string | null; protocolar: string | null }) {
  const itens = [
    ["Enviar", enviar],
    ["Revisar", revisar],
    ["Protocolar", protocolar],
    ["Fatal", fatal],
  ] as const;
  return (
    <dl className="grid grid-cols-4 gap-2 text-center">
      {itens.map(([rotulo, data]) => (
        <div key={rotulo} className={cn("rounded-md border border-[#e6eef0] px-2 py-1.5", rotulo === "Fatal" && "border-[#10293a]/30 bg-[#f4f7f8]")}>
          <dt className="text-[11px] text-muted-foreground">{rotulo}</dt>
          <dd className="text-sm font-semibold tabular-nums text-[#10293a]">{dataBr(data)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Por que a IA (ou a equipe) achou este prazo: a intimação e o trecho, os dias e por que segue em curso. */
function PorQue({ prazo }: { prazo: PrazoDoProcesso }) {
  const contagem = prazo.contagem === "corridos" ? "corridos" : prazo.contagem === "uteis" ? "úteis" : "";
  const origem = prazo.origemDias ? ROTULO_ORIGEM_DIAS[prazo.origemDias] : null;
  // O fundamento repete a origem quando os dias estão na decisão ("fixado na decisão").
  const fundamento = prazo.fundamento && prazo.fundamento.trim().toLowerCase() !== origem?.toLowerCase() ? prazo.fundamento : null;
  // "Lido nos autos, p. X" só repete a página: não diz o que foi pedido.
  const pedido = prazo.motivo && !/^lido nos autos\b/i.test(prazo.motivo.trim()) ? prazo.motivo : null;
  return (
    <div className="space-y-3 text-sm text-[#10293a]">
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Intimação</dt>
          <dd>
            {dataBr(prazo.dataIntimacao)}
            {prazo.formaIntimacao ? ` · ${prazo.formaIntimacao}` : ""}
            {prazo.pagina ? <span className="text-muted-foreground"> · p. {prazo.pagina} dos autos</span> : null}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Prazo</dt>
          <dd>
            {prazo.dias ? `${prazo.dias} dias ${contagem}` : "dias não informados"}
            {origem ? <span className="text-muted-foreground"> · {origem}</span> : null}
            {fundamento ? <span className="text-muted-foreground"> ({fundamento})</span> : null}
          </dd>
        </div>
      </dl>
      {prazo.trecho ? (
        <blockquote className="flex gap-2 rounded-md border-l-2 border-[#47cdd0] bg-[#f2fbfb] px-3 py-2 text-xs text-[#285f7a]">
          <Quote className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="whitespace-pre-line">{prazo.trecho}</span>
        </blockquote>
      ) : null}
      {pedido ? (
        <p>
          <span className="font-medium">O que foi pedido:</span> {pedido}
        </p>
      ) : null}
      {prazo.semManifestacao ? (
        <p className="text-[13px]">
          <span className="font-medium">Por que segue em curso:</span> <span className="text-muted-foreground">{prazo.semManifestacao}</span>
        </p>
      ) : null}
    </div>
  );
}

/** Hoje em Brasília, AAAA-MM-DD. */
const hojeIso = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/** "há 8 anos e 2 meses", "há 3 meses", "há 12 dias". */
function haQuanto(desde: string, ate: string): string {
  const [a1, m1, d1] = desde.split("-").map(Number);
  const [a2, m2, d2] = ate.split("-").map(Number);
  let meses = (a2 - a1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  if (meses < 1) {
    const dias = Math.round((Date.parse(ate) - Date.parse(desde)) / 86_400_000);
    return `há ${dias} dia${dias === 1 ? "" : "s"}`;
  }
  const anos = Math.floor(meses / 12);
  meses %= 12;
  const partes = [anos ? `${anos} ano${anos === 1 ? "" : "s"}` : "", meses ? `${meses} ${meses === 1 ? "mês" : "meses"}` : ""].filter(Boolean);
  return `há ${partes.join(" e ")}`;
}

/** Os autos dizem que o prazo já correu (certidão de decurso, preclusão): pode não estar mais em curso. */
const DECURSO = /decurso|decorreu|transcorr|preclus|precluso|escoou|esgotou o prazo/i;

/**
 * Prazo lido em autos antigos cuja fatal já passou: em vez de agendar uma data retroativa, pergunta de que dia contar,
 * com o motivo. O padrão é o dia seguinte a hoje (os autos acabaram de chegar ao escritório, na entrada do cliente); dá
 * para escolher outra data (ex.: a da procuração ou da habilitação) ou recusar o prazo como já perdido.
 */
function ContarDeQuando({
  prazo,
  processoId,
  area,
  ocupado,
  onDecidir,
}: {
  prazo: PrazoDoProcesso;
  processoId: string;
  area: string | null;
  ocupado: boolean;
  onDecidir: (decisao: string | null, ajustes?: Record<string, unknown>) => void;
}) {
  const hoje = hojeIso();
  const [escolha, setEscolha] = useState<"hoje" | "outra">("hoje");
  const [outra, setOutra] = useState("");
  const [conta, setConta] = useState<{ base: string; calculo: Simulacao } | null>(null);
  const [falha, setFalha] = useState("");
  const base = escolha === "hoje" ? hoje : /^\d{4}-\d{2}-\d{2}$/.test(outra) ? outra : "";
  const simulacao = conta?.base === base ? conta.calculo : null;
  const decorrido = DECURSO.test(`${prazo.semManifestacao ?? ""} ${prazo.motivo ?? ""}`);

  useEffect(() => {
    if (!base || !prazo.dias) return;
    let ativo = true;
    processosApi
      .post<{ calculo: Simulacao }>(`/${processoId}/prazos`, { simular: true, dataIntimacao: base, dias: prazo.dias, contagem: prazo.contagem || null, tarefaId: prazo.tarefaId || null, area })
      .then(
        (resposta) => {
          if (!ativo) return;
          setConta({ base, calculo: resposta.calculo });
          setFalha("");
        },
        (erro: unknown) => {
          if (ativo) setFalha(mensagemDeErro(erro));
        }
      );
    return () => {
      ativo = false;
    };
  }, [base, processoId, area, prazo.dias, prazo.contagem, prazo.tarefaId]);

  function aceitar() {
    if (!base) return;
    const intimacao = `${dataBr(prazo.dataIntimacao)}${prazo.formaIntimacao ? `, ${prazo.formaIntimacao}` : ""}`;
    const original = `intimação original: ${intimacao}`;
    const motivo = escolha === "hoje" ? "recebimento dos autos pelo escritório" : `data escolhida pela equipe`;
    onDecidir("aceitar", {
      dataIntimacao: base,
      formaIntimacao: `Contagem a partir de ${dataBr(base)} (${original})`.slice(0, 120),
      observacao: [
        prazo.observacao,
        `Prazo lido em autos antigos: contado da intimação original (${intimacao}), a fatal seria ${dataBr(prazo.dataFatal)}, já passada. Contagem a partir de ${dataBr(base)} (${motivo}), decidida na conferência em ${dataBr(hoje)}.`,
      ]
        .filter(Boolean)
        .join("\n"),
    });
  }

  return (
    <div className="space-y-3 rounded-md border border-amber-200 bg-amber-50/60 p-3">
      <div className="flex items-start gap-2">
        <History className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden />
        <div className="min-w-0 space-y-1 text-sm">
          <p className="font-semibold text-[#10293a]">Contar o prazo a partir de que dia?</p>
          <p className="text-[13px] leading-5 text-[#4a5a64]">
            Contado da intimação ({dataBr(prazo.dataIntimacao)}), a fatal seria <span className="font-medium tabular-nums">{dataBr(prazo.dataFatal)}</span>,{" "}
            {haQuanto(String(prazo.dataFatal), hoje)}. Agendar essa data não serve: o prazo ficaria vencido no VIOS. Como os autos acabaram de chegar ao escritório,
            a contagem costuma partir do dia seguinte ao recebimento; se o prazo já se perdeu, recuse.
          </p>
        </div>
      </div>
      {decorrido ? (
        <p className="flex items-start gap-1.5 rounded-md bg-white px-2.5 py-1.5 text-[13px] text-amber-800">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Os autos registram o decurso desse prazo: ele pode já ter se encerrado. Confira antes de contar de novo.
        </p>
      ) : null}
      <div className="space-y-2" role="radiogroup" aria-label="Contar a partir de">
        <label className="flex cursor-pointer items-start gap-2 text-sm">
          <input type="radio" className="mt-1 accent-[#347796]" checked={escolha === "hoje"} onChange={() => setEscolha("hoje")} />
          <span>
            Do dia seguinte a hoje <span className="text-muted-foreground">(recebimento dos autos em {dataBr(hoje)})</span>
          </span>
        </label>
        <label className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
          <input type="radio" className="accent-[#347796]" checked={escolha === "outra"} onChange={() => setEscolha("outra")} />
          <span>De outra data</span>
          <span className="text-xs text-muted-foreground">(ex.: a da procuração ou da habilitação nos autos)</span>
          <Input type="date" className="h-8 w-40" value={outra} max={hoje} onChange={(evento) => {
            setOutra(evento.target.value);
            setEscolha("outra");
          }} />
        </label>
      </div>
      {simulacao ? (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">Contando do dia seguinte a {dataBr(base)}:</p>
          <Fluxo fatal={simulacao.fatal} enviar={simulacao.enviar} revisar={simulacao.revisar} protocolar={simulacao.protocolar} />
        </div>
      ) : null}
      {falha ? <Aviso tom="erro">{falha}</Aviso> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="outline" disabled={ocupado} onClick={() => onDecidir("recusar")}>
          <X /> Recusar: o prazo já se perdeu
        </Button>
        <Button size="sm" disabled={ocupado || !base || !simulacao} onClick={aceitar} title={!prazo.tarefaId ? "Escolha o tipo de tarefa em Ajustar" : undefined}>
          {ocupado ? <LoaderCircle className="animate-spin" /> : <Check />} Aceitar contando de {base ? dataBr(base) : "…"}
        </Button>
      </div>
    </div>
  );
}

function Memoria({ linhas }: { linhas: string[] }) {
  const [aberta, setAberta] = useState(false);
  if (!linhas.length) return null;
  return (
    <div>
      <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-[#347796] hover:underline" onClick={() => setAberta((atual) => !atual)} aria-expanded={aberta}>
        {aberta ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />} Memória do cálculo
      </button>
      {aberta ? (
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-xs text-muted-foreground">
          {linhas.map((linha, i) => (
            <li key={i}>{linha}</li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/** O formulário do prazo: o cálculo é refeito no servidor (motor da vistagem) a cada mudança. */
function FormularioDoPrazo({
  processoId,
  area,
  opcoes,
  inicial,
  comAto,
  ocupado,
  rodape,
}: {
  processoId: string;
  area: string | null;
  opcoes: OpcoesDePrazo;
  inicial: Formulario;
  comAto: boolean;
  ocupado: boolean;
  rodape: (form: Formulario) => ReactNode;
}) {
  const [form, setForm] = useState(inicial);
  // A conta vale para os campos com que foi feita: mudou a data, os dias, a contagem ou a tarefa, some até a próxima.
  const [conta, setConta] = useState<{ chave: string; calculo: Simulacao } | null>(null);
  const [falha, setFalha] = useState("");
  const muda = <K extends keyof Formulario>(chave: K, valor: Formulario[K]) => setForm((atual) => ({ ...atual, [chave]: valor }));

  const dias = Number(form.dias);
  const calculavel = /^\d{4}-\d{2}-\d{2}$/.test(form.dataIntimacao) && dias >= 1 && dias <= 365;
  const chave = [form.dataIntimacao, form.dias, form.contagem, form.tarefaId].join("|");
  const simulacao = calculavel && conta?.chave === chave ? conta.calculo : null;

  useEffect(() => {
    if (!calculavel) return;
    let ativo = true;
    const espera = setTimeout(() => {
      processosApi
        .post<{ calculo: Simulacao }>(`/${processoId}/prazos`, { simular: true, dataIntimacao: form.dataIntimacao, dias, contagem: form.contagem || null, tarefaId: form.tarefaId || null, area })
        .then(
          (resposta) => {
            if (!ativo) return;
            setConta({ chave, calculo: resposta.calculo });
            setFalha("");
          },
          (erro: unknown) => {
            if (ativo) setFalha(mensagemDeErro(erro));
          }
        );
    }, 350);
    return () => {
      ativo = false;
      clearTimeout(espera);
    };
  }, [processoId, area, calculavel, chave, dias, form.dataIntimacao, form.contagem, form.tarefaId]);

  const tarefas: OpcaoSeletor[] = opcoes.tarefas.map((tarefa) => ({ valor: tarefa.id, rotulo: tarefa.nomeVios ?? tarefa.nome }));
  const usuarios: OpcaoSeletor[] = opcoes.usuarios.map((usuario) => ({ valor: usuario.nome, rotulo: usuario.nome }));

  return (
    <div className="space-y-3 rounded-md border border-[#e6eef0] bg-white p-3">
      {comAto ? (
        <Campo rotulo="Ato ou providência">
          <Input value={form.ato} onChange={(evento) => muda("ato", evento.target.value)} placeholder="Ex.: manifestar sobre o laudo pericial" />
        </Campo>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo={`Tipo de tarefa (lista ${opcoes.areaDoCatalogo ?? opcoes.area ?? "da área"} no VIOS)`} dica="Define o fluxo: Enviar, Revisar e Protocolar.">
          <SeletorBusca valor={form.tarefaId} onChange={(valor) => muda("tarefaId", valor)} opcoes={tarefas} rotulo="Tipo de tarefa" placeholder="Escolha o tipo de tarefa…" buscaPlaceholder="Buscar tarefa…" />
        </Campo>
        <Campo rotulo="Data da intimação">
          <Input type="date" value={form.dataIntimacao} onChange={(evento) => muda("dataIntimacao", evento.target.value)} />
        </Campo>
        <Campo rotulo="Dias">
          <Input type="number" min={1} max={365} value={form.dias} onChange={(evento) => muda("dias", evento.target.value)} />
        </Campo>
        <Campo rotulo="Contagem" dica={`Padrão da área: ${opcoes.contagemPadrao === "corridos" ? "dias corridos" : "dias úteis"}.`}>
          <select className={campoClasse} value={form.contagem} onChange={(evento) => muda("contagem", evento.target.value as Formulario["contagem"])}>
            <option value="">Padrão da área</option>
            <option value="uteis">Dias úteis</option>
            <option value="corridos">Dias corridos</option>
          </select>
        </Campo>
        <Campo rotulo="Como foi intimado">
          <Input value={form.formaIntimacao} onChange={(evento) => muda("formaIntimacao", evento.target.value)} placeholder="DJEN, portal, carta…" />
        </Campo>
        <Campo rotulo="Fundamento dos dias">
          <Input value={form.fundamento} onChange={(evento) => muda("fundamento", evento.target.value)} placeholder="Ex.: art. 1.003, § 5º, do CPC" />
        </Campo>
        <Campo rotulo="Responsável">
          <SeletorBusca valor={form.responsavel} onChange={(valor) => muda("responsavel", valor)} opcoes={usuarios} rotulo="Responsável" placeholder="Escolha…" buscaPlaceholder="Buscar pessoa…" />
        </Campo>
        <Campo rotulo="Revisor">
          <SeletorBusca valor={form.revisor} onChange={(valor) => muda("revisor", valor)} opcoes={usuarios} rotulo="Revisor" placeholder="Escolha…" buscaPlaceholder="Buscar pessoa…" />
        </Campo>
      </div>
      {simulacao ? (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Conta do motor da vistagem{opcoes.tribunal ? ` (${opcoes.tribunal})` : ""}: {simulacao.contagem === "corridos" ? "dias corridos" : "dias úteis"}
            {simulacao.tarefa ? ` · fluxo de "${simulacao.tarefa.nomeVios ?? simulacao.tarefa.nome}"` : " · sem tipo de tarefa, fluxo padrão"}
          </p>
          <Fluxo fatal={simulacao.fatal} enviar={simulacao.enviar} revisar={simulacao.revisar} protocolar={simulacao.protocolar} />
          <Memoria linhas={simulacao.explicacao} />
        </div>
      ) : null}
      {falha ? <Aviso tom="erro">{falha}</Aviso> : null}
      <div className="flex flex-wrap justify-end gap-2">{ocupado ? <LoaderCircle className="size-4 animate-spin self-center text-muted-foreground" /> : null}{rodape(form)}</div>
    </div>
  );
}

function CartaoDoPrazo({
  prazo,
  processoId,
  area,
  opcoes,
  onPrazos,
  onErro,
  onFeito,
}: {
  prazo: PrazoDoProcesso;
  processoId: string;
  area: string | null;
  opcoes: OpcoesDePrazo | null;
  onPrazos: (prazos: PrazoDoProcesso[]) => void;
  onErro: (mensagem: string) => void;
  onFeito?: (mensagem: string) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const envio = prazo.envio ? ENVIO[String(prazo.envio.situacao)] : null;
  const travado = Boolean(prazo.envio && ["fila", "feito"].includes(String(prazo.envio.situacao)));
  const aberto = prazo.situacao === "sugerido" || prazo.situacao === "aceito";

  async function decidir(decisao: string | null, ajustes: Record<string, unknown> = {}) {
    setOcupado(true);
    onErro("");
    try {
      const resposta = await processosApi.patch<{ prazos: PrazoDoProcesso[] }>(`/${processoId}/prazos/${prazo.id}`, decisao ? { decisao, ...ajustes } : ajustes);
      onPrazos(resposta.prazos);
      setEditando(false);
      onFeito?.(decisao === "aceitar" ? `Prazo aceito: ${prazo.ato}.` : decisao === "recusar" ? `Prazo recusado: ${prazo.ato}.` : decisao ? `Prazo atualizado: ${prazo.ato}.` : `Prazo ajustado: ${prazo.ato}.`);
    } catch (erro) {
      onErro(mensagemDeErro(erro));
    } finally {
      setOcupado(false);
    }
  }

  const faixa = prazo.calculo?.faixa && aberto ? FAIXA[prazo.calculo.faixa] : null;
  // Fatal já passada num prazo ainda a decidir (lido em autos antigos): pergunta de que dia contar.
  const retroativo = prazo.situacao === "sugerido" && !travado && Boolean(prazo.dataFatal && prazo.dataFatal < hojeIso());

  return (
    <li className="space-y-3 px-4 py-3">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[#10293a]">{prazo.ato}</p>
          <p className="text-xs text-muted-foreground">
            {prazo.tarefaNome ? `Tarefa no VIOS: ${prazo.tarefaNome}` : "Sem tipo de tarefa da área: escolha antes de aceitar"}
            {prazo.area ? ` · ${prazo.area}` : ""}
            {" · "}
            {prazo.origem === "ia" ? `achado pela IA${prazo.confianca ? `, ${CONFIANCA[prazo.confianca]}` : ""}` : "incluído pela equipe"}
            {prazo.decididoPorNome ? ` · ${ROTULO_SITUACAO_PRAZO[prazo.situacao].toLowerCase()} por ${prazo.decididoPorNome}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {faixa ? <Selo tom={faixa.tom}>{faixa.rotulo}</Selo> : null}
          <Selo tom={TOM_SITUACAO[prazo.situacao]}>{ROTULO_SITUACAO_PRAZO[prazo.situacao]}</Selo>
          {envio ? (
            <Selo tom={envio.tom} titulo={prazo.envio?.erro ? String(prazo.envio.erro) : undefined}>
              {envio.rotulo}
            </Selo>
          ) : null}
        </div>
      </div>

      <PorQue prazo={prazo} />
      {retroativo && !editando ? null : prazo.dataFatal ? (
        <Fluxo fatal={prazo.dataFatal} enviar={prazo.dataEnviar} revisar={prazo.dataRevisar} protocolar={prazo.dataProtocolar} />
      ) : (
        <Aviso tom="alerta">Sem data da intimação ou sem os dias: a fatal não foi calculada.</Aviso>
      )}
      {retroativo && !editando ? null : <Memoria linhas={prazo.calculo?.explicacao ?? []} />}
      {prazo.observacao ? <p className="whitespace-pre-line text-xs text-muted-foreground">{prazo.observacao}</p> : null}
      {prazo.responsavel || prazo.revisor ? (
        <p className="text-xs text-muted-foreground">
          Responsável: {prazo.responsavel ?? "—"} · Revisor: {prazo.revisor ?? "—"}
        </p>
      ) : null}
      {prazo.envio?.erro ? <Aviso tom="erro">{String(prazo.envio.erro)}</Aviso> : null}

      {editando && opcoes ? (
        <FormularioDoPrazo
          processoId={processoId}
          area={area}
          opcoes={opcoes}
          inicial={doPrazo(prazo)}
          comAto
          ocupado={ocupado}
          rodape={(form) => (
            <>
              <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => setEditando(false)}>
                Cancelar
              </Button>
              <Button size="sm" variant="outline" disabled={ocupado} onClick={() => void decidir(null, corpoDoFormulario(form))}>
                Salvar ajustes
              </Button>
              {prazo.situacao === "sugerido" ? (
                <Button size="sm" disabled={ocupado} onClick={() => void decidir("aceitar", corpoDoFormulario(form))}>
                  <Check /> Ajustar e aceitar
                </Button>
              ) : null}
            </>
          )}
        />
      ) : retroativo ? (
        <>
          <ContarDeQuando prazo={prazo} processoId={processoId} area={area} ocupado={ocupado} onDecidir={(decisao, ajustes) => void decidir(decisao, ajustes)} />
          <div className="flex justify-end">
            <Button size="sm" variant="ghost" disabled={ocupado || !opcoes} onClick={() => setEditando(true)}>
              <PencilLine /> Ajustar outros dados
            </Button>
          </div>
        </>
      ) : aberto && !travado ? (
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="outline" disabled={ocupado || !opcoes} onClick={() => setEditando(true)}>
            <PencilLine /> Ajustar
          </Button>
          {prazo.situacao === "sugerido" ? (
            <>
              <Button size="sm" variant="outline" disabled={ocupado} onClick={() => void decidir("recusar")}>
                <X /> Recusar
              </Button>
              <Button size="sm" disabled={ocupado} onClick={() => void decidir("aceitar")} title={!prazo.tarefaId ? "Escolha o tipo de tarefa em Ajustar" : undefined}>
                {ocupado ? <LoaderCircle className="animate-spin" /> : <Check />} Aceitar
              </Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="outline" disabled={ocupado} onClick={() => void decidir("cancelar")}>
                <Undo2 /> Cancelar prazo
              </Button>
              <Button size="sm" variant="outline" disabled={ocupado} onClick={() => void decidir("cumprido")}>
                <Check /> Cumprido
              </Button>
            </>
          )}
        </div>
      ) : null}
    </li>
  );
}

/**
 * Painel de prazos de um processo (ficha e entrada de cliente). `area` troca a lista de tarefas (a área confirmada na
 * entrada, antes de o processo ter pasta).
 */
export function PainelPrazos({
  processoId,
  area = null,
  semMoldura = false,
  onFeito,
  onPrazos,
}: {
  processoId: string;
  area?: string | null;
  semMoldura?: boolean;
  onFeito?: (mensagem: string) => void;
  onPrazos?: (prazos: PrazoDoProcesso[]) => void;
}) {
  const [prazos, setPrazos] = useState<PrazoDoProcesso[] | null>(null);
  const [opcoes, setOpcoes] = useState<OpcoesDePrazo | null>(null);
  const [erro, setErro] = useState("");
  const [incluindo, setIncluindo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [antigos, setAntigos] = useState(false);

  const atualizar = useCallback(
    (lista: PrazoDoProcesso[]) => {
      setPrazos(lista);
      onPrazos?.(lista);
    },
    [onPrazos]
  );

  useEffect(() => {
    let ativo = true;
    processosApi.get<{ prazos: PrazoDoProcesso[]; opcoes: OpcoesDePrazo }>(`/${processoId}/prazos${area ? `?area=${encodeURIComponent(area)}` : ""}`).then(
      (resposta) => {
        if (!ativo) return;
        setPrazos(resposta.prazos);
        setOpcoes(resposta.opcoes);
      },
      (falha: unknown) => {
        if (ativo) setErro(mensagemDeErro(falha));
      }
    );
    return () => {
      ativo = false;
    };
  }, [processoId, area]);

  async function incluir(form: Formulario) {
    setOcupado(true);
    setErro("");
    try {
      const resposta = await processosApi.post<{ prazos: PrazoDoProcesso[] }>(`/${processoId}/prazos`, { ...corpoDoFormulario(form), origemDias: "manual", area });
      atualizar(resposta.prazos);
      setIncluindo(false);
      onFeito?.(`Prazo incluído: ${form.ato}.`);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setOcupado(false);
    }
  }

  const lista = prazos ?? [];
  const ordem: SituacaoPrazo[] = ["sugerido", "aceito"];
  const abertos = lista.filter((prazo) => ordem.includes(prazo.situacao)).sort((a, b) => ordem.indexOf(a.situacao) - ordem.indexOf(b.situacao) || String(a.dataFatal ?? "9").localeCompare(String(b.dataFatal ?? "9")));
  const encerrados = lista.filter((prazo) => !ordem.includes(prazo.situacao));
  const sugeridos = lista.filter((prazo) => prazo.situacao === "sugerido").length;

  const conteudo = (
    <>
      <PainelTopo
        titulo="Prazos em curso"
        descricao={
          sugeridos
            ? `${sugeridos} sugerido${sugeridos === 1 ? "" : "s"} pela leitura dos autos, a conferir. O aceito vai ao robô de agendamento com a abertura da pasta.`
            : "Prazo em curso para o cliente, contado pelo motor da vistagem (feriados, recesso, expediente do tribunal) e pelo fluxo do tipo de tarefa."
        }
      >
        <Button size="sm" variant="outline" disabled={!opcoes || incluindo} onClick={() => setIncluindo(true)}>
          <Plus /> Incluir prazo
        </Button>
      </PainelTopo>
      {erro ? (
        <div className="px-4 pt-3">
          <Aviso tom="erro">{erro}</Aviso>
        </div>
      ) : null}
      {incluindo && opcoes ? (
        <div className="px-4 pt-3">
          <FormularioDoPrazo
            processoId={processoId}
            area={area}
            opcoes={opcoes}
            inicial={VAZIO}
            comAto
            ocupado={ocupado}
            rodape={(form) => (
              <>
                <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => setIncluindo(false)}>
                  Cancelar
                </Button>
                <Button size="sm" disabled={ocupado || !form.ato.trim()} onClick={() => void incluir(form)}>
                  <Plus /> Incluir (já aceito)
                </Button>
              </>
            )}
          />
        </div>
      ) : null}
      {!prazos ? (
        <p className="flex items-center gap-2 px-4 py-4 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" /> Carregando os prazos
        </p>
      ) : !abertos.length ? (
        <p className="flex items-center gap-2 px-4 py-4 text-sm text-muted-foreground">
          <CalendarClock className="size-4" /> Nenhum prazo em curso.
        </p>
      ) : (
        <ul className="divide-y divide-[#e6eef0]">
          {abertos.map((prazo) => (
            <CartaoDoPrazo key={prazo.id} prazo={prazo} processoId={processoId} area={area} opcoes={opcoes} onPrazos={atualizar} onErro={setErro} onFeito={onFeito} />
          ))}
        </ul>
      )}
      {encerrados.length ? (
        <div className="border-t border-[#e6eef0] px-4 py-2">
          <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-[#347796] hover:underline" onClick={() => setAntigos((atual) => !atual)} aria-expanded={antigos}>
            {antigos ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />} {encerrados.length} recusado{encerrados.length === 1 ? "" : "s"} ou encerrado{encerrados.length === 1 ? "" : "s"}
          </button>
          {antigos ? (
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {encerrados.map((prazo) => (
                <li key={prazo.id}>
                  {ROTULO_SITUACAO_PRAZO[prazo.situacao]}: {prazo.ato} — fatal {dataBr(prazo.dataFatal)}
                  {prazo.decididoPorNome ? ` (${prazo.decididoPorNome})` : ""}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </>
  );

  return semMoldura ? <div>{conteudo}</div> : <Painel>{conteudo}</Painel>;
}
