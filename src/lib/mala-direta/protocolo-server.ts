import "server-only";

import { detalheDoLote, lerItensRow, lerLoteRow, type ItemRow } from "./lotes-server";
import { concluirSePronto, enviarComprovante } from "./sharepoint-server";
import { MalaDiretaError, baixarDoBucket, db, exigirQueTrata, falhou, registrar, texto, urlAssinada } from "./server";
import { PODE_IR_AO_ROBO, motivoDeNaoIrAoRobo, nomeDoComprovante } from "./regras";
import { ROTULO_MODO, type Ator, type LoteComItens, type ModoDoProtocolo } from "./tipos";

/**
 * O protocolo de cada processo. A controladoria protocola à mão (no Jus.br ou no sistema do tribunal) e registra aqui o
 * número e o comprovante, ou manda o processo ao robô do Jus.br (fase 2), que monta o rascunho ou protocola e devolve
 * o recibo (robo-protocolo-server). Nos dois casos o comprovante vai para a subpasta do processo no SharePoint.
 */

async function lerItem(loteId: string, itemId: string): Promise<ItemRow> {
  const { data, error } = await db().from("mala_direta_itens").select("*").eq("lote_id", loteId).eq("id", itemId).maybeSingle();
  if (error) falhou("ler o processo", error);
  if (!data) throw new MalaDiretaError("Processo não encontrado.", 404);
  return data as ItemRow;
}

/** "Protocolei à mão": { itemId, numero, path } (o comprovante em PDF já subiu ao armazenamento). */
export async function registrarProtocoloManual(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<LoteComItens> {
  exigirQueTrata(ator);
  const lote = await lerLoteRow(loteId);
  if (lote.status !== "validado" && lote.status !== "concluido") throw new MalaDiretaError("O protocolo vem depois da validação.", 409);
  const item = await lerItem(loteId, texto(corpo.itemId, 40));
  if (item.decisao !== "recebe") throw new MalaDiretaError("Este processo não recebe a mala direta.", 409);
  // O robô protocolaria de novo: primeiro tira da fila (ou espera ele terminar).
  if (item.protocolo_status === "fila" || item.protocolo_status === "protocolando") {
    throw new MalaDiretaError("Este processo está com o robô do Jus.br. Tire da fila antes, ou espere o robô terminar.", 409);
  }
  const numero = texto(corpo.numero, 80);
  const path = texto(corpo.path, 400);
  if (!numero) throw new MalaDiretaError("Informe o número do protocolo.", 400);
  if (!/^comprovantes\/[0-9a-f-]{36}\/[^/]+\.pdf$/i.test(path)) throw new MalaDiretaError("Anexe o comprovante do protocolo (PDF).", 400);
  const agora = new Date().toISOString();
  const campos = {
    protocolo_status: "manual",
    protocolo_numero: numero,
    protocolo_em: agora,
    protocolo_por: ator.nome,
    protocolo_erro: null,
    recibo_path: path,
    atualizado_em: agora,
  };
  const { error } = await db().from("mala_direta_itens").update(campos).eq("id", item.id);
  if (error) falhou("registrar o protocolo", error);
  await registrar(loteId, ator.nome, "Protocolo à mão", `${item.cnj ?? item.ci}: ${numero}`, item.id);
  const atualizado = await enviarComprovante(lote, { ...item, ...campos, protocolo_status: "manual" }, await baixarDoBucket(path));
  if (atualizado.sharepoint_erro) await registrar(loteId, "Orquestra", "Comprovante não foi ao SharePoint", atualizado.sharepoint_erro, item.id);
  await concluirSePronto(loteId);
  return detalheDoLote(loteId, ator);
}

/** Manda de novo ao SharePoint o comprovante que não foi (erro do Graph). */
export async function reenviarComprovante(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<LoteComItens> {
  exigirQueTrata(ator);
  const lote = await lerLoteRow(loteId);
  const item = await lerItem(loteId, texto(corpo.itemId, 40));
  if (!item.recibo_path) throw new MalaDiretaError("Este processo não tem comprovante.", 409);
  await enviarComprovante(lote, item, await baixarDoBucket(item.recibo_path));
  await concluirSePronto(loteId);
  return detalheDoLote(loteId, ator);
}

/** Link (10 min) do comprovante guardado no Orquestra. */
export async function linkDoComprovante(loteId: string, itemId: string, ator: Ator): Promise<{ url: string }> {
  await detalheDoLote(loteId, ator);
  const item = await lerItem(loteId, itemId);
  if (!item.recibo_path) throw new MalaDiretaError("Este processo ainda não tem comprovante.", 404);
  return { url: await urlAssinada(item.recibo_path, nomeDoComprovante(item.protocolo_numero)) };
}

/* ------------------------------------------------------------------ robô do Jus.br (fase 2) */

/** Por que um processo do banco não pode ir ao robô (null: pode). */
function motivoDoItem(item: ItemRow): string | null {
  return motivoDeNaoIrAoRobo({
    decisao: item.decisao,
    cnj: item.cnj,
    rota: item.rota,
    temPeca: Boolean(item.peca_path),
    protocoloStatus: item.protocolo_status,
    jusbrSituacao: item.jusbr_situacao,
  });
}

/**
 * A controladoria manda processos ao robô do Jus.br: { modo: "rascunho" | "protocolar", itemIds? } (sem itemIds, todos
 * os que podem). É a autorização de cada protocolo: o robô só mexe no que está na fila.
 */
export async function enviarAoRobo(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<LoteComItens> {
  exigirQueTrata(ator);
  const modo = texto(corpo.modo, 20) as ModoDoProtocolo;
  if (modo !== "rascunho" && modo !== "protocolar") throw new MalaDiretaError("Escolha: montar o rascunho ou protocolar.", 400);
  const lote = await lerLoteRow(loteId);
  if (lote.status !== "validado") throw new MalaDiretaError("O robô protocola depois da validação.", 409);
  const pedidos = Array.isArray(corpo.itemIds) ? new Set(corpo.itemIds.filter((i): i is string => typeof i === "string")) : null;
  const itens = (await lerItensRow(loteId)).filter((i) => !pedidos || pedidos.has(i.id));
  const podem = itens.filter((i) => !motivoDoItem(i));
  if (!podem.length) {
    const motivo = itens.length === 1 ? motivoDoItem(itens[0]!) : null;
    throw new MalaDiretaError(motivo ? `Este processo não pode ir ao robô: ${motivo}.` : "Nenhum processo pode ir ao robô agora.", 409);
  }
  const { error } = await db()
    .from("mala_direta_itens")
    .update({ protocolo_status: "fila", protocolo_modo: modo, protocolo_erro: null, protocolo_reservado_em: null, tentativas: 0, atualizado_em: new Date().toISOString() })
    .in("id", podem.map((i) => i.id))
    .in("protocolo_status", PODE_IR_AO_ROBO);
  if (error) falhou("mandar os processos ao robô", error);
  const quais = podem.length === 1 ? (podem[0]!.cnj ?? podem[0]!.ci ?? "") : `${podem.length} processos`;
  await registrar(loteId, ator.nome, "Enviado ao robô", `${ROTULO_MODO[modo]}: ${quais}`, podem.length === 1 ? podem[0]!.id : null);
  return detalheDoLote(loteId, ator);
}

/** Tira da fila do robô o que ele ainda não pegou: { itemIds? }. */
export async function tirarDaFila(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<LoteComItens> {
  exigirQueTrata(ator);
  const pedidos = Array.isArray(corpo.itemIds) ? corpo.itemIds.filter((i): i is string => typeof i === "string") : null;
  const naFila = (await lerItensRow(loteId)).filter((i) => i.protocolo_status === "fila" && (!pedidos || pedidos.includes(i.id)));
  if (!naFila.length) throw new MalaDiretaError("Nada na fila do robô (o que ele já pegou termina sozinho).", 409);
  for (const item of naFila) {
    const { error } = await db()
      .from("mala_direta_itens")
      .update({ protocolo_status: item.peticao_id_jusbr ? "rascunho" : "aguardando", protocolo_modo: null, atualizado_em: new Date().toISOString() })
      .eq("id", item.id)
      .eq("protocolo_status", "fila");
    if (error) falhou("tirar da fila do robô", error);
  }
  await registrar(loteId, ator.nome, "Tirado da fila do robô", naFila.length === 1 ? (naFila[0]!.cnj ?? "") : `${naFila.length} processos`, naFila.length === 1 ? naFila[0]!.id : null);
  return detalheDoLote(loteId, ator);
}
