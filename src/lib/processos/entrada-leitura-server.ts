import "server-only";

import { createOpenAI } from "@ai-sdk/openai";
import { generateObject } from "ai";
import { z } from "zod";
import { openAIKeyDoSaneamento } from "@/lib/openai-keys";
import { escolherAreaDeCobranca } from "./area-cobranca";
import { OPENAI_DEFAULT_MODEL, isOpenAIReasoningModel } from "@/lib/openai-models";
import { custoDaChamada } from "@/lib/vistagem/sugestao-ia";
import { BUCKET_AUTOS } from "./autos-types";
import {
  ESQUEMA_LEITURA_ENTRADA,
  blocosDaEntrada,
  chavesDoPrazo,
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
import { contextoDoPrazo, incluirPrazo, listarPrazos, prazosDosProcessos, tarefaDaArea } from "./prazos-server";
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
  const { data: item, error } = await db().from("proc_entrada_itens").select("id, processo_id, cnj, area, area_confirmada_em, classe, polo_cliente, dados_originais, entrada:proc_entradas(cliente, palavras_cliente)").eq("id", itemId).maybeSingle();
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
  // O custo é da área: a do processo ou, sem ela, a confirmada nesta linha (sem nenhuma, a chave de reserva).
  const { data: doProcesso } = await db().from("proc_processos").select("area").eq("id", processoId).maybeSingle();
  const areaCobrada = escolherAreaDeCobranca((doProcesso?.area as string | null) ?? null, [
    { area: (item.area as string | null) ?? null, areaConfirmadaEm: (item.area_confirmada_em as string | null) ?? null, repetidaDe: null },
  ]);
  if (!areaCobrada) console.warn(`[processos] leitura de entrada sem área (chave de reserva): linha ${itemId}`);
  const apiKey = openAIKeyDoSaneamento(areaCobrada);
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
  // A leitura nova substitui os prazos que a leitura anterior desta linha sugeriu e ninguém decidiu: reler não empilha
  // o mesmo prazo com outras palavras. Os decididos (aceitos, recusados, cumpridos) ficam e não voltam a ser sugeridos.
  const substituiveis = existentes.filter((prazo) => prazo.situacao === "sugerido" && prazo.origem === "ia" && !prazo.envio && prazo.entradaItemId === itemId);
  if (substituiveis.length) {
    const { error: erroLimpeza } = await db().from("proc_prazos").delete().in("id", substituiveis.map((prazo) => prazo.id)).eq("situacao", "sugerido");
    if (erroLimpeza) falhou("trocar os prazos da leitura anterior", erroLimpeza);
  }
  const ficam = existentes.filter((prazo) => !substituiveis.includes(prazo));
  const jaVistos = new Set(ficam.flatMap((prazo) => chavesDoPrazo(prazo.dataIntimacao, prazo.ato, prazo.pagina)));
  let prazos = 0;
  for (const prazo of prazosDaEntrada(object, conferir, jaVistos)) {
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
  await marcarLeitura(itemId, { documentoId: String(documento.id), sugestoes: gravadas, prazos, custoUS: Number(custoUS.toFixed(4)), aviso, area_cobrada: areaCobrada });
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

const ESQUEMA_ACAO_DA_SINTESE = z.object({
  acao: z.string().nullable().describe("O tipo de ação, com o nome exato de um item da lista dada."),
  objeto: z.string().nullable().describe("Uma frase com o que se pede na ação (o pedido e o motivo)."),
});

/**
 * A ação (tipo de ação do VIOS) e o objeto dos processos da entrada que ainda não os têm, tirados do resumo que a
 * leitura completa dos autos já escreveu (aprovado ou a conferir): só o texto do resumo vai à IA, sem reler o PDF.
 * Viram sugestões da leitura de entrada (chave "entrada:"), na mesma fila de aprovação da ficha.
 */
export async function acoesDaEntrada(entradaId: string, limiteMs = 240_000): Promise<{ sugeridas: number; semResumo: number; restantes: number; custoUS: number }> {
  const inicio = Date.now();
  const { data: itens, error } = await db().from("proc_entrada_itens").select("processo_id, classe, assuntos, area, area_confirmada_em").eq("entrada_id", entradaId).not("processo_id", "is", null).is("repetida_de", null);
  if (error) falhou("listar as linhas da entrada", error);
  const linhas = (itens ?? []) as { processo_id: string; classe: string | null; assuntos: string[] | null; area: string | null; area_confirmada_em: string | null }[];
  const ids = linhas.map((linha) => linha.processo_id);
  const processos = new Map<string, { acao: string | null; objeto: string | null; sintese: string | null; area: string | null }>();
  const sugeridas = new Map<string, { sintese?: { texto: string; documento: string | null }; acao?: boolean; objeto?: boolean }>();
  for (let i = 0; i < ids.length; i += 100) {
    const lote = ids.slice(i, i + 100);
    const [{ data: dados, error: erroDados }, { data: pendentes, error: erroPendentes }] = await Promise.all([
      db().from("proc_processos").select("id, acao, objeto, sintese, area").in("id", lote),
      db().from("proc_sugestoes").select("processo_id, campo, valor, documento_id, criado_em").in("processo_id", lote).eq("tipo", "campo").eq("situacao", "pendente").in("campo", ["sintese", "acao", "objeto"]).order("criado_em", { ascending: false }),
    ]);
    if (erroDados) falhou("ler os processos da entrada", erroDados);
    if (erroPendentes) falhou("ler as sugestões da entrada", erroPendentes);
    for (const linha of dados ?? []) processos.set(String(linha.id), {
        acao: (linha.acao as string | null) || null,
        objeto: (linha.objeto as string | null) || null,
        sintese: (linha.sintese as string | null) || null,
        area: (linha.area as string | null) || null,
      });
    for (const linha of pendentes ?? []) {
      const id = String(linha.processo_id);
      const atual = sugeridas.get(id) ?? {};
      const texto = (linha.valor as { valor?: unknown } | null)?.valor;
      if (linha.campo === "sintese" && !atual.sintese && typeof texto === "string" && texto.trim()) atual.sintese = { texto, documento: (linha.documento_id as string | null) ?? null };
      if (linha.campo === "acao") atual.acao = true;
      if (linha.campo === "objeto") atual.objeto = true;
      sugeridas.set(id, atual);
    }
  }

  const listaDeAcoes = await opcoesDaLista("acao").catch(() => []);
  const acoes = listaDeAcoes.filter((opcao) => opcao.ativo !== false && classeInformativa(opcao.valor) && !classeEhRito(opcao.valor)).map((opcao) => opcao.valor);
  const chave = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!openAIKeyDoSaneamento(null)) throw new ProcessosError("A chave da OpenAI não está configurada.", 503);
  const modelo = OPENAI_DEFAULT_MODEL;
  const raciocinio = isOpenAIReasoningModel(modelo);

  const fila = linhas.filter((linha) => {
    const processo = processos.get(linha.processo_id);
    const pendente = sugeridas.get(linha.processo_id);
    return !(processo?.acao || pendente?.acao) || !(processo?.objeto || pendente?.objeto);
  });
  let sugeridasAgora = 0;
  let semResumo = 0;
  let restantes = 0;
  let custoUS = 0;
  let posicao = 0;
  const trabalhar = async () => {
    while (posicao < fila.length) {
      const linha = fila[posicao++];
      if (Date.now() - inicio > limiteMs) {
        restantes += 1;
        continue;
      }
      const processo = processos.get(linha.processo_id);
      const pendente = sugeridas.get(linha.processo_id);
      const resumo = processo?.sintese || pendente?.sintese?.texto || null;
      if (!resumo) {
        semResumo += 1;
        continue;
      }
      // Cada linha paga pela sua área (a do processo ou a confirmada na linha; sem nenhuma, a reserva).
      const apiKey = openAIKeyDoSaneamento(
        escolherAreaDeCobranca(processo?.area ?? null, [{ area: linha.area, areaConfirmadaEm: linha.area_confirmada_em, repetidaDe: null }])
      ) as string;
      try {
        const { object, usage } = await generateObject({
          model: createOpenAI({ apiKey })(modelo),
          schema: ESQUEMA_ACAO_DA_SINTESE,
          schemaName: "acao_da_sintese",
          system: [
            "Você cadastra processos no VIOS de um escritório de advocacia. Pelo resumo do processo, diga o tipo de ação e o objeto.",
            "acao: o tipo de ação pelo pedido principal da inicial, com o nome exato de um item da lista dada (o mais próximo). A classe Procedimento Comum, Ordinário, Sumário ou do Juizado Especial é só o rito e nunca é a ação. Ex.: dano moral ou material, Indenizatória; cobrança de dívida, Cobrança; declarar inexigível um débito ou anular título, Declaratória; obrigar a fazer, Obrigação de Fazer/ Não Fazer. Null só se o resumo não disser o que se pede.",
            "objeto: uma frase com o que se pede e por quê, sem nomes de advogados. Null se o resumo não disser.",
          ].join("\n"),
          prompt: [
            `Classe: ${linha.classe || "não informada"}.${linha.assuntos?.length ? ` Assuntos: ${linha.assuntos.join(", ")}.` : ""}`,
            `Lista de ações do VIOS: ${acoes.join("; ")}.`,
            "",
            "Resumo do processo:",
            resumo.slice(0, 4000),
          ].join("\n"),
          temperature: raciocinio ? undefined : 0,
          providerOptions: { openai: { ...(raciocinio ? { reasoningEffort: "low" as const } : {}), promptCacheKey: "processos-entrada-acao", store: false } },
        });
        custoUS += custoDaChamada({ entrada: usage.inputTokens ?? 0, cache: usage.inputTokenDetails?.cacheReadTokens ?? 0, saida: usage.outputTokens ?? 0 });
        const acao = object.acao ? acoes.find((item) => chave(item) === chave(object.acao as string)) ?? null : null;
        const objeto = object.objeto?.trim() || null;
        const novas: Record<string, unknown>[] = [];
        const base = { processo_id: linha.processo_id, documento_id: pendente?.sintese?.documento ?? null, fonte: "autos", tipo: "campo", parte_id: null, pagina: null, trecho: resumo.slice(0, 600), trecho_conferido: false, confianca: "media" };
        if (acao && !processo?.acao && !pendente?.acao) novas.push({ ...base, campo: "acao", item: "acao", chave: `entrada:acao:${acao.slice(0, 120)}`, resumo: `Ação: ${acao}`, valor: { valor: acao } });
        if (objeto && !processo?.objeto && !pendente?.objeto) novas.push({ ...base, campo: "objeto", item: "objeto", chave: `entrada:objeto:${objeto.slice(0, 120)}`, resumo: `Objeto: ${objeto}`.slice(0, 500), valor: { valor: objeto } });
        if (novas.length) {
          const { data, error: erroGravar } = await db().from("proc_sugestoes").upsert(novas, { onConflict: "processo_id,chave", ignoreDuplicates: true }).select("id");
          if (erroGravar) falhou("gravar a ação e o objeto sugeridos", erroGravar);
          sugeridasAgora += data?.length ?? 0;
        }
      } catch (erro) {
        console.error("[processos] ação pelo resumo:", erro instanceof Error ? erro.message : erro);
        restantes += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, trabalhar));
  return { sugeridas: sugeridasAgora, semResumo, restantes, custoUS: Number(custoUS.toFixed(4)) };
}

/**
 * Tira os prazos repetidos que as leituras anteriores da entrada deixaram: por processo, a mesma intimação (data e
 * página) ou o mesmo ato sugerido mais de uma vez pela IA fica só na sugestão mais recente; sugestão igual a um prazo
 * já decidido sai. Só mexe em sugestão da IA ainda não decidida nem enviada ao robô.
 */
export async function limparPrazosRepetidos(entradaId: string): Promise<{ processos: number; removidos: number }> {
  const { data, error } = await db().from("proc_entrada_itens").select("processo_id").eq("entrada_id", entradaId).not("processo_id", "is", null).is("repetida_de", null);
  if (error) falhou("listar os processos da entrada", error);
  const ids = [...new Set((data ?? []).map((linha) => String(linha.processo_id)))];
  const porProcesso = await prazosDosProcessos(ids);
  const remover: string[] = [];
  let processos = 0;
  for (const prazos of porProcesso.values()) {
    const vistos = new Set<string>();
    // Os decididos primeiro (valem mais), depois as sugestões da mais recente para a mais antiga.
    const ordem = [...prazos].sort((a, b) => Number(a.situacao === "sugerido") - Number(b.situacao === "sugerido") || String(b.criadoEm).localeCompare(String(a.criadoEm)));
    const antes = remover.length;
    for (const prazo of ordem) {
      const chaves = chavesDoPrazo(prazo.dataIntimacao, prazo.ato, prazo.pagina);
      const repetido = chaves.some((chave) => vistos.has(chave));
      if (repetido && prazo.situacao === "sugerido" && prazo.origem === "ia" && !prazo.envio) remover.push(prazo.id);
      else for (const chave of chaves) vistos.add(chave);
    }
    if (remover.length > antes) processos += 1;
  }
  for (let i = 0; i < remover.length; i += 200) {
    const { error: erroRemover } = await db().from("proc_prazos").delete().in("id", remover.slice(i, i + 200)).eq("situacao", "sugerido");
    if (erroRemover) falhou("tirar os prazos repetidos", erroRemover);
  }
  return { processos, removidos: remover.length };
}
