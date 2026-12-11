import "server-only";

import { createOpenAI } from "@ai-sdk/openai";
import { stepCountIs, streamText, tool } from "ai";
import { z } from "zod";
import { openAIKey } from "@/lib/openai-keys";
import { chaveDoSaneamento } from "./area-cobranca-server";
import { OPENAI_DEFAULT_MODEL, isOpenAIReasoningModel } from "@/lib/openai-models";
import { isAdminRole } from "@/lib/access-control";
import { custoDaChamada } from "@/lib/vistagem/sugestao-ia";
import { carregarAcordos } from "./acordos-dados";
import { linhaDoTempo } from "./andamentos-server";
import { BUCKET_AUTOS } from "./autos-types";
import { ProcessosError } from "./errors";
import {
  CARACTERES_POR_PAGINA,
  cortarTexto,
  historicoParaModelo,
  instrucoesDaFenix,
  intervaloDePaginas,
  montarContexto,
  numerarDocumentos,
  sugestoesDePergunta,
  tituloDaConversa,
  type DocumentoDaFenix,
  type MensagemGravada,
} from "./fenix";
import { extrairPaginas } from "./leitura-pdf";
import { negociacaoDoProcesso } from "./negociacao-server";
import { detalharProcesso } from "./processos-server";
import { itensDoProcesso } from "./rec-credito-server";
import { db, falhou, type Ator } from "./server";
import { ehTrabalhista } from "./trabalhista";
import { itensTrabalhistasDoProcesso } from "./trabalhista-server";

/** Modelo da Fenix: PROCESSOS_FENIX_MODELO troca sem mexer no código (o padrão é o mesmo da leitura dos autos). */
const MODELO = process.env.PROCESSOS_FENIX_MODELO?.trim() || OPENAI_DEFAULT_MODEL;
/** Quanto o modelo raciocina antes de responder (none, low, medium, high). */
const RACIOCINIO = (process.env.PROCESSOS_FENIX_RACIOCINIO?.trim() || "medium") as "none" | "low" | "medium" | "high";
/** Rodadas de ferramenta (buscas e leituras) por resposta. */
const MAXIMO_DE_PASSOS = 10;
/** Tamanho máximo da pergunta. */
const MAXIMO_DA_PERGUNTA = 4_000;
/** Mesmo teto de páginas da leitura dos autos. */
const MAXIMO_DE_PAGINAS = Number(process.env.PROCESSOS_LEITURA_MAX_PAGINAS) || 800;
/** Página com menos texto que isso (só número, carimbo) não vale a pena guardar. */
const MINIMO_DE_TEXTO = 20;

const AVISO_MIGRATION = "A Fenix IA ainda não está ativa: falta aplicar a migration 20261201150000_processos_fenix.";

/** Tabela ou coluna que não existe: a migration da Fenix não foi aplicada. */
function semMigration(erro: { code?: string; message?: string } | null): boolean {
  return Boolean(erro && (erro.code === "42P01" || erro.code === "42703" || erro.code === "PGRST202" || erro.code === "PGRST205" || /does not exist|could not find/i.test(erro.message ?? "")));
}

function exigir<T>(contexto: string, resultado: { data: T; error: { code?: string; message: string } | null }): T {
  if (resultado.error) {
    if (semMigration(resultado.error)) throw new ProcessosError(AVISO_MIGRATION, 503);
    falhou(contexto, resultado.error);
  }
  return resultado.data;
}

/* ---------------------------------------------------------------- documentos e páginas */

export async function documentosDaFenix(processoId: string): Promise<DocumentoDaFenix[]> {
  const linhas = exigir(
    "carregar os autos do processo",
    await db().from("proc_documentos").select("id, nome, paginas, leitura_status, criado_em, paginas_gravadas_em, arquivo_removido_em").eq("processo_id", processoId)
  );
  return numerarDocumentos(
    (linhas ?? []).map((linha) => ({
      id: linha.id as string,
      nome: linha.nome as string,
      paginas: (linha.paginas as number | null) ?? null,
      leitura: linha.leitura_status as string,
      criadoEm: linha.criado_em as string,
      pesquisavel: Boolean(linha.paginas_gravadas_em),
      arquivoRemovido: Boolean(linha.arquivo_removido_em),
    }))
  );
}

/** O Postgres não aceita o caractere nulo em texto; alguns PDFs trazem. */
const limparTexto = (texto: string) => texto.replace(/\u0000/g, "").trim();

/**
 * Grava o texto das páginas de um documento (substitui o que havia: releitura). Páginas quase vazias ficam de fora.
 */
export async function gravarPaginas(documentoId: string, processoId: string, paginas: string[], total: number | null = null): Promise<number> {
  const banco = db();
  exigir("limpar as páginas anteriores", await banco.from("proc_documento_paginas").delete().eq("documento_id", documentoId));
  const linhas = paginas
    .map((texto, indice) => ({ documento_id: documentoId, processo_id: processoId, pagina: indice + 1, texto: limparTexto(texto) }))
    .filter((linha) => linha.texto.length >= MINIMO_DE_TEXTO);
  for (let inicio = 0; inicio < linhas.length; inicio += 100) {
    exigir("gravar as páginas dos autos", await banco.from("proc_documento_paginas").upsert(linhas.slice(inicio, inicio + 100), { onConflict: "documento_id,pagina" }));
  }
  const patch: Record<string, unknown> = { paginas_gravadas_em: new Date().toISOString() };
  if (total) patch.paginas = total;
  exigir("marcar as páginas gravadas", await banco.from("proc_documentos").update(patch).eq("id", documentoId));
  return linhas.length;
}

/** Para a leitura dos autos: grava as páginas sem derrubar a leitura se falhar (ex.: migration ainda não aplicada). */
export async function gravarPaginasSemFalhar(documentoId: string, processoId: string, paginas: string[], total: number): Promise<void> {
  try {
    await gravarPaginas(documentoId, processoId, paginas, total);
  } catch (erro) {
    console.error("[processos] gravar as páginas para a Fenix:", erro instanceof Error ? erro.message : erro);
  }
}

export interface PreparoDosAutos {
  documentos: DocumentoDaFenix[];
  /** Documentos que ainda ficaram sem texto pesquisável (tempo esgotado ou falha). */
  pendentes: number;
  avisos: string[];
}

/**
 * Deixa pesquisáveis os PDFs que ainda não têm as páginas gravadas (lidos antes da Fenix existir): baixa do bucket,
 * extrai o texto e grava. Para no prazo; o que sobrar fica para a próxima vez.
 */
export async function prepararAutos(processoId: string, prazoMs = 120_000): Promise<PreparoDosAutos> {
  const inicio = Date.now();
  const avisos: string[] = [];
  const documentos = await documentosDaFenix(processoId);
  const faltam = documentos.filter((doc) => !doc.pesquisavel && !doc.arquivoRemovido && doc.leitura !== "lendo");
  for (const doc of faltam) {
    if (Date.now() - inicio > prazoMs) break;
    try {
      const { data: linha } = await db().from("proc_documentos").select("storage_path").eq("id", doc.id).maybeSingle();
      if (!linha?.storage_path) continue;
      const { data: arquivo, error } = await db().storage.from(BUCKET_AUTOS).download(linha.storage_path as string);
      if (error || !arquivo) throw new Error(error?.message ?? "arquivo não encontrado");
      const texto = await extrairPaginas(new Uint8Array(await arquivo.arrayBuffer()), MAXIMO_DE_PAGINAS);
      await gravarPaginas(doc.id, processoId, texto.paginas, texto.total);
      if (texto.total > texto.paginas.length) avisos.push(`doc ${doc.numero}: só as primeiras ${texto.paginas.length} de ${texto.total} páginas ficaram pesquisáveis.`);
    } catch (erro) {
      if (erro instanceof ProcessosError) throw erro;
      console.error(`[processos] preparar o doc ${doc.id} para a Fenix:`, erro instanceof Error ? erro.message : erro);
      avisos.push(`doc ${doc.numero} (${doc.nome}): não foi possível extrair o texto do PDF.`);
    }
  }
  const depois = await documentosDaFenix(processoId);
  return { documentos: depois, pendentes: depois.filter((doc) => !doc.pesquisavel && !doc.arquivoRemovido).length, avisos };
}

/* ---------------------------------------------------------------- ferramentas */

function documentoPeloNumero(documentos: DocumentoDaFenix[], numero: number | null | undefined): DocumentoDaFenix | null {
  if (numero === null || numero === undefined) return null;
  return documentos.find((doc) => doc.numero === numero) ?? null;
}

export async function buscarNosAutos(processoId: string, documentos: DocumentoDaFenix[], consulta: string, numero?: number | null) {
  const termos = consulta.trim().slice(0, 300);
  if (!termos) return { resultados: [], aviso: "Busca vazia: informe termos." };
  const documento = documentoPeloNumero(documentos, numero);
  if (numero && !documento) return { resultados: [], aviso: `Não existe doc ${numero} neste processo.` };
  if (!documentos.some((doc) => doc.pesquisavel)) return { resultados: [], aviso: "Nenhum documento dos autos tem texto pesquisável neste processo." };
  const linhas = exigir(
    "buscar nos autos",
    await db().rpc("proc_fenix_buscar", { p_processo: processoId, p_consulta: termos, p_documento: documento?.id ?? null, p_limite: 8 })
  ) as { documento_id: string; pagina: number; todos: boolean; trecho: string }[] | null;
  const resultados = (linhas ?? []).map((linha) => {
    const doc = documentos.find((item) => item.id === linha.documento_id);
    return { documento: doc?.numero ?? null, nome: doc?.nome ?? null, pagina: linha.pagina, todosOsTermos: linha.todos, trecho: linha.trecho };
  });
  return resultados.length
    ? { resultados }
    : { resultados, aviso: `Nada encontrado para "${termos}". Tente sinônimos, outro termo técnico ou o nome da peça.` };
}

export async function lerPaginas(documentos: DocumentoDaFenix[], numero: number, de: number, ate?: number | null) {
  const documento = documentoPeloNumero(documentos, numero);
  if (!documento) return { aviso: `Não existe doc ${numero} neste processo.` };
  if (!documento.pesquisavel) return { documento: numero, aviso: "O texto deste documento ainda não está disponível para leitura." };
  const intervalo = intervaloDePaginas(de, ate, documento.paginas);
  const linhas = exigir(
    "ler as páginas dos autos",
    await db().from("proc_documento_paginas").select("pagina, texto").eq("documento_id", documento.id).gte("pagina", intervalo.de).lte("pagina", intervalo.ate).order("pagina")
  ) as { pagina: number; texto: string }[] | null;
  const porPagina = new Map((linhas ?? []).map((linha) => [linha.pagina, linha.texto]));
  const paginas = [];
  for (let pagina = intervalo.de; pagina <= intervalo.ate; pagina += 1) {
    const texto = porPagina.get(pagina);
    paginas.push({ pagina, texto: texto ? cortarTexto(texto, CARACTERES_POR_PAGINA) : "[página sem texto: digitalizada ou só imagem]" });
  }
  return { documento: numero, nome: documento.nome, totalDePaginas: documento.paginas, paginas };
}

/* ---------------------------------------------------------------- contexto */

function hojeEmSaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

/** Parte do contexto que falhar fica de fora (a Fenix responde com o resto). */
async function talvez<T>(promessa: Promise<T>, contexto: string): Promise<T | null> {
  try {
    return await promessa;
  } catch (erro) {
    console.error(`[processos] Fenix, ${contexto}:`, erro instanceof Error ? erro.message : erro);
    return null;
  }
}

export async function carregarContexto(processoId: string): Promise<{ texto: string; trabalhista: boolean; documentos: DocumentoDaFenix[]; hoje: string }> {
  const processo = await detalharProcesso(processoId);
  const trabalhista = ehTrabalhista(processo.valores.area);
  const hoje = hojeEmSaoPaulo();
  const [linha, documentos, acordos, negociacao, itensTrabalhistas, recCredito] = await Promise.all([
    talvez(linhaDoTempo(processoId), "linha do tempo"),
    documentosDaFenix(processoId),
    talvez(carregarAcordos(processoId), "acordos"),
    trabalhista ? talvez(negociacaoDoProcesso(processoId), "negociação") : Promise.resolve(null),
    trabalhista ? talvez(itensTrabalhistasDoProcesso(processoId), "itens trabalhistas") : Promise.resolve(null),
    trabalhista ? Promise.resolve(null) : talvez(itensDoProcesso(processoId), "Rec. Crédito"),
  ]);
  const texto = montarContexto({
    valores: processo.valores,
    partes: processo.partes,
    andamentos: linha?.andamentos ?? [],
    trabalhista,
    itensTrabalhistas,
    recCredito,
    acordos: acordos ?? [],
    negociacao,
    documentos,
    hoje,
  });
  return { texto, trabalhista, documentos, hoje };
}

/* ---------------------------------------------------------------- conversas */

export interface ConversaDaFenix {
  id: string;
  titulo: string;
  usuarioNome: string | null;
  /** A conversa é de quem está logado (só o dono continua ou exclui). */
  minha: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

export interface FerramentaUsada {
  ferramenta: string;
  entrada: Record<string, unknown>;
}

export interface MensagemDaFenix {
  id: string;
  papel: "user" | "assistant";
  texto: string;
  ferramentas: FerramentaUsada[];
  custoUS: number | null;
  criadoEm: string;
}

export async function ehAdmin(authUserId: string): Promise<boolean> {
  const { data } = await db().from("users").select("role").eq("auth_id", authUserId).maybeSingle();
  return isAdminRole({ role: (data?.role as string | null) ?? null, permissions: null });
}

export async function listarConversas(processoId: string, ator: Ator, admin: boolean): Promise<ConversaDaFenix[]> {
  let consulta = db().from("proc_fenix_conversas").select("id, titulo, usuario_id, usuario_nome, criado_em, atualizado_em").eq("processo_id", processoId);
  if (!admin) consulta = consulta.eq("usuario_id", ator.authUserId);
  const linhas = exigir("carregar as conversas", await consulta.order("atualizado_em", { ascending: false }).limit(100));
  return (linhas ?? []).map((linha) => ({
    id: linha.id as string,
    titulo: linha.titulo as string,
    usuarioNome: (linha.usuario_nome as string | null) ?? null,
    minha: linha.usuario_id === ator.authUserId,
    criadoEm: linha.criado_em as string,
    atualizadoEm: linha.atualizado_em as string,
  }));
}

/** A conversa, se é do processo e quem pede pode vê-la (dona, ou admin só para ler). */
async function conversaPermitida(processoId: string, conversaId: string, ator: Ator, escrita: boolean): Promise<{ id: string }> {
  const linha = exigir(
    "carregar a conversa",
    await db().from("proc_fenix_conversas").select("id, usuario_id").eq("id", conversaId).eq("processo_id", processoId).maybeSingle()
  );
  if (!linha) throw new ProcessosError("Conversa não encontrada.", 404);
  const dona = linha.usuario_id === ator.authUserId;
  if (!dona && (escrita || !(await ehAdmin(ator.authUserId)))) throw new ProcessosError(escrita ? "Só quem começou a conversa pode continuá-la." : "Conversa não encontrada.", escrita ? 403 : 404);
  return { id: linha.id as string };
}

export async function mensagensDaConversa(processoId: string, conversaId: string, ator: Ator): Promise<MensagemDaFenix[]> {
  await conversaPermitida(processoId, conversaId, ator, false);
  const linhas = exigir(
    "carregar as mensagens",
    await db().from("proc_fenix_mensagens").select("id, papel, texto, ferramentas, custo_us, criado_em").eq("conversa_id", conversaId).order("criado_em").limit(500)
  );
  return (linhas ?? []).map((linha) => ({
    id: linha.id as string,
    papel: linha.papel as "user" | "assistant",
    texto: linha.texto as string,
    ferramentas: Array.isArray(linha.ferramentas) ? (linha.ferramentas as FerramentaUsada[]) : [],
    custoUS: linha.custo_us === null || linha.custo_us === undefined ? null : Number(linha.custo_us),
    criadoEm: linha.criado_em as string,
  }));
}

export async function excluirConversa(processoId: string, conversaId: string, ator: Ator): Promise<void> {
  await conversaPermitida(processoId, conversaId, ator, true);
  exigir("excluir a conversa", await db().from("proc_fenix_conversas").delete().eq("id", conversaId));
}

export interface PainelDaFenix {
  conversas: ConversaDaFenix[];
  documentos: DocumentoDaFenix[];
  sugestoes: readonly string[];
  trabalhista: boolean;
  iaConfigurada: boolean;
}

export async function carregarPainelDaFenix(processoId: string, ator: Ator): Promise<PainelDaFenix> {
  const [admin, documentos, area] = await Promise.all([
    ehAdmin(ator.authUserId),
    documentosDaFenix(processoId),
    db().from("proc_processos").select("area").eq("id", processoId).maybeSingle(),
  ]);
  if (area.error) falhou("carregar o processo", area.error);
  if (!area.data) throw new ProcessosError("Processo não encontrado.", 404);
  const trabalhista = ehTrabalhista(area.data.area);
  return {
    conversas: await listarConversas(processoId, ator, admin),
    documentos,
    sugestoes: sugestoesDePergunta(trabalhista),
    trabalhista,
    iaConfigurada: Boolean(openAIKey("processos")),
  };
}

/* ---------------------------------------------------------------- a resposta */

export interface MetadadosDaResposta {
  conversaId: string;
  titulo?: string;
  custoUS?: number;
}

/**
 * Pergunta à Fenix: grava a pergunta, monta a ficha, deixa a IA buscar e ler os autos e devolve a resposta em
 * streaming (formato de mensagens de UI do AI SDK). A resposta é gravada ao terminar, com tokens e custo.
 */
export async function responderNaFenix(processoId: string, entrada: { conversaId?: unknown; pergunta?: unknown }, ator: Ator): Promise<Response> {
  const pergunta = typeof entrada.pergunta === "string" ? entrada.pergunta.trim() : "";
  if (!pergunta) throw new ProcessosError("Escreva a pergunta.", 400);
  if (pergunta.length > MAXIMO_DA_PERGUNTA) throw new ProcessosError(`A pergunta passou de ${MAXIMO_DA_PERGUNTA} caracteres.`, 400);
  // O custo da conversa é cobrado da área do processo (projeto dela na OpenAI); sem área, a chave de reserva.
  const { apiKey } = await chaveDoSaneamento(processoId);
  if (!apiKey) throw new ProcessosError("A chave da OpenAI não está configurada no servidor.", 503);

  const banco = db();
  let conversaId: string;
  let titulo: string | undefined;
  if (typeof entrada.conversaId === "string" && entrada.conversaId) {
    conversaId = (await conversaPermitida(processoId, entrada.conversaId, ator, true)).id;
  } else {
    titulo = tituloDaConversa(pergunta);
    const criada = exigir(
      "começar a conversa",
      await banco.from("proc_fenix_conversas").insert({ processo_id: processoId, usuario_id: ator.authUserId, usuario_nome: ator.nome, titulo }).select("id").single()
    );
    if (!criada) throw new ProcessosError("Não foi possível começar a conversa.", 500);
    conversaId = criada.id as string;
  }
  exigir("gravar a pergunta", await banco.from("proc_fenix_mensagens").insert({ conversa_id: conversaId, papel: "user", texto: pergunta }));

  // PDFs lidos antes da Fenix: deixa pesquisáveis agora (normalmente já foram ao abrir o painel).
  await talvez(prepararAutos(processoId, 60_000), "preparar os autos");
  const contexto = await carregarContexto(processoId);
  const anteriores = exigir(
    "carregar a conversa",
    await banco.from("proc_fenix_mensagens").select("papel, texto").eq("conversa_id", conversaId).order("criado_em").limit(200)
  ) as MensagemGravada[] | null;
  const mensagens = historicoParaModelo(anteriores ?? [{ papel: "user", texto: pergunta }]);

  const ferramentas = {
    buscar_nos_autos: tool({
      description:
        "Busca páginas dos autos (PDFs do processo) por termos, em português. Aceita aspas para frase exata e - para excluir. Devolve até 8 páginas com o trecho onde os termos aparecem (entre « »). Páginas com todos os termos vêm primeiro.",
      inputSchema: z.object({
        consulta: z.string().describe('Termos da busca, ex.: "prescrição bienal", "data de admissão", "laudo insalubridade grau".'),
        documento: z.number().int().positive().nullable().describe("Número do documento (doc N) para buscar só nele; null busca em todos."),
      }),
      execute: async ({ consulta, documento }) => buscarNosAutos(processoId, contexto.documentos, consulta, documento),
    }),
    ler_paginas: tool({
      description: "Lê o texto de páginas de um documento dos autos (até 8 páginas por vez). Use para confirmar o que a busca achou e para ler a peça inteira.",
      inputSchema: z.object({
        documento: z.number().int().positive().describe("Número do documento (doc N)."),
        de: z.number().int().positive().describe("Primeira página."),
        ate: z.number().int().positive().nullable().describe("Última página (null: só a primeira)."),
      }),
      execute: async ({ documento, de, ate }) => lerPaginas(contexto.documentos, documento, de, ate),
    }),
  };

  const raciocinio = isOpenAIReasoningModel(MODELO);
  let custoUS = 0;
  const resultado = streamText({
    model: createOpenAI({ apiKey })(MODELO),
    system: `${instrucoesDaFenix({ trabalhista: contexto.trabalhista, hoje: contexto.hoje })}\n\n# FICHA DO PROCESSO\n\n${contexto.texto}`,
    messages: mensagens,
    tools: ferramentas,
    stopWhen: stepCountIs(MAXIMO_DE_PASSOS),
    temperature: raciocinio ? undefined : 0.2,
    providerOptions: {
      // A ficha muda pouco entre as perguntas da mesma conversa: a chave ajuda a OpenAI a reaproveitar o cache.
      openai: { ...(raciocinio ? { reasoningEffort: RACIOCINIO } : {}), promptCacheKey: `processos-fenix-${processoId}`, store: false },
    },
    onFinish: async ({ steps, totalUsage }) => {
      const texto = steps
        .map((passo) => passo.text.trim())
        .filter(Boolean)
        .join("\n\n");
      const usadas: FerramentaUsada[] = steps.flatMap((passo) => passo.toolCalls.map((chamada) => ({ ferramenta: chamada.toolName, entrada: (chamada.input ?? {}) as Record<string, unknown> })));
      const entrada = totalUsage.inputTokens ?? 0;
      const cache = totalUsage.inputTokenDetails?.cacheReadTokens ?? 0;
      const saida = totalUsage.outputTokens ?? 0;
      custoUS = Math.round(custoDaChamada({ entrada, cache, saida }) * 100_000) / 100_000;
      const { error } = await banco.from("proc_fenix_mensagens").insert({
        conversa_id: conversaId,
        papel: "assistant",
        texto: texto || "A Fenix não conseguiu formular uma resposta. Tente perguntar de outro jeito.",
        ferramentas: usadas,
        modelo: MODELO,
        tokens_entrada: entrada,
        tokens_cache: cache,
        tokens_saida: saida,
        custo_us: custoUS,
      });
      if (error) console.error("[processos] gravar a resposta da Fenix:", error.message);
      const { error: erroConversa } = await banco.from("proc_fenix_conversas").update({ atualizado_em: new Date().toISOString() }).eq("id", conversaId);
      if (erroConversa) console.error("[processos] atualizar a conversa da Fenix:", erroConversa.message);
    },
    onError: ({ error }) => {
      console.error("[processos] Fenix:", error instanceof Error ? error.message : error);
    },
  });
  // A resposta termina (e é gravada) mesmo se a pessoa fechar o painel no meio.
  void resultado.consumeStream();

  return resultado.toUIMessageStreamResponse({
    messageMetadata: ({ part }): MetadadosDaResposta | undefined => {
      if (part.type === "start") return { conversaId, titulo };
      if (part.type === "finish") {
        const uso = part.totalUsage;
        return { conversaId, custoUS: custoDaChamada({ entrada: uso.inputTokens ?? 0, cache: uso.inputTokenDetails?.cacheReadTokens ?? 0, saida: uso.outputTokens ?? 0 }) };
      }
      return undefined;
    },
    onError: () => "A Fenix não conseguiu responder agora. Tente de novo em instantes.",
  });
}
