import "server-only";

import { randomUUID } from "node:crypto";
import * as XLSX from "xlsx-js-style";
import type { CellStyle, WorkSheet } from "xlsx-js-style";
import { tokenGraph } from "@/lib/vistagem/sharepoint";
import { contar, detalheDoLote, lerItensRow, lerLoteRow, paraItem, paraLote, type ItemRow, type LoteRow } from "./lotes-server";
import { hojeEmBrasilia, linhasDaBase, nomeDaPastaDoLote, nomeDaPeca, nomeDaSubpasta, nomeDoComprovante, nomeSeguro } from "./regras";
import { MalaDiretaError, baixarDoBucket, db, exigirQueTrata, falhou, registrar } from "./server";
import { protocoloFeito, type Ator, type Contagem, type Item, type LoteComItens, type SharePointDoItem, type SharePointDoLote } from "./tipos";

/**
 * A pasta da mala direta no SharePoint da Controladoria (Núcleo de Protocolo › Força Tarefa), em vez do VIOS:
 *   GRUPO X - 02.12.2026/
 *     GRUPO X - 02.12.2026 - BASE VALIDADA.xlsx
 *     ANEXOS/                      os anexos da petição
 *     0001234-56.2024.8.26.0100/   um por processo que recebe
 *       0001234-56.2024.8.26.0100.pdf
 *       COMPROVANTE - <nº>.pdf     depois do protocolo
 * Tudo pelo Microsoft Graph com a credencial do aplicativo (Files.ReadWrite.All).
 */

const GRAPH = "https://graph.microsoft.com/v1.0";
/** Força Tarefa (Controladoria › Núcleo de Protocolo), o link que a controladoria passou em 02/12/2026. */
const LINK_PADRAO = "https://bpplaw2.sharepoint.com/:f:/s/Controladoria/IgA6kJLJdx8ITpZr5mqi9Q5EAfkXPfDcDs_G-lS6W1NvuuA?e=7AXtnQ";
const SIMPLES_ATE = 4 * 1024 * 1024;
/** Pedaço do envio em partes: múltiplo de 320 KiB, como o Graph pede. */
const PEDACO = 16 * 320 * 1024;
const POR_CHAMADA = 8;

interface ItemGraph {
  id: string;
  name: string;
  webUrl: string;
  parentReference?: { driveId?: string };
}

let tokenGuardado: { valor: Promise<string>; ate: number } | null = null;

/** O token do aplicativo, guardado por 45 minutos na instância (um bloco de peças não pede 6 tokens). */
async function token(): Promise<string> {
  if (!tokenGuardado || Date.now() > tokenGuardado.ate) {
    const valor = tokenGraph();
    tokenGuardado = { valor, ate: Date.now() + 45 * 60_000 };
    valor.catch(() => {
      tokenGuardado = null;
    });
  }
  try {
    return await tokenGuardado.valor;
  } catch (erro) {
    throw new MalaDiretaError(erro instanceof Error ? erro.message : "Falha ao autenticar no Microsoft Graph.", 502);
  }
}

async function graph<T>(tk: string, metodo: string, caminho: string, corpo?: unknown): Promise<{ status: number; json: T | null }> {
  const resposta = await fetch(caminho.startsWith("http") ? caminho : `${GRAPH}${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${tk}`, ...(corpo === undefined ? {} : { "Content-Type": "application/json" }) },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    cache: "no-store",
  });
  const json = (await resposta.json().catch(() => null)) as T | null;
  return { status: resposta.status, json };
}

function erroDoGraph(contexto: string, status: number, json: unknown): MalaDiretaError {
  const mensagem = (json as { error?: { message?: string } } | null)?.error?.message;
  return new MalaDiretaError(`SharePoint respondeu ${status} ao ${contexto}${mensagem ? `: ${mensagem}` : ""}.`, 502);
}

let raiz: { driveId: string; itemId: string; link: string } | null = null;

/** A pasta Força Tarefa, pelo link de compartilhamento (`/shares/u!…`). */
async function pastaRaiz(tk: string): Promise<{ driveId: string; itemId: string }> {
  const link = process.env.MALA_DIRETA_SHAREPOINT_LINK?.trim() || LINK_PADRAO;
  if (raiz?.link === link) return raiz;
  const codigo = `u!${Buffer.from(link).toString("base64").replace(/=+$/, "").replace(/\//g, "_").replace(/\+/g, "-")}`;
  const { status, json } = await graph<ItemGraph>(tk, "GET", `/shares/${codigo}/driveItem?$select=id,name,webUrl,parentReference`);
  if (status !== 200 || !json?.parentReference?.driveId) throw erroDoGraph("abrir a pasta Força Tarefa", status, json);
  raiz = { driveId: json.parentReference.driveId, itemId: json.id, link };
  return raiz;
}

function caminhoFilho(driveId: string, paiId: string, nome: string): string {
  return `/drives/${driveId}/items/${paiId}:/${encodeURIComponent(nome)}`;
}

/** Cria a subpasta; se já existe, devolve a que está lá. */
async function pastaFilha(tk: string, driveId: string, paiId: string, nome: string): Promise<ItemGraph> {
  const criada = await graph<ItemGraph>(tk, "POST", `/drives/${driveId}/items/${paiId}/children`, { name: nome, folder: {}, "@microsoft.graph.conflictBehavior": "fail" });
  if (criada.status === 201 && criada.json) return criada.json;
  if (criada.status !== 409) throw erroDoGraph(`criar a pasta ${nome}`, criada.status, criada.json);
  const existente = await graph<ItemGraph>(tk, "GET", `${caminhoFilho(driveId, paiId, nome)}?$select=id,name,webUrl`);
  if (existente.status !== 200 || !existente.json) throw erroDoGraph(`abrir a pasta ${nome}`, existente.status, existente.json);
  return existente.json;
}

/** Pasta nova com o nome livre: "NOME", "NOME (2)", "NOME (3)"… */
async function pastaNova(tk: string, driveId: string, paiId: string, nome: string): Promise<ItemGraph> {
  for (let n = 1; n <= 20; n++) {
    const tentativa = n === 1 ? nome : `${nome} (${n})`;
    const criada = await graph<ItemGraph>(tk, "POST", `/drives/${driveId}/items/${paiId}/children`, { name: tentativa, folder: {}, "@microsoft.graph.conflictBehavior": "fail" });
    if (criada.status === 201 && criada.json) return criada.json;
    if (criada.status !== 409) throw erroDoGraph(`criar a pasta ${tentativa}`, criada.status, criada.json);
  }
  throw new MalaDiretaError(`Já existem 20 pastas "${nome}" na Força Tarefa.`, 409);
}

/** Sobe (ou substitui) um arquivo na pasta: direto até 4 MB, em partes acima disso. */
async function subirArquivo(tk: string, driveId: string, paiId: string, nome: string, bytes: Uint8Array, tipo: string): Promise<ItemGraph> {
  const caminho = caminhoFilho(driveId, paiId, nome);
  if (bytes.byteLength <= SIMPLES_ATE) {
    const resposta = await fetch(`${GRAPH}${caminho}:/content`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${tk}`, "Content-Type": tipo },
      body: Buffer.from(bytes),
      cache: "no-store",
    });
    const json = (await resposta.json().catch(() => null)) as ItemGraph | null;
    if (!resposta.ok || !json) throw erroDoGraph(`subir ${nome}`, resposta.status, json);
    return json;
  }
  const sessao = await graph<{ uploadUrl: string }>(tk, "POST", `${caminho}:/createUploadSession`, { item: { "@microsoft.graph.conflictBehavior": "replace" } });
  if (sessao.status !== 200 || !sessao.json?.uploadUrl) throw erroDoGraph(`preparar o envio de ${nome}`, sessao.status, sessao.json);
  let final: ItemGraph | null = null;
  for (let inicio = 0; inicio < bytes.byteLength; inicio += PEDACO) {
    const fim = Math.min(inicio + PEDACO, bytes.byteLength);
    const resposta = await fetch(sessao.json.uploadUrl, {
      method: "PUT",
      headers: { "Content-Length": String(fim - inicio), "Content-Range": `bytes ${inicio}-${fim - 1}/${bytes.byteLength}` },
      body: Buffer.from(bytes.subarray(inicio, fim)),
      cache: "no-store",
    });
    if (!resposta.ok) throw erroDoGraph(`subir ${nome}`, resposta.status, await resposta.json().catch(() => null));
    if (resposta.status === 200 || resposta.status === 201) final = (await resposta.json()) as ItemGraph;
  }
  if (!final) throw new MalaDiretaError(`O SharePoint não confirmou o envio de ${nome}.`, 502);
  return final;
}

/* ------------------------------------------------------------------ .docx → PDF */

/** Pasta de trabalho na Força Tarefa: o .docx preenchido fica ali só os segundos da conversão. */
const PASTA_DE_CONVERSAO = "_ORQUESTRA - conversão de peças (temporário)";
let pastaDeConversao: { driveId: string; itemId: string } | null = null;

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Converte o .docx em PDF pelo próprio Microsoft 365, sem servidor nosso: sobe o arquivo numa pasta de trabalho, pede
 * a versão em PDF (`/content?format=pdf`, o mesmo motor do Word, com as fontes do Office) e apaga o .docx. Sai PDF
 * comum, como a macro do Word de hoje (ExportAsFixedFormat sem a opção PDF/A).
 */
export async function docxParaPdfPeloSharePoint(docx: Uint8Array): Promise<Uint8Array> {
  const tk = await token();
  if (!pastaDeConversao) {
    const { driveId, itemId } = await pastaRaiz(tk);
    const pasta = await pastaFilha(tk, driveId, itemId, PASTA_DE_CONVERSAO);
    pastaDeConversao = { driveId, itemId: pasta.id };
  }
  const { driveId, itemId } = pastaDeConversao;
  let arquivo: ItemGraph;
  try {
    arquivo = await subirArquivo(tk, driveId, itemId, `${randomUUID()}.docx`, docx, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  } catch (erro) {
    pastaDeConversao = null; // a pasta pode ter sido apagada: na próxima vez, cria de novo
    throw erro;
  }
  try {
    let ultimo = "";
    for (let tentativa = 1; tentativa <= 3; tentativa++) {
      const resposta = await fetch(`${GRAPH}/drives/${driveId}/items/${arquivo.id}/content?format=pdf`, {
        headers: { Authorization: `Bearer ${tk}` },
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(40_000),
      });
      // O Graph responde 302 para o PDF pronto (URL já autorizada, sem o token).
      const final = resposta.status === 302 && resposta.headers.get("location") ? await fetch(resposta.headers.get("location")!, { cache: "no-store", signal: AbortSignal.timeout(40_000) }) : resposta;
      if (final.ok) {
        const pdf = new Uint8Array(await final.arrayBuffer());
        if (Buffer.from(pdf.subarray(0, 5)).toString("latin1") === "%PDF-") return pdf;
        ultimo = "o SharePoint não devolveu um PDF";
      } else {
        const json = await final.json().catch(() => null);
        ultimo = erroDoGraph("converter a peça em PDF", final.status, json).message;
        if (final.status < 500 && final.status !== 404 && final.status !== 423 && final.status !== 429) break;
      }
      await esperar(tentativa * 1500);
    }
    throw new MalaDiretaError(ultimo || "O SharePoint não converteu a peça em PDF.", 502);
  } finally {
    // O .docx de trabalho sai de vez (não vai para a lixeira do site).
    const apagado = await graph(tk, "POST", `/drives/${driveId}/items/${arquivo.id}/permanentDelete`).catch(() => null);
    if (!apagado || apagado.status >= 300) await graph(tk, "DELETE", `/drives/${driveId}/items/${arquivo.id}`).catch(() => null);
  }
}

/* ------------------------------------------------------------------ base validada */

const AZUL = "285F7A";
const cabecalho: CellStyle = {
  font: { name: "Calibri", sz: 10, bold: true, color: { rgb: "FFFFFF" } },
  fill: { patternType: "solid", fgColor: { rgb: AZUL } },
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
};
const celula: CellStyle = { font: { name: "Calibri", sz: 10 }, alignment: { vertical: "top", wrapText: false } };

function planilha(linhas: Record<string, string>[], colunas: string[]): WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet([colunas, ...linhas.map((l) => colunas.map((c) => l[c] ?? ""))]);
  for (let c = 0; c < colunas.length; c++) {
    for (let r = 0; r <= linhas.length; r++) {
      const ref = XLSX.utils.encode_cell({ r, c });
      if (ws[ref]) ws[ref].s = r === 0 ? cabecalho : celula;
    }
  }
  ws["!cols"] = colunas.map((c) => ({ wch: Math.min(60, Math.max(c.length, ...linhas.map((l) => (l[c] ?? "").length)) + 2) }));
  ws["!rows"] = [{ hpt: 30 }];
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(linhas.length, 1), c: colunas.length - 1 } }) };
  return ws;
}

/** A base validada pela controladoria: aba RECEBEM (o que vai ser protocolado) e aba NÃO RECEBEM (com o motivo). */
export function baseValidadaXlsx(lote: LoteRow, itens: ItemRow[]): Uint8Array {
  const { recebem, naoRecebem } = linhasDaBase(paraLote(lote, contar(itens)), itens.map(paraItem));
  const livro = XLSX.utils.book_new();
  const colunasRecebem = recebem[0] ? Object.keys(recebem[0]) : ["N_CNJ"];
  const colunasNao = ["N_CNJ", "CI", "CLIENTE NA PASTA", "ADVOGADO RESPONSÁVEL", "MOTIVO", "CONFERIDO POR", "CONFERIDO EM"];
  XLSX.utils.book_append_sheet(livro, planilha(recebem, colunasRecebem), "RECEBEM");
  XLSX.utils.book_append_sheet(livro, planilha(naoRecebem, colunasNao), "NÃO RECEBEM");
  return new Uint8Array(XLSX.write(livro, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

/* ------------------------------------------------------------------ pasta do lote */

function diaDaValidacao(lote: LoteRow): string {
  return hojeEmBrasilia(lote.validado_em ? Date.parse(lote.validado_em) : Date.now());
}

async function gravarSharePointDoLote(loteId: string, sharepoint: SharePointDoLote | null, erro: string | null): Promise<void> {
  const { error } = await db().from("mala_direta_lotes").update({ sharepoint, sharepoint_erro: erro, atualizado_em: new Date().toISOString() }).eq("id", loteId);
  if (error) falhou("gravar a pasta do SharePoint", error);
}

/**
 * Cria (ou completa) a pasta do lote: a pasta "GRUPO - DATA", a base validada e a pasta ANEXOS com os anexos da
 * petição. Pode ser chamada de novo depois de um erro: o que já foi feito não se repete.
 */
export async function criarPastaDoLote(loteId: string, ator: Ator): Promise<LoteComItens> {
  exigirQueTrata(ator);
  const lote = await lerLoteRow(loteId);
  if (lote.status !== "validado" && lote.status !== "concluido") throw new MalaDiretaError("A pasta no SharePoint é criada depois da validação.", 409);
  let sp: SharePointDoLote | null = lote.sharepoint;
  try {
    const tk = await token();
    if (!sp?.pastaId) {
      const { driveId, itemId } = await pastaRaiz(tk);
      const pasta = await pastaNova(tk, driveId, itemId, nomeDaPastaDoLote(lote.grupo_cliente, diaDaValidacao(lote)));
      sp = { driveId, pastaId: pasta.id, pastaNome: pasta.name, webUrl: pasta.webUrl, baseId: null, anexosId: null };
      await gravarSharePointDoLote(loteId, sp, null);
      await registrar(loteId, ator.nome, "Pasta no SharePoint", pasta.name);
    }
    if (!sp.baseId) {
      const itens = await lerItensRow(loteId);
      const base = await subirArquivo(tk, sp.driveId, sp.pastaId, `${sp.pastaNome} - BASE VALIDADA.xlsx`, baseValidadaXlsx(lote, itens), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      sp = { ...sp, baseId: base.id };
      await gravarSharePointDoLote(loteId, sp, null);
    }
    if (!sp.anexosId) {
      const anexos = await pastaFilha(tk, sp.driveId, sp.pastaId, "ANEXOS");
      for (const anexo of lote.anexos ?? []) {
        await subirArquivo(tk, sp.driveId, anexos.id, nomeSeguro(anexo.nome), await baixarDoBucket(anexo.path), "application/pdf");
      }
      sp = { ...sp, anexosId: anexos.id };
      await gravarSharePointDoLote(loteId, sp, null);
    }
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    await gravarSharePointDoLote(loteId, sp, mensagem.slice(0, 500));
    throw erro instanceof MalaDiretaError ? erro : new MalaDiretaError(mensagem, 502);
  }
  return detalheDoLote(loteId, ator);
}

async function gravarSharePointDoItem(itemId: string, sharepoint: SharePointDoItem | null, erro: string | null): Promise<void> {
  const { error } = await db().from("mala_direta_itens").update({ sharepoint, sharepoint_erro: erro, atualizado_em: new Date().toISOString() }).eq("id", itemId);
  if (error) falhou("gravar a subpasta do SharePoint", error);
}

async function subpastaDoItem(tk: string, lote: SharePointDoLote, item: ItemRow): Promise<SharePointDoItem> {
  if (item.sharepoint?.pastaId) return item.sharepoint;
  const pasta = await pastaFilha(tk, lote.driveId, lote.pastaId, nomeDaSubpasta({ cnj: item.cnj, ci: item.ci }));
  return { ...(item.sharepoint ?? {}), pastaId: pasta.id, webUrl: pasta.webUrl };
}

/**
 * Um bloco de processos (até 8): a subpasta com o CNJ e a peça dentro. { itemIds: [...] }. Os que já estão no
 * SharePoint são pulados.
 */
export async function enviarPecasAoSharePoint(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<{ itens: Item[]; contagem: Contagem }> {
  exigirQueTrata(ator);
  const lote = await lerLoteRow(loteId);
  if (!lote.sharepoint?.pastaId) throw new MalaDiretaError("Crie primeiro a pasta da mala direta no SharePoint.", 409);
  const pedidos = Array.isArray(corpo.itemIds) ? corpo.itemIds.filter((x): x is string => typeof x === "string").slice(0, POR_CHAMADA) : [];
  const todos = await lerItensRow(loteId);
  const alvo = todos.filter((i) => pedidos.includes(i.id) && i.decisao === "recebe" && i.peca_path && !i.sharepoint?.pecaId);
  const tk = await token();
  const atualizados = new Map<string, ItemRow>();
  for (const item of alvo) {
    let sp: SharePointDoItem | null = item.sharepoint;
    try {
      sp = await subpastaDoItem(tk, lote.sharepoint, item);
      const peca = await subirArquivo(tk, lote.sharepoint.driveId, sp.pastaId!, nomeDaPeca({ cnj: item.cnj, ci: item.ci }), await baixarDoBucket(item.peca_path!), "application/pdf");
      sp = { ...sp, pecaId: peca.id };
      await gravarSharePointDoItem(item.id, sp, null);
      atualizados.set(item.id, { ...item, sharepoint: sp, sharepoint_erro: null });
    } catch (erro) {
      const mensagem = (erro instanceof Error ? erro.message : String(erro)).slice(0, 300);
      await gravarSharePointDoItem(item.id, sp, mensagem);
      atualizados.set(item.id, { ...item, sharepoint: sp, sharepoint_erro: mensagem });
    }
  }
  if (alvo.length) await registrar(loteId, ator.nome, "Peças no SharePoint", `${[...atualizados.values()].filter((i) => !i.sharepoint_erro).length} de ${alvo.length} enviadas`);
  const finais = todos.map((i) => atualizados.get(i.id) ?? i);
  return { itens: [...atualizados.values()].map(paraItem), contagem: contar(finais) };
}

/** O comprovante do protocolo na subpasta do processo ("COMPROVANTE - <nº>.pdf"). Devolve o item atualizado. */
export async function enviarComprovante(lote: LoteRow, item: ItemRow, bytes: Uint8Array): Promise<ItemRow> {
  if (!lote.sharepoint?.pastaId) throw new MalaDiretaError("A pasta da mala direta ainda não existe no SharePoint.", 409);
  const tk = await token();
  let sp: SharePointDoItem | null = item.sharepoint;
  try {
    sp = await subpastaDoItem(tk, lote.sharepoint, item);
    const comprovante = await subirArquivo(tk, lote.sharepoint.driveId, sp.pastaId!, nomeDoComprovante(item.protocolo_numero), bytes, "application/pdf");
    sp = { ...sp, comprovanteId: comprovante.id };
    await gravarSharePointDoItem(item.id, sp, null);
    return { ...item, sharepoint: sp, sharepoint_erro: null };
  } catch (erro) {
    const mensagem = (erro instanceof Error ? erro.message : String(erro)).slice(0, 300);
    await gravarSharePointDoItem(item.id, sp, mensagem);
    return { ...item, sharepoint: sp, sharepoint_erro: mensagem };
  }
}

/** Todos os que recebem protocolados e com o comprovante no SharePoint: a mala direta termina. */
export async function concluirSePronto(loteId: string): Promise<boolean> {
  const lote = await lerLoteRow(loteId);
  if (lote.status !== "validado") return false;
  const recebem = (await lerItensRow(loteId)).filter((i) => i.decisao === "recebe");
  if (recebem.length === 0 || !recebem.every((i) => protocoloFeito(i.protocolo_status) && i.sharepoint?.comprovanteId)) return false;
  const agora = new Date().toISOString();
  const { data } = await db().from("mala_direta_lotes").update({ status: "concluido", atualizado_em: agora }).eq("id", loteId).eq("status", "validado").select("id");
  if (data?.length) await registrar(loteId, "Orquestra", "Concluída", `${recebem.length} protocolo(s) com comprovante no SharePoint.`);
  return Boolean(data?.length);
}
