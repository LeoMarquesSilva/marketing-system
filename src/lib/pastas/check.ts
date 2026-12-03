import { compararTarefa, situacaoDoCheck, type SituacaoCheck } from "@/lib/vistagem/check";
import type { TarefaNoVios } from "@/lib/vistagem/fila-vios";
import type { AgendamentoResumo } from "@/lib/vistagem/types";
import type { RoboDoPedido, Solicitacao, TarefaCriada, TarefaDoPedido } from "./tipos";

/**
 * O Check da Central de Solicitações (02/12/2026), como o da Vistagem: as tarefas do pedido no formato da vistagem
 * (`AgendamentoResumo`), com o que o robô devolveu de cada uma (o CI e como ficou no VIOS), para a mesma comparação
 * pedido × VIOS (`compararTarefa`) e os mesmos cartões. Funções puras (servem à tela e ao servidor).
 */

/** Chave da tarefa na fila do robô: `<id do pedido>:<posição>` (a mesma de `linhaDasTarefas`). */
export const chaveDaTarefa = (pedidoId: string, indice: number) => `${pedidoId}:${indice + 1}`;

/** A tarefa do robô que corresponde à pedida: pela chave e, nos pedidos antes da chave guardada, pelo nome. */
function criadaPara(criadas: TarefaCriada[] | undefined, chave: string, tarefa: TarefaDoPedido): TarefaCriada | null {
  if (!criadas?.length) return null;
  return criadas.find((criada) => criada.chave === chave) ?? criadas.find((criada) => !criada.chave && criada.tarefa === tarefa.tarefa && (criada.ci || criada.erro)) ?? null;
}

/**
 * Uma tarefa do pedido no formato do editor e do Check da Vistagem. Sem `gravada`, como o jurídico pediu (para editar
 * ou corrigir); com ela, o que o robô fez (CI, como ficou no VIOS, erro).
 */
export function resumoDaTarefa(
  tarefa: TarefaDoPedido,
  indice: number,
  gravada?: { criada: TarefaCriada | null; noVios: TarefaNoVios[] | null }
): AgendamentoResumo {
  const criada = gravada?.criada ?? null;
  return {
    id: String(indice + 1),
    ordem: indice + 1,
    etiqueta: tarefa.etiqueta,
    tarefa: tarefa.tarefa,
    tarefaId: tarefa.tarefaId,
    data: tarefa.data,
    dataFatal: tarefa.dataFatal,
    diasPrazo: tarefa.diasPrazo,
    contagemPrazo: tarefa.contagemPrazo,
    origemPrazo: (tarefa.origemPrazo as AgendamentoResumo["origemPrazo"]) ?? null,
    hora: tarefa.hora,
    horaFim: tarefa.horaFim,
    dataLimite: tarefa.dataLimite,
    responsavel: tarefa.responsavel,
    revisor: tarefa.revisor,
    observacao: tarefa.observacao,
    viosTarefas: gravada?.noVios ?? null,
    fluxoDatas: tarefa.fluxoDatas,
    envioStatus: gravada ? (criada?.erro ? "erro" : "concluido") : "nao_enviado",
    envioSimulado: gravada ? false : null,
    viosTarefaId: criada?.ci ?? null,
    envioErro: criada?.erro ?? null,
    enviadoEm: null,
  };
}

/** As tarefas do pedido com o que o robô fez de cada uma: o que o Check compara. */
export function tarefasParaOCheck(s: Pick<Solicitacao, "id" | "tarefas" | "robo">): AgendamentoResumo[] {
  return (s.tarefas ?? []).map((tarefa, indice) => {
    const chave = chaveDaTarefa(s.id, indice);
    return resumoDaTarefa(tarefa, indice, { criada: criadaPara(s.robo?.tarefas, chave, tarefa), noVios: s.robo?.tarefasVios?.[chave] ?? null });
  });
}

/**
 * Pedido × VIOS do pedido inteiro: uma tarefa divergente basta; sem tarefas (só abrir a pasta) ou sem o que o robô
 * devolveu, "Conferir no VIOS".
 */
export function situacaoNoCheck(s: Pick<Solicitacao, "id" | "tarefas" | "robo">): SituacaoCheck {
  return situacaoDoCheck({ agendamentos: tarefasParaOCheck(s) });
}

/** As divergências do pedido, uma linha por tarefa (o texto inicial do "Encontrei erro"). */
export function divergenciasDoPedido(s: Pick<Solicitacao, "id" | "tarefas" | "robo">): string[] {
  const tarefas = tarefasParaOCheck(s);
  return tarefas.flatMap((tarefa, indice) => {
    const comparacao = compararTarefa(tarefa);
    if (!comparacao.divergencias.length) return [];
    const quem = `${tarefas.length > 1 ? `Tarefa ${indice + 1} · ` : ""}${tarefa.tarefa}${comparacao.ci ? ` (CI ${comparacao.ci})` : ""}`;
    return [`${quem}: ${comparacao.divergencias.map((divergencia) => divergencia.texto).join("; ")}.`];
  });
}

/** Avisos da abertura que pedem a mão da controladoria (sem o "Pasta aberta no VIOS: CI …", que a tela já mostra). */
export function avisosDaAbertura(robo: RoboDoPedido | null): string[] {
  return (robo?.abertura?.avisos ?? []).filter((aviso) => !/^Pasta aberta no VIOS: CI \d+\.?$/i.test(aviso.trim()));
}
