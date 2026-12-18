import "server-only";

import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { montarPublicacoes } from "./captura";
import { publicacaoComExpediente } from "./dias-dos-tribunais";
import { criarCalendario, feriadosNacionais } from "./dias-uteis";
import { VistagemError } from "./errors";
import { carregarFeriados } from "./feriados";
import { listaDeEtiquetas } from "./etiquetas";
import { MAX_TEXTO_COLADO, lerPublicacoesColadas, type TrechoIgnorado } from "./importacao-texto";
import { KurierArquivoInvalidoError, lerNomeArquivoKurier, lerPlanilhaKurier } from "./kurier-arquivo";
import { baixarArquivoSharePoint, listarArquivosKurierSharePoint } from "./sharepoint";
import { buscarPastasVios } from "./pastas-vios";
import { buscarPastaPorCi, buscarPastasPorCnj, carregarAreasDasPessoas } from "./sioe";
import { pastaNoSama, sama } from "./sama";
import { getSioeClient } from "@/lib/sioe-sync-server";
import { preencherSinteseEReclamante, type FiltroSinteseReclamante } from "./sintese-reclamante-lote";
import {
  ESCRITORIOS,
  ESCRITORIO_EX_CLIENTE,
  GRUPO_EX_CLIENTE,
  MOTIVO_EX_CLIENTE_SEM_ESCRITORIO,
  PREFIXO_DESCARTE_CONTROLADORIA,
  citaAdvogadoDoEscritorio,
  grupoDaPastaNaPublicacao,
  pastaInformada,
  temDemandaDeRisco,
  triar,
  type PastaSioe,
  type Pendencia,
} from "./triagem";
import { lerConfiguracoes } from "./configuracoes-server";
import type { SugestaoTriagem } from "./sugestao-triagem";
import type {
  ArquivoKurierResumo,
  DuplicidadeCriterio,
  DuplicidadeItem,
  DuplicidadeResultado,
  PendenciasControladoria,
  PublicacaoCapturada,
  PublicacaoResumo,
  ResolucaoPendencia,
  SincronizacaoResultado,
  TriagemResumo,
} from "./types";

const BUCKET = "vistagem-kurier";
const LOTE_INSERCAO = 50;
const TEOR_LISTAGEM = 1500;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

export function admin(): SupabaseClient {
  if (!supabaseUrl || !serviceKey) throw new VistagemError("Supabase não configurado no servidor.", 500);
  return createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
}

export function falhou(contexto: string, erro: { message: string } | null): never {
  console.error(`[vistagem] ${contexto}:`, erro?.message);
  throw new VistagemError(`Não foi possível ${contexto}.`, 500);
}

function emLotes<T>(itens: T[], tamanho = LOTE_INSERCAO): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho));
  return lotes;
}

export function hojeEmSaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
// ---------------------------------------------------------------------------
// Mapeamento banco → tela
// ---------------------------------------------------------------------------

const COLUNAS_ARQUIVO =
  "id, nome_arquivo, data_arquivo, lote, origem, status, erro, total_linhas, total_captadas, total_duplicidades, total_descartadas, recebido_em, processado_em";

type ArquivoRow = {
  id: string; nome_arquivo: string; data_arquivo: string; lote: number; origem: "sharepoint" | "upload" | "colado";
  status: "processando" | "processado" | "erro"; erro: string | null; total_linhas: number; total_captadas: number;
  total_duplicidades: number; total_descartadas: number; recebido_em: string; processado_em: string | null;
};

function arquivoResumo(row: ArquivoRow): ArquivoKurierResumo {
  return {
    id: row.id,
    nomeArquivo: row.nome_arquivo,
    dataArquivo: row.data_arquivo,
    lote: row.lote,
    origem: row.origem,
    status: row.status,
    erro: row.erro,
    totalLinhas: row.total_linhas,
    totalCaptadas: row.total_captadas,
    totalDuplicidades: row.total_duplicidades,
    totalDescartadas: row.total_descartadas,
    recebidoEm: row.recebido_em,
    processadoEm: row.processado_em,
  };
}

export const COLUNAS_PUBLICACAO =
  "id, kurier_arquivo_id, linha_arquivo, numero_processo, numero_processo_original, tribunal, justica, data_divulgacao, data_publicacao, nome_localizado, djen_id_comunicacao, djen_orgao, djen_tipo_comunicacao, djen_intimados, status, motivo_descarte, duplicidade_de, duplicidade_resultado, duplicidade_criterio, documento_ids, duplicidade_revisada_por, duplicidade_revisada_em, pasta_ci, pasta_vinculo, cliente, grupo_cliente, advogado_responsavel, situacao_processo, acao_processo, fase_processual, valor_acao, valor_acao_atualizado, escritorio_responsavel, demanda_risco, etiquetas, pendencia, pastas_candidatas, triada_em, observacao_vistagem, vistado_por, vistado_em, conferido_por, conferido_em, devolucao_motivo, devolvido_em, devolvido_por, revistado_por, revistado_em, reaberta_em, checado_em, check_nota, transferido_de, transferido_em, transferencia_motivo, publicacao_esocial, central_item_id, central_enviada_em, central_erro, sugestao_triagem, teor, arquivo:vistagem_kurier_arquivos(data_arquivo, origem)";

/** Lote de onde a publicação veio: o dia do arquivo e se foi da Kurier (SharePoint/envio) ou colada (e-mail, Teams). */
export type ArquivoDaPublicacao = { data_arquivo: string | null; origem?: "sharepoint" | "upload" | "colado" | null };

export type PublicacaoRow = {
  id: string; kurier_arquivo_id: string | null; linha_arquivo: number | null; numero_processo: string | null;
  numero_processo_original: string; tribunal: string | null; justica: PublicacaoResumo["justica"];
  data_divulgacao: string | null; data_publicacao: string | null; nome_localizado: string | null;
  /** Lote da Kurier (ou colagem) de onde a publicação veio (o PostgREST manda objeto; o tipo do supabase-js diz lista). */
  arquivo?: ArquivoDaPublicacao | ArquivoDaPublicacao[] | null;
  djen_id_comunicacao: number | null; djen_orgao: string | null; djen_tipo_comunicacao: string | null;
  djen_intimados: string[] | null; status: PublicacaoResumo["status"]; motivo_descarte: string | null;
  duplicidade_de: string | null; duplicidade_resultado: DuplicidadeResultado | null;
  duplicidade_criterio: DuplicidadeCriterio | null; documento_ids: string[] | null;
  duplicidade_revisada_por: string | null; duplicidade_revisada_em: string | null;
  pasta_ci: string | null; pasta_vinculo: string | null; cliente: string | null; grupo_cliente: string | null; advogado_responsavel: string | null;
  situacao_processo: string | null; acao_processo: string | null; fase_processual: string | null;
  valor_acao: number | string | null; valor_acao_atualizado: number | string | null;
  escritorio_responsavel: string | null; demanda_risco: boolean | null; etiquetas?: string | null;
  pendencia: Pendencia | null; pastas_candidatas: PastaSioe[] | null; triada_em: string | null;
  observacao_vistagem: string | null; vistado_por: string | null; vistado_em: string | null; conferido_por: string | null;
  conferido_em: string | null; devolucao_motivo: string | null; devolvido_em: string | null;
  /** Só nas consultas que pedem a coluna (migração 20261125180000). */
  devolucao_origem?: "conferencia" | "check" | null;
  devolvido_por: string | null; revistado_por: string | null; revistado_em: string | null; reaberta_em?: string | null;
  checado_em: string | null; check_nota: string | null;
  transferido_de: string | null; transferido_em: string | null; transferencia_motivo: string | null;
  publicacao_esocial: string | null; central_item_id: string | null; central_enviada_em: string | null; central_erro: string | null;
  sugestao_triagem: SugestaoTriagem | null; teor: string;
};

export function publicacaoResumo(row: PublicacaoRow, limiteTeor: number | null = TEOR_LISTAGEM): PublicacaoResumo {
  const resumir = limiteTeor !== null && row.teor.length > limiteTeor;
  return {
    id: row.id,
    linhaArquivo: row.linha_arquivo,
    numeroProcesso: row.numero_processo,
    numeroProcessoOriginal: row.numero_processo_original,
    tribunal: row.tribunal,
    justica: row.justica,
    dataDivulgacao: row.data_divulgacao,
    dataPublicacao: row.data_publicacao,
    dataImportacao: (Array.isArray(row.arquivo) ? row.arquivo[0] : row.arquivo)?.data_arquivo ?? null,
    nomeLocalizado: row.nome_localizado,
    djenIdComunicacao: row.djen_id_comunicacao,
    djenOrgao: row.djen_orgao,
    djenTipoComunicacao: row.djen_tipo_comunicacao,
    djenIntimados: row.djen_intimados ?? [],
    status: row.status,
    motivoDescarte: row.motivo_descarte,
    duplicidadeDe: row.duplicidade_de,
    duplicidadeResultado: row.duplicidade_resultado,
    duplicidadeCriterio: row.duplicidade_criterio,
    documentoIds: row.documento_ids ?? [],
    pastaCi: row.pasta_ci,
    pastaVinculo: row.pasta_vinculo,
    cliente: row.cliente,
    grupoCliente: row.grupo_cliente,
    advogadoResponsavel: row.advogado_responsavel,
    situacaoProcesso: row.situacao_processo,
    acaoProcesso: row.acao_processo,
    faseProcessual: row.fase_processual,
    // numeric pode chegar como texto do PostgREST.
    valorAcao: row.valor_acao === null ? null : Number(row.valor_acao),
    valorAcaoAtualizado: row.valor_acao_atualizado === null ? null : Number(row.valor_acao_atualizado),
    escritorioResponsavel: row.escritorio_responsavel,
    demandaRisco: row.demanda_risco,
    etiquetas: listaDeEtiquetas(row.etiquetas),
    pendencia: row.pendencia,
    pastasCandidatas: row.pastas_candidatas ?? [],
    triadaEm: row.triada_em,
    observacaoVistagem: row.observacao_vistagem,
    vistadoEm: row.vistado_em,
    conferidoEm: row.conferido_em,
    devolucaoMotivo: row.devolucao_motivo,
    devolvidoEm: row.devolvido_em,
    devolucaoOrigem: row.devolucao_origem ?? null,
    revistadoEm: row.revistado_em ?? null,
    reabertaEm: row.reaberta_em ?? null,
    checadoEm: row.checado_em,
    checkNota: row.check_nota,
    transferidoDe: row.transferido_de,
    transferidoEm: row.transferido_em,
    transferenciaMotivo: row.transferencia_motivo,
    publicacaoEsocial: row.publicacao_esocial,
    centralItemId: row.central_item_id ?? null,
    centralEnviadaEm: row.central_enviada_em ?? null,
    centralErro: row.central_erro ?? null,
    sugestaoTriagem: row.sugestao_triagem ?? null,
    teor: resumir ? `${row.teor.slice(0, limiteTeor as number)}…` : row.teor,
    teorResumido: resumir,
  };
}

function publicacaoParaLinha(p: PublicacaoCapturada, arquivoId: string, origem: "kurier" | "email" = "kurier") {
  return {
    origem,
    kurier_arquivo_id: arquivoId,
    linha_arquivo: p.linha,
    data_divulgacao: p.dataDivulgacao,
    data_publicacao: p.dataPublicacao,
    numero_processo_original: p.numeroProcessoOriginal,
    numero_processo: p.processo.cnj,
    processo_digitos: p.processo.digitos,
    processo_sufixo: p.processo.sufixo,
    estado: p.estado || null,
    diario: p.diario || null,
    tribunal: p.tribunal.sigla || null,
    justica: p.tribunal.justica,
    nome_localizado: p.nomeLocalizado || null,
    caderno: p.caderno || null,
    comarca: p.comarca || null,
    titulo: p.titulo || null,
    teor: p.teor,
    djen_id_comunicacao: p.djen?.idComunicacao ?? null,
    djen_orgao: p.djen?.orgao ?? null,
    djen_tipo_comunicacao: p.djen?.tipoComunicacao ?? null,
    djen_intimados: p.djen?.intimados ?? [],
    djen_partes: p.djen?.partes ?? [],
    djen_advogados: p.djen?.advogados ?? [],
    chave_decisao: p.chaveDecisao,
    documento_ids: p.documentoIds,
    status: p.status,
    motivo_descarte: p.motivoDescarte,
  };
}

// ---------------------------------------------------------------------------
// Importação de um arquivo
// ---------------------------------------------------------------------------

export interface ImportacaoInput {
  nome: string;
  conteudo: Uint8Array;
  origem: "sharepoint" | "upload";
  sharepointItemId?: string;
  enviadoPor?: string;
  /** Triar logo após importar (a sincronização tria uma vez só, no fim). */
  triar?: boolean;
}

/** Principais já gravadas em arquivos anteriores com as mesmas chaves (mesma publicação reenviada). */
async function principaisAnteriores(db: SupabaseClient, chaves: string[], arquivoId: string): Promise<Map<string, string>> {
  const encontradas = new Map<string, string>();
  for (const lote of emLotes([...new Set(chaves)])) {
    const { data, error } = await db
      .from("vistagem_publicacoes")
      .select("id, chave_decisao")
      .in("chave_decisao", lote)
      .is("duplicidade_de", null)
      .or(`kurier_arquivo_id.is.null,kurier_arquivo_id.neq.${arquivoId}`)
      .order("created_at", { ascending: true });
    if (error) falhou("verificar publicações já capturadas", error);
    for (const row of data ?? []) {
      if (!encontradas.has(row.chave_decisao)) encontradas.set(row.chave_decisao, row.id);
    }
  }
  return encontradas;
}

/** Publicações já gravadas com a mesma comunicação do DJEN (o mesmo id), apontando para a principal delas. */
async function principaisPorComunicacao(db: SupabaseClient, ids: number[], arquivoId: string): Promise<Map<number, string>> {
  const encontradas = new Map<number, string>();
  for (const lote of emLotes([...new Set(ids)])) {
    const { data, error } = await db
      .from("vistagem_publicacoes")
      .select("id, duplicidade_de, djen_id_comunicacao")
      .in("djen_id_comunicacao", lote)
      .or(`kurier_arquivo_id.is.null,kurier_arquivo_id.neq.${arquivoId}`)
      .order("created_at", { ascending: true });
    if (error) falhou("verificar comunicações já capturadas", error);
    for (const row of data ?? []) {
      if (!encontradas.has(row.djen_id_comunicacao)) encontradas.set(row.djen_id_comunicacao, row.duplicidade_de ?? row.id);
    }
  }
  return encontradas;
}

/**
 * A data de publicação de cada uma no tribunal (`publicacaoComExpediente`): a Kurier não olha os dias sem expediente
 * de Vistagem › Configurações › Feriados nem o recesso até 20/01 (o divulgado em 18/12 vem com 07/01, e a publicação é
 * 21/01). Sem a base de feriados do SIOE, vale o calendário com os nacionais: só decide o dia útil seguinte.
 */
async function comDataNoTribunal(publicacoes: PublicacaoCapturada[]): Promise<PublicacaoCapturada[]> {
  const { diasDosTribunais } = await lerConfiguracoes();
  const anoAtual = new Date().getUTCFullYear();
  const feriados = await carregarFeriados().catch(() => [anoAtual, anoAtual + 1].flatMap(feriadosNacionais));
  const ehDiaUtil = criarCalendario(feriados);
  return publicacoes.map((p) => {
    if (!p.dataPublicacao) return p;
    const onde = { tribunal: p.tribunal.sigla, djen_orgao: p.djen?.orgao ?? null, data_divulgacao: p.dataDivulgacao };
    const data = publicacaoComExpediente(p.dataPublicacao, onde, diasDosTribunais, ehDiaUtil);
    return data === p.dataPublicacao ? p : { ...p, dataPublicacao: data };
  });
}

/**
 * Grava as publicações de um arquivo da Kurier ou de um texto colado: primeiro as principais e as
 * descartadas, depois as duplicidades já com o id da principal (do mesmo arquivo ou de um anterior).
 * No texto colado, a mesma comunicação do DJEN que já entrou (pela Kurier ou colada antes) também
 * vira duplicidade. A data de publicação vai no dia com expediente do tribunal (`comDataNoTribunal`).
 */
async function gravarPublicacoes(
  db: SupabaseClient,
  arquivoId: string,
  capturadas: PublicacaoCapturada[],
  origem: "kurier" | "email"
): Promise<{ total_linhas: number; total_captadas: number; total_duplicidades: number; total_descartadas: number }> {
  const publicacoes = await comDataNoTribunal(capturadas);
  const anteriores = await principaisAnteriores(
    db,
    publicacoes.filter((p) => p.status === "captada" && p.chaveDecisao).map((p) => p.chaveDecisao as string),
    arquivoId
  );
  const anterioresPorId =
    origem === "email"
      ? await principaisPorComunicacao(
          db,
          publicacoes.filter((p) => p.status === "captada" && p.djen?.idComunicacao).map((p) => p.djen?.idComunicacao as number),
          arquivoId
        )
      : new Map<number, string>();
  const anteriorPorTexto = (p: PublicacaoCapturada) => (p.chaveDecisao ? anteriores.get(p.chaveDecisao) : undefined);
  const anterior = (p: PublicacaoCapturada) =>
    anteriorPorTexto(p) ?? (p.djen?.idComunicacao ? anterioresPorId.get(p.djen.idComunicacao) : undefined);

  const principais = publicacoes.filter((p) => p.status !== "duplicidade" && !anterior(p));
  const idPorLinha = new Map<number, string>();
  for (const lote of emLotes(principais)) {
    const { data, error } = await db
      .from("vistagem_publicacoes")
      .insert(lote.map((p) => publicacaoParaLinha(p, arquivoId, origem)))
      .select("id, linha_arquivo");
    if (error) throw new Error(error.message);
    for (const row of data ?? []) idPorLinha.set(row.linha_arquivo, row.id);
  }

  const porLinha = new Map(publicacoes.map((p) => [p.linha, p]));
  const duplicidades = publicacoes
    .filter((p) => !principais.includes(p))
    .map((p) => {
      // A principal do arquivo pode ela mesma ter vindo antes: aí a cópia aponta para a anterior.
      const daLinha = p.duplicidadeDeLinha !== null ? porLinha.get(p.duplicidadeDeLinha) : undefined;
      const principal = p.duplicidadeDeLinha !== null ? idPorLinha.get(p.duplicidadeDeLinha) ?? (daLinha && anterior(daLinha)) : anterior(p);
      return {
        ...publicacaoParaLinha(p, arquivoId, origem),
        status: "duplicidade",
        duplicidade_criterio: p.duplicidadeCriterio ?? (anteriorPorTexto(p) ? "texto" : "id_documento"),
        duplicidade_de: principal ?? null,
      };
    });
  for (const lote of emLotes(duplicidades)) {
    const { error } = await db.from("vistagem_publicacoes").insert(lote);
    if (error) throw new Error(error.message);
  }

  return {
    total_linhas: publicacoes.length,
    total_captadas: principais.filter((p) => p.status === "captada").length,
    total_duplicidades: duplicidades.length,
    total_descartadas: publicacoes.filter((p) => p.status === "descartada").length,
  };
}

/**
 * Importa o xlsx da Kurier: guarda o original, grava cada linha como
 * publicação e liga as duplicidades à publicação principal. Reenviar o mesmo
 * arquivo não duplica nada; um arquivo que falhou antes é reprocessado.
 */
export async function importarArquivoKurier(
  input: ImportacaoInput
): Promise<{ arquivo: ArquivoKurierResumo; novo: boolean; triagem?: TriagemResumo }> {
  const meta = lerNomeArquivoKurier(input.nome);
  if (!meta) throw new VistagemError("O nome do arquivo não segue o padrão da Kurier (…_Lote-01_DDMMAAAA.xlsx).");

  const db = admin();
  const sha256 = createHash("sha256").update(input.conteudo).digest("hex");

  const filtroExistente = input.sharepointItemId
    ? `sha256.eq.${sha256},sharepoint_item_id.eq.${input.sharepointItemId}`
    : `sha256.eq.${sha256}`;
  const { data: existente, error: erroExistente } = await db
    .from("vistagem_kurier_arquivos")
    .select(COLUNAS_ARQUIVO)
    .or(filtroExistente)
    .limit(1)
    .maybeSingle<ArquivoRow>();
  if (erroExistente) falhou("verificar se o arquivo já foi importado", erroExistente);
  if (existente && existente.status !== "erro") return { arquivo: arquivoResumo(existente), novo: false };

  // Um arquivo por dia/lote: outro xlsx do mesmo dia (ex.: baixado e salvo de novo) não reimporta tudo.
  const { data: mesmoDia, error: erroMesmoDia } = await db
    .from("vistagem_kurier_arquivos")
    .select("id")
    .eq("data_arquivo", meta.dataArquivo)
    .eq("lote", meta.lote)
    .neq("status", "erro")
    .neq("sha256", sha256)
    .limit(1);
  if (erroMesmoDia) falhou("verificar arquivos do mesmo dia", erroMesmoDia);
  if (mesmoDia?.length) {
    const [ano, mes, dia] = meta.dataArquivo.split("-");
    throw new VistagemError(`Já existe um arquivo da Kurier de ${dia}/${mes}/${ano} (lote ${meta.lote}) importado.`, 409);
  }

  const storagePath = `${meta.dataArquivo.slice(0, 4)}/${input.nome}`;
  const { error: erroStorage } = await db.storage.from(BUCKET).upload(storagePath, input.conteudo, {
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    upsert: true,
  });
  if (erroStorage) falhou("guardar o arquivo original", erroStorage);

  const registro = {
    nome_arquivo: input.nome,
    data_arquivo: meta.dataArquivo,
    lote: meta.lote,
    sha256,
    sharepoint_item_id: input.sharepointItemId ?? null,
    storage_path: storagePath,
    origem: input.origem,
    status: "processando",
    erro: null,
    enviado_por: input.enviadoPor ?? null,
    recebido_em: new Date().toISOString(),
    processado_em: null,
  };

  let arquivoId: string;
  if (existente) {
    arquivoId = existente.id;
    const { error } = await db.from("vistagem_publicacoes").delete().eq("kurier_arquivo_id", arquivoId);
    if (error) falhou("limpar a importação anterior", error);
    const { error: erroUpdate } = await db.from("vistagem_kurier_arquivos").update(registro).eq("id", arquivoId);
    if (erroUpdate) falhou("registrar o arquivo", erroUpdate);
  } else {
    const { data, error } = await db.from("vistagem_kurier_arquivos").insert(registro).select("id").single();
    if (error || !data) falhou("registrar o arquivo", error);
    arquivoId = data.id;
  }

  try {
    const totais = await gravarPublicacoes(db, arquivoId, montarPublicacoes(lerPlanilhaKurier(input.conteudo)), "kurier");
    const { data: final, error } = await db
      .from("vistagem_kurier_arquivos")
      .update({ ...totais, status: "processado", processado_em: new Date().toISOString() })
      .eq("id", arquivoId)
      .select(COLUNAS_ARQUIVO)
      .single<ArquivoRow>();
    if (error || !final) throw new Error(error?.message ?? "arquivo sumiu");
    const triagem = input.triar === false ? undefined : await triarSemFalhar({ arquivoId });
    return { arquivo: arquivoResumo(final), novo: true, triagem };
  } catch (erro) {
    const mensagem =
      erro instanceof KurierArquivoInvalidoError ? erro.message : `Falha ao processar: ${erro instanceof Error ? erro.message : erro}`;
    console.error("[vistagem] importação falhou", input.nome, mensagem);
    await db.from("vistagem_kurier_arquivos").update({ status: "erro", erro: mensagem }).eq("id", arquivoId);
    throw new VistagemError(mensagem, erro instanceof KurierArquivoInvalidoError ? 400 : 500);
  }
}

/**
 * Publicações coladas de e-mail ou Teams (Captura › Colar publicações), para as poucas demandas que
 * não vêm na Kurier: cada colagem vira um "arquivo" de origem "colado", com o texto original, e as
 * publicações seguem a mesma esteira (duplicidade, triagem, Controladoria, Jurídico). Colar de novo as
 * mesmas publicações não duplica nada.
 */
export async function importarPublicacoesColadas(input: {
  texto: string;
  enviadoPor: string;
}): Promise<{ arquivo: ArquivoKurierResumo; novo: boolean; triagem?: TriagemResumo; ignorados: TrechoIgnorado[] }> {
  const { publicacoes: lidas, ignorados } = lerPublicacoesColadas(input.texto);
  if (!lidas.length) {
    throw new VistagemError(
      ignorados.length ? `Nenhuma publicação para importar: ${ignorados.map((item) => item.motivo).join("; ")}.` : "Cole o texto das publicações.",
      400
    );
  }

  const db = admin();
  // O hash é das publicações, não do texto inteiro: a mesma colagem com outra saudação em volta é a mesma.
  const sha256 = createHash("sha256")
    .update(`colado|${lidas.map((p) => p.linha.teor).join("\n")}`)
    .digest("hex");
  const { data: existente, error: erroExistente } = await db
    .from("vistagem_kurier_arquivos")
    .select(COLUNAS_ARQUIVO)
    .eq("sha256", sha256)
    .maybeSingle<ArquivoRow>();
  if (erroExistente) falhou("verificar se as publicações já foram coladas", erroExistente);
  if (existente && existente.status !== "erro") return { arquivo: arquivoResumo(existente), novo: false, ignorados };

  const { data: pessoa, error: erroPessoa } = await db.from("users").select("name").eq("auth_id", input.enviadoPor).maybeSingle();
  if (erroPessoa) falhou("identificar quem colou", erroPessoa);
  const total = lidas.length;
  const registro = {
    nome_arquivo: `${total} ${total === 1 ? "publicação colada" : "publicações coladas"}${pessoa?.name ? ` por ${pessoa.name}` : ""}`,
    data_arquivo: hojeEmSaoPaulo(),
    lote: 0,
    sha256,
    sharepoint_item_id: null,
    storage_path: null,
    origem: "colado",
    status: "processando",
    erro: null,
    enviado_por: input.enviadoPor,
    recebido_em: new Date().toISOString(),
    processado_em: null,
    texto_colado: input.texto.slice(0, MAX_TEXTO_COLADO),
  };

  let arquivoId: string;
  if (existente) {
    arquivoId = existente.id;
    const { error } = await db.from("vistagem_publicacoes").delete().eq("kurier_arquivo_id", arquivoId);
    if (error) falhou("limpar a importação anterior", error);
    const { error: erroUpdate } = await db.from("vistagem_kurier_arquivos").update(registro).eq("id", arquivoId);
    if (erroUpdate) falhou("registrar as publicações coladas", erroUpdate);
  } else {
    const { data, error } = await db.from("vistagem_kurier_arquivos").insert(registro).select("id").single();
    if (error || !data) falhou("registrar as publicações coladas", error);
    arquivoId = data.id;
  }

  try {
    const totais = await gravarPublicacoes(db, arquivoId, montarPublicacoes(lidas.map((p) => p.linha)), "email");
    const { data: final, error } = await db
      .from("vistagem_kurier_arquivos")
      .update({ ...totais, status: "processado", processado_em: new Date().toISOString() })
      .eq("id", arquivoId)
      .select(COLUNAS_ARQUIVO)
      .single<ArquivoRow>();
    if (error || !final) throw new Error(error?.message ?? "registro sumiu");
    const triagem = await triarSemFalhar({ arquivoId });
    return { arquivo: arquivoResumo(final), novo: true, triagem, ignorados };
  } catch (erro) {
    const mensagem = `Falha ao processar: ${erro instanceof Error ? erro.message : erro}`;
    console.error("[vistagem] publicações coladas falharam", mensagem);
    await db.from("vistagem_kurier_arquivos").update({ status: "erro", erro: mensagem }).eq("id", arquivoId);
    throw new VistagemError(mensagem, 500);
  }
}

/** Busca na pasta da Kurier o xlsx do dia (ainda não importado). Dias anteriores entram por envio manual. */
export async function sincronizarKurierSharePoint(): Promise<SincronizacaoResultado> {
  const { token, siteId, arquivos } = await listarArquivosKurierSharePoint();
  const hoje = hojeEmSaoPaulo();

  const candidatos = arquivos
    .map((arquivo) => ({ arquivo, meta: lerNomeArquivoKurier(arquivo.nome) }))
    .filter((item) => item.meta?.dataArquivo === hoje)
    .sort((a, b) => (a.meta!.dataArquivo + a.meta!.lote).localeCompare(b.meta!.dataArquivo + b.meta!.lote));

  const db = admin();
  const { data: jaImportados, error } = await db
    .from("vistagem_kurier_arquivos")
    .select("sharepoint_item_id, status")
    .in("sharepoint_item_id", candidatos.map((item) => item.arquivo.id).concat("-"));
  if (error) falhou("consultar arquivos já importados", error);
  const prontos = new Set((jaImportados ?? []).filter((row) => row.status !== "erro").map((row) => row.sharepoint_item_id));

  const resultado: SincronizacaoResultado = { verificados: candidatos.length, importados: 0, resultados: [] };
  for (const { arquivo } of candidatos) {
    if (prontos.has(arquivo.id)) {
      resultado.resultados.push({ nome: arquivo.nome, situacao: "ja_importado" });
      continue;
    }
    try {
      const conteudo = await baixarArquivoSharePoint(siteId, arquivo.id, token);
      const { novo } = await importarArquivoKurier({
        nome: arquivo.nome,
        conteudo,
        origem: "sharepoint",
        sharepointItemId: arquivo.id,
        triar: false,
      });
      if (novo) resultado.importados += 1;
      resultado.resultados.push({ nome: arquivo.nome, situacao: novo ? "importado" : "ja_importado" });
    } catch (erro) {
      resultado.resultados.push({ nome: arquivo.nome, situacao: "erro", mensagem: erro instanceof Error ? erro.message : String(erro) });
    }
  }
  // Tria o que foi importado e tenta de novo as que estavam sem pasta (a pasta pode ter sido aberta no VIOS).
  resultado.triagem = await triarSemFalhar({ incluirSemPasta: true });
  return resultado;
}

// ---------------------------------------------------------------------------
// Consultas e revisão
// ---------------------------------------------------------------------------

export async function listarArquivosKurier(limite = 30): Promise<ArquivoKurierResumo[]> {
  const { data, error } = await admin()
    .from("vistagem_kurier_arquivos")
    .select(COLUNAS_ARQUIVO)
    .order("data_arquivo", { ascending: false })
    .order("lote", { ascending: false })
    .limit(limite);
  if (error) falhou("carregar os arquivos da Kurier", error);
  return ((data ?? []) as ArquivoRow[]).map(arquivoResumo);
}

export async function listarPublicacoesDoArquivo(arquivoId: string): Promise<PublicacaoResumo[]> {
  const { data, error } = await admin()
    .from("vistagem_publicacoes")
    .select(COLUNAS_PUBLICACAO)
    .eq("kurier_arquivo_id", arquivoId)
    .order("linha_arquivo", { ascending: true });
  if (error) falhou("carregar as publicações do arquivo", error);
  return ((data ?? []) as PublicacaoRow[]).map((row) => publicacaoResumo(row));
}

export async function obterPublicacao(id: string): Promise<PublicacaoResumo> {
  const { data, error } = await admin()
    .from("vistagem_publicacoes")
    .select(COLUNAS_PUBLICACAO)
    .eq("id", id)
    .maybeSingle<PublicacaoRow>();
  if (error) falhou("carregar a publicação", error);
  if (!data) throw new VistagemError("Publicação não encontrada.", 404);
  return publicacaoResumo(data, null);
}

export async function listarDuplicidades(situacao: "pendentes" | "revisadas", limite = 200): Promise<DuplicidadeItem[]> {
  const db = admin();
  let consulta = db
    .from("vistagem_publicacoes")
    .select(COLUNAS_PUBLICACAO)
    .not("duplicidade_de", "is", null)
    .order("data_publicacao", { ascending: false })
    .order("linha_arquivo", { ascending: true })
    .limit(limite);
  consulta = situacao === "pendentes" ? consulta.is("duplicidade_resultado", null) : consulta.not("duplicidade_resultado", "is", null);
  const { data, error } = await consulta;
  if (error) falhou("carregar as duplicidades", error);
  const linhas = (data ?? []) as PublicacaoRow[];
  if (linhas.length === 0) return [];

  const idsPrincipais = [...new Set(linhas.map((row) => row.duplicidade_de as string))];
  const idsArquivos = [...new Set(linhas.map((row) => row.kurier_arquivo_id).filter(Boolean) as string[])];
  const idsRevisores = [...new Set(linhas.map((row) => row.duplicidade_revisada_por).filter(Boolean) as string[])];

  const [principais, arquivos, revisores] = await Promise.all([
    Promise.all(emLotes(idsPrincipais).map((lote) => db.from("vistagem_publicacoes").select(COLUNAS_PUBLICACAO).in("id", lote))),
    db.from("vistagem_kurier_arquivos").select("id, data_arquivo").in("id", idsArquivos.concat("00000000-0000-0000-0000-000000000000")),
    idsRevisores.length ? db.from("users").select("auth_id, name").in("auth_id", idsRevisores) : Promise.resolve({ data: [], error: null }),
  ]);
  const erro = principais.find((r) => r.error)?.error ?? arquivos.error ?? revisores.error;
  if (erro) falhou("carregar os detalhes das duplicidades", erro);

  const principalPorId = new Map(principais.flatMap((r) => (r.data ?? []) as PublicacaoRow[]).map((row) => [row.id, row]));
  const dataPorArquivo = new Map((arquivos.data ?? []).map((row: { id: string; data_arquivo: string }) => [row.id, row.data_arquivo]));
  const nomePorRevisor = new Map((revisores.data ?? []).map((row: { auth_id: string; name: string | null }) => [row.auth_id, row.name]));

  return linhas.map((row) => {
    const principal = principalPorId.get(row.duplicidade_de as string);
    return {
      duplicidade: publicacaoResumo(row),
      principal: principal ? publicacaoResumo(principal) : null,
      dataArquivo: row.kurier_arquivo_id ? dataPorArquivo.get(row.kurier_arquivo_id) ?? null : null,
      revisadaPor: row.duplicidade_revisada_por ? nomePorRevisor.get(row.duplicidade_revisada_por) ?? null : null,
      revisadaEm: row.duplicidade_revisada_em,
    };
  });
}

/**
 * Conferência da Maria: confirmar mantém a publicação fora da vistagem;
 * "não é duplicidade" devolve a publicação para a fila como captada.
 */
export async function revisarDuplicidade(id: string, resultado: DuplicidadeResultado, authUserId: string): Promise<void> {
  const db = admin();
  const { data: atual, error } = await db
    .from("vistagem_publicacoes")
    .select("id, duplicidade_de, status")
    .eq("id", id)
    .maybeSingle();
  if (error) falhou("carregar a duplicidade", error);
  if (!atual?.duplicidade_de) throw new VistagemError("Esta publicação não está marcada como duplicidade.", 404);
  if (!["captada", "duplicidade"].includes(atual.status)) {
    throw new VistagemError("A publicação já seguiu no fluxo e não pode mais ser revisada aqui.", 409);
  }

  const { error: erroUpdate } = await db
    .from("vistagem_publicacoes")
    .update({
      status: resultado === "confirmada" ? "duplicidade" : "captada",
      duplicidade_resultado: resultado,
      duplicidade_revisada_por: authUserId,
      duplicidade_revisada_em: new Date().toISOString(),
    })
    .eq("id", id);
  if (erroUpdate) falhou("salvar a revisão da duplicidade", erroUpdate);
  if (resultado === "nao_duplicidade") await triarSemFalhar({ ids: [id] });
  // Duplicidade confirmada fecha a esteira: vai para o BKP do SIOE (desligado até a troca do SharePoint).
  if (resultado === "confirmada") await (await import("./bkp-sioe-server")).registrarNoBkpSemFalhar([id]);
}

// ---------------------------------------------------------------------------
// Triagem com o SIOE
// ---------------------------------------------------------------------------

/** O que a publicação guarda da pasta dela no VIOS. O grupo fica de fora: na triagem, a controladoria pode trocá-lo. */
export function camposDaPasta(pasta: PastaSioe | null) {
  return {
    pasta_ci: pasta?.ci ?? null,
    pasta_vinculo: pasta?.vinculo ?? null,
    cliente: pasta?.cliente ?? null,
    area_processo: pasta?.area ?? null,
    advogado_responsavel: pasta?.advogadoResponsavel ?? null,
    situacao_processo: pasta?.situacao ?? null,
    acao_processo: pasta?.acao ?? null,
    fase_processual: pasta?.fase ?? null,
    valor_acao: pasta?.valorAcao ?? null,
    valor_acao_atualizado: pasta?.valorAcaoAtualizado ?? null,
    etiquetas: pasta?.etiquetas ?? null,
  };
}

function camposDaTriagem(resultado: ReturnType<typeof triar>) {
  return {
    status: resultado.status,
    pendencia: resultado.pendencia,
    motivo_descarte: resultado.motivoDescarte,
    ...camposDaPasta(resultado.pasta),
    grupo_cliente: resultado.pasta?.grupoCliente ?? null,
    escritorio_responsavel: resultado.escritorio,
    demanda_risco: resultado.demandaRisco,
    pastas_candidatas: resultado.candidatas,
    triada_em: new Date().toISOString(),
  };
}

/**
 * Cruza as publicações captadas com a base de processos do SIOE: uma pasta só (ou uma só ativa entre várias)
 * vai para "juridico_vistar" no escritório do advogado responsável; sem pasta ou com mais de uma ativa fica em
 * "triagem_pendente" para a controladoria. Com `incluirSemPasta`, as pendentes sem pasta, com várias pastas, sem
 * área e sem grupo são triadas de novo (a pasta pode ter sido aberta, encerrada ou corrigida no VIOS).
 */
export async function triarPublicacoes(
  filtro: { ids?: string[]; arquivoId?: string; incluirSemPasta?: boolean } = {}
): Promise<TriagemResumo> {
  const db = admin();
  let consulta = db.from("vistagem_publicacoes").select("id, processo_digitos, teor, status, pendencia, pasta_ci").limit(2000);
  consulta = filtro.incluirSemPasta
    ? consulta.or("status.eq.captada,and(status.eq.triagem_pendente,pendencia.in.(sem_pasta,varias_pastas,sem_area,sem_grupo))")
    : consulta.eq("status", "captada");
  if (filtro.ids?.length) consulta = consulta.in("id", filtro.ids);
  if (filtro.arquivoId) consulta = consulta.eq("kurier_arquivo_id", filtro.arquivoId);
  const { data, error } = await consulta;
  if (error) falhou("carregar as publicações para a triagem", error);

  // Sem pasta, mas com a CI que o robô abriu (Fase 3): espera a responsável conferir e liberar. A triagem não mexe,
  // senão apagaria a CI até o SIOE copiar a pasta nova (de madrugada).
  type Alvo = { id: string; processo_digitos: string | null; teor: string; status: string; pendencia: string | null; pasta_ci: string | null };
  const alvos = ((data ?? []) as Alvo[]).filter((alvo) => !(alvo.status === "triagem_pendente" && alvo.pendencia === "sem_pasta" && alvo.pasta_ci));
  const resumo: TriagemResumo = { triadas: 0, juridico: 0, pendentes: 0, descartadas: 0, porEscritorio: {} };
  if (alvos.length === 0) return resumo;
  // Ex-cliente sem o escritório: a lista BKP registrava em Operações Legais, sem tipo; vai para o BKP do SIOE no fim (desligado até a troca).
  const exClientesDescartados: string[] = [];

  const [pastasSioe, areaDoAdvogado, { etiquetasDeRisco }] = await Promise.all([
    buscarPastasPorCnj(alvos.map((alvo) => alvo.processo_digitos ?? "")),
    carregarAreasDasPessoas(),
    lerConfiguracoes(),
  ]);
  // O SIOE não traz o vínculo; ele vem do "Processos Lista" (vistagem_pastas_vios).
  const vinculos = await buscarPastasVios([...pastasSioe.values()].flat().map((pasta) => pasta.ci));
  const pastas = new Map(
    [...pastasSioe.entries()].map(([cnj, lista]) => [cnj, lista.map((pasta) => ({ ...pasta, vinculo: pasta.vinculo ?? vinculos.get(pasta.ci)?.vinculo ?? null }))])
  );

  for (const lote of emLotes(alvos, 10)) {
    await Promise.all(
      lote.map(async (alvo) => {
        const resultado = triar(alvo.processo_digitos ? pastas.get(alvo.processo_digitos) ?? [] : [], areaDoAdvogado, {
          citaEscritorio: citaAdvogadoDoEscritorio(alvo.teor),
          etiquetasDeRisco,
        });
        const { error: erroUpdate } = await db
          .from("vistagem_publicacoes")
          .update(camposDaTriagem(resultado))
          .eq("id", alvo.id)
          .in("status", ["captada", "triagem_pendente"]);
        if (erroUpdate) throw new VistagemError(`Falha ao gravar a triagem: ${erroUpdate.message}`, 500);
        resumo.triadas += 1;
        if (resultado.status === "juridico_vistar" && resultado.escritorio) {
          resumo.juridico += 1;
          resumo.porEscritorio[resultado.escritorio] = (resumo.porEscritorio[resultado.escritorio] ?? 0) + 1;
        } else if (resultado.status === "descartada") {
          resumo.descartadas += 1;
          if (resultado.motivoDescarte === MOTIVO_EX_CLIENTE_SEM_ESCRITORIO) exClientesDescartados.push(alvo.id);
        } else {
          resumo.pendentes += 1;
        }
      })
    );
  }
  if (exClientesDescartados.length) await (await import("./bkp-sioe-server")).registrarNoBkpSemFalhar(exClientesDescartados);
  return resumo;
}

/**
 * A triagem não pode derrubar a importação: se o SIOE falhar, as publicações ficam captadas para a próxima rodada.
 * Depois dela, grava a síntese e o reclamante: das publicações triadas ou, na rodada da manhã (sem filtro), das que
 * estão na esteira e das captadas nos últimos dias.
 */
async function triarSemFalhar(filtro: Parameters<typeof triarPublicacoes>[0]): Promise<TriagemResumo> {
  try {
    return await triarPublicacoes(filtro);
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    console.error("[vistagem] triagem falhou", mensagem);
    return { triadas: 0, juridico: 0, pendentes: 0, descartadas: 0, porEscritorio: {}, erro: mensagem };
  } finally {
    await preencherSinteseEReclamanteSemFalhar(
      filtro?.ids?.length ? { ids: filtro.ids } : filtro?.arquivoId ? { arquivoId: filtro.arquivoId } : { rotina: true }
    );
  }
}

/** Síntese do processo e reclamante na publicação (sintese-reclamante-lote.ts). Uma falha só fica no log. */
export async function preencherSinteseEReclamanteSemFalhar(filtro: FiltroSinteseReclamante): Promise<void> {
  try {
    const resumo = await preencherSinteseEReclamante({ orquestra: admin(), sioe: getSioeClient(), sama: sama() }, filtro);
    if (resumo.semColunas) console.warn("[vistagem] síntese e reclamante: colunas ainda não criadas (rodar a SQL 20261211220000)");
  } catch (erro) {
    console.error("[vistagem] síntese e reclamante", erro instanceof Error ? erro.message : erro);
  }
}

export async function listarPendenciasControladoria(limite = 300): Promise<PendenciasControladoria> {
  const db = admin();
  const [pendentes, exClientes] = await Promise.all([
    db
      .from("vistagem_publicacoes")
      .select(COLUNAS_PUBLICACAO)
      .eq("status", "triagem_pendente")
      .order("data_publicacao", { ascending: false })
      .order("linha_arquivo", { ascending: true })
      .limit(limite),
    db
      .from("vistagem_publicacoes")
      .select(COLUNAS_PUBLICACAO)
      .eq("status", "juridico_vistar")
      .eq("pendencia", "ex_cliente")
      .order("data_publicacao", { ascending: false })
      .order("linha_arquivo", { ascending: true })
      .limit(limite),
  ]);
  if (pendentes.error) falhou("carregar as pendências da controladoria", pendentes.error);
  if (exClientes.error) falhou("carregar as publicações de ex-clientes", exClientes.error);
  return {
    pendentes: ((pendentes.data ?? []) as PublicacaoRow[]).map((row) => publicacaoResumo(row)),
    exClientes: ((exClientes.data ?? []) as PublicacaoRow[]).map((row) => publicacaoResumo(row)),
  };
}

/**
 * A pasta da CI que a controladoria informou na Triagem Manual: a de processo do SIOE ou, fora dele, a que a SAMA
 * conhece (atendimento, ou processo aberto hoje) ou só a CI (`tipoPasta` Desconhecido). Toda CI informada vale
 * (pedido de 18/11/2026: a pasta de atendimento dava "CI não encontrada no VIOS", porque o SIOE só copia processos).
 */
export async function buscarPastaInformada(ci: string): Promise<PastaSioe> {
  const numero = ci.replace(/\D/g, "");
  const doSioe = await buscarPastaPorCi(numero);
  if (doSioe) return doSioe;
  const noSama = await pastaNoSama(numero).catch((erro: unknown) => {
    console.error("[vistagem] pasta informada no SAMA:", erro instanceof Error ? erro.message : erro);
    return null;
  });
  return pastaInformada(numero, noSama);
}

/** Escritório que a pasta informada (fora do SIOE) sugere: a área dela, se for um dos escritórios da vistagem. */
function escritorioDaPastaInformada(pasta: PastaSioe): string | null {
  const area = pasta.area?.trim();
  return area && (ESCRITORIOS as readonly string[]).includes(area) ? area : null;
}

/** Campos da publicação com a pasta informada fora do SIOE: só o que se sabe dela; o resto fica em branco. */
function camposDaPastaInformada(pasta: PastaSioe) {
  return {
    pendencia: null,
    pasta_ci: pasta.ci,
    pasta_vinculo: null,
    cliente: pasta.cliente,
    area_processo: pasta.area,
    advogado_responsavel: null,
    situacao_processo: null,
    acao_processo: null,
    fase_processual: null,
    valor_acao: null,
    valor_acao_atualizado: null,
    etiquetas: null,
  };
}

/** Prévia da pasta (CI) para a controladoria escolher: do SIOE ou, fora dele, a pasta informada. */
export async function consultarPastaSioe(ci: string): Promise<{ pasta: PastaSioe; escritorioSugerido: string | null }> {
  const pasta = await buscarPastaInformada(ci);
  if (pasta.tipoPasta) return { pasta, escritorioSugerido: escritorioDaPastaInformada(pasta) };
  const resultado = triar([pasta], await carregarAreasDasPessoas(), { etiquetasDeRisco: (await lerConfiguracoes()).etiquetasDeRisco });
  return { pasta, escritorioSugerido: resultado.escritorio };
}

/**
 * A controladoria resolve a pendência escolhendo a pasta (CI) e/ou informando
 * escritório, grupo e demanda de risco; a publicação vai para "juridico_vistar".
 */
export async function resolverPendencia(id: string, entrada: ResolucaoPendencia, authUserId: string): Promise<PublicacaoResumo> {
  const db = admin();
  const { data: atual, error } = await db
    .from("vistagem_publicacoes")
    .select("id, status, pasta_ci, pastas_candidatas")
    .eq("id", id)
    .maybeSingle();
  if (error) falhou("carregar a publicação", error);
  if (!atual) throw new VistagemError("Publicação não encontrada.", 404);
  if (atual.status !== "triagem_pendente") throw new VistagemError("Esta publicação não está pendente de triagem.", 409);

  const ci = entrada.ci?.replace(/\D/g, "") || atual.pasta_ci || "";
  const candidatas = (atual.pastas_candidatas ?? []) as PastaSioe[];
  let pasta: PastaSioe | null = null;
  if (ci) pasta = candidatas.find((candidata) => candidata.ci === ci) ?? (await buscarPastaInformada(ci));
  // Pasta informada fora do SIOE (atendimento, ou que nenhuma base conhece): não passa pela triagem automática; o
  // escritório e o grupo vêm da tela (ou do que a SAMA sabe) e a pasta fica entre as candidatas, com o tipo dela.
  const informada = pasta?.tipoPasta ? pasta : null;

  const { etiquetasDeRisco } = await lerConfiguracoes();
  const automatico = pasta && !informada ? triar([pasta], await carregarAreasDasPessoas(), { etiquetasDeRisco }) : null;
  const escritorio = entrada.escritorio?.trim() || automatico?.escritorio || (informada ? escritorioDaPastaInformada(informada) : null) || null;
  // O grupo do atendimento da controladoria (CI 51762) vira "Grupo Ex-Cliente"; sem grupo, a Operações Legais fica com ele.
  const grupo =
    grupoDaPastaNaPublicacao(entrada.grupo) ??
    grupoDaPastaNaPublicacao(pasta?.grupoCliente) ??
    (escritorio === ESCRITORIO_EX_CLIENTE ? GRUPO_EX_CLIENTE : null);
  if (!escritorio) throw new VistagemError("Informe o escritório responsável.");
  if (entrada.escritorio && !(ESCRITORIOS as readonly string[]).includes(escritorio)) {
    throw new VistagemError("Escritório inválido.");
  }
  // A controladoria (Operações Legais) pode ficar com a publicação sem saber o grupo; as outras áreas precisam dele.
  if (!grupo && escritorio !== ESCRITORIO_EX_CLIENTE) throw new VistagemError("Informe o grupo do cliente.");

  const campos = informada ? camposDaPastaInformada(informada) : pasta && automatico ? camposDaTriagem(automatico) : {};
  const { data: final, error: erroUpdate } = await db
    .from("vistagem_publicacoes")
    .update({
      ...campos,
      status: "juridico_vistar",
      motivo_descarte: null,
      escritorio_responsavel: escritorio,
      grupo_cliente: grupo,
      demanda_risco: entrada.demandaRisco ?? (pasta && !informada ? temDemandaDeRisco(pasta, etiquetasDeRisco) : false),
      pastas_candidatas: informada ? [...candidatas.filter((candidata) => candidata.ci !== informada.ci), informada] : candidatas,
      triagem_resolvida_por: authUserId,
      triagem_resolvida_em: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "triagem_pendente")
    .select(COLUNAS_PUBLICACAO)
    .maybeSingle();
  if (erroUpdate) falhou("salvar a resolução da pendência", erroUpdate);
  if (!final) throw new VistagemError("A publicação foi alterada por outra pessoa. Recarregue a página.", 409);
  await preencherSinteseEReclamanteSemFalhar({ ids: [id] });
  return publicacaoResumo(final as PublicacaoRow);
}

/**
 * A controladoria descarta a pendência (ex.: o processo não é do escritório), com o motivo. A publicação sai da
 * fila e não volta na próxima triagem, que só reprocessa as pendentes.
 */
export async function descartarPendencia(id: string, motivo: string, authUserId: string): Promise<PublicacaoResumo> {
  const texto = motivo.trim();
  if (!texto) throw new VistagemError("Informe o motivo do descarte.");
  const { data: final, error } = await admin()
    .from("vistagem_publicacoes")
    .update({
      status: "descartada",
      motivo_descarte: `${PREFIXO_DESCARTE_CONTROLADORIA}${texto}`.slice(0, 2000),
      triagem_resolvida_por: authUserId,
      triagem_resolvida_em: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "triagem_pendente")
    .select(COLUNAS_PUBLICACAO)
    .maybeSingle();
  if (error) falhou("descartar a pendência", error);
  if (!final) throw new VistagemError("Esta publicação não está mais pendente. Recarregue a página.", 409);
  // Descartada pela controladoria fecha a esteira: vai para o BKP do SIOE (desligado até a troca do SharePoint).
  await (await import("./bkp-sioe-server")).registrarNoBkpSemFalhar([id]);
  return publicacaoResumo(final as PublicacaoRow);
}
