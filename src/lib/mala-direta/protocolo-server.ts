import "server-only";

import { detalheDoLote, lerItensRow, lerLoteRow, validar, type ItemRow } from "./lotes-server";
import { concluirSePronto, enviarComprovante } from "./sharepoint-server";
import { MalaDiretaError, baixarDoBucket, db, exigirQueTrata, falhou, registrar, texto, urlAssinada } from "./server";
import { PODE_IR_AO_ROBO, motivoDeNaoIrAoRobo, nomeDoComprovante } from "./regras";
import { tribunalDaSondagem } from "./robo-protocolo-server";
import type { Ator, LoteComItens } from "./tipos";

/**
 * O protocolo de cada processo. A controladoria protocola à mão (no Jus.br ou no sistema do tribunal) e registra aqui o
 * número e o comprovante, ou o robô do Jus.br (fase 2) protocola e devolve o recibo (robo-protocolo-server). Decisão do
 * escritório (04/12/2026): a validação da controladoria é a ordem de protocolar; os processos que saem direto no portal
 * vão para a fila do robô na validação. Nos dois casos o comprovante vai para a subpasta do processo no SharePoint.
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
    jusbrTribunal: tribunalDaSondagem(item),
  });
}

/** Põe na fila do robô (para protocolar) os processos que podem ir; devolve quantos foram. */
async function colocarNaFila(loteId: string, itens: ItemRow[], quem: string, acao: string): Promise<number> {
  const podem = itens.filter((i) => !motivoDoItem(i));
  if (!podem.length) return 0;
  const { data, error } = await db()
    .from("mala_direta_itens")
    .update({ protocolo_status: "fila", protocolo_modo: "protocolar", protocolo_erro: null, protocolo_reservado_em: null, tentativas: 0, atualizado_em: new Date().toISOString() })
    .in("id", podem.map((i) => i.id))
    .in("protocolo_status", PODE_IR_AO_ROBO)
    .select("id");
  if (error) falhou("mandar os processos ao robô", error);
  const n = data?.length ?? 0;
  if (n) await registrar(loteId, quem, acao, n === 1 ? (podem[0]!.cnj ?? podem[0]!.ci ?? "1 processo") : `${n} processos para protocolar`, n === 1 ? podem[0]!.id : null);
  return n;
}

/**
 * Validação da controladoria = ordem de protocolar (decisão de 04/12/2026): valida (lotes-server) e manda ao robô do
 * Jus.br os processos que saem direto no portal. O robô só pega depois que a pasta da mala existir no SharePoint.
 */
export async function validarEMandarAoRobo(loteId: string, ator: Ator): Promise<LoteComItens> {
  const estava = (await lerLoteRow(loteId)).status;
  const lote = await validar(loteId, ator);
  if (estava !== "validacao" || lote.lote.status !== "validado") return lote;
  const enviados = await colocarNaFila(loteId, await lerItensRow(loteId), ator.nome, "Enviado ao robô na validação");
  return enviados ? detalheDoLote(loteId, ator) : lote;
}

/**
 * A controladoria manda de novo ao robô (os que deram erro, ou validados antes do robô): { itemIds? } (sem itemIds,
 * todos os que podem). O robô protocola; se já tinha montado a petição numa volta anterior, protocola essa mesma.
 */
export async function enviarAoRobo(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<LoteComItens> {
  exigirQueTrata(ator);
  const lote = await lerLoteRow(loteId);
  if (lote.status !== "validado") throw new MalaDiretaError("O robô protocola depois da validação.", 409);
  const pedidos = Array.isArray(corpo.itemIds) ? new Set(corpo.itemIds.filter((i): i is string => typeof i === "string")) : null;
  const itens = (await lerItensRow(loteId)).filter((i) => !pedidos || pedidos.has(i.id));
  const enviados = await colocarNaFila(loteId, itens, ator.nome, "Enviado ao robô");
  if (!enviados) {
    const motivo = itens.length === 1 ? motivoDoItem(itens[0]!) : null;
    throw new MalaDiretaError(motivo ? `Este processo não pode ir ao robô: ${motivo}.` : "Nenhum processo pode ir ao robô agora.", 409);
  }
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
