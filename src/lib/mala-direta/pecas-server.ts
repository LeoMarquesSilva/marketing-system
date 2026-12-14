import "server-only";

import { preencherModelo } from "./docx";
import { contar, detalheDoLote, lerItensRow, lerLoteRow, paraItem, paraLote, type ItemRow, type LoteRow } from "./lotes-server";
import { hojeEmBrasilia, mascaraCnj, nomeDaPeca, valoresDoItem, digitosDoCnj } from "./regras";
import { modeloUsaReferencia } from "./referencia";
import { MalaDiretaError, baixarDoBucket, conversorConfigurado, db, exigirQueTrata, falhou, registrar, subirNoBucket, texto } from "./server";
import { docxParaPdfPeloSharePoint } from "./sharepoint-server";
import { LIMITE_ARQUIVO_MB, type Ator, type Contagem, type Item } from "./tipos";

/**
 * As peças da Mala Direta: o modelo .docx preenchido com os dados de cada processo e convertido em PDF pelo SharePoint
 * (Microsoft 365, o mesmo motor do Word), sem servidor de conversão nosso. A tela pede as peças em blocos pequenos,
 * para cada chamada caber no tempo da Vercel e o andamento aparecer na tela.
 */

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const POR_CHAMADA = 6;

async function docxParaPdf(docx: Uint8Array): Promise<Uint8Array> {
  if (!conversorConfigurado()) throw new MalaDiretaError("A conversão em PDF pelo SharePoint não está configurada (MICROSOFT_*). Baixe o .docx para conferir.", 503);
  return docxParaPdfPeloSharePoint(docx);
}

const cacheDeModelos = new Map<string, { bytes: Uint8Array; em: number }>();

/** O .docx do modelo (guardado por 5 minutos na instância, para um bloco de peças não baixar o mesmo arquivo 6 vezes). */
export async function bytesDoModelo(modeloId: string | null): Promise<Uint8Array> {
  if (!modeloId) throw new MalaDiretaError("O modelo desta mala direta foi apagado.", 409);
  const guardado = cacheDeModelos.get(modeloId);
  if (guardado && Date.now() - guardado.em < 5 * 60_000) return guardado.bytes;
  const { data, error } = await db().from("mala_direta_modelos").select("arquivo_path").eq("id", modeloId).maybeSingle();
  if (error) falhou("ler o modelo", error);
  if (!data) throw new MalaDiretaError("O modelo desta mala direta foi apagado.", 409);
  const bytes = await baixarDoBucket(data.arquivo_path as string);
  cacheDeModelos.set(modeloId, { bytes, em: Date.now() });
  return bytes;
}

export function esquecerModelo(modeloId: string): void {
  cacheDeModelos.delete(modeloId);
}

function caminhoDaPeca(loteId: string, itemId: string): string {
  return `lotes/${loteId}/pecas/${itemId}.pdf`;
}

async function docxDoItem(lote: LoteRow, item: ItemRow, dia: string): Promise<Uint8Array> {
  const modelo = await bytesDoModelo(lote.modelo_id);
  const valores = valoresDoItem(paraLote(lote, contar([])), paraItem(item), dia);
  return preencherModelo(modelo, valores, dia);
}

/**
 * Gera as peças de um bloco: { itemIds: [...] } (até 6 por chamada) ou { refazer: true } para zerar tudo e escrever a
 * data de hoje. A data da peça é fixada na primeira geração (todas as peças saem com o mesmo dia).
 */
export async function gerarPecas(loteId: string, corpo: Record<string, unknown>, ator: Ator): Promise<{ itens: Item[]; contagem: Contagem; dataPeca: string }> {
  exigirQueTrata(ator);
  let lote = await lerLoteRow(loteId);
  if (lote.status !== "validacao") throw new MalaDiretaError("As peças são geradas na validação da controladoria.", 409);

  if (corpo.refazer === true) {
    const hoje = hojeEmBrasilia();
    const { error } = await db().from("mala_direta_itens").update({ peca_path: null, peca_gerada_em: null, peca_erro: null }).eq("lote_id", loteId);
    if (error) falhou("zerar as peças", error);
    await db().from("mala_direta_lotes").update({ data_peca: hoje, atualizado_em: new Date().toISOString() }).eq("id", loteId);
    await registrar(loteId, ator.nome, "Peças refeitas", `Data da peça: ${hoje.split("-").reverse().join("/")}`);
    lote = { ...lote, data_peca: hoje };
  }
  if (!lote.data_peca) {
    const hoje = hojeEmBrasilia();
    await db().from("mala_direta_lotes").update({ data_peca: hoje }).eq("id", loteId).is("data_peca", null);
    lote = await lerLoteRow(loteId);
  }
  const dia = lote.data_peca ?? hojeEmBrasilia();

  const pedidos = Array.isArray(corpo.itemIds) ? corpo.itemIds.filter((x): x is string => typeof x === "string").slice(0, POR_CHAMADA) : [];
  const todos = await lerItensRow(loteId);
  const pedidosQueRecebem = todos.filter((i) => pedidos.includes(i.id) && i.decisao === "recebe");
  // O modelo cita a última renúncia: sem ela, a peça não sai (a tela mostra o que falta em cada processo).
  const alvo = modeloUsaReferencia(lote.modelo) ? pedidosQueRecebem.filter((i) => paraItem(i).referencia?.escolhida) : pedidosQueRecebem;
  if (pedidosQueRecebem.length && !alvo.length) throw new MalaDiretaError("Falta a última renúncia destes processos: as peças não foram geradas.", 409);
  const atualizados = new Map<string, ItemRow>();

  await Promise.all(
    alvo.map(async (item) => {
      const agora = new Date().toISOString();
      try {
        const pdf = await docxParaPdf(await docxDoItem(lote, item, dia));
        if (pdf.byteLength > LIMITE_ARQUIVO_MB * 1024 * 1024) throw new MalaDiretaError(`a peça passou de ${LIMITE_ARQUIVO_MB} MB`, 400);
        const caminho = caminhoDaPeca(loteId, item.id);
        await subirNoBucket(caminho, pdf, "application/pdf");
        const campos = { peca_path: caminho, peca_gerada_em: agora, peca_erro: null, atualizado_em: agora };
        await db().from("mala_direta_itens").update(campos).eq("id", item.id);
        atualizados.set(item.id, { ...item, ...campos });
      } catch (erro) {
        const mensagem = erro instanceof Error ? erro.message : String(erro);
        const campos = { peca_erro: mensagem.slice(0, 300), atualizado_em: agora };
        await db().from("mala_direta_itens").update(campos).eq("id", item.id);
        atualizados.set(item.id, { ...item, ...campos });
      }
    })
  );

  const finais = todos.map((i) => atualizados.get(i.id) ?? i);
  return { itens: [...atualizados.values()].map(paraItem), contagem: contar(finais), dataPeca: dia };
}

export interface ArquivoGerado {
  bytes: Uint8Array;
  tipo: string;
  nome: string;
}

/**
 * A peça de um processo para ver na tela: a que já foi gerada ou, antes disso, uma prévia na hora (PDF; ou o .docx
 * preenchido com `formato=docx`, que não depende do conversor).
 */
export async function pecaDoItem(loteId: string, itemId: string, formato: string, ator: Ator): Promise<ArquivoGerado> {
  const { lote } = await detalheDoLote(loteId, ator);
  const row = await lerLoteRow(loteId);
  const { data, error } = await db().from("mala_direta_itens").select("*").eq("lote_id", loteId).eq("id", itemId).maybeSingle();
  if (error) falhou("ler o processo", error);
  if (!data) throw new MalaDiretaError("Processo não encontrado.", 404);
  const item = data as ItemRow;
  const nome = nomeDaPeca({ cnj: item.cnj, ci: item.ci });
  if (formato !== "docx" && item.peca_path) return { bytes: await baixarDoBucket(item.peca_path), tipo: "application/pdf", nome };
  const dia = lote.dataPeca ?? hojeEmBrasilia();
  const docx = await docxDoItem(row, item, dia);
  if (formato === "docx") return { bytes: docx, tipo: DOCX, nome: nome.replace(/\.pdf$/, ".docx") };
  return { bytes: await docxParaPdf(docx), tipo: "application/pdf", nome };
}

/**
 * Prévia da tela "Nova mala direta": o modelo com os dados de uma pasta do grupo, antes de pedir. Corpo: { modeloId,
 * grupoCliente, anexos (quantos), formato?, pasta: { ci, cnj, cliente, clientePeca, area, acao, advogadoResponsavel } }.
 */
export async function previaDoPedido(corpo: Record<string, unknown>): Promise<ArquivoGerado> {
  const modeloId = texto(corpo.modeloId, 40);
  const grupo = texto(corpo.grupoCliente, 200);
  const anexos = Math.max(0, Math.min(20, Number(corpo.anexos) || 0));
  const p = (corpo.pasta ?? {}) as Record<string, unknown>;
  const { data, error } = await db().from("mala_direta_modelos").select("id, ativo").eq("id", modeloId).maybeSingle();
  if (error) falhou("ler o modelo", error);
  if (!data) throw new MalaDiretaError("Modelo não encontrado.", 404);
  const modelo = await bytesDoModelo(data.id as string);
  const dia = hojeEmBrasilia();
  const digitos = digitosDoCnj(texto(p.cnj, 40));
  const item = {
    ci: texto(p.ci, 200) || null,
    cnj: digitos ? mascaraCnj(digitos) : texto(p.cnj, 40) || "0000000-00.0000.0.00.0000",
    cliente: texto(p.cliente, 400) || "NOME DO CLIENTE",
    clientePeca: texto(p.clientePeca, 400) || texto(p.cliente, 400) || "NOME DO CLIENTE",
    area: texto(p.area, 100) || null,
    acao: texto(p.acao, 200) || null,
    advogadoResponsavel: texto(p.advogadoResponsavel, 200) || null,
  } as Item;
  const valores = valoresDoItem({ grupoCliente: grupo || "GRUPO", anexos: Array.from({ length: anexos }, () => ({ path: "", nome: "", tamanho: 0 })) }, item, dia);
  const docx = await preencherModelo(modelo, valores, dia);
  const nome = nomeDaPeca({ cnj: item.cnj, ci: item.ci });
  if (corpo.formato === "docx") return { bytes: docx, tipo: DOCX, nome: nome.replace(/\.pdf$/, ".docx") };
  return { bytes: await docxParaPdf(docx), tipo: "application/pdf", nome };
}

/** Resposta HTTP com o arquivo (inline: o navegador mostra o PDF). */
export function respostaDeArquivo(arquivo: ArquivoGerado): Response {
  return new Response(Buffer.from(arquivo.bytes), {
    headers: {
      "Content-Type": arquivo.tipo,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(arquivo.nome)}`,
      "Cache-Control": "no-store",
    },
  });
}
