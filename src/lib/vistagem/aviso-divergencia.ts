import { compararTarefa, dataBr } from "./check";
import type { LinhaConferida } from "./fluxo-no-check";
import type { AgendamentoResumo } from "./types";

/**
 * Aviso no WhatsApp quando o robô conclui um agendamento e o VIOS não ficou como foi pedido (pedido de 15/12/2026, pelo
 * 1000820-93: quatro datas do fluxo sem gravar e o trabalho "concluído"). É a mesma conferência do Check, feita assim
 * que o robô termina: o que lá sairia "Diverge" ou "Conferir no VIOS" vai para o grupo.
 */

/** Uma tarefa que o robô gravou e o que não bateu nela e no fluxo dela. */
export interface TarefaDivergente {
  numeroProcesso: string | null;
  tarefa: string;
  ci: string | null;
  problemas: string[];
}

const LIMITE_TAREFAS = 10;
const LIMITE_PROBLEMAS = 8;
const LIMITE_TEXTO = 260;

const encurtar = (texto: string): string => (texto.length > LIMITE_TEXTO ? `${texto.slice(0, LIMITE_TEXTO - 1).trimEnd()}…` : texto);

/** O que pede conferência numa linha do fluxo que não chega a divergir do pedido. */
function problemasDaLinha(linha: LinhaConferida): string[] {
  if (linha.situacao !== "conferir" && !linha.falha) return [];
  if (!linha.ci) return [`${linha.rotulo}${linha.data ? ` (${dataBr(linha.data.esperada)})` : ""}: era esperada no fluxo e não apareceu no VIOS`];
  const quem = `${linha.rotulo} (CI ${linha.ci})`;
  const problemas: string[] = [];
  if (linha.data?.situacao === "conferir") problemas.push(`${quem}: data prevista ${dataBr(linha.data.esperada)}, no VIOS ${dataBr(linha.data.noVios)}`);
  if (linha.responsavel?.situacao === "conferir") {
    problemas.push(`${quem}: responsável previsto ${linha.responsavel.esperados.join(", ")}, no VIOS ${linha.responsavel.noVios.join(", ") || "ninguém"}`);
  }
  if (linha.falha) problemas.push(`${quem}: ${linha.falha}`);
  return problemas;
}

/** Tudo o que não bateu numa tarefa gravada pelo robô, em frases; vazio quando ela confere. */
export function problemasNoVios(agendamento: AgendamentoResumo): string[] {
  const c = compararTarefa(agendamento);
  if (c.situacao === "confere") return [];
  const naoLidos = [
    c.data.situacao === "sem_dado" ? "a data" : null,
    c.hora?.situacao === "sem_dado" ? "o horário" : null,
    c.responsavel.situacao === "sem_dado" ? "o responsável" : null,
  ].filter(Boolean);
  const problemas = [
    ...c.divergencias.map((divergencia) => divergencia.texto),
    ...c.fluxo.flatMap(problemasDaLinha),
    ...c.avisos,
    ...(!c.gravada ? ["o robô não disse como a tarefa ficou no VIOS"] : naoLidos.length ? [`o robô não leu no VIOS ${naoLidos.join(", ")}`] : []),
    ...(c.fluxoNaoLido ? ["não deu para conferir o fluxo das tarefas"] : []),
  ];
  return problemas.map(encurtar);
}

/** Uma mensagem para a rodada, com cada tarefa e o que não bateu nela. Sem nada a avisar, null. */
export function mensagemDivergencias(tarefas: TarefaDivergente[]): string | null {
  const comProblema = tarefas.filter((tarefa) => tarefa.problemas.length);
  if (!comProblema.length) return null;
  const blocos = comProblema.slice(0, LIMITE_TAREFAS).map(({ numeroProcesso, tarefa, ci, problemas }) => {
    const linhas = problemas.slice(0, LIMITE_PROBLEMAS).map((problema) => `• ${problema}`);
    if (problemas.length > LIMITE_PROBLEMAS) linhas.push(`• … e mais ${problemas.length - LIMITE_PROBLEMAS}`);
    return [`*${numeroProcesso?.trim() || "Sem número de processo"}*`, `${tarefa}${ci ? ` (CI ${ci})` : ""}`, ...linhas].join("\n");
  });
  if (comProblema.length > LIMITE_TAREFAS) blocos.push(`… e mais ${comProblema.length - LIMITE_TAREFAS} no Check.`);
  return ["⚠️ *Divergência no agendamento do VIOS*", ...blocos, "O robô gravou as tarefas. Confira e corrija no VIOS; os detalhes estão em Vistagem › Check."].join("\n\n");
}
