"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CalendarDays, ClipboardList, FileSearch, LoaderCircle, MessageSquareText, TriangleAlert, Users } from "lucide-react";
import { Segmented } from "@/components/facilities/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { PrazoDoProcesso } from "@/lib/processos/prazos-server";
import { faltaNaTarefa, regraDoRevisor, responsavelPeloVios } from "@/lib/processos/tarefas";
import { cn } from "@/lib/utils";
import {
  ETIQUETAS_AGENDAMENTO,
  ROTULO_ETIQUETA,
  atalhosDePrazo,
  avisoDepoisDoHorario,
  avisosDaData,
  chaveNome,
  dataPadraoDaTarefa,
  horaEmSaoPaulo,
  horaFinalPadrao,
  horaValida,
  observacaoObrigatoria,
  pedeDataLimite,
  primeiroDiaDaTarefa,
  revisorFicaNaTarefa,
  type EtiquetaAgendamento,
} from "@/lib/vistagem/agendamento";
import { criarCalendario, criarNomeDoDia } from "@/lib/vistagem/dias-uteis";
import { CampoData, CampoHora } from "../vistagem/campo-data";
import { BlocoTarefa, CampoResponsaveis, ContagemDoPrazo, type PessoasDoCampo } from "../vistagem/campos-da-tarefa";
import { ComboboxBusca } from "../vistagem/combobox-busca";
import { ReguaDatas } from "../vistagem/regua-datas";
import { ESTILO_CLASSE, ICONE_CLASSE } from "../vistagem/tarefas-conferencia";
import { Aviso, Selo } from "../vistagem/ui";
import { mensagemDeErro, processosApi } from "./processos-api";

/**
 * O cartão de uma tarefa do processo no desenho da Vistagem (17/12/2026): a classe (Prazo, Providência ou Compromisso)
 * com a lista dela na área, as datas que a classe pede e quem faz. No Prazo, o cálculo é refeito no servidor (motor da
 * vistagem) a cada mudança, contado da intimação deste processo.
 */

interface OpcaoDaLista {
  id: string;
  nome: string;
  nomeVios: string | null;
  /** Responsáveis fixos do tipo (no VIOS ou na área). */
  responsaveis: string[];
}

export interface OpcoesDePrazo {
  area: string | null;
  areaDoCatalogo: string | null;
  contagemPadrao: "uteis" | "corridos";
  tribunal: string | null;
  feriados: string[];
  nomesDosFeriados: Record<string, string>;
  /** Os tipos da área no VIOS em cada classe. */
  listas: Record<EtiquetaAgendamento, OpcaoDaLista[]>;
  usuarios: { id: string; nome: string }[];
}

export interface Simulacao {
  fatal: string;
  enviar: string | null;
  revisar: string | null;
  protocolar: string | null;
  faixa: string;
  explicacao: string[];
  contagem: "uteis" | "corridos";
  tarefa: { id: string; nome: string; nomeVios?: string | null } | null;
}

export interface Formulario {
  etiqueta: EtiquetaAgendamento;
  /** O que fazer; vazio, vale o nome da tarefa. */
  ato: string;
  tarefaId: string;
  dataIntimacao: string;
  formaIntimacao: string;
  dias: string;
  contagem: "" | "uteis" | "corridos";
  fundamento: string;
  /** Providência e Compromisso. */
  data: string;
  /** Compromisso. */
  hora: string;
  horaFim: string;
  /** SESSÃO DE JULGAMENTO. */
  dataLimite: string;
  responsavel: string;
  revisor: string;
}

export const FORMULARIO_VAZIO: Formulario = {
  etiqueta: "PRAZO",
  ato: "",
  tarefaId: "",
  dataIntimacao: "",
  formaIntimacao: "",
  dias: "",
  contagem: "",
  fundamento: "",
  data: "",
  hora: "",
  horaFim: "",
  dataLimite: "",
  responsavel: "",
  revisor: "",
};

export const formularioDoPrazo = (prazo: PrazoDoProcesso): Formulario => ({
  etiqueta: prazo.etiqueta,
  // O texto igual ao nome da tarefa foi posto pelo sistema: trocando a tarefa, ele acompanha.
  ato: chaveNome(prazo.ato) === chaveNome(prazo.tarefaNome) ? "" : prazo.ato,
  tarefaId: prazo.tarefaId ?? "",
  dataIntimacao: prazo.dataIntimacao ?? "",
  formaIntimacao: prazo.formaIntimacao ?? "",
  dias: prazo.dias ? String(prazo.dias) : "",
  contagem: prazo.contagem ?? "",
  fundamento: prazo.fundamento ?? "",
  data: prazo.data ?? "",
  hora: prazo.hora ?? "",
  horaFim: prazo.horaFim ?? "",
  dataLimite: prazo.dataLimite ?? "",
  responsavel: prazo.responsavel ?? "",
  revisor: prazo.revisor ?? "",
});

/** O que vai ao servidor: só os campos da classe (os da intimação de uma sugestão da IA ficam como estão). */
export function corpoDoFormulario(form: Formulario): Record<string, unknown> {
  const comum = { etiqueta: form.etiqueta, ato: form.ato.trim() || null, tarefaId: form.tarefaId || null, responsavel: form.responsavel || null };
  if (form.etiqueta === "PRAZO") {
    return {
      ...comum,
      dataIntimacao: form.dataIntimacao || null,
      formaIntimacao: form.formaIntimacao.trim() || null,
      dias: form.dias ? Number(form.dias) : null,
      contagem: form.contagem || null,
      fundamento: form.fundamento.trim() || null,
      revisor: form.revisor || null,
    };
  }
  const compromisso = form.etiqueta === "COMPROMISSO";
  return {
    ...comum,
    data: form.data || null,
    hora: compromisso ? form.hora || null : null,
    horaFim: compromisso ? form.horaFim || null : null,
    dataLimite: form.dataLimite || null,
    revisor: compromisso ? form.revisor || null : null,
  };
}

/** Hoje em Brasília, AAAA-MM-DD. */
export const hojeIso = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/** Enviar, Revisar, Protocolar e a fatal, na régua de datas da Vistagem. */
export function FluxoDoPrazo({ fatal, enviar, revisar, protocolar }: { fatal: string | null; enviar: string | null; revisar: string | null; protocolar: string | null }) {
  return (
    // Em tela estreita as quatro datas rolam de lado, em vez de se encostarem.
    <div className="overflow-x-auto rounded-md border border-[#e6eef0] bg-[#f7fbfc] px-3 py-1.5">
      <ReguaDatas
        compacta
        rotulo="Datas do prazo"
        hoje={hojeIso()}
        className="min-w-[20rem]"
        marcos={[
          { rotulo: protocolar ? "Enviar no VIOS" : "Tarefa no VIOS", rotuloCurto: protocolar ? "Enviar" : "Tarefa", data: enviar, tom: "marca", dica: "Data da tarefa que vai para o VIOS." },
          { rotulo: "Revisar", rotuloCurto: "Rev.", data: revisar },
          { rotulo: "Protocolar", rotuloCurto: "Prot.", data: protocolar },
          { rotulo: "Data fatal", rotuloCurto: "Fatal", data: fatal, tom: "perigo" },
        ]}
      />
    </div>
  );
}

function Rotulo({ children, className, texto }: { texto: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <span className="block text-xs font-medium text-muted-foreground">{texto}</span>
      {children}
    </div>
  );
}

const CAMPO_FIXO = "flex h-10 items-center rounded-md border border-input bg-[#f7fbfc] px-3 text-sm";

export function FormularioDaTarefa({
  processoId,
  area,
  opcoes,
  inicial,
  titulo,
  ocupado,
  memoria,
  rodape,
}: {
  processoId: string;
  area: string | null;
  opcoes: OpcoesDePrazo;
  inicial: Formulario;
  /** "Nova tarefa" ou "Ajustar". */
  titulo: string;
  ocupado: boolean;
  /** A conta do Prazo, linha a linha. */
  memoria: (linhas: string[]) => ReactNode;
  /** `falta`: o que impede aceitar a tarefa (null quando está pronta). */
  rodape: (form: Formulario, falta: string | null) => ReactNode;
}) {
  const [form, setForm] = useState(inicial);
  // A conta vale para os campos com que foi feita: mudou a data, os dias, a contagem ou a tarefa, some até a próxima.
  const [conta, setConta] = useState<{ chave: string; calculo: Simulacao } | null>(null);
  const [junto, setJunto] = useState<{ tarefaId: string; tarefas: string[] } | null>(null);
  const [falha, setFalha] = useState("");
  const muda = (mudancas: Partial<Formulario>) => setForm((atual) => ({ ...atual, ...mudancas }));

  const areaDaTarefa = area ?? opcoes.area;
  const prazo = form.etiqueta === "PRAZO";
  const compromisso = form.etiqueta === "COMPROMISSO";
  const lista = opcoes.listas[form.etiqueta];
  const tarefa = lista.find((opcao) => opcao.id === form.tarefaId) ?? null;
  const nomeNoVios = tarefa ? (tarefa.nomeVios ?? tarefa.nome) : null;
  const IconeClasse = ICONE_CLASSE[form.etiqueta];

  const ehDiaUtil = useMemo(() => criarCalendario(opcoes.feriados), [opcoes.feriados]);
  const nomeDoDia = useMemo(() => criarNomeDoDia(opcoes.nomesDosFeriados), [opcoes.nomesDosFeriados]);
  const hoje = hojeIso();
  // Depois das 18h nada fica para hoje, como na Vistagem.
  const primeiroDia = primeiroDiaDaTarefa(hoje, horaEmSaoPaulo(), ehDiaUtil);

  const dias = Number(form.dias);
  const calculavel = prazo && /^\d{4}-\d{2}-\d{2}$/.test(form.dataIntimacao) && Number.isInteger(dias) && dias >= 1 && dias <= 365;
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

  // O que o VIOS cria junto (a AUDIÊNCIA UNA cria a CONTESTAÇÃO): sem saber, a pessoa incluiria de novo.
  const tarefaComFluxo = prazo ? "" : form.tarefaId;
  useEffect(() => {
    if (!tarefaComFluxo) return;
    let ativo = true;
    processosApi.post<{ tarefas: string[] }>(`/${processoId}/prazos`, { criaJunto: true, tarefaId: tarefaComFluxo, area }).then(
      (resposta) => {
        if (ativo) setJunto({ tarefaId: tarefaComFluxo, tarefas: resposta.tarefas });
      },
      () => undefined
    );
    return () => {
      ativo = false;
    };
  }, [processoId, area, tarefaComFluxo]);
  const criadasJunto = junto && junto.tarefaId === tarefaComFluxo ? junto.tarefas : [];

  const pessoas = useMemo<PessoasDoCampo>(() => ({ opcoes: opcoes.usuarios, ampliar: null, foto: () => null }), [opcoes.usuarios]);
  const daClasse = { etiqueta: form.etiqueta, tarefaNome: nomeNoVios, area: areaDaTarefa };
  const regraRevisor = regraDoRevisor(daClasse);
  const peloVios = responsavelPeloVios(daClasse);
  const pedeJustificativa = observacaoObrigatoria(nomeNoVios);

  const incompleta = faltaNaTarefa(
    {
      ...daClasse,
      ato: form.ato,
      tarefaId: form.tarefaId || null,
      dataFatal: simulacao?.fatal ?? null,
      data: form.data || null,
      hora: form.hora || null,
      horaFim: form.horaFim || null,
      dataLimite: form.dataLimite || null,
    },
    hoje
  );
  const depoisDoHorario = !prazo && Boolean(form.data) && form.data >= hoje && form.data < primeiroDia;
  const falta = depoisDoHorario ? avisoDepoisDoHorario(primeiroDia) : calculavel && !simulacao && form.tarefaId ? (falha ? "A fatal não foi calculada." : "Calculando a fatal…") : incompleta;
  const avisos = prazo ? [] : avisosDaData(form.data, hoje, ehDiaUtil);

  // O responsável que veio do tipo sai com ele: trocou a tarefa ou a classe, não fica na outra.
  const responsavelDoTipo = Boolean(tarefa?.responsaveis.length) && form.responsavel === tarefa?.responsaveis.join(", ");

  function trocarClasse(etiqueta: EtiquetaAgendamento) {
    if (etiqueta === form.etiqueta) return;
    muda({ etiqueta, tarefaId: "", ...(responsavelDoTipo ? { responsavel: "" } : {}), ...(etiqueta === "PROVIDENCIA" ? { revisor: "" } : {}) });
  }

  function escolherTarefa(nome: string) {
    const nova = lista.find((opcao) => opcao.nome === nome) ?? null;
    const padrao = nova && !prazo ? dataPadraoDaTarefa(nova.nomeVios ?? nova.nome, primeiroDia, ehDiaUtil, areaDaTarefa) : null;
    muda({
      tarefaId: nova?.id ?? "",
      ...(nova?.responsaveis.length ? { responsavel: nova.responsaveis.join(", ") } : responsavelDoTipo ? { responsavel: "" } : {}),
      ...(padrao ? { data: padrao } : {}),
    });
  }

  return (
    <div className="rounded-lg border border-[#d3e2e6] bg-white shadow-[0_1px_3px_rgba(16,41,58,0.08)]">
      {/* Topo do cartão, como na Vistagem: classe com ícone, o nome escolhido e se já está pronta. */}
      <header className="flex items-center gap-3 rounded-t-lg border-b border-[#eef3f5] bg-[#fafcfc] px-4 py-2.5">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-md ring-1", ESTILO_CLASSE[form.etiqueta])} aria-hidden>
          <IconeClasse className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase text-[#285f7a]">
            {titulo} · {ROTULO_ETIQUETA[form.etiqueta]}
          </p>
          <p className={cn("truncate text-sm", tarefa ? "font-semibold text-foreground" : "text-muted-foreground")}>{tarefa?.nome ?? "Escolha a tarefa"}</p>
        </div>
        {falta ? <Selo tom="alerta">Falta preencher</Selo> : <Selo tom="sucesso">Pronta</Selo>}
      </header>

      <div className="space-y-4 px-4 py-4">
        <BlocoTarefa titulo="O que" icone={ClipboardList}>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="Classe da tarefa"
              value={form.etiqueta}
              options={ETIQUETAS_AGENDAMENTO.map((valor) => ({ value: valor, label: ROTULO_ETIQUETA[valor], icon: ICONE_CLASSE[valor] }))}
              onChange={trocarClasse}
            />
            <div className="min-w-[14rem] flex-1">
              <ComboboxBusca
                titulo={`Tarefas de ${ROTULO_ETIQUETA[form.etiqueta]} no VIOS (${opcoes.areaDoCatalogo ?? opcoes.area ?? "sem área"})`}
                icone={<IconeClasse className="size-4 text-[#3e84a8]" aria-hidden />}
                opcoes={lista}
                valor={tarefa?.nome ?? ""}
                onChange={escolherTarefa}
                placeholder="Tarefa: digite para buscar…"
                rotulo="Tarefa"
              />
            </div>
          </div>
          {!lista.length ? (
            <Aviso tom="alerta">
              {opcoes.areaDoCatalogo
                ? `A lista de ${ROTULO_ETIQUETA[form.etiqueta]} da área ${opcoes.areaDoCatalogo} está vazia no VIOS.`
                : "Sem a lista de tarefas do VIOS: confira a área do processo."}
            </Aviso>
          ) : null}
          {criadasJunto.length ? (
            <p className="text-xs text-muted-foreground">
              O VIOS cria junto com esta tarefa: <span className="font-medium text-foreground/80">{criadasJunto.join(", ")}</span>. Não precisa incluir de novo.
            </p>
          ) : null}
        </BlocoTarefa>

        <BlocoTarefa titulo={prazo ? "Prazo" : compromisso ? "Data e horário" : "Data"} icone={CalendarDays}>
          {prazo ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
                <Rotulo texto="Data da intimação" className="w-[11rem]">
                  <CampoData rotulo="Data da intimação" valor={form.dataIntimacao} onChange={(dataIntimacao) => muda({ dataIntimacao })} ehDiaUtil={ehDiaUtil} nomeDoDia={nomeDoDia} permitirVazio />
                </Rotulo>
                <Rotulo texto="Dias">
                  <div className="flex flex-wrap items-center gap-0.5" role="group" aria-label="Prazo em dias">
                    {atalhosDePrazo(opcoes.areaDoCatalogo).map((atalho) => (
                      <Button
                        key={atalho}
                        type="button"
                        size="xs"
                        variant="outline"
                        aria-pressed={dias === atalho}
                        className={cn("h-10 min-w-8 px-1.5 tabular-nums", dias === atalho && "border-[#285f7a] bg-[#347796] text-white hover:bg-[#285f7a] hover:text-white")}
                        onClick={() => muda({ dias: dias === atalho ? "" : String(atalho) })}
                      >
                        {atalho}
                      </Button>
                    ))}
                    <Input
                      type="number"
                      min={1}
                      max={365}
                      className="h-10 w-20 tabular-nums"
                      aria-label="Outro número de dias"
                      placeholder="Outro"
                      value={form.dias}
                      onChange={(evento) => muda({ dias: evento.target.value })}
                    />
                  </div>
                </Rotulo>
                <div className="flex items-end gap-2">
                  <Rotulo texto="Contagem">
                    <ContagemDoPrazo rotulo="Contagem do prazo" valor={form.contagem || opcoes.contagemPadrao} onChange={(contagem) => muda({ contagem })} />
                  </Rotulo>
                  <Rotulo texto="Data fatal" className="w-[8rem]">
                    <p className={cn(CAMPO_FIXO, "tabular-nums", simulacao ? "font-semibold text-red-700" : "text-muted-foreground")} aria-live="polite">
                      {simulacao ? simulacao.fatal.split("-").reverse().join("/") : "calculada"}
                    </p>
                  </Rotulo>
                </div>
              </div>
              {simulacao ? (
                <>
                  <FluxoDoPrazo fatal={simulacao.fatal} enviar={simulacao.enviar} revisar={simulacao.revisar} protocolar={simulacao.protocolar} />
                  <p className="text-xs text-muted-foreground">
                    Conta do motor da vistagem{opcoes.tribunal ? ` (${opcoes.tribunal})` : ""}: {simulacao.contagem === "corridos" ? "dias corridos" : "dias úteis"}
                    {simulacao.tarefa ? ` · fluxo de "${simulacao.tarefa.nomeVios ?? simulacao.tarefa.nome}"` : " · sem tipo de tarefa, fluxo padrão"}
                  </p>
                  {memoria(simulacao.explicacao)}
                </>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <Rotulo texto="Data no VIOS" className="w-[11rem]">
                {peloVios ? (
                  <p className={cn(CAMPO_FIXO, "tabular-nums")}>{form.data ? form.data.split("-").reverse().join("/") : "—"}</p>
                ) : (
                  <CampoData
                    rotulo="Data da tarefa no VIOS"
                    valor={form.data}
                    onChange={(data) => muda({ data })}
                    ehDiaUtil={ehDiaUtil}
                    // A audiência é na data do tribunal: o feriado só aparece, não se barra.
                    bloquearNaoUtil={!compromisso}
                    nomeDoDia={nomeDoDia}
                    min={primeiroDia}
                    invalido={Boolean(form.data) && form.data < primeiroDia}
                  />
                )}
              </Rotulo>
              {compromisso ? (
                <>
                  <Rotulo texto="Horário" className="w-32">
                    <CampoHora
                      rotulo="Horário do compromisso"
                      valor={form.hora}
                      // A hora final começa 1 hora depois e acompanha até a pessoa mudar.
                      onChange={(hora) => muda({ hora, ...(!form.horaFim || form.horaFim === horaFinalPadrao(form.hora) ? { horaFim: horaFinalPadrao(hora) } : {}) })}
                      invalido={Boolean(form.hora) && !horaValida(form.hora)}
                    />
                  </Rotulo>
                  <Rotulo texto="Hora final" className="w-32">
                    <CampoHora rotulo="Hora final do compromisso" valor={form.horaFim} onChange={(horaFim) => muda({ horaFim })} invalido={Boolean(form.horaFim && form.hora) && form.horaFim <= form.hora} />
                  </Rotulo>
                </>
              ) : null}
              {pedeDataLimite(nomeNoVios) ? (
                <Rotulo texto="Data limite" className="w-[11rem]">
                  <CampoData
                    rotulo="Data limite no VIOS"
                    valor={form.dataLimite || form.data}
                    onChange={(dataLimite) => muda({ dataLimite })}
                    min={form.data || undefined}
                    ehDiaUtil={ehDiaUtil}
                    nomeDoDia={nomeDoDia}
                  />
                </Rotulo>
              ) : null}
            </div>
          )}
          {avisos.length ? (
            <p className="flex items-center gap-1.5 text-xs text-amber-800">
              <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
              {avisos.join(" ")}
            </p>
          ) : null}
        </BlocoTarefa>

        <BlocoTarefa titulo="Quem" icone={Users}>
          <div className={cn("grid gap-3", regraRevisor !== "nao_tem" && "sm:grid-cols-2")}>
            <Rotulo texto="Responsável">
              {peloVios ? (
                <p className={cn(CAMPO_FIXO, "text-muted-foreground")}>Distribuída pelo VIOS entre as estagiárias</p>
              ) : (
                <CampoResponsaveis
                  pessoas={pessoas}
                  valor={form.responsavel}
                  onChange={(responsavel) => muda({ responsavel })}
                  rotulo="Responsável da tarefa"
                  vazio="O da pasta, ou digite para buscar…"
                  dica={responsavelDoTipo ? "Responsável fixo deste tipo de tarefa." : null}
                />
              )}
            </Rotulo>
            {regraRevisor === "nao_tem" ? null : (
              <Rotulo
                texto={
                  <>
                    {regraRevisor === "obrigatorio" ? "Revisor" : "Revisor (opcional)"}
                    {revisorFicaNaTarefa(nomeNoVios, areaDaTarefa) ? <span className="font-normal"> · fica na tarefa, com o responsável</span> : null}
                  </>
                }
              >
                <ComboboxBusca
                  opcoes={pessoas.opcoes}
                  pessoas
                  valor={form.revisor}
                  onChange={(revisor) => muda({ revisor })}
                  placeholder={regraRevisor === "obrigatorio" ? "O da pasta, ou digite para buscar…" : "Sem revisor"}
                  rotulo="Revisor da tarefa"
                  permitirVazio
                />
              </Rotulo>
            )}
          </div>
        </BlocoTarefa>

        <BlocoTarefa
          titulo={pedeJustificativa ? "Justificativa" : "O que fazer"}
          icone={MessageSquareText}
          acao={
            <span className="text-[11px] font-normal text-muted-foreground">
              {pedeJustificativa ? "obrigatória · vai como justificativa da CIÊNCIA NF no VIOS" : "opcional · vai na descrição da tarefa no VIOS"}
            </span>
          }
        >
          <Textarea
            aria-label={pedeJustificativa ? "Justificativa" : "O que fazer"}
            aria-required={pedeJustificativa}
            value={form.ato}
            onChange={(evento) => muda({ ato: evento.target.value })}
            maxLength={300}
            rows={2}
            className="bg-white"
            placeholder={pedeJustificativa ? "Por que não há o que agendar" : "Ex.: manifestar sobre o laudo pericial"}
          />
        </BlocoTarefa>

        {prazo ? (
          <BlocoTarefa titulo="De onde veio" icone={FileSearch} acao={<span className="text-[11px] font-normal text-muted-foreground">opcional</span>}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Rotulo texto="Como foi intimado">
                <Input className="h-10" aria-label="Como foi intimado" value={form.formaIntimacao} maxLength={120} onChange={(evento) => muda({ formaIntimacao: evento.target.value })} placeholder="DJEN, portal, carta…" />
              </Rotulo>
              <Rotulo texto="Fundamento dos dias">
                <Input className="h-10" aria-label="Fundamento dos dias" value={form.fundamento} maxLength={300} onChange={(evento) => muda({ fundamento: evento.target.value })} placeholder="Ex.: art. 1.003, § 5º, do CPC" />
              </Rotulo>
            </div>
          </BlocoTarefa>
        ) : null}

        {falha && prazo ? <Aviso tom="erro">{falha}</Aviso> : null}
      </div>

      <footer className="flex flex-wrap items-center justify-end gap-2 rounded-b-lg border-t border-[#eef3f5] bg-[#fafcfc] px-4 py-2.5">
        {falta ? <p className="mr-auto min-w-0 text-xs text-amber-800">{falta}</p> : null}
        {ocupado ? <LoaderCircle className="size-4 animate-spin text-muted-foreground" aria-label="Gravando" /> : null}
        {rodape(form, falta)}
      </footer>
    </div>
  );
}
