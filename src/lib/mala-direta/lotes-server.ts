import "server-only";

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSioeClient } from "@/lib/sioe-sync-server";
import { padraoSemAcento } from "@/lib/vistagem/sioe";
import { chaveDeNome, digitosDoCnj, ehDoResponsavel, juntarPorProcesso, mascaraCnj, modeloExigeAnexo, nomeSeguro, rotaDoSistema, separarNomes } from "./regras";
import { lerReferencia, modeloUsaReferencia } from "./referencia";
import { sondarDeNovo } from "./robo-server";
import { BUCKET, MalaDiretaError, conversorConfigurado, db, exigirQueTrata, falhou, registrar, texto, urlDeEnvio } from "./server";
import {
  LIMITE_ARQUIVO_MB,
  SITUACOES_DO_SIOE,
  protocoloFeito,
  type Anexo,
  type Ator,
  type Contagem,
  type Decisao,
  type Item,
  type Lote,
  type LoteComItens,
  type ModoDoProtocolo,
  type Rota,
  type SharePointDoItem,
  type SharePointDoLote,
  type SituacaoJusbr,
  type SondagemJusbr,
  type StatusLote,
  type StatusProtocolo,
} from "./tipos";

/* ------------------------------------------------------------------ linhas do banco */

export interface LoteRow {
  id: string;
  numero: number;
  modelo_id: string | null;
  modelo_nome: string;
  tipo: string;
  grupo_cliente: string;
  situacoes: string[] | null;
  observacao: string | null;
  anexos: Anexo[] | null;
  status: StatusLote;
  solicitante_id: string | null;
  solicitante_nome: string | null;
  solicitante_email: string | null;
  conferencia_concluida_em: string | null;
  data_peca: string | null;
  validado_por: string | null;
  validado_em: string | null;
  sharepoint: SharePointDoLote | null;
  sharepoint_erro: string | null;
  cancelado_por: string | null;
  cancelado_em: string | null;
  motivo_cancelamento: string | null;
  criado_em: string;
  atualizado_em: string;
  /** Os campos do modelo, de hoje (só em `lerLoteRow`). */
  modelo?: { campos: string[] | null } | null;
}

export interface ItemRow {
  id: string;
  lote_id: string;
  ci: string | null;
  cnj: string | null;
  cliente: string | null;
  cliente_peca: string | null;
  area: string | null;
  advogado_responsavel: string | null;
  situacao: string | null;
  acao: string | null;
  fase_processual: string | null;
  sistema_tribunal: string | null;
  incluido_manual: boolean;
  decisao: Decisao;
  motivo: string | null;
  decidido_por: string | null;
  decidido_em: string | null;
  rota: Rota | null;
  peca_path: string | null;
  peca_gerada_em: string | null;
  peca_erro: string | null;
  sharepoint: SharePointDoItem | null;
  sharepoint_erro: string | null;
  protocolo_status: StatusProtocolo;
  protocolo_numero: string | null;
  protocolo_em: string | null;
  protocolo_por: string | null;
  protocolo_erro: string | null;
  peticao_id_jusbr: string | null;
  recibo_path: string | null;
  tentativas: number;
  protocolo_modo: ModoDoProtocolo | null;
  protocolo_reservado_em: string | null;
  protocolo_robo: string | null;
  protocolo_detalhe: Record<string, unknown> | null;
  jusbr_situacao: SituacaoJusbr | null;
  jusbr_sondagem: Record<string, unknown> | null;
  jusbr_sondado_em: string | null;
  referencia: Record<string, unknown> | null;
  referencia_em: string | null;
}

type ResumoRow = Pick<ItemRow, "lote_id" | "decisao" | "peca_path" | "peca_erro" | "sharepoint" | "protocolo_status">;

const COLUNAS_RESUMO = "lote_id, decisao, peca_path, peca_erro, sharepoint, protocolo_status";

export function contar(itens: ResumoRow[]): Contagem {
  const contagem: Contagem = { total: 0, pendente: 0, recebe: 0, naoRecebe: 0, pecas: 0, pecasComErro: 0, noSharePoint: 0, protocoladas: 0 };
  for (const item of itens) {
    contagem.total++;
    if (item.decisao === "pendente") contagem.pendente++;
    else if (item.decisao === "nao_recebe") contagem.naoRecebe++;
    else {
      contagem.recebe++;
      if (item.peca_erro) contagem.pecasComErro++;
      else if (item.peca_path) contagem.pecas++;
      if (item.sharepoint?.pecaId) contagem.noSharePoint++;
      if (protocoloFeito(item.protocolo_status)) contagem.protocoladas++;
    }
  }
  return contagem;
}

export function paraLote(row: LoteRow, contagem: Contagem): Lote {
  return {
    id: row.id,
    numero: Number(row.numero),
    modeloId: row.modelo_id,
    modeloNome: row.modelo_nome,
    tipo: row.tipo,
    grupoCliente: row.grupo_cliente,
    situacoes: row.situacoes ?? ["Ativo"],
    observacao: row.observacao ?? "",
    anexos: Array.isArray(row.anexos) ? row.anexos : [],
    status: row.status,
    solicitanteId: row.solicitante_id,
    solicitanteNome: row.solicitante_nome,
    criadoEm: row.criado_em,
    atualizadoEm: row.atualizado_em,
    conferenciaConcluidaEm: row.conferencia_concluida_em,
    validadoPor: row.validado_por,
    validadoEm: row.validado_em,
    dataPeca: row.data_peca,
    sharepoint: row.sharepoint,
    sharepointErro: row.sharepoint_erro,
    canceladoPor: row.cancelado_por,
    canceladoEm: row.cancelado_em,
    motivoCancelamento: row.motivo_cancelamento,
    contagem,
  };
}

export function paraItem(row: ItemRow): Item {
  return {
    id: row.id,
    loteId: row.lote_id,
    ci: row.ci,
    cnj: row.cnj,
    cliente: row.cliente,
    clientePeca: row.cliente_peca,
    area: row.area,
    advogadoResponsavel: row.advogado_responsavel,
    situacao: row.situacao,
    acao: row.acao,
    faseProcessual: row.fase_processual,
    sistemaTribunal: row.sistema_tribunal,
    incluidoManual: row.incluido_manual,
    decisao: row.decisao,
    motivo: row.motivo,
    decididoPor: row.decidido_por,
    decididoEm: row.decidido_em,
    rota: row.rota,
    pecaGeradaEm: row.peca_path ? row.peca_gerada_em : null,
    pecaErro: row.peca_erro,
    sharepoint: row.sharepoint,
    sharepointErro: row.sharepoint_erro,
    protocoloStatus: row.protocolo_status,
    protocoloNumero: row.protocolo_numero,
    protocoloEm: row.protocolo_em,
    protocoloPor: row.protocolo_por,
    protocoloErro: row.protocolo_erro,
    protocoloModo: row.protocolo_modo ?? null,
    peticaoIdJusbr: row.peticao_id_jusbr,
    temRecibo: Boolean(row.recibo_path),
    jusbr: sondagemDoItem(row),
    referencia: lerReferencia(row.referencia, row.referencia_em),
  };
}

function textoOuNulo(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

/** O resumo da sondagem para a tela (o JSON inteiro fica no banco, para o mapeamento do protocolo). */
function sondagemDoItem(row: Pick<ItemRow, "jusbr_situacao" | "jusbr_sondagem" | "jusbr_sondado_em">): SondagemJusbr | null {
  if (!row.jusbr_situacao) return null;
  const s = row.jusbr_sondagem ?? {};
  return {
    situacao: row.jusbr_situacao,
    tribunal: textoOuNulo(s.tribunal),
    grau: textoOuNulo(s.grau),
    orgao: textoOuNulo(s.orgao),
    sigilo: typeof s.sigilo === "number" ? s.sigilo : null,
    mensagem: textoOuNulo(s.mensagem),
    sondadoEm: row.jusbr_sondado_em,
  };
}

/* ------------------------------------------------------------------ leitura */

async function lerTudo<T>(consulta: (inicio: number, fim: number) => PromiseLike<{ data: T[] | null; error: { message: string; code?: string } | null }>, contexto: string): Promise<T[]> {
  const linhas: T[] = [];
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await consulta(inicio, inicio + 999);
    if (error) falhou(contexto, error);
    linhas.push(...(data ?? []));
    if (!data || data.length < 1000) return linhas;
  }
}

export async function lerLoteRow(id: string): Promise<LoteRow> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new MalaDiretaError("Mala direta não encontrada.", 404);
  const { data, error } = await db().from("mala_direta_lotes").select("*, modelo:mala_direta_modelos(campos)").eq("id", id).maybeSingle();
  if (error) falhou("ler a mala direta", error);
  if (!data) throw new MalaDiretaError("Mala direta não encontrada.", 404);
  return data as LoteRow;
}

export async function lerItensRow(loteId: string): Promise<ItemRow[]> {
  return lerTudo<ItemRow>(
    (inicio, fim) => db().from("mala_direta_itens").select("*").eq("lote_id", loteId).order("advogado_responsavel").order("cnj").range(inicio, fim),
    "ler os processos da mala direta"
  );
}

/** As grafias do nome do usuário entre os responsáveis do lote (o SIOE escreve o nome do VIOS). */
function meusResponsaveis(itens: Pick<ItemRow, "advogado_responsavel">[], ator: Ator): string[] {
  const minha = chaveDeNome(ator.nome);
  if (!minha) return [];
  return [...new Set(itens.flatMap((i) => separarNomes(i.advogado_responsavel)).filter((nome) => chaveDeNome(nome) === minha))];
}

/** O processo é do usuário: ele é um dos responsáveis (as pastas do mesmo CNJ podem ter mais de um). */
function ehMeuProcesso(advogados: string | null, minha: string): boolean {
  return Boolean(minha) && separarNomes(advogados).some((nome) => chaveDeNome(nome) === minha);
}

function podeVer(lote: LoteRow, ator: Ator, meus: string[]): boolean {
  return ator.trata || lote.solicitante_id === ator.userId || meus.length > 0;
}

/** Pode responder por qualquer processo do lote: a controladoria e quem pediu. */
function respondePorTodos(lote: LoteRow, ator: Ator): boolean {
  return ator.trata || lote.solicitante_id === ator.userId;
}

export async function detalheDoLote(id: string, ator: Ator): Promise<LoteComItens> {
  const row = await lerLoteRow(id);
  const itens = await lerItensRow(id);
  const meus = meusResponsaveis(itens, ator);
  if (!podeVer(row, ator, meus)) throw new MalaDiretaError("Esta mala direta não tem processos seus.", 403);
  return {
    lote: paraLote(row, contar(itens)),
    itens: itens.map(paraItem),
    meusResponsaveis: meus,
    trata: ator.trata,
    souSolicitante: row.solicitante_id === ator.userId,
    conversor: conversorConfigurado(),
    usaReferencia: modeloUsaReferencia(row.modelo),
  };
}

/** Lotes em que o usuário é responsável por algum processo (o nome do SIOE é o do VIOS, igual ao do Orquestra). */
async function lotesComProcessosDe(ator: Ator): Promise<Set<string>> {
  if (!ator.nome.trim()) return new Set();
  const linhas = await lerTudo<{ lote_id: string; advogado_responsavel: string | null }>(
    (inicio, fim) => db().from("mala_direta_itens").select("lote_id, advogado_responsavel").ilike("advogado_responsavel", padraoSemAcento(ator.nome)).range(inicio, fim),
    "procurar os seus processos"
  );
  const minha = chaveDeNome(ator.nome);
  return new Set(linhas.filter((l) => ehMeuProcesso(l.advogado_responsavel, minha)).map((l) => l.lote_id));
}

export interface ResumoDoLote extends Lote {
  /** Processos do usuário da sessão neste lote (a responder / total). */
  meus: { total: number; pendente: number };
}

/**
 * As malas diretas que o usuário vê: a controladoria, todas; o jurídico, as que pediu e as que têm processos seus.
 * Canceladas e concluídas há mais de 90 dias saem da lista.
 */
export async function listarLotes(ator: Ator): Promise<{ lotes: ResumoDoLote[]; trata: boolean; userId: string }> {
  const corte = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const { data, error } = await db()
    .from("mala_direta_lotes")
    .select("*")
    .or(`status.in.(conferencia,validacao,validado),atualizado_em.gte.${corte}`)
    .order("criado_em", { ascending: false })
    .limit(300);
  if (error) falhou("listar as malas diretas", error);
  let rows = (data ?? []) as LoteRow[];
  const comMeus = await lotesComProcessosDe(ator);
  if (!ator.trata) rows = rows.filter((r) => r.solicitante_id === ator.userId || comMeus.has(r.id));
  if (rows.length === 0) return { lotes: [], trata: ator.trata, userId: ator.userId };

  const ids = rows.map((r) => r.id);
  const resumos = await lerTudo<ResumoRow & { advogado_responsavel: string | null }>(
    (inicio, fim) => db().from("mala_direta_itens").select(`${COLUNAS_RESUMO}, advogado_responsavel`).in("lote_id", ids).order("id").range(inicio, fim),
    "contar os processos das malas diretas"
  );
  const porLote = new Map<string, (ResumoRow & { advogado_responsavel: string | null })[]>();
  for (const r of resumos) porLote.set(r.lote_id, [...(porLote.get(r.lote_id) ?? []), r]);
  const minha = chaveDeNome(ator.nome);
  const lotes = rows.map((row) => {
    const itens = porLote.get(row.id) ?? [];
    const meus = itens.filter((i) => ehMeuProcesso(i.advogado_responsavel, minha));
    return { ...paraLote(row, contar(itens)), meus: { total: meus.length, pendente: meus.filter((i) => i.decisao === "pendente").length } };
  });
  return { lotes, trata: ator.trata, userId: ator.userId };
}

/* ------------------------------------------------------------------ grupos e pastas do SIOE */

export interface GrupoDoSioe {
  grupo: string;
  ativo: number;
  suspenso: number;
  arquivadoProvisoriamente: number;
  /** Pastas "Encerrado - Ex-Cliente": as do cliente que saiu (renúncia). */
  exCliente: number;
}

function sioe(): SupabaseClient {
  try {
    return getSioeClient();
  } catch (erro) {
    throw new MalaDiretaError(`SIOE não configurado: ${erro instanceof Error ? erro.message : erro}`, 500);
  }
}

/**
 * Os grupos cliente com pasta ativa, suspensa, arquivada provisoriamente ou de ex-cliente (contagem diária do SIOE).
 * O grupo que saiu inteiro do escritório só tem pastas de ex-cliente e é justamente o da renúncia.
 */
export async function listarGrupos(): Promise<GrupoDoSioe[]> {
  const { data, error } = await sioe()
    .from("contagem_ci_por_grupo")
    .select("grupo_cliente, ativo, suspenso, arquivado_provisoriamente, ex_cliente")
    .order("grupo_cliente")
    .limit(5000);
  if (error) throw new MalaDiretaError(`Não foi possível ler os grupos no SIOE: ${error.message}`, 502);
  type Linha = { grupo_cliente: string | null; ativo: number | null; suspenso: number | null; arquivado_provisoriamente: number | null; ex_cliente: number | null };
  return ((data ?? []) as Linha[])
    .map((r) => ({
      grupo: r.grupo_cliente?.trim() ?? "",
      ativo: r.ativo ?? 0,
      suspenso: r.suspenso ?? 0,
      arquivadoProvisoriamente: r.arquivado_provisoriamente ?? 0,
      exCliente: r.ex_cliente ?? 0,
    }))
    .filter((g) => g.grupo && g.ativo + g.suspenso + g.arquivadoProvisoriamente + g.exCliente > 0);
}

/**
 * Um processo do grupo: as pastas do mesmo CNJ juntas (ci "32667, 32668", clientes e responsáveis de todas). Sem CNJ
 * completo, é uma pasta só.
 */
export interface PastaDoGrupo {
  ci: string;
  cnj: string | null;
  cliente: string | null;
  /** Quem a peça nomeia: os clientes das pastas, "A e B". */
  clientePeca: string | null;
  area: string | null;
  advogadoResponsavel: string | null;
  situacao: string | null;
  acao: string | null;
  faseProcessual: string | null;
  sistemaTribunal: string | null;
  rota: Rota;
  /** Quantas pastas (CIs) do VIOS o processo tem. */
  pastas: number;
}

const COLUNAS_SIOE = "ci, nro_cnj, cliente, grupo_cliente, area, advogado_responsavel, situacao_processo, acao, fase_processual, sistema_tribunal";

type PastaSioeRow = {
  ci: string | number;
  nro_cnj: string | null;
  cliente: string | null;
  grupo_cliente: string | null;
  area: string | null;
  advogado_responsavel: string | null;
  situacao_processo: string | null;
  acao: string | null;
  fase_processual: string | null;
  sistema_tribunal: string | null;
};

function situacoesValidas(valor: unknown): string[] {
  const pedidas = Array.isArray(valor) ? valor.filter((s): s is string => typeof s === "string") : [];
  const validas = SITUACOES_DO_SIOE.filter((s) => s === "Ativo" || pedidas.includes(s));
  return [...validas];
}

function cnjDaPasta(cnj: string | null): string | null {
  const limpo = cnj?.trim() || null;
  const digitos = digitosDoCnj(limpo);
  return digitos ? mascaraCnj(digitos) : limpo;
}

/** Até quantos processos cabem em "Só estes processos". */
const LIMITE_CNJS = 1000;
/** CNJs por consulta ao SIOE (cada um vai com e sem máscara na URL). */
const CNJS_POR_CONSULTA = 100;

/** "Só estes processos": os CNJs válidos, com a máscara e sem repetir. */
function cnjsValidos(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  const cnjs = new Set<string>();
  for (const v of valor) {
    const digitos = typeof v === "string" ? digitosDoCnj(v) : null;
    if (digitos) cnjs.add(mascaraCnj(digitos));
  }
  if (cnjs.size > LIMITE_CNJS) throw new MalaDiretaError(`Até ${LIMITE_CNJS} processos em "Só estes processos".`, 400);
  return [...cnjs];
}

/** O SIOE guarda o CNJ com ou sem a máscara: procura dos dois jeitos. */
function comESemMascara(cnjs: string[]): string[] {
  return cnjs.flatMap((cnj) => [cnj, cnj.replace(/\D/g, "")]);
}

/** Em blocos, para a URL da consulta não passar do limite. */
function emBlocos<T>(lista: T[], tamanho: number): T[][] {
  const blocos: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) blocos.push(lista.slice(i, i + tamanho));
  return blocos;
}

/**
 * As pastas do grupo no SIOE (nome exato do grupo), nas situações escolhidas. Com `cnjs` ("Só estes processos"), só
 * as pastas desses processos.
 */
export async function pastasDoGrupo(grupo: string, situacoes: string[], cnjs: string[] = []): Promise<PastaDoGrupo[]> {
  const nome = grupo.trim();
  if (!nome) throw new MalaDiretaError("Escolha o grupo cliente.", 400);
  const linhas: PastaSioeRow[] = [];
  const consulta = () => sioe().from("processos_completo").select(COLUNAS_SIOE).eq("grupo_cliente", nome).in("situacao_processo", situacoes);
  if (cnjs.length) {
    for (const bloco of emBlocos(cnjs, CNJS_POR_CONSULTA)) {
      const { data, error } = await consulta().in("nro_cnj", comESemMascara(bloco)).order("ci");
      if (error) throw new MalaDiretaError(`Não foi possível ler as pastas do grupo no SIOE: ${error.message}`, 502);
      linhas.push(...((data ?? []) as PastaSioeRow[]));
    }
  } else {
    for (let inicio = 0; ; inicio += 1000) {
      const { data, error } = await consulta().order("ci").range(inicio, inicio + 999);
      if (error) throw new MalaDiretaError(`Não foi possível ler as pastas do grupo no SIOE: ${error.message}`, 502);
      linhas.push(...((data ?? []) as PastaSioeRow[]));
      if (!data || data.length < 1000) break;
    }
  }
  return processosDasPastas(linhas);
}

/** As linhas do SIOE viram processos: uma vez cada CI, e as do mesmo CNJ juntas (juntarPorProcesso). */
function processosDasPastas(linhas: PastaSioeRow[]): PastaDoGrupo[] {
  const vistos = new Set<string>();
  const pastas = [];
  for (const row of linhas) {
    const ci = String(row.ci);
    if (vistos.has(ci)) continue;
    vistos.add(ci);
    pastas.push({
      ci,
      cnj: cnjDaPasta(row.nro_cnj),
      cliente: row.cliente?.trim() || null,
      area: row.area?.trim() || null,
      advogadoResponsavel: row.advogado_responsavel?.trim() || null,
      situacao: row.situacao_processo?.trim() || null,
      acao: row.acao?.trim() || null,
      faseProcessual: row.fase_processual?.trim() || null,
      sistemaTribunal: row.sistema_tribunal?.trim() || null,
    });
  }
  return juntarPorProcesso(pastas)
    .map((p) => ({ ...p, rota: rotaDoSistema(p.sistemaTribunal, p.cnj) }))
    .sort((a, b) => (a.advogadoResponsavel ?? "").localeCompare(b.advogadoResponsavel ?? "", "pt-BR") || (a.cnj ?? "").localeCompare(b.cnj ?? ""));
}

/** Um processo de "Só estes processos" que não entra na mala direta, e por quê. */
export interface ProcessoForaDaMala {
  cnj: string;
  motivo: string;
}

/** A caixa da tela "Nova mala direta" que traz as pastas de cada situação. */
const CAIXA_DA_SITUACAO: Record<string, string> = {
  Suspenso: "Suspensas",
  "Arquivado Provisoriamente": "Arquivadas provisoriamente",
  "Encerrado - Ex-Cliente": "Encerradas (ex-cliente)",
};

/** Por que cada CNJ de "Só estes processos" ficou de fora: a pasta está noutra situação, noutro grupo ou não existe. */
async function processosForaDaMala(grupo: string, cnjs: string[], pastas: PastaDoGrupo[]): Promise<ProcessoForaDaMala[]> {
  const dentro = new Set(pastas.map((p) => digitosDoCnj(p.cnj)).filter(Boolean));
  const faltam = cnjs.filter((cnj) => !dentro.has(cnj.replace(/\D/g, "")));
  if (!faltam.length) return [];
  const achados = new Map<string, { grupo: string | null; situacao: string | null }[]>();
  for (const bloco of emBlocos(faltam, CNJS_POR_CONSULTA)) {
    const { data, error } = await sioe()
      .from("processos_completo")
      .select("nro_cnj, grupo_cliente, situacao_processo")
      .in("nro_cnj", comESemMascara(bloco))
      .limit(1000);
    if (error) throw new MalaDiretaError(`Não foi possível procurar os processos no SIOE: ${error.message}`, 502);
    for (const r of (data ?? []) as { nro_cnj: string | null; grupo_cliente: string | null; situacao_processo: string | null }[]) {
      const digitos = digitosDoCnj(r.nro_cnj);
      if (!digitos) continue;
      achados.set(digitos, [...(achados.get(digitos) ?? []), { grupo: r.grupo_cliente?.trim() || null, situacao: r.situacao_processo?.trim() || null }]);
    }
  }
  const deste = chaveDeNome(grupo);
  return faltam.map((cnj) => {
    const encontradas = achados.get(cnj.replace(/\D/g, "")) ?? [];
    if (!encontradas.length) return { cnj, motivo: "Não está no VIOS (base do SIOE) com este número." };
    const doGrupo = encontradas.filter((p) => chaveDeNome(p.grupo) === deste);
    if (!doGrupo.length) return { cnj, motivo: `Está em outro grupo: ${[...new Set(encontradas.map((p) => p.grupo ?? "sem grupo"))].join(", ")}.` };
    const situacoes = [...new Set(doGrupo.map((p) => p.situacao ?? "sem situação"))];
    const caixas = situacoes.map((s) => CAIXA_DA_SITUACAO[s]).filter(Boolean);
    return { cnj, motivo: `A pasta está como ${situacoes.join(" / ")}${caixas.length ? `: marque ${caixas.join(" ou ")}.` : " e não entra na mala direta."}` };
  });
}

/** Para a tela "Nova mala direta": as pastas que entrariam, sem gravar nada (e, em "Só estes processos", o que fica de fora). */
export async function previaDoGrupo(
  grupo: string,
  situacoesPedidas: unknown,
  cnjsPedidos?: unknown
): Promise<{ pastas: PastaDoGrupo[]; situacoes: string[]; cnjs: string[]; fora: ProcessoForaDaMala[] }> {
  const situacoes = situacoesValidas(situacoesPedidas);
  const cnjs = cnjsValidos(cnjsPedidos);
  const pastas = await pastasDoGrupo(grupo, situacoes, cnjs);
  return { pastas, situacoes, cnjs, fora: cnjs.length ? await processosForaDaMala(grupo, cnjs, pastas) : [] };
}

/* ------------------------------------------------------------------ arquivos enviados pelo navegador */

const LIMITES_MB = { anexo: LIMITE_ARQUIVO_MB, comprovante: LIMITE_ARQUIVO_MB, modelo: 10 } as const;
export type TipoDeArquivo = keyof typeof LIMITES_MB;

/** URL para o navegador subir um arquivo direto ao armazenamento (anexo, comprovante ou modelo). */
export async function prepararEnvio(corpo: Record<string, unknown>, ator: Ator): Promise<{ bucket: string; path: string; token: string }> {
  const tipo = texto(corpo.tipo, 20) as TipoDeArquivo;
  if (!(tipo in LIMITES_MB)) throw new MalaDiretaError("Tipo de arquivo inválido.", 400);
  if (tipo !== "anexo") exigirQueTrata(ator);
  const nome = texto(corpo.nome, 200);
  const tamanho = Number(corpo.tamanho);
  if (!nome) throw new MalaDiretaError("Arquivo sem nome.", 400);
  if (!Number.isFinite(tamanho) || tamanho <= 0) throw new MalaDiretaError("Arquivo vazio.", 400);
  if (tamanho > LIMITES_MB[tipo] * 1024 * 1024) throw new MalaDiretaError(`O arquivo passa de ${LIMITES_MB[tipo]} MB.`, 400);
  if (tipo === "modelo" && !/\.docx$/i.test(nome)) throw new MalaDiretaError("O modelo precisa ser um .docx (Word).", 400);
  if (tipo !== "modelo" && !/\.pdf$/i.test(nome)) throw new MalaDiretaError("Envie o arquivo em PDF (o Jus.br só aceita PDF).", 400);
  const pasta = tipo === "anexo" ? "anexos" : tipo === "comprovante" ? "comprovantes" : "modelos";
  const caminho = `${pasta}/${randomUUID()}/${nomeSeguro(nome)}`;
  const { path, token } = await urlDeEnvio(caminho);
  return { bucket: BUCKET, path, token };
}

function anexosValidos(valor: unknown): Anexo[] {
  if (!Array.isArray(valor)) return [];
  const anexos: Anexo[] = [];
  for (const bruto of valor) {
    if (!bruto || typeof bruto !== "object") continue;
    const a = bruto as Record<string, unknown>;
    const path = texto(a.path, 400);
    const nome = texto(a.nome, 200);
    const tamanho = Number(a.tamanho) || 0;
    if (!/^anexos\/[0-9a-f-]{36}\/[^/]+$/i.test(path) || !nome) throw new MalaDiretaError("Anexo inválido. Envie o arquivo de novo.", 400);
    anexos.push({ path, nome, tamanho });
  }
  return anexos;
}

/* ------------------------------------------------------------------ pedido */

/**
 * Nova mala direta: { modeloId, grupoCliente, situacoes, observacao, anexos }. Tira a foto das pastas do grupo no SIOE
 * e cria um item por processo (as pastas do mesmo CNJ juntas), todos "A responder", com os clientes das pastas como
 * "quem habilitar".
 */
export async function criarLote(corpo: Record<string, unknown>, ator: Ator): Promise<{ id: string; numero: number; total: number }> {
  const modeloId = texto(corpo.modeloId, 40);
  const grupo = texto(corpo.grupoCliente, 200);
  const situacoes = situacoesValidas(corpo.situacoes);
  const observacao = texto(corpo.observacao, 2000);
  const anexos = anexosValidos(corpo.anexos);
  if (!modeloId) throw new MalaDiretaError("Escolha o modelo da petição.", 400);
  if (!grupo) throw new MalaDiretaError("Escolha o grupo cliente.", 400);
  const { data: modelo, error: erroModelo } = await db().from("mala_direta_modelos").select("id, nome, tipo, ativo, anexo_obrigatorio, campos").eq("id", modeloId).maybeSingle();
  if (erroModelo) falhou("ler o modelo", erroModelo);
  if (!modelo || modelo.ativo === false) throw new MalaDiretaError("Modelo não encontrado ou desativado.", 400);
  // O modelo diz se a mala precisa de anexo (a Reiteração de Renúncia vai sem); o texto que cita {{ANEXOS}} sempre precisa.
  if (modeloExigeAnexo({ anexoObrigatorio: modelo.anexo_obrigatorio !== false, campos: (modelo.campos as string[] | null) ?? [] }) && anexos.length === 0) throw new MalaDiretaError("Anexe o documento que acompanha a petição (substabelecimento, notificação…).", 400);

  const grupos = await listarGrupos();
  const doSioe = grupos.find((g) => g.grupo === grupo) ?? grupos.find((g) => chaveDeNome(g.grupo) === chaveDeNome(grupo));
  if (!doSioe) throw new MalaDiretaError("Grupo cliente não encontrado no SIOE.", 400);

  const cnjs = cnjsValidos(corpo.cnjs);
  const pastas = await pastasDoGrupo(doSioe.grupo, situacoes, cnjs);
  if (pastas.length === 0) {
    throw new MalaDiretaError(cnjs.length ? "Nenhum dos processos informados está no grupo nas situações escolhidas." : "O grupo não tem pastas nas situações escolhidas.", 400);
  }

  const { data: criado, error } = await db()
    .from("mala_direta_lotes")
    .insert({
      modelo_id: modelo.id,
      modelo_nome: modelo.nome,
      tipo: modelo.tipo,
      grupo_cliente: doSioe.grupo,
      situacoes,
      observacao,
      anexos,
      solicitante_id: ator.userId,
      solicitante_nome: ator.nome,
      solicitante_email: ator.email,
    })
    .select("id, numero")
    .single();
  if (error || !criado) falhou("criar a mala direta", error);

  const linhas = pastas.map((p) => ({
    lote_id: criado.id,
    ci: p.ci,
    cnj: p.cnj,
    cliente: p.cliente,
    cliente_peca: p.clientePeca ?? p.cliente,
    area: p.area,
    advogado_responsavel: p.advogadoResponsavel,
    situacao: p.situacao,
    acao: p.acao,
    fase_processual: p.faseProcessual,
    sistema_tribunal: p.sistemaTribunal,
    rota: p.rota,
  }));
  for (let i = 0; i < linhas.length; i += 500) {
    const { error: erroItens } = await db().from("mala_direta_itens").insert(linhas.slice(i, i + 500));
    if (erroItens) {
      await db().from("mala_direta_lotes").delete().eq("id", criado.id);
      falhou("gravar os processos da mala direta", erroItens);
    }
  }
  const soEstes = cnjs.length ? ` · só os ${cnjs.length} processo(s) informado(s)` : "";
  const totalDePastas = pastas.reduce((soma, p) => soma + p.pastas, 0);
  const contagem = totalDePastas > pastas.length ? `${pastas.length} processos (${totalDePastas} pastas)` : `${pastas.length} processos`;
  await registrar(criado.id, ator.nome, "Pedido", `${modelo.nome} · ${doSioe.grupo} · ${contagem} (${situacoes.join(", ")})${soEstes}`);
  return { id: criado.id as string, numero: Number(criado.numero), total: pastas.length };
}

/* ------------------------------------------------------------------ conferência */

interface Decisao1 {
  id: string;
  decisao?: Decisao;
  motivo?: string;
  clientePeca?: string;
}

function decisoesValidas(valor: unknown): Decisao1[] {
  if (!Array.isArray(valor) || valor.length === 0) throw new MalaDiretaError("Nenhum processo informado.", 400);
  if (valor.length > 2000) throw new MalaDiretaError("Processos demais de uma vez.", 400);
  return valor.map((bruto) => {
    const d = (bruto ?? {}) as Record<string, unknown>;
    const id = texto(d.id, 40);
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new MalaDiretaError("Processo inválido.", 400);
    const decisao = d.decisao === undefined ? undefined : (texto(d.decisao, 20) as Decisao);
    if (decisao !== undefined && !["pendente", "recebe", "nao_recebe"].includes(decisao)) throw new MalaDiretaError("Resposta inválida.", 400);
    const motivo = d.motivo === undefined ? undefined : texto(d.motivo, 300);
    const clientePeca = d.clientePeca === undefined ? undefined : texto(d.clientePeca, 400);
    return { id, decisao, motivo, clientePeca };
  });
}

/**
 * Respostas da conferência: { itens: [{ id, decisao?, motivo?, clientePeca? }] }. O advogado responde pelos seus
 * processos; quem pediu e a controladoria, por qualquer um. "Não recebe" pede o motivo. Com tudo respondido, o lote vai
 * sozinho para a validação da controladoria.
 */
export async function responder(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<LoteComItens> {
  const row = await lerLoteRow(loteId);
  const decisoes = decisoesValidas(corpo.itens);
  const podeTodos = respondePorTodos(row, ator);
  if (row.status === "validacao" && !ator.trata) throw new MalaDiretaError("A conferência já terminou: a mala direta está com a controladoria.", 409);
  if (row.status !== "conferencia" && row.status !== "validacao") throw new MalaDiretaError("Esta mala direta não está mais em conferência.", 409);

  const itens = await lerItensRow(loteId);
  const porId = new Map(itens.map((i) => [i.id, i]));
  const minha = new Set([chaveDeNome(ator.nome)]);
  const agora = new Date().toISOString();
  const grupos = new Map<string, { campos: Record<string, unknown>; ids: string[] }>();
  let mudou = 0;

  for (const d of decisoes) {
    const item = porId.get(d.id);
    if (!item) throw new MalaDiretaError("Processo não pertence a esta mala direta.", 400);
    if (!podeTodos && !ehDoResponsavel({ advogadoResponsavel: item.advogado_responsavel }, minha)) {
      throw new MalaDiretaError(`O processo ${item.cnj ?? item.ci} é de ${item.advogado_responsavel ?? "outro responsável"}.`, 403);
    }
    // Na validação não há "a responder": para o advogado rever, a controladoria devolve (reabre a conferência).
    if (row.status === "validacao" && d.decisao === "pendente") throw new MalaDiretaError("Na validação, o processo recebe ou não recebe. Para o responsável rever, use Devolver.", 400);
    const campos: Record<string, unknown> = {};
    if (d.decisao !== undefined && d.decisao !== item.decisao) {
      if (d.decisao === "nao_recebe" && !d.motivo) throw new MalaDiretaError("Diga o motivo de o processo não receber.", 400);
      campos.decisao = d.decisao;
      campos.decidido_por = d.decisao === "pendente" ? null : ator.nome;
      campos.decidido_em = d.decisao === "pendente" ? null : agora;
    }
    const decisaoFinal = (campos.decisao as Decisao | undefined) ?? item.decisao;
    if (decisaoFinal === "nao_recebe") {
      // Um dos MOTIVOS_NAO_RECEBE ou "Outro: …" (texto livre do jurídico).
      const motivo = d.motivo || item.motivo;
      if (!motivo) throw new MalaDiretaError("Diga o motivo de o processo não receber.", 400);
      if (motivo !== item.motivo) campos.motivo = motivo;
    } else if (item.motivo && (decisaoFinal === "recebe" || campos.decisao !== undefined)) {
      // Com "a responder" sem troca de resposta, o motivo é a nota da devolução da controladoria: fica até a resposta.
      campos.motivo = null;
    }
    if (d.clientePeca !== undefined && d.clientePeca !== (item.cliente_peca ?? "")) {
      if (!d.clientePeca) throw new MalaDiretaError("O nome de quem habilitar não pode ficar vazio.", 400);
      campos.cliente_peca = d.clientePeca;
      // A peça gerada antes da troca do nome sai de novo.
      if (item.peca_path) Object.assign(campos, { peca_path: null, peca_gerada_em: null, peca_erro: null });
    }
    if (Object.keys(campos).length === 0) continue;
    mudou++;
    const chave = JSON.stringify(campos);
    const grupo = grupos.get(chave) ?? { campos, ids: [] };
    grupo.ids.push(item.id);
    grupos.set(chave, grupo);
  }

  for (const { campos, ids } of grupos.values()) {
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await db()
        .from("mala_direta_itens")
        .update({ ...campos, atualizado_em: agora })
        .in("id", ids.slice(i, i + 200));
      if (error) falhou("gravar a resposta", error);
    }
  }
  if (mudou > 0) {
    const recebe = decisoes.filter((d) => d.decisao === "recebe").length;
    const nao = decisoes.filter((d) => d.decisao === "nao_recebe").length;
    const partes = [recebe && `${recebe} recebe${recebe > 1 ? "m" : ""}`, nao && `${nao} não recebe${nao > 1 ? "m" : ""}`].filter(Boolean).join(", ");
    await registrar(loteId, ator.nome, "Conferência", partes || `${mudou} processo(s) alterado(s)`);
    await db().from("mala_direta_lotes").update({ atualizado_em: agora }).eq("id", loteId);
    await fecharConferenciaSePronta(loteId);
  }
  return detalheDoLote(loteId, ator);
}

/** Tudo respondido: a mala direta vai para a validação da controladoria. */
async function fecharConferenciaSePronta(loteId: string): Promise<void> {
  const { count, error } = await db().from("mala_direta_itens").select("id", { count: "exact", head: true }).eq("lote_id", loteId).eq("decisao", "pendente");
  if (error) falhou("contar o que falta responder", error);
  if ((count ?? 0) > 0) return;
  const { data } = await db()
    .from("mala_direta_lotes")
    .update({ status: "validacao", conferencia_concluida_em: new Date().toISOString(), atualizado_em: new Date().toISOString() })
    .eq("id", loteId)
    .eq("status", "conferencia")
    .select("id");
  if (data?.length) await registrar(loteId, "Orquestra", "Conferência concluída", "Todos os processos responderam: vai para a validação da controladoria.");
}

/**
 * Inclui um processo que não veio na foto do grupo (pela CI ou pelo CNJ no SIOE). Entra o processo inteiro: as pastas
 * do mesmo CNJ juntas, as do grupo da mala primeiro (sem nenhuma do grupo, as que houver).
 */
export async function incluirProcesso(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<LoteComItens> {
  const row = await lerLoteRow(loteId);
  if (!respondePorTodos(row, ator)) throw new MalaDiretaError("Só quem pediu e a controladoria incluem processos.", 403);
  if (row.status !== "conferencia" && row.status !== "validacao") throw new MalaDiretaError("Esta mala direta não aceita mais processos.", 409);
  const busca = texto(corpo.busca, 40);
  const ehCi = /^\d{1,9}$/.test(busca);
  let digitos = digitosDoCnj(busca);
  if (!digitos && !ehCi) throw new MalaDiretaError("Informe a CI ou o CNJ (20 dígitos).", 400);
  const consulta = () => sioe().from("processos_completo").select(COLUNAS_SIOE).limit(50);
  let achados: PastaSioeRow[] = [];
  if (!digitos) {
    // Pela CI: a pasta diz o CNJ, e o processo entra com as outras pastas dele.
    const { data, error } = await consulta().eq("ci", busca);
    if (error) throw new MalaDiretaError(`Não foi possível procurar no SIOE: ${error.message}`, 502);
    achados = (data ?? []) as PastaSioeRow[];
    digitos = digitosDoCnj(achados[0]?.nro_cnj);
  }
  if (digitos) {
    const { data, error } = await consulta().in("nro_cnj", comESemMascara([mascaraCnj(digitos)])).order("ci");
    if (error) throw new MalaDiretaError(`Não foi possível procurar no SIOE: ${error.message}`, 502);
    if (data?.length) achados = data as PastaSioeRow[];
  }
  if (achados.length === 0) throw new MalaDiretaError("Nenhuma pasta com esse CNJ ou CI no SIOE.", 400);
  const doGrupo = achados.filter((p) => chaveDeNome(p.grupo_cliente) === chaveDeNome(row.grupo_cliente));
  const usadas = doGrupo.length ? doGrupo : achados;
  const p = processosDasPastas(usadas)[0];

  const jaTem = await db()
    .from("mala_direta_itens")
    .select("id")
    .eq("lote_id", loteId)
    .in(digitosDoCnj(p.cnj) ? "cnj" : "ci", digitosDoCnj(p.cnj) ? comESemMascara([p.cnj!]) : [p.ci])
    .limit(1);
  if (jaTem.error) falhou("procurar o processo na mala direta", jaTem.error);
  if (jaTem.data?.length) throw new MalaDiretaError("Este processo já está na mala direta.", 409);
  const { data: novo, error: erroInsert } = await db()
    .from("mala_direta_itens")
    .insert({
      lote_id: loteId,
      ci: p.ci,
      cnj: p.cnj,
      cliente: p.cliente,
      cliente_peca: p.clientePeca ?? p.cliente,
      area: p.area,
      advogado_responsavel: p.advogadoResponsavel,
      situacao: p.situacao,
      acao: p.acao,
      fase_processual: p.faseProcessual,
      sistema_tribunal: p.sistemaTribunal,
      rota: p.rota,
      incluido_manual: true,
      decisao: "recebe",
      decidido_por: ator.nome,
      decidido_em: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (erroInsert) falhou("incluir o processo", erroInsert);
  const outrosGrupos = [...new Set(usadas.map((u) => u.grupo_cliente?.trim()).filter((g): g is string => Boolean(g) && g !== row.grupo_cliente))];
  await registrar(
    loteId,
    ator.nome,
    "Processo incluído",
    `${p.cnj ?? ""} (CI ${p.ci}${outrosGrupos.length ? `, grupo ${outrosGrupos.join(", ")}` : ""})`,
    novo?.id
  );
  return detalheDoLote(loteId, ator);
}

/* ------------------------------------------------------------------ controladoria */

/** A controladoria devolve para a conferência (reabre o que estava pronto). A nota fica no processo (motivo) até o responsável responder. */
export async function reabrirConferencia(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<LoteComItens> {
  exigirQueTrata(ator);
  const row = await lerLoteRow(loteId);
  if (row.status !== "validacao") throw new MalaDiretaError("Só uma mala direta em validação volta para a conferência.", 409);
  const motivo = texto(corpo.motivo, 500);
  if (!motivo) throw new MalaDiretaError("Diga o que o jurídico precisa rever.", 400);
  const ids = Array.isArray(corpo.itemIds) ? corpo.itemIds.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)) : [];
  if (ids.length) {
    const { error } = await db().from("mala_direta_itens").update({ decisao: "pendente", decidido_por: null, decidido_em: null, motivo }).eq("lote_id", loteId).in("id", ids);
    if (error) falhou("reabrir os processos", error);
  }
  const { count } = await db().from("mala_direta_itens").select("id", { count: "exact", head: true }).eq("lote_id", loteId).eq("decisao", "pendente");
  if (!count) throw new MalaDiretaError("Escolha os processos que o jurídico precisa responder de novo.", 400);
  const { error } = await db().from("mala_direta_lotes").update({ status: "conferencia", conferencia_concluida_em: null, atualizado_em: new Date().toISOString() }).eq("id", loteId);
  if (error) falhou("reabrir a conferência", error);
  await registrar(loteId, ator.nome, "Voltou para a conferência", `${count} processo(s): ${motivo}`);
  return detalheDoLote(loteId, ator);
}

/** Validação da controladoria: com todas as peças dos que recebem geradas, sem erro. Depois vem o SharePoint. */
export async function validar(loteId: string, ator: Ator): Promise<LoteComItens> {
  exigirQueTrata(ator);
  const row = await lerLoteRow(loteId);
  if (row.status === "validado") return detalheDoLote(loteId, ator);
  if (row.status !== "validacao") throw new MalaDiretaError("A mala direta ainda está na conferência do jurídico.", 409);
  const itens = await lerItensRow(loteId);
  const contagem = contar(itens);
  if (contagem.pendente > 0) throw new MalaDiretaError(`Ainda há ${contagem.pendente} processo(s) a responder.`, 409);
  if (contagem.recebe === 0) throw new MalaDiretaError("Nenhum processo recebe a mala direta: cancele em vez de validar.", 409);
  if (modeloUsaReferencia(row.modelo)) {
    const sem = itens.filter((i) => i.decisao === "recebe" && !lerReferencia(i.referencia, i.referencia_em)?.escolhida).length;
    if (sem > 0) throw new MalaDiretaError(`${sem} processo(s) sem a última renúncia: escolha ou busque de novo, ou marque "Não recebe".`, 409);
  }
  if (contagem.pecasComErro > 0) throw new MalaDiretaError(`${contagem.pecasComErro} peça(s) com erro: gere de novo antes de validar.`, 409);
  if (contagem.pecas < contagem.recebe) throw new MalaDiretaError(`Faltam ${contagem.recebe - contagem.pecas} peça(s): gere as peças antes de validar.`, 409);
  const agora = new Date().toISOString();
  const { error } = await db().from("mala_direta_lotes").update({ status: "validado", validado_por: ator.nome, validado_em: agora, atualizado_em: agora }).eq("id", loteId).eq("status", "validacao");
  if (error) falhou("validar a mala direta", error);
  await registrar(loteId, ator.nome, "Validada", `${contagem.recebe} processo(s) recebem; ${contagem.naoRecebe} não recebem.`);
  return detalheDoLote(loteId, ator);
}

export async function cancelar(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<LoteComItens> {
  const row = await lerLoteRow(loteId);
  const motivo = texto(corpo.motivo, 500);
  if (!motivo) throw new MalaDiretaError("Diga o motivo do cancelamento.", 400);
  const podeCancelar = ator.trata || (row.solicitante_id === ator.userId && row.status === "conferencia");
  if (!podeCancelar) throw new MalaDiretaError("Só a controladoria cancela depois da conferência.", 403);
  if (row.status === "concluido" || row.status === "cancelado") throw new MalaDiretaError("Esta mala direta já terminou.", 409);
  const agora = new Date().toISOString();
  const { error } = await db().from("mala_direta_lotes").update({ status: "cancelado", cancelado_por: ator.nome, cancelado_em: agora, motivo_cancelamento: motivo, atualizado_em: agora }).eq("id", loteId);
  if (error) falhou("cancelar a mala direta", error);
  await registrar(loteId, ator.nome, "Cancelada", motivo);
  return detalheDoLote(loteId, ator);
}

/** Troca a rota de protocolo de um processo (o SIOE às vezes não sabe o sistema do tribunal). */
export async function mudarRota(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<LoteComItens> {
  exigirQueTrata(ator);
  const itemId = texto(corpo.itemId, 40);
  const rota = texto(corpo.rota, 10) as Rota;
  if (!["jusbr", "eproc", "manual"].includes(rota)) throw new MalaDiretaError("Rota inválida.", 400);
  const { data, error } = await db().from("mala_direta_itens").update({ rota, atualizado_em: new Date().toISOString() }).eq("lote_id", loteId).eq("id", itemId).select("cnj");
  if (error) falhou("mudar a rota do protocolo", error);
  if (!data?.length) throw new MalaDiretaError("Processo não encontrado.", 404);
  await registrar(loteId, ator.nome, "Rota do protocolo", `${data[0].cnj ?? ""}: ${rota}`, itemId);
  return detalheDoLote(loteId, ator);
}

/** A controladoria pede para o robô consultar o Jus.br de novo (todos os processos ou só os escolhidos). */
export async function consultarJusbrDeNovo(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<LoteComItens> {
  exigirQueTrata(ator);
  const row = await lerLoteRow(loteId);
  if (!["conferencia", "validacao", "validado"].includes(row.status)) throw new MalaDiretaError("Esta mala direta não consulta mais o Jus.br.", 409);
  const ids = Array.isArray(corpo.itemIds) ? corpo.itemIds.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)) : [];
  const quantos = await sondarDeNovo(loteId, ids.length ? ids : null);
  await registrar(loteId, ator.nome, "Consultar o Jus.br de novo", `${quantos} processo(s)`);
  return detalheDoLote(loteId, ator);
}

export interface EventoDoHistorico {
  em: string;
  por: string | null;
  acao: string;
  detalhe: string | null;
}

export async function historico(loteId: string, ator: Ator): Promise<EventoDoHistorico[]> {
  await detalheDoLote(loteId, ator);
  const { data, error } = await db().from("mala_direta_historico").select("em, por, acao, detalhe").eq("lote_id", loteId).order("em", { ascending: false }).limit(500);
  if (error) falhou("ler o histórico", error);
  return (data ?? []) as EventoDoHistorico[];
}
