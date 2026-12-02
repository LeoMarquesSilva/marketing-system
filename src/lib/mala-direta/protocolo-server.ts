import "server-only";

import { detalheDoLote, lerLoteRow, type ItemRow } from "./lotes-server";
import { concluirSePronto, enviarComprovante } from "./sharepoint-server";
import { MalaDiretaError, baixarDoBucket, db, exigirQueTrata, falhou, registrar, texto, urlAssinada } from "./server";
import { nomeDoComprovante } from "./regras";
import type { Ator, LoteComItens } from "./tipos";

/**
 * O protocolo de cada processo. Nesta fase, a controladoria protocola à mão (no Jus.br ou no sistema do tribunal) e
 * registra aqui o número e o comprovante; o Orquestra põe o comprovante na subpasta do processo no SharePoint. O robô
 * do Jus.br (fase 2) vai preencher os mesmos campos sozinho.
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
