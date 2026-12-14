import { chaveNome } from "./agendamento";
import type { AjusteNaTarefa } from "./types";

/**
 * O número do tipo de tarefa que vale hoje no VIOS, quando o da vistagem saiu da lista da área; null quando não há o
 * que trocar (o número continua na lista, ou não há um único tipo com o mesmo nome).
 *
 * O robô já fazia essa troca sozinho, na hora de lançar, com as datas calculadas pelo fluxo do número antigo.
 * Exemplo: 2166876-03, 14/12/2026, vistada com o EMBARGOS DE DECLARAÇÃO 19 (Protocolar 2 dias depois do Enviar); o VIOS
 * lançou o 487 (4 dias depois), e o Protocolar ficou em 22/01, com a fatal em 21/01. `etapas` é a lista do VIOS para a
 * área da pasta, como no robô.
 */
export function tipoAtualNoVios(
  tarefa: { tarefa: string; tarefaId: string | null },
  etapas: readonly { id: string; nome: string }[]
): string | null {
  if (!tarefa.tarefaId || !etapas.length || etapas.some((etapa) => etapa.id === tarefa.tarefaId)) return null;
  const chave = chaveNome(tarefa.tarefa);
  const mesmoNome = chave ? etapas.filter((etapa) => chaveNome(etapa.nome) === chave) : [];
  return mesmoNome.length === 1 ? mesmoNome[0].id : null;
}

/** Quem aparece no histórico quando a troca do número é do próprio Orquestra. */
export const AJUSTE_AUTOMATICO = "Orquestra (automático)";

/** O registro da troca na tarefa, como os ajustes da Conferência. */
export function ajusteDoTipo(de: string, para: string, em: string): AjusteNaTarefa {
  return { por: AJUSTE_AUTOMATICO, em, mudancas: [{ campo: "Número da tarefa no VIOS", de, para }] };
}
