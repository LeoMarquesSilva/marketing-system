import "server-only";

import { camposDoModelo, textoFixoDoModelo } from "./docx";
import { esquecerModelo } from "./pecas-server";
import { avisosDoModelo } from "./regras";
import { MalaDiretaError, baixarDoBucket, db, exigirQueTrata, falhou, texto, urlAssinada } from "./server";
import { NOMES_DOS_CAMPOS, TIPOS_DE_MODELO, type Ator, type Modelo } from "./tipos";

/** Os modelos (.docx) da Mala Direta: a controladoria cadastra; o jurídico escolhe um ao pedir. */

interface ModeloRow {
  id: string;
  nome: string;
  tipo: string;
  arquivo_path: string;
  arquivo_nome: string;
  campos: string[] | null;
  anexo_obrigatorio?: boolean | null;
  ativo: boolean;
  criado_por: string | null;
  criado_em: string;
  atualizado_em: string;
}

/** O texto fixo de cada arquivo (o arquivo de um caminho não muda: trocar o modelo sobe um caminho novo). */
const textosFixos = new Map<string, string>();

async function textoFixoDoArquivo(path: string): Promise<string | null> {
  const guardado = textosFixos.get(path);
  if (guardado !== undefined) return guardado;
  try {
    const texto = await textoFixoDoModelo(await baixarDoBucket(path));
    textosFixos.set(path, texto);
    return texto;
  } catch {
    return null;
  }
}

/** O modelo com os avisos do texto (nome de parte, DOC1 ou processo escritos à mão). */
async function paraModelo(row: ModeloRow): Promise<Modelo> {
  const base = {
    id: row.id,
    nome: row.nome,
    tipo: row.tipo,
    arquivoNome: row.arquivo_nome,
    campos: row.campos ?? [],
    anexoObrigatorio: row.anexo_obrigatorio !== false,
    ativo: row.ativo,
    criadoPor: row.criado_por,
    criadoEm: row.criado_em,
    atualizadoEm: row.atualizado_em,
  };
  const texto = await textoFixoDoArquivo(row.arquivo_path);
  return { ...base, avisos: texto === null ? ["Não foi possível ler o .docx do modelo para conferir o texto."] : avisosDoModelo(base, texto) };
}

export async function listarModelos(ator: Ator): Promise<{ modelos: Modelo[]; trata: boolean }> {
  let consulta = db().from("mala_direta_modelos").select("*").order("nome");
  if (!ator.trata) consulta = consulta.eq("ativo", true);
  const { data, error } = await consulta;
  if (error) falhou("listar os modelos", error);
  return { modelos: await Promise.all(((data ?? []) as ModeloRow[]).map(paraModelo)), trata: ator.trata };
}

function tipoValido(valor: unknown): string {
  const tipo = texto(valor, 40);
  if (!TIPOS_DE_MODELO.some((t) => t.valor === tipo)) throw new MalaDiretaError("Escolha o tipo do modelo.", 400);
  return tipo;
}

/** Lê o .docx enviado e confere os campos: todo campo precisa ser um que o Orquestra preenche, e o N_CNJ é obrigatório. */
async function camposConferidos(path: string): Promise<string[]> {
  if (!/^modelos\/[0-9a-f-]{36}\/[^/]+\.docx$/i.test(path)) throw new MalaDiretaError("Arquivo do modelo inválido. Envie de novo.", 400);
  let campos: string[];
  try {
    const bytes = await baixarDoBucket(path);
    campos = await camposDoModelo(bytes);
    textosFixos.set(path, await textoFixoDoModelo(bytes));
  } catch (erro) {
    throw new MalaDiretaError(erro instanceof Error ? erro.message : "Não foi possível ler o modelo.", 400);
  }
  const desconhecidos = campos.filter((c) => !NOMES_DOS_CAMPOS.has(c));
  if (desconhecidos.length) {
    throw new MalaDiretaError(`O modelo usa campo(s) que o Orquestra não preenche: ${desconhecidos.join(", ")}. Use só ${[...NOMES_DOS_CAMPOS].join(", ")}.`, 400);
  }
  if (!campos.includes("N_CNJ")) throw new MalaDiretaError("O modelo precisa do campo N_CNJ (o número do processo).", 400);
  return campos;
}

/** Modelo novo: { nome, tipo, path, arquivoNome, anexoObrigatorio? } (o .docx já subiu ao armazenamento). */
export async function criarModelo(corpo: Record<string, unknown>, ator: Ator): Promise<Modelo> {
  exigirQueTrata(ator);
  const nome = texto(corpo.nome, 120);
  if (!nome) throw new MalaDiretaError("Dê um nome ao modelo.", 400);
  const tipo = tipoValido(corpo.tipo);
  const path = texto(corpo.path, 400);
  const campos = await camposConferidos(path);
  const { data, error } = await db()
    .from("mala_direta_modelos")
    .insert({
      nome,
      tipo,
      arquivo_path: path,
      arquivo_nome: texto(corpo.arquivoNome, 200) || path.split("/").pop(),
      campos,
      anexo_obrigatorio: corpo.anexoObrigatorio !== false,
      criado_por: ator.nome,
    })
    .select("*")
    .single();
  if (error) falhou("criar o modelo", error);
  return await paraModelo(data as ModeloRow);
}

/** Muda nome, tipo, ativo, se exige anexo ou o arquivo: { nome?, tipo?, ativo?, anexoObrigatorio?, path?, arquivoNome? }. */
export async function alterarModelo(id: string, corpo: Record<string, unknown>, ator: Ator): Promise<Modelo> {
  exigirQueTrata(ator);
  const campos: Record<string, unknown> = { atualizado_em: new Date().toISOString() };
  if (corpo.nome !== undefined) {
    const nome = texto(corpo.nome, 120);
    if (!nome) throw new MalaDiretaError("Dê um nome ao modelo.", 400);
    campos.nome = nome;
  }
  if (corpo.tipo !== undefined) campos.tipo = tipoValido(corpo.tipo);
  if (typeof corpo.ativo === "boolean") campos.ativo = corpo.ativo;
  if (typeof corpo.anexoObrigatorio === "boolean") campos.anexo_obrigatorio = corpo.anexoObrigatorio;
  if (corpo.path !== undefined) {
    const path = texto(corpo.path, 400);
    campos.campos = await camposConferidos(path);
    campos.arquivo_path = path;
    campos.arquivo_nome = texto(corpo.arquivoNome, 200) || path.split("/").pop();
  }
  const { data, error } = await db().from("mala_direta_modelos").update(campos).eq("id", id).select("*").maybeSingle();
  if (error) falhou("alterar o modelo", error);
  if (!data) throw new MalaDiretaError("Modelo não encontrado.", 404);
  esquecerModelo(id);
  return await paraModelo(data as ModeloRow);
}

/** Link (10 min) para baixar o .docx do modelo. */
export async function linkDoModelo(id: string): Promise<{ url: string }> {
  const { data, error } = await db().from("mala_direta_modelos").select("arquivo_path, arquivo_nome").eq("id", id).maybeSingle();
  if (error) falhou("ler o modelo", error);
  if (!data) throw new MalaDiretaError("Modelo não encontrado.", 404);
  return { url: await urlAssinada(data.arquivo_path as string, data.arquivo_nome as string) };
}
