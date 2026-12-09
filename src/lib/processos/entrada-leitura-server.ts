import "server-only";

import { createOpenAI } from "@ai-sdk/openai";
import { generateObject } from "ai";
import { openAIKey } from "@/lib/openai-keys";
import { OPENAI_DEFAULT_MODEL, isOpenAIReasoningModel } from "@/lib/openai-models";
import { custoDaChamada } from "@/lib/vistagem/sugestao-ia";
import { BUCKET_AUTOS } from "./autos-types";
import {
  ESQUEMA_LEITURA_ENTRADA,
  blocosDaEntrada,
  chaveDoPrazo,
  entradaDaLeituraDeEntrada,
  instrucoesDaLeituraDeEntrada,
  prazosDaEntrada,
  sugestoesDaEntrada,
} from "./entrada-leitura";
import { classeEhRito, classeInformativa, clienteDaLinha, type PoloCliente } from "./entrada";
import { opcoesDaLista } from "./opcoes-server";
import { classeNaEntrada } from "./entrada-server";
import { ProcessosError } from "./errors";
import { extrairPaginas } from "./leitura-pdf";
import { contextoDoPrazo, incluirPrazo, listarPrazos, tarefaDaArea } from "./prazos-server";
import { detalharProcesso } from "./processos-server";
import { db, falhou, type Ator } from "./server";
import { criarConferidor, dividirEmBlocos } from "./sugestoes";

/** Páginas lidas do PDF para a entrada: o começo e o fim bastam (inicial e o que está pendente). */
const MAXIMO_DE_PAGINAS = 2000;

const ATOR_DA_IA: Ator = { authUserId: null as unknown as string, nome: "IA (leitura de entrada)" };

export interface ResultadoDaLeituraDeEntrada {
  documentoId: string | null;
  sugestoes: number;
  prazos: number;
  custoUS: number;
  aviso: string | null;
}

function hojeEmSaoPaulo(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
}

/**
 * Lê os autos mais recentes de um processo da entrada: grava as sugestões dos campos de transferência (grupo "Entrada
 * do cliente") e os prazos em curso como "sugerido" (com o motivo, o trecho e a fatal calculada pelo motor da
 * vistagem, na área da entrada). Nada entra no cadastro sem alguém aceitar.
 */
export async function lerEntradaDoProcesso(itemId: string): Promise<ResultadoDaLeituraDeEntrada> {
  const { data: item, error } = await db().from("proc_entrada_itens").select("id, processo_id, cnj, area, classe, polo_cliente, dados_originais, entrada:proc_entradas(cliente, palavras_cliente)").eq("id", itemId).maybeSingle();
  if (error) falhou("ler a linha da entrada", error);
  if (!item?.processo_id) throw new ProcessosError("A linha não tem processo.", 422);
  const processoId = String(item.processo_id);

  const { data: documento, error: erroDoc } = await db()
    .from("proc_documentos")
    .select("id, storage_path, arquivo_removido_em")
    .eq("processo_id", processoId)
    .is("arquivo_removido_em", null)
    .order("criado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (erroDoc) falhou("procurar os autos do processo", erroDoc);
  if (!documento) {
    await marcarLeitura(itemId, { erro: "Sem autos para ler: peça os autos ao robô ou anexe o PDF." });
    return { documentoId: null, sugestoes: 0, prazos: 0, custoUS: 0, aviso: "Sem autos para ler." };
  }
  const apiKey = openAIKey("processos");
  if (!apiKey) throw new ProcessosError("A chave da OpenAI não está configurada.", 503);

  const { data: arquivo, error: erroArquivo } = await db().storage.from(BUCKET_AUTOS).download(String(documento.storage_path));
  if (erroArquivo || !arquivo) throw new ProcessosError("Não foi possível abrir o PDF guardado.", 500);
  const texto = await extrairPaginas(new Uint8Array(await arquivo.arrayBuffer()), MAXIMO_DE_PAGINAS);
  const blocos = blocosDaEntrada(dividirEmBlocos(texto.paginas));
  if (!blocos.length) {
    await marcarLeitura(itemId, { erro: "O PDF não tem camada de texto (páginas digitalizadas)." });
    return { documentoId: String(documento.id), sugestoes: 0, prazos: 0, custoUS: 0, aviso: "O PDF não tem camada de texto." };
  }

  const area = (item.area as string | null) ?? null;
  const [processo, contexto, existentes, listaDeAcoes] = await Promise.all([detalharProcesso(processoId), contextoDoPrazo(processoId, area), listarPrazos(processoId), opcoesDaLista("acao").catch(() => [])]);
  // Os tipos de ação do VIOS, sem os ritos (Procedimento Comum…) e os recursos, que não dizem o que se pede.
  const acoes = listaDeAcoes.filter((opcao) => opcao.ativo !== false && classeInformativa(opcao.valor) && !classeEhRito(opcao.valor)).map((opcao) => opcao.valor);
  const entrada = (Array.isArray(item.entrada) ? item.entrada[0] : item.entrada) as { cliente?: string | null; palavras_cliente?: string[] | null } | null;
  const originais = (item.dados_originais ?? {}) as Record<string, unknown>;
  const daLista = (chave: string) => (typeof originais[chave] === "string" && (originais[chave] as string).trim() ? (originais[chave] as string).trim() : null);
  const polo = item.polo_cliente === "ativo" || item.polo_cliente === "passivo" ? (item.polo_cliente as PoloCliente) : null;
  const cliente = clienteDaLinha({
    cliente: entrada?.cliente,
    clienteDoProcesso: typeof processo.valores.cliente === "string" ? processo.valores.cliente : null,
    palavras: entrada?.palavras_cliente,
    polo,
    autor: daLista("autor"),
    reu: daLista("reu"),
  });
  const modelo = OPENAI_DEFAULT_MODEL;
  const raciocinio = isOpenAIReasoningModel(modelo);
  const { object, usage } = await generateObject({
    model: createOpenAI({ apiKey })(modelo),
    schema: ESQUEMA_LEITURA_ENTRADA,
    schemaName: "leitura_de_entrada",
    system: instrucoesDaLeituraDeEntrada(),
    prompt: entradaDaLeituraDeEntrada(
      {
        cnj: (item.cnj as string | null) ?? null,
        cliente,
        polo,
        autor: daLista("autor"),
        reu: daLista("reu"),
        area,
        classe: (item.classe as string | null) || null,
        hoje: hojeEmSaoPaulo(),
        tarefas: contexto.tarefas.map((tarefa) => tarefa.nomeVios ?? tarefa.nome),
        acoes,
      },
      blocos,
      texto.total
    ),
    temperature: raciocinio ? undefined : 0,
    providerOptions: { openai: { ...(raciocinio ? { reasoningEffort: "medium" as const } : {}), promptCacheKey: "processos-entrada", store: false } },
  });
  // A classe escrita nos autos completa a linha que ficou sem a capa (DataJud fora do ar, Jus.br antes do gancho)
  // e refina a área sugerida pela regra.
  if (!classeInformativa(item.classe as string | null) && classeInformativa(object.classe)) {
    try {
      await classeNaEntrada(processoId, object.classe, "autos");
    } catch (erro) {
      console.error("[processos] classe lida nos autos para a entrada:", erro instanceof Error ? erro.message : erro);
    }
  }
  const custoUS = custoDaChamada({ entrada: usage.inputTokens ?? 0, cache: usage.inputTokenDetails?.cacheReadTokens ?? 0, saida: usage.outputTokens ?? 0 });
  const conferir = criarConferidor(texto.paginas);

  // Campos de transferência: sugestões do cadastro (mesma fila de aprovação da ficha).
  const sugestoes = sugestoesDaEntrada(object, processo.valores, conferir, acoes);
  let gravadas = 0;
  if (sugestoes.length) {
    const { data, error: erroSug } = await db()
      .from("proc_sugestoes")
      .upsert(
        sugestoes.map((sugestao) => ({
          processo_id: processoId,
          documento_id: documento.id,
          tipo: sugestao.tipo,
          campo: sugestao.campo,
          parte_id: null,
          item: sugestao.item,
          chave: sugestao.chave,
          resumo: sugestao.resumo.slice(0, 500),
          valor: sugestao.valor,
          pagina: sugestao.pagina,
          trecho: sugestao.trecho,
          trecho_conferido: sugestao.trechoConferido,
          confianca: sugestao.confianca,
        })),
        { onConflict: "processo_id,chave", ignoreDuplicates: true }
      )
      .select("id");
    if (erroSug) falhou("gravar as sugestões da entrada", erroSug);
    gravadas = data?.length ?? 0;
  }

  // Prazos em curso: "sugerido", com a fatal calculada na área da entrada.
  const jaExistem = new Set(existentes.filter((prazo) => prazo.situacao !== "recusado").map((prazo) => chaveDoPrazo(prazo.dataIntimacao, prazo.ato)));
  const recusados = new Set(existentes.filter((prazo) => prazo.situacao === "recusado").map((prazo) => chaveDoPrazo(prazo.dataIntimacao, prazo.ato)));
  let prazos = 0;
  for (const prazo of prazosDaEntrada(object, conferir, new Set([...jaExistem, ...recusados]))) {
    const tarefa = tarefaDaArea(contexto, { nome: prazo.tarefaNome });
    await incluirPrazo(
      processoId,
      {
        ato: prazo.ato,
        tarefaId: tarefa?.id ?? null,
        tarefaNome: tarefa ? (tarefa.nomeVios ?? tarefa.nome) : prazo.tarefaNome,
        dataIntimacao: prazo.dataIntimacao,
        formaIntimacao: prazo.formaIntimacao,
        dias: prazo.dias,
        contagem: prazo.contagem,
        origemDias: prazo.origemDias,
        fundamento: prazo.fundamento,
        documentoId: String(documento.id),
        pagina: prazo.pagina,
        trecho: prazo.trecho,
        motivo: prazo.motivo,
        semManifestacao: prazo.semManifestacao,
        confianca: prazo.confianca,
      },
      ATOR_DA_IA,
      { origem: "ia", entradaItemId: itemId, area, contexto }
    );
    prazos += 1;
  }
  const aviso = texto.total > texto.paginas.length ? `O arquivo tem ${texto.total} páginas; o fim não foi lido.` : null;
  await marcarLeitura(itemId, { documentoId: String(documento.id), sugestoes: gravadas, prazos, custoUS: Number(custoUS.toFixed(4)), aviso });
  return { documentoId: String(documento.id), sugestoes: gravadas, prazos, custoUS, aviso };
}

async function marcarLeitura(itemId: string, leitura: Record<string, unknown>): Promise<void> {
  const { error } = await db()
    .from("proc_entrada_itens")
    .update({ leitura: { ...leitura, em: new Date().toISOString() }, lido_em: new Date().toISOString() })
    .eq("id", itemId);
  if (error) console.error("[processos] marcar a leitura da entrada:", error.message);
}

/**
 * Autos novos chegaram do robô: o processo que está numa entrada de cliente é lido de novo para a entrada (campos de
 * transferência e prazos em curso), sem esperar alguém clicar em "Ler os autos". Erro fica marcado na linha.
 */
export async function lerEntradasDoProcesso(processoId: string): Promise<number> {
  const { data, error } = await db().from("proc_entrada_itens").select("id").eq("processo_id", processoId).is("repetida_de", null);
  if (error) falhou("procurar o processo nas entradas", error);
  for (const item of (data ?? []) as { id: string }[]) {
    try {
      await lerEntradaDoProcesso(item.id);
    } catch (erro) {
      await marcarLeitura(item.id, { erro: erro instanceof Error ? erro.message : String(erro) });
    }
  }
  return (data ?? []).length;
}

/** Lê as linhas escolhidas (ou as que têm autos e ainda não foram lidas), uma por vez, até `limiteMs`. */
export async function lerEntrada(entradaId: string, itemIds: string[] | null, limiteMs = 240_000): Promise<{ lidas: number; prazos: number; sugestoes: number; falhas: string[]; restantes: number }> {
  const inicio = Date.now();
  let consulta = db().from("proc_entrada_itens").select("id, processo_id, lido_em").eq("entrada_id", entradaId).not("processo_id", "is", null).is("repetida_de", null);
  if (itemIds?.length) consulta = consulta.in("id", itemIds.slice(0, 500));
  else consulta = consulta.is("lido_em", null);
  const { data, error } = await consulta.order("linha");
  if (error) falhou("listar as linhas para ler", error);
  const itens = (data ?? []) as { id: string; processo_id: string }[];
  // Só quem tem autos.
  const comAutos = new Set<string>();
  for (let i = 0; i < itens.length; i += 200) {
    const { data: docs } = await db().from("proc_documentos").select("processo_id").in("processo_id", itens.slice(i, i + 200).map((item) => item.processo_id)).is("arquivo_removido_em", null);
    for (const doc of docs ?? []) comAutos.add(String(doc.processo_id));
  }
  const paraLer = itens.filter((item) => comAutos.has(item.processo_id));
  let lidas = 0;
  let prazos = 0;
  let sugestoes = 0;
  const falhas: string[] = [];
  for (const item of paraLer) {
    if (Date.now() - inicio > limiteMs) break;
    try {
      const resultado = await lerEntradaDoProcesso(item.id);
      lidas += 1;
      prazos += resultado.prazos;
      sugestoes += resultado.sugestoes;
    } catch (erro) {
      falhas.push(erro instanceof Error ? erro.message : String(erro));
      await marcarLeitura(item.id, { erro: erro instanceof Error ? erro.message : String(erro) });
      lidas += 1;
    }
  }
  return { lidas, prazos, sugestoes, falhas: [...new Set(falhas)].slice(0, 5), restantes: Math.max(paraLer.length - lidas, 0) };
}
