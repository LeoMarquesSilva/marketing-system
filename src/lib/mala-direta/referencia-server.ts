import "server-only";

import { detalheDoLote, lerLoteRow } from "./lotes-server";
import { SITUACOES_REFERENCIA, lerReferencia, lerSaidaDoProcesso, mesmaSaida, modeloUsaReferencia, textoDaReferencia } from "./referencia";
import { MalaDiretaError, db, exigirQueTrata, falhou, registrar, texto } from "./server";
import type { Ator, LoteComItens, SaidaDoProcesso, SituacaoReferencia } from "./tipos";

/**
 * A fila da última renúncia (robo-mala-direta): só as malas cujo modelo usa o campo REFERENCIA, da conferência à
 * validação (depois dela as peças já saíram). É separada da consulta ao Jus.br: o robô só lê o processo, e aqui
 * precisa abrir as peças, que demora mais.
 */

const STATUS_QUE_BUSCAM = ["conferencia", "validacao"];
/** Um processo entregue a um robô só volta à fila depois disso (o robô caiu no meio, ou a busca falhou). */
const RESERVA_MS = 15 * 60_000;
const POR_VEZ = 5;
/** Falhas seguidas antes de desistir (fica "a busca falhou" na tela, com "Buscar de novo"). */
const TENTATIVAS = 3;

/** Sem peça: a que havia foi feita com outra referência (ou sem ela). */
const SEM_PECA = { peca_path: null, peca_gerada_em: null, peca_erro: null };

async function lotesQueBuscam(): Promise<string[]> {
  const { data: modelos, error: erroModelos } = await db().from("mala_direta_modelos").select("id").contains("campos", ["REFERENCIA"]);
  if (erroModelos) falhou("ler os modelos", erroModelos);
  if (!modelos?.length) return [];
  const { data, error } = await db()
    .from("mala_direta_lotes")
    .select("id")
    .in("status", STATUS_QUE_BUSCAM)
    .in("modelo_id", modelos.map((m) => m.id as string))
    .order("criado_em")
    .limit(50);
  if (error) falhou("ler as malas diretas", error);
  return (data ?? []).map((l) => l.id as string);
}

/** Até 5 processos para o robô procurar a última renúncia, já reservados para ele. */
export async function proximasReferencias(corpo: Record<string, unknown>): Promise<{ itens: { id: string; cnj: string }[] }> {
  const robo = texto(corpo.robo, 80) || "robô";
  const lotes = await lotesQueBuscam();
  if (!lotes.length) return { itens: [] };
  const livre = `referencia_reservada_em.is.null,referencia_reservada_em.lt."${new Date(Date.now() - RESERVA_MS).toISOString()}"`;
  const { data: candidatos, error } = await db()
    .from("mala_direta_itens")
    .select("id")
    .in("lote_id", lotes)
    .is("referencia_em", null)
    .not("cnj", "is", null)
    .neq("decisao", "nao_recebe")
    .or(livre)
    .order("lote_id")
    .order("cnj")
    .limit(POR_VEZ);
  if (error) falhou("ler os processos sem a última renúncia", error);
  if (!candidatos?.length) return { itens: [] };
  // A reserva confere de novo a condição: o que outro robô pegou no meio do caminho não volta.
  const { data: reservados, error: erroReserva } = await db()
    .from("mala_direta_itens")
    .update({ referencia_reservada_em: new Date().toISOString(), referencia_robo: robo })
    .in("id", candidatos.map((c) => c.id as string))
    .is("referencia_em", null)
    .or(livre)
    .select("id, cnj");
  if (erroReserva) falhou("reservar os processos para o robô", erroReserva);
  return { itens: (reservados ?? []).filter((r) => typeof r.cnj === "string").map((r) => ({ id: r.id as string, cnj: r.cnj as string })) };
}

interface ResultadoDaBusca {
  id: string;
  situacao: SituacaoReferencia;
  saidas: SaidaDoProcesso[];
  mensagem: string | null;
}

function lerResultados(entrada: unknown): ResultadoDaBusca[] {
  if (!Array.isArray(entrada)) throw new MalaDiretaError("Mande { resultados: [...] }.", 400);
  return entrada.slice(0, 20).map((bruto) => {
    const r = (bruto ?? {}) as Record<string, unknown>;
    const id = texto(r.id, 40);
    const situacao = texto(r.situacao, 20) as SituacaoReferencia;
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new MalaDiretaError("Processo sem id.", 400);
    if (!SITUACOES_REFERENCIA.includes(situacao)) throw new MalaDiretaError(`Situação desconhecida: ${situacao}.`, 400);
    const saidas = (Array.isArray(r.saidas) ? r.saidas.slice(0, 10) : []).map((s) => {
      const saida = lerSaidaDoProcesso(s);
      // O Id vai na petição: fora do formato, é erro do robô, não um número para citar.
      if (!saida) throw new MalaDiretaError("Saída do processo em formato inválido.", 400);
      return saida;
    });
    if (situacao === "achou" && !saidas.some((s) => s.confirmada)) throw new MalaDiretaError('"achou" sem nenhuma saída confirmada.', 400);
    return { id, situacao, saidas, mensagem: texto(r.mensagem, 300) || null };
  });
}

/**
 * Grava o que o robô achou. A confirmada já fica escolhida; com dúvida, a controladoria escolhe na tela. "erro" volta à
 * fila (depois da reserva) até 3 vezes. Só grava em quem ainda espera: uma resposta atrasada não desfaz a escolha.
 */
export async function gravarReferencias(corpo: Record<string, unknown>): Promise<{ gravados: number }> {
  const robo = texto(corpo.robo, 80) || "robô";
  const agora = new Date().toISOString();
  let gravados = 0;
  for (const r of lerResultados(corpo.resultados)) {
    let tentativas = 0;
    if (r.situacao === "erro") {
      const { data, error } = await db().from("mala_direta_itens").select("referencia_tentativas").eq("id", r.id).maybeSingle();
      if (error) falhou("ler as tentativas da busca", error);
      tentativas = Number(data?.referencia_tentativas ?? 0) + 1;
    }
    const terminou = r.situacao !== "erro" || tentativas >= TENTATIVAS;
    const escolhida = r.saidas.find((s) => s.confirmada) ?? null;
    const { data, error } = await db()
      .from("mala_direta_itens")
      .update({
        referencia: { situacao: r.situacao, escolhida, saidas: r.saidas, mensagem: r.mensagem, escolhidaPor: null },
        referencia_em: terminou ? agora : null,
        // Falha com tentativa sobrando: a reserva fica, e o processo volta à fila quando ela vencer.
        referencia_reservada_em: terminou ? null : agora,
        referencia_robo: robo,
        referencia_tentativas: tentativas,
        atualizado_em: agora,
        ...(escolhida ? SEM_PECA : {}),
      })
      .eq("id", r.id)
      .is("referencia_em", null)
      .select("id");
    if (error) falhou("gravar a última renúncia", error);
    gravados += data?.length ?? 0;
  }
  return { gravados };
}

async function loteQueBusca(loteId: string) {
  const lote = await lerLoteRow(loteId);
  if (!modeloUsaReferencia(lote.modelo)) throw new MalaDiretaError("O modelo desta mala direta não cita a última renúncia.", 409);
  if (!STATUS_QUE_BUSCAM.includes(lote.status)) throw new MalaDiretaError("A mala direta já foi validada: a referência não muda mais.", 409);
  return lote;
}

/** A controladoria escolhe outra juntada das que o robô achou: { itemId, saida: { id, data, documento } }. A peça sai de novo. */
export async function escolherReferencia(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<LoteComItens> {
  exigirQueTrata(ator);
  await loteQueBusca(loteId);
  const itemId = texto(corpo.itemId, 40);
  const { data, error } = await db().from("mala_direta_itens").select("id, cnj, referencia, referencia_em").eq("lote_id", loteId).eq("id", itemId).maybeSingle();
  if (error) falhou("ler o processo", error);
  if (!data) throw new MalaDiretaError("Processo não encontrado.", 404);
  const referencia = lerReferencia(data.referencia, data.referencia_em as string | null);
  const pedida = corpo.saida as SaidaDoProcesso | null;
  const escolhida = referencia?.saidas.find((s) => mesmaSaida(s, pedida)) ?? null;
  if (!referencia || !escolhida) throw new MalaDiretaError("Esta juntada não está entre as que o robô achou. Atualize a tela.", 409);
  const { error: erroGravar } = await db()
    .from("mala_direta_itens")
    .update({
      referencia: { situacao: referencia.situacao, escolhida, saidas: referencia.saidas, mensagem: referencia.mensagem, escolhidaPor: ator.nome },
      ...SEM_PECA,
      atualizado_em: new Date().toISOString(),
    })
    .eq("id", itemId);
  if (erroGravar) falhou("gravar a renúncia escolhida", erroGravar);
  await registrar(loteId, ator.nome, "Renúncia escolhida", `${data.cnj ?? ""}: conforme ${textoDaReferencia(escolhida)}`, itemId);
  return detalheDoLote(loteId, ator);
}

/** O robô procura de novo: os processos de `itemIds` ou, sem eles, todos os que estão sem referência. */
export async function buscarReferenciaDeNovo(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<LoteComItens> {
  exigirQueTrata(ator);
  await loteQueBusca(loteId);
  const ids = Array.isArray(corpo.itemIds) ? corpo.itemIds.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200) : [];
  let consulta = db()
    .from("mala_direta_itens")
    .update({ referencia: null, referencia_em: null, referencia_reservada_em: null, referencia_tentativas: 0, ...SEM_PECA, atualizado_em: new Date().toISOString() })
    .eq("lote_id", loteId)
    .not("referencia_em", "is", null);
  consulta = ids.length ? consulta.in("id", ids) : consulta.is("referencia->escolhida->>data", null);
  const { data, error } = await consulta.select("id");
  if (error) falhou("pedir a busca de novo", error);
  await registrar(loteId, ator.nome, "Procurar a última renúncia de novo", `${data?.length ?? 0} processo(s)`);
  return detalheDoLote(loteId, ator);
}
