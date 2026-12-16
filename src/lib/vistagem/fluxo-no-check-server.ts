import "server-only";

import { criarCalendario, somarDiasUteis } from "./dias-uteis";
import { dividirRetorno, esperadasDoFluxo, lerAvisosDoRobo, semPrevisaoVelha, type RetornoNoCheck } from "./fluxo-no-check";
import { areaDoItem, carregarBaseDoFluxo, comFluxoPrevisto, type BaseDoFluxo } from "./fluxo-previsto-server";
import { diaEmSaoPaulo } from "./resumo-sla";
import { retornosDoRobo, type RetornoDoRobo } from "./sama";
import type { AgendamentoResumo, ConferenciaItem } from "./types";

/** Gravada de verdade pelo robô: só dela há o que conferir no VIOS. */
const gravadaPeloRobo = (agendamento: AgendamentoResumo): boolean =>
  agendamento.envioStatus === "concluido" && !agendamento.envioSimulado && Boolean(agendamento.samaAgendamentoId);

/**
 * O fluxo das tarefas no Check: devolve a função que põe em cada item o que se esperava do fluxo (`fluxoEsperado`) e o
 * que o robô avisou (`retornoDoRobo`). Lê de uma vez o que foi enviado das tarefas da lista toda. Se a fila do robô ou a
 * árvore do VIOS não responderem, o fluxo vai como não lido (null) e o Check pede para conferir no VIOS.
 */
export async function fluxoDoCheck(itens: ConferenciaItem[]): Promise<(item: ConferenciaItem) => ConferenciaItem> {
  const ids = [...new Set(itens.flatMap((item) => item.agendamentos.filter(gravadaPeloRobo).map((agendamento) => agendamento.samaAgendamentoId as string)))];
  if (!ids.length) return (item) => item;
  const [retornos, base] = await Promise.all([
    retornosDoRobo(ids).catch((erro: unknown) => {
      console.error("[vistagem] retorno do robô para o check", erro instanceof Error ? erro.message : erro);
      return null;
    }),
    carregarBaseDoFluxo("do check"),
  ]);
  const ehDiaUtil = base ? criarCalendario(base.feriados) : null;
  return (item) => conferirItem(item, retornos, base, ehDiaUtil);
}

function conferirItem(
  item: ConferenciaItem,
  retornos: Map<string, RetornoDoRobo> | null,
  base: BaseDoFluxo | null,
  ehDiaUtil: ((iso: string) => boolean) | null
): ConferenciaItem {
  const gravadas = item.agendamentos.filter(gravadaPeloRobo);
  if (!gravadas.length) return item;
  const avisos = avisosPorTarefa(gravadas, retornos);
  const previsoes = new Map<string, ReturnType<typeof comFluxoPrevisto<AgendamentoResumo>>>();
  /** A vistagem inteira prevista para o dia em que o robô rodou (as repetidas e a Ciência dependem das outras tarefas). */
  const previstaPara = (dia: string) => {
    if (!base || !ehDiaUtil) return null;
    // Sem o dia da vistagem: desde 16/12/2026 todas as datas vão ao robô, e valem as enviadas. A previsão só serve às
    // lançadas antes disso, que o VIOS contou do dia do lançamento.
    const area = { ...areaDoItem(item), vistado_em: null, revistado_em: null };
    const pronta = previsoes.get(dia) ?? comFluxoPrevisto(item.agendamentos, area, base, dia, ehDiaUtil);
    previsoes.set(dia, pronta);
    return pronta;
  };
  return {
    ...item,
    agendamentos: item.agendamentos.map((agendamento) => {
      if (!gravadaPeloRobo(agendamento)) return agendamento;
      const retorno = retornos?.get(agendamento.samaAgendamentoId as string);
      if (!retorno || !ehDiaUtil) return { ...agendamento, fluxoEsperado: null };
      const rodou = diaEmSaoPaulo(new Date(retorno.rodouEm));
      // Lançada no fim de semana ou feriado, o VIOS conta o fluxo a partir do dia útil seguinte.
      const dia = ehDiaUtil(rodou) ? rodou : somarDiasUteis(rodou, 1, ehDiaUtil);
      const previstas = previstaPara(dia)?.find((prevista) => prevista.id === agendamento.id)?.fluxoPrevisto ?? [];
      const esperadas = esperadasDoFluxo(previstas, retorno.enviadoPorAgendamento.get(agendamento.id) ?? []);
      return {
        ...agendamento,
        fluxoEsperado: item.publicacao.status === "checado" ? semPrevisaoVelha(esperadas, agendamento.viosTarefas ?? []) : esperadas,
        retornoDoRobo: avisos.get(agendamento.id),
      };
    }),
  };
}

/** Os avisos de cada linha da fila, divididos entre as tarefas que foram nela. */
function avisosPorTarefa(gravadas: AgendamentoResumo[], retornos: Map<string, RetornoDoRobo> | null): Map<string, RetornoNoCheck> {
  const mapa = new Map<string, RetornoNoCheck>();
  for (const id of new Set(gravadas.map((agendamento) => agendamento.samaAgendamentoId as string))) {
    const retorno = retornos?.get(id);
    if (!retorno?.avisos.length) continue;
    const daLinha = gravadas
      .filter((agendamento) => agendamento.samaAgendamentoId === id)
      .map((agendamento) => ({
        id: agendamento.id,
        cis: [agendamento.viosTarefaId, ...(agendamento.viosTarefas ?? []).map((tarefa) => tarefa.ci)].filter((ci): ci is string => Boolean(ci)),
      }));
    for (const [tarefa, dela] of dividirRetorno(lerAvisosDoRobo(retorno.avisos), daLinha)) {
      if (dela.avisos.length || dela.falhas.length) mapa.set(tarefa, dela);
    }
  }
  return mapa;
}
