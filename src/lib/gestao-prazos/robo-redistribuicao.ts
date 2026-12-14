import "server-only";

import { sama } from "@/lib/vistagem/sama";
import { tarefasDoRobo, type Redistribuicao } from "./redistribuicoes";
import { GestaoPrazosError, falhou } from "./server";

/** "2026-12-14" → "14/12/2026", o formato da coluna `data` da fila. */
const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Põe a troca na fila do robô do VIOS (operação "redistribuir", migração 20261214000020 do RPAS-BP). */
export async function enfileirarRedistribuicao(r: Redistribuicao, id: string, simular: boolean): Promise<void> {
  const { error } = await sama()
    .from("vios_agendamentos")
    .insert({
      id,
      operacao: "redistribuir",
      status: "pendente",
      tipo: "REDISTRIBUIÇÃO",
      tarefa: `${r.tipo === "ENVIAR" ? "Enviar" : "Revisar"}: ${r.tarefa ?? "tarefa"}`,
      observacao: "",
      responsavel: r.novoResponsavel ?? r.responsavel,
      data: dataBr(r.novaData ?? r.dataTarefa),
      pasta: r.cnj ?? r.ci,
      pasta_tipo: "Processo",
      ci_vios: r.ci,
      simular,
      origem_sistema: "orquestrai-prazos",
      redistribuicao: { tarefas: tarefasDoRobo(r), pedido_por: r.pedidoPor },
    });
  if (error?.code === "PGRST204" || error?.code === "23514") throw new GestaoPrazosError("A fila do robô ainda não aceita redistribuição (falta a SQL 0020 do SAMA).", 503);
  if (error) falhou("mandar a troca para o robô", error);
}

export interface RespostaDoRobo {
  id: string;
  status: string;
  erro: string | null;
  simular: boolean;
  avisos: string[];
}

/** Como estão as trocas que foram para o robô. */
export async function respostasDoRobo(ids: string[]): Promise<RespostaDoRobo[]> {
  if (!ids.length) return [];
  const { data, error } = await sama().from("vios_agendamentos").select("id, status, erro, simular, resultado").in("id", ids);
  if (error) falhou("ler a fila do robô", error);
  return (data ?? []).map((l) => {
    const avisos = (l.resultado as { avisos?: unknown } | null)?.avisos;
    return {
      id: String(l.id),
      status: String(l.status),
      erro: (l.erro as string | null) ?? null,
      simular: l.simular === true,
      avisos: Array.isArray(avisos) ? avisos.map(String) : [],
    };
  });
}
