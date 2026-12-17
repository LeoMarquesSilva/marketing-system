/**
 * As três classes de tarefa do painel de Processos e da Entrada de clientes (17/12/2026), com as regras da Vistagem: o
 * Prazo tem a fatal contada da intimação; a Providência, só a data; o Compromisso, data e horário. Funções puras, usadas
 * pela tela (o que falta preencher) e pelo servidor (o que pode ser aceito e o que vai ao robô).
 */

import {
  chaveNome,
  dataValida,
  horaValida,
  observacaoObrigatoria,
  paraDataVios,
  pedeDataLimite,
  renunciaComDataFixa,
  revisorFicaNaTarefa,
  revisorObrigatorio,
  type AgendamentoEntrada,
  type EtiquetaAgendamento,
} from "@/lib/vistagem/agendamento";
import { observacaoDaTarefa, type MotivoDoPrazo } from "./prazos";

export interface TarefaDoProcesso {
  etiqueta: EtiquetaAgendamento;
  ato: string;
  tarefaId: string | null;
  tarefaNome: string | null;
  area: string | null;
  dataFatal: string | null;
  data: string | null;
  hora: string | null;
  horaFim: string | null;
  dataLimite: string | null;
}

/** O que falta para a tarefa poder ser aceita (e ir ao robô), numa frase; null quando está completa. */
export function faltaNaTarefa(tarefa: TarefaDoProcesso, hoje: string): string | null {
  if (!tarefa.tarefaId) return "Escolha a tarefa da lista da área no VIOS.";
  if (tarefa.etiqueta === "PRAZO") return tarefa.dataFatal ? null : "Informe a data da intimação e os dias para calcular a fatal.";
  if (!tarefa.data || !dataValida(tarefa.data)) return "Escolha a data no calendário.";
  if (tarefa.data < hoje) return `A data ${paraDataVios(tarefa.data)} já passou: escolha outra.`;
  if (tarefa.etiqueta === "COMPROMISSO") {
    if (!horaValida(tarefa.hora)) return "Informe o horário do compromisso.";
    if (tarefa.horaFim && (!horaValida(tarefa.horaFim) || tarefa.horaFim <= tarefa.hora)) return "A hora final tem de ser depois do horário.";
  }
  if (pedeDataLimite(tarefa.tarefaNome) && tarefa.dataLimite && tarefa.dataLimite < tarefa.data) return "A data limite tem de ser a data da tarefa ou depois.";
  // Na CIÊNCIA NF, o texto é a justificativa no VIOS: o nome da tarefa não serve.
  if (observacaoObrigatoria(tarefa.tarefaNome) && (!tarefa.ato.trim() || chaveNome(tarefa.ato) === chaveNome(tarefa.tarefaNome))) {
    return "Na CIÊNCIA NF, escreva a justificativa em O que fazer.";
  }
  return null;
}

/** O revisor na classe: obrigatório no Prazo (e na audiência e perícia da Trabalhista), opcional no Compromisso, sem na Providência. */
export function regraDoRevisor(tarefa: Pick<TarefaDoProcesso, "etiqueta" | "tarefaNome" | "area">): "obrigatorio" | "opcional" | "nao_tem" {
  if (tarefa.etiqueta === "PROVIDENCIA") return "nao_tem";
  return revisorObrigatorio(tarefa.etiqueta, tarefa.tarefaNome, tarefa.area) ? "obrigatorio" : "opcional";
}

/** Sem revisor na tarefa, vai o da pasta: onde ele é obrigatório e onde fica na própria tarefa (SESSÃO DE JULGAMENTO). */
export function levaRevisorDaPasta(tarefa: Pick<TarefaDoProcesso, "etiqueta" | "tarefaNome" | "area">): boolean {
  const regra = regraDoRevisor(tarefa);
  return regra === "obrigatorio" || (regra === "opcional" && revisorFicaNaTarefa(tarefa.tarefaNome, tarefa.area));
}

/** VERIFICAR RENÚNCIA na Operações Legais: o VIOS divide entre as estagiárias, e ninguém vai como responsável. */
export function responsavelPeloVios(tarefa: Pick<TarefaDoProcesso, "tarefaNome" | "area">): boolean {
  return renunciaComDataFixa(tarefa.tarefaNome, tarefa.area);
}

/** Quem vai na tarefa: o escolhido nela ou, no vazio, o da pasta. `falta` diz o que ainda impede o envio. */
export function pessoasDaTarefa(
  tarefa: Pick<TarefaDoProcesso, "etiqueta" | "tarefaNome" | "area"> & { responsavel: string | null; revisor: string | null },
  daPasta: { responsavel: string | null; revisor: string | null }
): { responsavel: string | null; revisor: string | null; falta: string | null } {
  const regra = regraDoRevisor(tarefa);
  const peloVios = responsavelPeloVios(tarefa);
  const responsavel = peloVios ? null : (tarefa.responsavel ?? daPasta.responsavel);
  const revisor = regra === "nao_tem" ? null : (tarefa.revisor ?? (levaRevisorDaPasta(tarefa) ? daPasta.revisor : null));
  const faltam = [!responsavel && !peloVios ? "o responsável" : null, !revisor && regra === "obrigatorio" ? "o revisor" : null].filter(Boolean);
  return { responsavel, revisor, falta: faltam.length ? `Escolha ${faltam.join(" e ")}.` : null };
}

/** "fatal 22/03/2027", "em 05/03/2027" ou "em 15/04/2027, das 14:00 às 15:00". */
export function quandoDaTarefa(tarefa: Pick<TarefaDoProcesso, "etiqueta" | "dataFatal" | "data" | "hora" | "horaFim">): string {
  if (tarefa.etiqueta === "PRAZO") return tarefa.dataFatal ? `fatal ${paraDataVios(tarefa.dataFatal)}` : "fatal a calcular";
  if (!tarefa.data) return "sem data";
  const horario = tarefa.hora ? (tarefa.horaFim ? `, das ${tarefa.hora} às ${tarefa.horaFim}` : `, às ${tarefa.hora}`) : "";
  return `em ${paraDataVios(tarefa.data)}${horario}`;
}

/** A data que conta para ordenar e mostrar primeiro: a fatal do Prazo ou a data da Providência e do Compromisso. */
export function dataDaTarefa(tarefa: Pick<TarefaDoProcesso, "etiqueta" | "dataFatal" | "data">): string | null {
  return tarefa.etiqueta === "PRAZO" ? tarefa.dataFatal : tarefa.data;
}

/**
 * A Providência ou o Compromisso no formato do editor da Vistagem, para ir ao robô: a data escolhida (e o horário), sem
 * fatal nem datas do fluxo. A descrição leva de onde a tarefa veio, quando veio dos autos; incluída à mão, só o que fazer.
 * Na CIÊNCIA NF vai só a justificativa.
 */
export function agendamentoComDataPropria(tarefa: TarefaDoProcesso & MotivoDoPrazo & { responsavel: string | null; revisor: string | null }): AgendamentoEntrada {
  const dosAutos = !observacaoObrigatoria(tarefa.tarefaNome) && Boolean(tarefa.dataIntimacao || tarefa.trecho);
  const { ato, dataIntimacao, formaIntimacao, pagina, trecho } = tarefa;
  const motivo: MotivoDoPrazo = { ato, dataIntimacao, formaIntimacao, pagina, trecho };
  const oQueFazer = chaveNome(tarefa.ato) === chaveNome(tarefa.tarefaNome) ? null : tarefa.ato;
  return {
    etiqueta: tarefa.etiqueta,
    tarefa: tarefa.tarefaNome ?? tarefa.ato,
    tarefaId: tarefa.tarefaId,
    data: tarefa.data ?? "",
    hora: tarefa.hora,
    horaFim: tarefa.horaFim,
    dataLimite: tarefa.dataLimite,
    responsavel: tarefa.responsavel ?? "",
    revisor: tarefa.revisor,
    fluxoDatas: [],
    observacao: dosAutos ? observacaoDaTarefa(null, motivo, { explicacao: [] }) : oQueFazer,
  };
}
