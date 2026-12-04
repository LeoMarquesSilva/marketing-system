import "server-only";

import { ProcessosError } from "./errors";
import { faltaMigration } from "./negociacao-server";
import {
  ALEGACOES_SAUDE,
  ALINEAS,
  CAMPOS_RESCISAO,
  DECISOES_TUTELA,
  FASES_RESCISAO,
  REGRAS_PADRAO,
  RESULTADOS_RESCISAO,
  SITUACOES_DECLARADAS,
  TIPOS_ESTABILIDADE,
  alertasDaRescisao,
  combinarRescisao,
  ehCampoRescisao,
  lerRegrasTriagem,
  proximoAtoDoProcesso,
  rescisaoVazia,
  resultadoRiDoPedido,
  triarRescisao,
  type AlertaRescisao,
  type CampoRescisao,
  type DadosRescisao,
  type EventoRescisao,
  type OrigensRescisao,
  type ProximoAto,
  type RegrasTriagem,
  type Triagem,
} from "./rescisao-indireta";
import { db, emLotes, falhou, type Ator } from "./server";
import { resultadoFinal, type ItensTrabalhistas } from "./trabalhista";
import { chaveDoPedidoDaLista } from "./trabalhista-opcoes";
import { itensTrabalhistasDoProcesso } from "./trabalhista-server";

export const CHAVE_REGRAS_TRIAGEM = "triagem_rescisao_indireta";

type Linha = Record<string, unknown>;

/** pedidoRi → pedido_ri, afastamentoInssEmCurso → afastamento_inss_em_curso. */
const coluna = (campo: string) => campo.replace(/[A-Z]/g, (letra) => `_${letra.toLowerCase()}`);
const SELECAO = ["processo_id", ...CAMPOS_RESCISAO.map(coluna), "origens", "editados", "lido_em"].join(", ");
const LISTAS = new Set<CampoRescisao>(["alineas", "estabilidadeTipos", "alegacoesSaude", "pedidosLidos"]);

export interface RescisaoGravada {
  dados: DadosRescisao;
  origens: OrigensRescisao;
  editados: string[];
  lidoEm: string | null;
}

function paraDados(linha: Linha): DadosRescisao {
  const dados = rescisaoVazia() as unknown as Record<string, unknown>;
  for (const campo of CAMPOS_RESCISAO) {
    const valor = linha[coluna(campo)];
    if (LISTAS.has(campo)) dados[campo] = Array.isArray(valor) ? valor : [];
    else if (campo === "alineasInferidas") dados[campo] = valor === true;
    else if (campo === "propostaAcordoValor") dados[campo] = valor === null || valor === undefined ? null : Number(valor);
    else dados[campo] = valor ?? null;
  }
  return dados as unknown as DadosRescisao;
}

function paraLinha(dados: DadosRescisao): Linha {
  const linha: Linha = {};
  for (const campo of CAMPOS_RESCISAO) linha[coluna(campo)] = dados[campo];
  return linha;
}

/* ---------------------------------------------------------------- regras */

/** As regras da triagem (proc_configuracoes), completadas pelas padrão. Sem a tabela ou a chave, as padrão. */
export async function regrasDaTriagem(): Promise<RegrasTriagem> {
  const { data, error } = await db().from("proc_configuracoes").select("valor").eq("chave", CHAVE_REGRAS_TRIAGEM).maybeSingle();
  if (error) {
    if (!faltaMigration(error)) console.error("[processos] carregar as regras da triagem:", error.message);
    return REGRAS_PADRAO;
  }
  return lerRegrasTriagem(data?.valor);
}

export async function salvarRegrasDaTriagem(entrada: unknown, ator: Ator): Promise<RegrasTriagem> {
  const regras = lerRegrasTriagem(entrada);
  const { error } = await db()
    .from("proc_configuracoes")
    .upsert({ chave: CHAVE_REGRAS_TRIAGEM, valor: regras, atualizado_por_nome: ator.nome, updated_at: new Date().toISOString() }, { onConflict: "chave" });
  if (error) falhou("salvar as regras da triagem", error);
  return regras;
}

/* ----------------------------------------------------------- leitura/BD */

/** A triagem gravada de vários processos. `disponivel` falso: a migration ainda não foi aplicada. */
export async function rescisoesPorProcesso(processos: string[]): Promise<{ disponivel: boolean; mapa: Map<string, RescisaoGravada> }> {
  const mapa = new Map<string, RescisaoGravada>();
  for (const lote of emLotes(processos, 200)) {
    const { data, error } = await db().from("proc_trab_rescisao").select(SELECAO).in("processo_id", lote);
    if (error) {
      if (faltaMigration(error)) return { disponivel: false, mapa };
      falhou("carregar a triagem de rescisão indireta", error);
    }
    for (const linha of (data ?? []) as unknown as Linha[]) {
      mapa.set(linha.processo_id as string, {
        dados: paraDados(linha),
        origens: (linha.origens ?? {}) as OrigensRescisao,
        editados: Array.isArray(linha.editados) ? (linha.editados as string[]) : [],
        lidoEm: (linha.lido_em as string | null) ?? null,
      });
    }
  }
  return { disponivel: true, mapa };
}

async function eventosPorProcesso(processos: string[], desde: string): Promise<Map<string, EventoRescisao[]>> {
  const mapa = new Map<string, EventoRescisao[]>();
  for (const lote of emLotes(processos, 200)) {
    const { data, error } = await db()
      .from("proc_trab_rescisao_eventos")
      .select("processo_id, campo, de, para, created_at")
      .in("processo_id", lote)
      .gte("created_at", desde)
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) {
      if (faltaMigration(error)) return mapa;
      falhou("carregar as mudanças da triagem", error);
    }
    for (const linha of data ?? []) {
      const lista = mapa.get(linha.processo_id as string) ?? [];
      lista.push({ campo: linha.campo as string, de: (linha.de as string | null) ?? null, para: linha.para as string, em: linha.created_at as string });
      mapa.set(linha.processo_id as string, lista);
    }
  }
  return mapa;
}

const digitos = (cnj: string) => cnj.replace(/\D/g, "");
function formatarCnj(numero: string): string | null {
  const d = digitos(numero);
  return d.length === 20 ? `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16)}` : null;
}

/** A próxima audiência designada na Pauta, por CNJ (só dígitos). Sem a Pauta, mapa vazio. */
async function pautaPorCnj(cnjs: string[], agora: Date): Promise<Map<string, { data: string; descricao: string | null }>> {
  const mapa = new Map<string, { data: string; descricao: string | null }>();
  const variantes = [...new Set(cnjs.flatMap((cnj) => [cnj, digitos(cnj), formatarCnj(cnj)].filter((item): item is string => Boolean(item))))];
  for (const lote of emLotes(variantes, 200)) {
    const { data, error } = await db()
      .from("aud_audiencias")
      .select("cnj, inicio, tipo, tipo_descricao")
      .in("cnj", lote)
      .eq("situacao", "designada")
      .gte("inicio", agora.toISOString())
      .order("inicio")
      .limit(5000);
    if (error) {
      console.error("[processos] carregar a Pauta para a triagem:", error.message);
      return mapa;
    }
    for (const linha of data ?? []) {
      const chave = digitos(linha.cnj as string);
      if (mapa.has(chave)) continue;
      const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(linha.inicio as string));
      mapa.set(chave, { data: dia, descricao: ((linha.tipo_descricao as string | null) || (linha.tipo as string | null)) ?? null });
    }
  }
  return mapa;
}

/* -------------------------------------------------------------- triagem */

export interface TriagemDoProcesso {
  /** A migration da triagem foi aplicada. */
  disponivel: boolean;
  triagem: Triagem;
  alertas: AlertaRescisao[];
  proximoAto: ProximoAto | null;
  dados: DadosRescisao | null;
  origens: OrigensRescisao;
  editados: string[];
  lidoEm: string | null;
}

/** Entrada mínima de cada processo para a triagem: o CNJ (Pauta) e os itens trabalhistas da ficha. */
export interface ProcessoParaTriagem {
  id: string;
  cnj: string | null;
  itens: ItensTrabalhistas;
}

/** A triagem de vários processos: a leitura gravada + a ficha (pedidos, afastamentos) + a Pauta, pelas regras. */
export async function triagensDosProcessos(processos: ProcessoParaTriagem[], agora: Date = new Date()): Promise<{ regras: RegrasTriagem; mapa: Map<string, TriagemDoProcesso> }> {
  const mapa = new Map<string, TriagemDoProcesso>();
  const regras = await regrasDaTriagem();
  if (!processos.length) return { regras, mapa };
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
  const desde = new Date(agora.getTime() - (regras.janelaMudancaDias + 1) * 86_400_000).toISOString();
  const ids = processos.map((item) => item.id);
  const [gravadas, eventos, pauta] = await Promise.all([
    rescisoesPorProcesso(ids),
    eventosPorProcesso(ids, desde),
    pautaPorCnj(processos.map((item) => item.cnj).filter((cnj): cnj is string => Boolean(cnj)), agora),
  ]);
  for (const processo of processos) {
    const gravada = gravadas.mapa.get(processo.id) ?? null;
    const ri = processo.itens.pedidos.find((pedido) => chaveDoPedidoDaLista(pedido.pedido) === chaveDoPedidoDaLista("Rescisão indireta"));
    const triagem = triarRescisao(
      {
        dados: gravada?.dados ?? null,
        origens: gravada?.origens ?? {},
        pedidosDaFicha: processo.itens.pedidos.map((pedido) => pedido.pedido),
        resultadoRiDaFicha: ri ? resultadoRiDoPedido(resultadoFinal(ri)) : null,
        afastamentoEmCursoNaFicha: processo.itens.afastamentos.some((item) => !item.fim),
      },
      regras
    );
    const proximoAto = proximoAtoDoProcesso(processo.cnj ? (pauta.get(digitos(processo.cnj)) ?? null) : null, gravada?.dados ?? null, hoje);
    mapa.set(processo.id, {
      disponivel: gravadas.disponivel,
      triagem,
      alertas: alertasDaRescisao(eventos.get(processo.id) ?? [], proximoAto, hoje, regras),
      proximoAto,
      dados: gravada?.dados ?? null,
      origens: gravada?.origens ?? {},
      editados: gravada?.editados ?? [],
      lidoEm: gravada?.lidoEm ?? null,
    });
  }
  return { regras, mapa };
}

/* ------------------------------------------------------------- gravação */

async function registrarEventos(processoId: string, mudancas: { campo: string; de: string | null; para: string }[], documentoId: string | null, autor: string | null): Promise<void> {
  if (!mudancas.length) return;
  const { error } = await db()
    .from("proc_trab_rescisao_eventos")
    .insert(mudancas.map((item) => ({ processo_id: processoId, campo: item.campo, de: item.de, para: item.para, documento_id: documentoId, autor_nome: autor })));
  if (error) console.error("[processos] registrar a mudança da triagem:", error.message);
}

/**
 * Grava o que a leitura de um documento achou para a triagem, somado ao que já estava gravado (sem sobrescrever o
 * que alguém corrigiu à mão). RI julgada e tutela decidida viram evento (alerta na Carteira). Sem a migration, não
 * grava e avisa: a leitura do resto dos autos segue normal.
 */
export async function gravarRescisaoDaLeitura(processoId: string, documentoId: string, nova: { dados: DadosRescisao; origens: OrigensRescisao }): Promise<string | null> {
  const { disponivel, mapa } = await rescisoesPorProcesso([processoId]);
  if (!disponivel) return "A triagem de rescisão indireta não foi gravada: falta aplicar a migration 20261201160000.";
  const atual = mapa.get(processoId) ?? null;
  const { dados, origens, mudancas } = combinarRescisao(atual, nova, atual?.editados ?? []);
  const { error } = await db()
    .from("proc_trab_rescisao")
    .upsert({ processo_id: processoId, ...paraLinha(dados), origens, documento_id: documentoId, lido_em: new Date().toISOString() }, { onConflict: "processo_id" });
  if (error) falhou("gravar a triagem de rescisão indireta", error);
  await registrarEventos(processoId, mudancas, documentoId, "Leitura dos autos");
  return null;
}

/* ----------------------------------------------------- correção à mão */

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const valoresDe = (lista: readonly { valor: string }[]) => lista.map((item) => item.valor);
const ENUMS: Partial<Record<CampoRescisao, string[]>> = {
  situacaoDeclarada: valoresDe(SITUACOES_DECLARADAS),
  tutelaDecisao: valoresDe(DECISOES_TUTELA),
  fase: valoresDe(FASES_RESCISAO),
  resultadoRi: valoresDe(RESULTADOS_RESCISAO),
  resultadoRiDecisao: ["sentenca", "acordao", "rr"],
};
const LISTAS_VALIDAS: Partial<Record<CampoRescisao, string[]>> = {
  alineas: valoresDe(ALINEAS),
  estabilidadeTipos: valoresDe(TIPOS_ESTABILIDADE),
  alegacoesSaude: valoresDe(ALEGACOES_SAUDE),
};
const BOOLEANOS = new Set<CampoRescisao>(["pedidoRi", "alineasInferidas", "tutelaPedida", "estabilidadeAlegada", "assedio", "danoMoral", "discriminacao", "propostaAcordoAta", "afastamentoInssEmCurso"]);
const DATAS = new Set<CampoRescisao>(["dataAfastamento", "proximoAtoData", "dataAjuizamento", "afastamentoInssDesde"]);

function valorCorrigido(campo: CampoRescisao, valor: unknown): unknown {
  const invalido = () => new ProcessosError("Valor inválido para o campo da triagem.", 400);
  if (valor === null || valor === "") return LISTAS.has(campo) ? [] : campo === "alineasInferidas" ? false : null;
  if (BOOLEANOS.has(campo)) {
    if (typeof valor !== "boolean") throw invalido();
    return valor;
  }
  if (DATAS.has(campo)) {
    if (typeof valor !== "string" || !DATA.test(valor)) throw invalido();
    return valor;
  }
  if (ENUMS[campo]) {
    if (typeof valor !== "string" || !ENUMS[campo]?.includes(valor)) throw invalido();
    return valor;
  }
  if (LISTAS.has(campo)) {
    if (!Array.isArray(valor) || valor.some((item) => typeof item !== "string")) throw invalido();
    const validos = LISTAS_VALIDAS[campo];
    if (validos && valor.some((item) => !validos.includes(item as string))) throw invalido();
    return [...new Set(valor as string[])].map((item) => item.trim()).filter(Boolean);
  }
  if (campo === "propostaAcordoValor") {
    const numero = typeof valor === "number" ? valor : Number(String(valor).replace(",", "."));
    if (!Number.isFinite(numero) || numero < 0) throw invalido();
    return Math.round(numero * 100) / 100;
  }
  if (typeof valor !== "string") throw invalido();
  return valor.replace(/\s+/g, " ").trim().slice(0, campo === "fatosRi" ? 300 : 200) || null;
}

/** Correção feita na ficha: grava o valor, marca o campo como editado (a releitura não o muda) e registra a mudança. */
export async function corrigirRescisao(processoId: string, campo: unknown, valor: unknown, ator: Ator): Promise<void> {
  if (!ehCampoRescisao(campo)) throw new ProcessosError("Campo da triagem inválido.", 400);
  const novo = valorCorrigido(campo, valor);
  const { disponivel, mapa } = await rescisoesPorProcesso([processoId]);
  if (!disponivel) throw new ProcessosError("Falta aplicar a migration da triagem de rescisão indireta (20261201160000).", 409);
  const atual = mapa.get(processoId);
  const editados = [...new Set([...(atual?.editados ?? []), campo])];
  const origens = { ...(atual?.origens ?? {}) };
  delete origens[campo];
  const { error } = await db()
    .from("proc_trab_rescisao")
    .upsert({ processo_id: processoId, [coluna(campo)]: novo, origens, editados, atualizado_por_nome: ator.nome }, { onConflict: "processo_id" });
  if (error) falhou("corrigir a triagem de rescisão indireta", error);
  const anterior = atual?.dados[campo] ?? null;
  if ((campo === "resultadoRi" || campo === "tutelaDecisao") && typeof novo === "string" && novo !== anterior && novo !== "pendente" && novo !== "nao_julgada") {
    await registrarEventos(processoId, [{ campo, de: (anterior as string | null) ?? null, para: novo }], null, ator.nome);
  }
}

/** A triagem de um processo (ficha): carrega o CNJ e os itens trabalhistas. */
export async function triagemDoProcesso(processoId: string): Promise<TriagemDoProcesso> {
  const [{ data, error }, itens] = await Promise.all([
    db().from("proc_processos").select("id, cnj").eq("id", processoId).maybeSingle(),
    itensTrabalhistasDoProcesso(processoId),
  ]);
  if (error) falhou("carregar o processo", error);
  if (!data) throw new ProcessosError("Processo não encontrado.", 404);
  const { mapa } = await triagensDosProcessos([{ id: processoId, cnj: (data.cnj as string | null) ?? null, itens }]);
  return mapa.get(processoId) as TriagemDoProcesso;
}
