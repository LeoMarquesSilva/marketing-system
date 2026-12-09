import "server-only";

import { createOpenAI } from "@ai-sdk/openai";
import { generateObject } from "ai";
import { z } from "zod";
import { openAIKey } from "@/lib/openai-keys";
import { OPENAI_DEFAULT_MODEL, isOpenAIReasoningModel } from "@/lib/openai-models";
import { custoDaChamada } from "@/lib/vistagem/sugestao-ia";
import { agruparFalhas, erroResumido, type GrupoDeFalhas, type PedidoComFalha } from "./falhas-robo";
import { ProcessosError } from "./errors";
import { db, falhou } from "./server";

const PAGINA = 1000;

export interface FalhasDoRobo {
  desde: string;
  /** Processos olhados (todos, ou os da entrada pedida). */
  processos: number;
  grupos: GrupoDeFalhas[];
}

/**
 * As falhas do robô de autos dos últimos `dias`: o pedido mais recente de cada processo que terminou em erro, com os
 * erros anteriores do mesmo processo, agrupados pela causa. Com `processoIds` (ex.: os processos de uma entrada),
 * só esses.
 */
export async function falhasDoRobo(opcoes: { dias?: number; processoIds?: string[] | null } = {}): Promise<FalhasDoRobo> {
  const dias = Math.min(Math.max(opcoes.dias ?? 14, 1), 90);
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
  const linhas: Record<string, unknown>[] = [];
  const colunas = "processo_id, cnj, sistema, tribunal, status, erro, tentativas, criado_em, concluido_em, atualizado_em";
  if (opcoes.processoIds?.length) {
    for (let i = 0; i < opcoes.processoIds.length; i += 200) {
      const { data, error } = await db().from("proc_autos_pedidos").select(colunas).in("processo_id", opcoes.processoIds.slice(i, i + 200)).gte("criado_em", desde);
      if (error) falhou("ler os pedidos do robô", error);
      linhas.push(...((data ?? []) as Record<string, unknown>[]));
    }
  } else {
    for (let inicio = 0; ; inicio += PAGINA) {
      const { data, error } = await db().from("proc_autos_pedidos").select(colunas).gte("criado_em", desde).order("criado_em").range(inicio, inicio + PAGINA - 1);
      if (error) falhou("ler os pedidos do robô", error);
      linhas.push(...((data ?? []) as Record<string, unknown>[]));
      if (!data || data.length < PAGINA) break;
    }
  }
  const pedidos = linhas.map((linha) => ({
    processoId: String(linha.processo_id),
    cnj: String(linha.cnj ?? ""),
    tribunal: String(linha.tribunal ?? ""),
    sistema: String(linha.sistema ?? ""),
    status: String(linha.status ?? ""),
    erro: (linha.erro as string | null) ?? null,
    em: String(linha.concluido_em ?? linha.atualizado_em ?? linha.criado_em),
    tentativas: Number(linha.tentativas ?? 1),
  })) satisfies (PedidoComFalha & { status: string })[];
  return { desde, processos: new Set(pedidos.map((pedido) => pedido.processoId)).size, grupos: agruparFalhas(pedidos) };
}

const ESQUEMA = z.object({
  resumo: z.string().describe("Duas ou três frases: o quadro geral das falhas, o que mais pesa e se é do robô, do tribunal ou do processo."),
  grupos: z.array(
    z.object({
      causa: z.string().describe("A chave da causa, igual à do grupo recebido."),
      diagnostico: z.string().describe("Por que esses processos não baixaram, olhando os erros, os tribunais, os sistemas e as repetições."),
      resolucao: z.string().describe("O que a equipe faz agora com esses processos, em passos curtos."),
      melhoria: z.string().nullable().describe("O que mudar no robô ou no ORQESTRAI para não acontecer de novo; null se não for falha do robô."),
    })
  ),
  prioridades: z
    .array(
      z.object({
        melhoria: z.string().describe("Uma melhoria concreta."),
        onde: z.enum(["robo", "orqestrai", "equipe"]),
        processos: z.number().describe("Quantos processos ela destravaria."),
      })
    )
    .describe("As melhorias em ordem de impacto (mais processos destravados primeiro), no máximo 5."),
});

export type AnaliseDasFalhas = z.infer<typeof ESQUEMA> & { custoUS: number; modelo: string };

/**
 * O agente das falhas: lê os grupos (causa do catálogo, erros resumidos, tribunais, sistemas, tentativas e repetições) e
 * explica por que não baixou, o que fazer agora e o que mudar no robô. Sem nomes de partes: só o tribunal, o sistema e
 * o texto do erro, sem o número do processo.
 */
export async function analisarFalhas(falhas: FalhasDoRobo): Promise<AnaliseDasFalhas> {
  const apiKey = openAIKey("processos");
  if (!apiKey) throw new ProcessosError("A chave da OpenAI não está configurada.", 503);
  if (!falhas.grupos.length) return { resumo: "Nenhuma falha no período: todos os pedidos recentes baixaram ou ainda estão na fila.", grupos: [], prioridades: [], custoUS: 0, modelo: "" };
  const modelo = OPENAI_DEFAULT_MODEL;
  const raciocinio = isOpenAIReasoningModel(modelo);
  const grupos = falhas.grupos.map((grupo) => ({
    causa: grupo.causa.chave,
    titulo: grupo.causa.titulo,
    conhecida: grupo.causa.chave !== "desconhecida",
    explicacaoDoCatalogo: grupo.causa.explicacao,
    processos: grupo.processos.length,
    repetidas: grupo.repetidas,
    tribunais: grupo.tribunais,
    erros: [...new Set(grupo.processos.map((processo) => erroResumido(processo.erro)))].slice(0, 8).map((erro) => erro.slice(0, 400)),
    exemplos: grupo.processos.slice(0, 6).map((processo) => ({
      tribunal: processo.tribunal,
      sistema: processo.sistema,
      ano: processo.cnj.match(/^\d{7}-\d{2}\.(\d{4})/)?.[1] ?? null,
      tentativas: processo.tentativas,
      errosAnteriores: processo.anteriores.slice(0, 3).map((anterior) => anterior.causa),
    })),
  }));
  const { object, usage } = await generateObject({
    model: createOpenAI({ apiKey })(modelo),
    schema: ESQUEMA,
    schemaName: "analise_das_falhas_do_robo",
    system: [
      "Você é o agente de suporte do robô que baixa os autos dos processos nos tribunais (Jus.br, e-SAJ, eproc, PJe) para um escritório de advocacia.",
      "Recebe as falhas recentes agrupadas por causa (o catálogo já reconhece as conhecidas; 'desconhecida' é para você classificar pelo texto do erro).",
      "Para cada grupo: diga por que não baixou, o que a equipe faz agora e o que mudar no robô. Seja concreto (tempo de espera, repetir sozinho, conector de um tribunal, baixar por partes), sem inventar o que os erros não mostram.",
      "Ano antigo e muitas tentativas indicam processo grande; o mesmo erro repetido indica que tentar de novo não resolve.",
      "Português do Brasil, frases curtas, sem jargão de programação na resolução (a melhoria pode citar o técnico).",
    ].join("\n"),
    prompt: `Falhas desde ${falhas.desde.slice(0, 10)} (${falhas.processos} processos com pedidos no período):\n${JSON.stringify(grupos, null, 1)}`,
    temperature: raciocinio ? undefined : 0.2,
    providerOptions: { openai: { ...(raciocinio ? { reasoningEffort: "low" as const } : {}), store: false } },
  });
  const custoUS = custoDaChamada({ entrada: usage.inputTokens ?? 0, cache: usage.inputTokenDetails?.cacheReadTokens ?? 0, saida: usage.outputTokens ?? 0 });
  return { ...object, custoUS: Number(custoUS.toFixed(4)), modelo };
}
