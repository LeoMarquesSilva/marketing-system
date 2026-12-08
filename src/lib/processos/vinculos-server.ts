import "server-only";

import { ProcessosError } from "./errors";
import { registrarNoHistorico } from "./processos-server";
import { conferirAlvoTrabalhista, db, emLotes, falhou, type Ator } from "./server";
import { mascararCnj } from "./tribunais";
import { numeroDaBusca } from "./visao-carteira";
import {
  SEM_VINCULOS,
  cnjsDosOutrosNumeros,
  conferirVinculo,
  dadosDoVinculo,
  descreverVinculo,
  type ParteDoPrincipal,
  type ProcessoDoVinculo,
  type TipoVinculo,
  type Vinculo,
  type VinculosDoProcesso,
} from "./vinculos";

type Linha = Record<string, unknown>;

const COLUNAS_VINCULO = "id, principal_id, vinculado_id, tipo, objeto, pessoas, criado_por_nome, created_at";
const COLUNAS_PROCESSO = "id, cnj, ci, area, acao, fase, situacao, cliente, ultimo_andamento_texto, ultimo_andamento_data";
const HISTORICO = "Vínculos";

const texto = (valor: unknown) => (typeof valor === "string" && valor ? valor : null);

/** A tabela ainda não existe (migration pendente): a ficha abre sem vínculos e avisa. */
function semTabela(erro: { message: string; code?: string } | null): boolean {
  return Boolean(erro && (erro.code === "42P01" || /proc_vinculos/.test(erro.message)));
}

function paraProcesso(linha: Linha): ProcessoDoVinculo {
  const andamento = texto(linha.ultimo_andamento_texto);
  return {
    id: linha.id as string,
    cnj: texto(linha.cnj),
    ci: texto(linha.ci),
    area: texto(linha.area),
    acao: texto(linha.acao),
    fase: texto(linha.fase),
    situacao: texto(linha.situacao),
    cliente: texto(linha.cliente),
    ultimoAndamento: andamento ? { texto: andamento, data: texto(linha.ultimo_andamento_data) } : null,
  };
}

async function processosPorId(ids: string[]): Promise<Map<string, ProcessoDoVinculo>> {
  const mapa = new Map<string, ProcessoDoVinculo>();
  for (const lote of emLotes([...new Set(ids)], 200)) {
    const { data, error } = await db().from("proc_processos").select(COLUNAS_PROCESSO).in("id", lote);
    if (error) falhou("carregar os processos vinculados", error);
    for (const linha of (data ?? []) as Linha[]) mapa.set(linha.id as string, paraProcesso(linha));
  }
  return mapa;
}

async function partesDosPrincipais(ids: string[]): Promise<Map<string, ParteDoPrincipal[]>> {
  const mapa = new Map<string, ParteDoPrincipal[]>();
  if (!ids.length) return mapa;
  const { data, error } = await db().from("proc_partes").select("processo_id, polo, papel, pessoa_id, pessoa:proc_pessoas(nome)").in("processo_id", [...new Set(ids)]);
  if (error) falhou("carregar as partes do principal", error);
  for (const linha of (data ?? []) as Linha[]) {
    const pessoa = (Array.isArray(linha.pessoa) ? linha.pessoa[0] : linha.pessoa) as Linha | null;
    const lista = mapa.get(linha.processo_id as string) ?? [];
    // A mesma pessoa pode aparecer duas vezes (parte e fiador): uma vez só no recorte.
    if (!lista.some((parte) => parte.pessoaId === linha.pessoa_id)) {
      lista.push({ pessoaId: linha.pessoa_id as string, nome: (texto(pessoa?.nome) ?? "Sem nome") as string, polo: linha.polo as string, papel: linha.papel as string });
    }
    mapa.set(linha.processo_id as string, lista);
  }
  return mapa;
}

function montarVinculos(linhas: Linha[], processos: Map<string, ProcessoDoVinculo>, partes: Map<string, ParteDoPrincipal[]>): Vinculo[] {
  return linhas
    .filter((linha) => processos.has(linha.principal_id as string) && processos.has(linha.vinculado_id as string))
    .map((linha) => ({
      id: linha.id as string,
      tipo: linha.tipo as TipoVinculo,
      objeto: texto(linha.objeto),
      pessoas: Array.isArray(linha.pessoas) && linha.pessoas.length ? (linha.pessoas as string[]) : null,
      criadoPorNome: texto(linha.criado_por_nome),
      criadoEm: linha.created_at as string,
      principal: processos.get(linha.principal_id as string)!,
      vinculado: processos.get(linha.vinculado_id as string)!,
      partesDoPrincipal: partes.get(linha.principal_id as string) ?? [],
    }));
}

/** O principal deste processo (se ele é vinculado), os vinculados dele e os números de "Outros números" que dá para ligar. */
export async function vinculosDoProcesso(processoId: string): Promise<VinculosDoProcesso> {
  if (!/^[0-9a-f-]{36}$/i.test(processoId)) throw new ProcessosError("Processo não encontrado.", 404);
  const { data, error } = await db().from("proc_vinculos").select(COLUNAS_VINCULO).or(`principal_id.eq.${processoId},vinculado_id.eq.${processoId}`);
  if (semTabela(error)) return { ...SEM_VINCULOS, disponivel: false };
  if (error) falhou("carregar os vínculos", error);
  const linhas = (data ?? []) as Linha[];
  const { data: proprio, error: erroProprio } = await db().from("proc_processos").select("id, outros_numeros").eq("id", processoId).maybeSingle();
  if (erroProprio) falhou("carregar o processo", erroProprio);
  if (!proprio) throw new ProcessosError("Processo não encontrado.", 404);

  const ids = [processoId, ...linhas.flatMap((linha) => [linha.principal_id as string, linha.vinculado_id as string])];
  const principais = linhas.map((linha) => linha.principal_id as string);
  const [processos, partes, possiveis] = await Promise.all([
    processosPorId(ids),
    partesDosPrincipais(principais),
    possiveisVinculos(processoId, proprio.outros_numeros, new Set(ids)),
  ]);
  const vinculos = montarVinculos(linhas, processos, partes);
  return {
    disponivel: true,
    principal: vinculos.find((vinculo) => vinculo.vinculado.id === processoId) ?? null,
    vinculados: vinculos.filter((vinculo) => vinculo.principal.id === processoId).sort((a, b) => a.criadoEm.localeCompare(b.criadoEm)),
    possiveis,
  };
}

/** Números de "Outros números" que são de processos do cadastro ainda não ligados a este. */
async function possiveisVinculos(processoId: string, outros: unknown, ligados: Set<string>) {
  const cnjs = cnjsDosOutrosNumeros(outros);
  if (!cnjs.length) return [];
  const { data, error } = await db().from("proc_processos").select(COLUNAS_PROCESSO).in("cnj", cnjs.map(mascararCnj));
  if (error) falhou("procurar os outros números no cadastro", error);
  return ((data ?? []) as Linha[])
    .filter((linha) => linha.id !== processoId && !ligados.has(linha.id as string))
    .map((linha) => ({ numero: linha.cnj as string, processo: paraProcesso(linha) }));
}

/** O processo pelo número digitado (CNJ com ou sem máscara, ou a CI). */
async function processoPeloNumero(numero: unknown): Promise<string> {
  const lido = typeof numero === "string" ? numeroDaBusca(numero) : null;
  if (!lido) throw new ProcessosError("Informe o número do processo (CNJ completo ou a CI).", 400);
  const consulta = db().from("proc_processos").select("id").limit(2);
  const { data, error } = await ("cnj" in lido ? consulta.eq("cnj", mascararCnj(lido.cnj)) : consulta.eq("ci", lido.ci));
  if (error) falhou("procurar o processo", error);
  if (!data?.length) throw new ProcessosError("Nenhum processo do cadastro com esse número.", 404);
  if (data.length > 1) throw new ProcessosError("Mais de um processo com esse número: use o CNJ completo.", 409);
  return data[0].id as string;
}

async function situacaoDe(id: string): Promise<{ temPrincipal: boolean; temVinculados: boolean }> {
  const { data, error } = await db().from("proc_vinculos").select("principal_id, vinculado_id").or(`principal_id.eq.${id},vinculado_id.eq.${id}`);
  if (semTabela(error)) throw new ProcessosError("Os vínculos ainda não estão disponíveis: falta atualizar o banco.", 503);
  if (error) falhou("conferir os vínculos", error);
  return { temPrincipal: (data ?? []).some((linha) => linha.vinculado_id === id), temVinculados: (data ?? []).some((linha) => linha.principal_id === id) };
}

const rotuloDoProcesso = (processo: ProcessoDoVinculo | undefined) => processo?.cnj ?? (processo?.ci ? `CI ${processo.ci}` : "processo");

/**
 * Liga este processo a outro, pelo número. `papel` diz o que o OUTRO é: "principal" (este é o recurso/incidente dele)
 * ou "vinculado" (o outro é recurso/incidente deste).
 */
export async function vincular(processoId: string, corpo: Record<string, unknown>, ator: Ator): Promise<VinculosDoProcesso> {
  const dados = dadosDoVinculo(corpo);
  const outroId = typeof corpo.processoId === "string" && /^[0-9a-f-]{36}$/i.test(corpo.processoId) ? corpo.processoId : await processoPeloNumero(corpo.numero);
  if (corpo.papel !== "principal" && corpo.papel !== "vinculado") throw new ProcessosError("Diga se o outro processo é o principal ou o vinculado.", 400);
  const [principalId, vinculadoId] = corpo.papel === "principal" ? [outroId, processoId] : [processoId, outroId];
  await conferirAlvoTrabalhista(ator, { processos: [principalId, vinculadoId] });
  const [doPrincipal, doVinculado] = await Promise.all([situacaoDe(principalId), situacaoDe(vinculadoId)]);
  conferirVinculo({
    principalId,
    vinculadoId,
    principalJaEVinculado: doPrincipal.temPrincipal,
    vinculadoJaTemPrincipal: doVinculado.temPrincipal,
    vinculadoTemVinculados: doVinculado.temVinculados,
  });
  const { error } = await db()
    .from("proc_vinculos")
    .insert({ principal_id: principalId, vinculado_id: vinculadoId, ...dados, criado_por: ator.authUserId, criado_por_nome: ator.nome });
  if (error?.code === "23505") throw new ProcessosError("Este processo já está vinculado a um principal.", 409);
  if (error) falhou("vincular os processos", error);
  const processos = await processosPorId([principalId, vinculadoId]);
  const descricao = descreverVinculo({ ...dados, partesDoPrincipal: [] });
  await Promise.all([
    registrarNoHistorico(principalId, HISTORICO, null, `Vinculado: ${rotuloDoProcesso(processos.get(vinculadoId))} (${descricao})`, ator),
    registrarNoHistorico(vinculadoId, HISTORICO, null, `Vinculado ao principal ${rotuloDoProcesso(processos.get(principalId))} (${descricao})`, ator),
  ]);
  return vinculosDoProcesso(processoId);
}

async function vinculoExistente(vinculoId: string): Promise<Linha> {
  if (!/^[0-9a-f-]{36}$/i.test(vinculoId)) throw new ProcessosError("Vínculo não encontrado.", 404);
  const { data, error } = await db().from("proc_vinculos").select(COLUNAS_VINCULO).eq("id", vinculoId).maybeSingle();
  if (semTabela(error)) throw new ProcessosError("Os vínculos ainda não estão disponíveis: falta atualizar o banco.", 503);
  if (error) falhou("carregar o vínculo", error);
  if (!data) throw new ProcessosError("Vínculo não encontrado.", 404);
  return data as Linha;
}

/** Muda o tipo, o objeto ou as partes envolvidas. `deProcesso` é a ficha de onde veio (para devolver os vínculos dela). */
export async function alterarVinculo(vinculoId: string, corpo: Record<string, unknown>, ator: Ator): Promise<VinculosDoProcesso> {
  const atual = await vinculoExistente(vinculoId);
  await conferirAlvoTrabalhista(ator, { processos: [atual.principal_id as string, atual.vinculado_id as string] });
  const dados = dadosDoVinculo(corpo);
  const { error } = await db().from("proc_vinculos").update(dados).eq("id", vinculoId);
  if (error) falhou("salvar o vínculo", error);
  const antes = descreverVinculo({ tipo: atual.tipo as TipoVinculo, objeto: texto(atual.objeto), pessoas: null, partesDoPrincipal: [] });
  const depois = descreverVinculo({ ...dados, partesDoPrincipal: [] });
  await registrarNoHistorico(atual.vinculado_id as string, HISTORICO, antes, `Vínculo alterado: ${depois}${dados.pessoas ? ` (${dados.pessoas.length} parte${dados.pessoas.length === 1 ? "" : "s"})` : ""}`, ator);
  return vinculosDoProcesso(origemDaFicha(corpo, atual));
}

export async function desvincular(vinculoId: string, deProcesso: string | null, ator: Ator): Promise<VinculosDoProcesso> {
  const atual = await vinculoExistente(vinculoId);
  await conferirAlvoTrabalhista(ator, { processos: [atual.principal_id as string, atual.vinculado_id as string] });
  const { error } = await db().from("proc_vinculos").delete().eq("id", vinculoId);
  if (error) falhou("desvincular os processos", error);
  const processos = await processosPorId([atual.principal_id as string, atual.vinculado_id as string]);
  await Promise.all([
    registrarNoHistorico(atual.principal_id as string, HISTORICO, rotuloDoProcesso(processos.get(atual.vinculado_id as string)), "Desvinculado", ator),
    registrarNoHistorico(atual.vinculado_id as string, HISTORICO, `Principal ${rotuloDoProcesso(processos.get(atual.principal_id as string))}`, "Desvinculado", ator),
  ]);
  return vinculosDoProcesso(origemDaFicha({ deProcesso }, atual));
}

function origemDaFicha(corpo: Record<string, unknown>, vinculo: Linha): string {
  const de = corpo.deProcesso;
  return typeof de === "string" && (de === vinculo.principal_id || de === vinculo.vinculado_id) ? de : (vinculo.principal_id as string);
}

/** Os vínculos em que os processos indicados são o vinculado, para a carteira. Sem a tabela, nenhum. */
export async function vinculosDaCarteira(ids: string[]): Promise<{ principalId: string; vinculadoId: string; tipo: string; objeto: string | null }[]> {
  const lista: { principalId: string; vinculadoId: string; tipo: string; objeto: string | null }[] = [];
  for (const lote of emLotes(ids, 200)) {
    const { data, error } = await db().from("proc_vinculos").select("principal_id, vinculado_id, tipo, objeto").in("vinculado_id", lote);
    if (semTabela(error)) return [];
    if (error) falhou("carregar os vínculos da carteira", error);
    for (const linha of (data ?? []) as Linha[]) {
      lista.push({ principalId: linha.principal_id as string, vinculadoId: linha.vinculado_id as string, tipo: linha.tipo as string, objeto: texto(linha.objeto) });
    }
  }
  return lista;
}

/** Os processos ligados a este (o principal e os vinculados), para a linha do tempo juntar os andamentos. */
export async function processosLigados(processoId: string): Promise<{ id: string; rotulo: string }[]> {
  const { data, error } = await db().from("proc_vinculos").select("principal_id, vinculado_id, tipo").or(`principal_id.eq.${processoId},vinculado_id.eq.${processoId}`);
  if (semTabela(error)) return [];
  if (error) falhou("carregar os vínculos", error);
  const outros = ((data ?? []) as Linha[]).map((linha) => ({
    id: (linha.principal_id === processoId ? linha.vinculado_id : linha.principal_id) as string,
    tipo: linha.principal_id === processoId ? (linha.tipo as string) : "principal",
  }));
  if (!outros.length) return [];
  const processos = await processosPorId(outros.map((outro) => outro.id));
  return outros.map((outro) => {
    const processo = processos.get(outro.id);
    const nome = rotuloDoProcesso(processo);
    return { id: outro.id, rotulo: outro.tipo === "principal" ? `Principal ${nome}` : `${outro.tipo === "recurso" ? "Recurso" : "Vinculado"} ${nome}` };
  });
}
