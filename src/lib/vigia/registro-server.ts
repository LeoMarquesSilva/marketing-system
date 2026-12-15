import "server-only";

import { enviarNoGrupoDeOperacoesLegais, type EnvioDoAviso } from "@/lib/vistagem/aviso-erro-robo-server";
import { admin } from "@/lib/vistagem/server";

/**
 * O que o vigia já avisou (vigia_ocorrencias) e as rodadas do dia (vigia_rodadas): nada sai duas vezes, e o que não
 * saiu no WhatsApp é tentado de novo.
 */

/** O destino dos avisos do vigia pode ser trocado por esta variável (número com DDI ou id @g.us); "off" desliga. */
const VARIAVEL_DO_DESTINO = "VIGIA_WHATSAPP";
/** Reserva mais velha que isto é de uma rodada que caiu no meio: outra pode pegar. */
const RESERVA_VALE_MS = 10 * 60_000;
const LOTE = 100;

export const enviarAviso = (texto: string): Promise<EnvioDoAviso> => enviarNoGrupoDeOperacoesLegais(texto, VARIAVEL_DO_DESTINO);
export const entregue = (envio: EnvioDoAviso): boolean => envio.enviado || Boolean(envio.desligado);

function falhou(contexto: string, erro: { message: string }): never {
  throw new Error(`vigia, ${contexto}: ${erro.message}`);
}

export function emLotes<T>(itens: T[], tamanho = LOTE): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho));
  return lotes;
}

/** Todas as linhas da consulta, de 1.000 em 1.000. */
export async function todasAsLinhas<T>(contexto: string, pagina: (de: number, ate: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error) falhou(contexto, error);
    const pedaco = (data ?? []) as T[];
    linhas.push(...pedaco);
    if (pedaco.length < 1000) return linhas;
  }
}

export interface OcorrenciaNova {
  chave: string;
  robo: string;
  processo: string | null;
  detalhe: string;
  ocorridoEm: string | null;
}

/** Das chaves, as que já saíram no grupo; e quando saiu o último aviso de erro. */
export async function jaAvisados(chaves: string[]): Promise<{ avisados: Set<string>; ultimoAviso: string | null }> {
  const db = admin();
  const avisados = new Set<string>();
  for (const lote of emLotes(chaves)) {
    const { data, error } = await db.from("vigia_ocorrencias").select("chave").in("chave", lote).not("avisada_em", "is", null);
    if (error) falhou("ler os erros avisados", error);
    for (const linha of (data ?? []) as { chave: string }[]) avisados.add(linha.chave);
  }
  const { data, error } = await db.from("vigia_ocorrencias").select("avisada_em").eq("tipo", "erro").not("avisada_em", "is", null).order("avisada_em", { ascending: false }).limit(1);
  if (error) falhou("ler o último aviso", error);
  return { avisados, ultimoAviso: (data?.[0]?.avisada_em as string | undefined) ?? null };
}

/**
 * Registra os erros e devolve as chaves que esta rodada deve avisar: as novas e as que não saíram antes. A reserva
 * evita que duas rodadas ao mesmo tempo mandem o mesmo aviso. `jaAvisadas`: entram só para não sair aviso delas.
 */
export async function reservarErros(itens: OcorrenciaNova[], agora: Date, jaAvisadas: Set<string> = new Set()): Promise<Set<string>> {
  const db = admin();
  const reservadas = new Set<string>();
  const quando = agora.toISOString();
  for (const lote of emLotes(itens)) {
    const { data, error } = await db
      .from("vigia_ocorrencias")
      .upsert(
        lote.map((item) => ({
          chave: item.chave,
          tipo: "erro",
          robo: item.robo,
          processo: item.processo,
          detalhe: item.detalhe.slice(0, 1000),
          ocorrido_em: item.ocorridoEm,
          reservada_em: quando,
          avisada_em: jaAvisadas.has(item.chave) ? quando : null,
        })),
        { onConflict: "chave", ignoreDuplicates: true }
      )
      .select("chave");
    if (error) falhou("registrar os erros", error);
    for (const linha of (data ?? []) as { chave: string }[]) if (!jaAvisadas.has(linha.chave)) reservadas.add(linha.chave);
    const { data: pendentes, error: erroAoReservar } = await db
      .from("vigia_ocorrencias")
      .update({ reservada_em: quando })
      .in("chave", lote.map((item) => item.chave))
      .is("avisada_em", null)
      .or(`reservada_em.is.null,reservada_em.lt.${new Date(agora.getTime() - RESERVA_VALE_MS).toISOString()}`)
      .select("chave");
    if (erroAoReservar) falhou("reservar os erros", erroAoReservar);
    for (const linha of (pendentes ?? []) as { chave: string }[]) reservadas.add(linha.chave);
  }
  return reservadas;
}

/** Depois do envio: avisadas, ou soltas para a próxima rodada tentar. */
export async function fecharErros(chaves: Iterable<string>, saiu: boolean): Promise<void> {
  const db = admin();
  for (const lote of emLotes([...chaves])) {
    const { error } = await db
      .from("vigia_ocorrencias")
      .update(saiu ? { avisada_em: new Date().toISOString() } : { reservada_em: null })
      .in("chave", lote);
    if (error) falhou("fechar os erros", error);
  }
}

export type Rotina = "parados" | "conferencia";

/** Uma rodada por rotina e dia: devolve o id, ou null se a de hoje já começou. `refazer` troca a de hoje. */
export async function abrirRodada(rotina: Rotina, dia: string, refazer = false): Promise<string | null> {
  const db = admin();
  if (refazer) {
    const { error } = await db.from("vigia_rodadas").delete().eq("rotina", rotina).eq("dia", dia);
    if (error) falhou("refazer a rodada", error);
  }
  const { data, error } = await db.from("vigia_rodadas").upsert({ rotina, dia }, { onConflict: "rotina,dia", ignoreDuplicates: true }).select("id");
  if (error) falhou("abrir a rodada", error);
  return (data as { id: string }[] | null)?.[0]?.id ?? null;
}

/** Guarda o resultado e manda a mensagem (null: nada a dizer). Se não sair, `reenviarRodadas` tenta de novo. */
export async function fecharRodada(id: string, resultado: { resumo: unknown; mensagem: string | null; chamadoId?: string | null; erro?: string | null }): Promise<EnvioDoAviso | null> {
  const db = admin();
  const { error } = await db
    .from("vigia_rodadas")
    .update({
      concluida_em: new Date().toISOString(),
      resumo: resultado.resumo,
      mensagem: resultado.mensagem,
      chamado_id: resultado.chamadoId ?? null,
      erro: resultado.erro ?? null,
    })
    .eq("id", id);
  if (error) falhou("fechar a rodada", error);
  return resultado.mensagem ? mandarRodada(id, resultado.mensagem) : null;
}

/** A própria rodada falhou: o grupo fica sabendo que hoje não houve conferência. Nunca lança. */
export async function avisarRodadaComErro(id: string, oQue: string, erro: unknown): Promise<void> {
  const motivo = erro instanceof Error ? erro.message : String(erro);
  console.error(`[vigia] ${oQue}:`, motivo);
  await fecharRodada(id, { resumo: null, mensagem: `⚠️ *Erro de robô*\n\nHoje não consegui fazer ${oQue}: ${motivo.slice(0, 200)}`, erro: motivo }).catch((falha) => console.error("[vigia] aviso da rodada com erro:", falha instanceof Error ? falha.message : falha));
}

async function mandarRodada(id: string, mensagem: string): Promise<EnvioDoAviso> {
  const envio = await enviarAviso(mensagem);
  if (!entregue(envio)) return envio;
  const { error } = await admin().from("vigia_rodadas").update({ enviada_em: new Date().toISOString() }).eq("id", id);
  if (error) falhou("marcar o envio da rodada", error);
  return envio;
}

/** As rotinas que já começaram hoje. */
export async function rodadasDoDia(dia: string): Promise<Set<Rotina>> {
  const { data, error } = await admin().from("vigia_rodadas").select("rotina").eq("dia", dia);
  if (error) falhou("ler as rodadas do dia", error);
  return new Set(((data ?? []) as { rotina: Rotina }[]).map((linha) => linha.rotina));
}

/** Mensagens que não saíram no WhatsApp, deste dia em diante. */
export async function reenviarRodadas(desde: string): Promise<number> {
  const limite = new Date(Date.now() - RESERVA_VALE_MS).toISOString();
  const { data, error } = await admin()
    .from("vigia_rodadas")
    .select("id, mensagem")
    .gte("dia", desde)
    .is("enviada_em", null)
    .not("mensagem", "is", null)
    .lt("concluida_em", limite);
  if (error) falhou("ler as mensagens que não saíram", error);
  let reenviadas = 0;
  for (const rodada of (data ?? []) as { id: string; mensagem: string }[]) {
    if (entregue(await mandarRodada(rodada.id, rodada.mensagem))) reenviadas += 1;
  }
  return reenviadas;
}

/** Das inconsistências achadas, as que ainda não estão em nenhum chamado. */
export async function semChamado(chaves: string[]): Promise<Set<string>> {
  const comChamado = new Set<string>();
  for (const lote of emLotes(chaves)) {
    const { data, error } = await admin().from("vigia_ocorrencias").select("chave").in("chave", lote).not("chamado_id", "is", null);
    if (error) falhou("ler as inconsistências", error);
    for (const linha of (data ?? []) as { chave: string }[]) comChamado.add(linha.chave);
  }
  return new Set(chaves.filter((chave) => !comChamado.has(chave)));
}

export async function registrarInconsistencias(itens: OcorrenciaNova[], chamadoId: string | null): Promise<void> {
  const agora = new Date().toISOString();
  for (const lote of emLotes(itens)) {
    const { error } = await admin()
      .from("vigia_ocorrencias")
      .upsert(
        lote.map((item) => ({
          chave: item.chave,
          tipo: "inconsistencia",
          robo: item.robo,
          processo: item.processo,
          detalhe: item.detalhe.slice(0, 1000),
          ocorrido_em: item.ocorridoEm,
          avisada_em: chamadoId ? agora : null,
          chamado_id: chamadoId,
        })),
        { onConflict: "chave" }
      );
    if (error) falhou("registrar as inconsistências", error);
  }
}
