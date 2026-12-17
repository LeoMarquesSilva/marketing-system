import "server-only";

import * as XLSX from "xlsx";
import { enfileirarAberturaComTarefas, enfileirarTarefasNaPasta } from "@/lib/pastas/fila-robo-server";
import { pastaDoCnj, tarefasValidadas } from "@/lib/pastas/pedido-server";
import type { TarefaDoPedido } from "@/lib/pastas/tipos";
import {
  capaParaOVios,
  cidadeDoVios,
  ehChaveDaCapa,
  lerCnj,
  materiaDoVios,
  montarCapa,
  valorNaListaDoVios,
  varaNaLista,
  type AjustesDaCapa, type CampoDaCapa, type ChaveDaCapa, type ClienteDoVios,
  type ListasDoVios,
  type VinculoParaOVios,
} from "@/lib/vistagem/capa-abertura";
import { ESPERA_DATAJUD_ROBO_MS, capaDosDados, grupoDoCliente, listasDaCapa, parDoGrupoNaArea, type CapaSemListas } from "@/lib/vistagem/capa-abertura-server";
import { lerConfiguracoes } from "@/lib/vistagem/configuracoes-server";
import { enfileirarSintese, envioSimulado } from "@/lib/vistagem/sama";
import varasDoVios from "@/lib/vistagem/varas-do-vios.json";
import { hojeEmSaoPaulo } from "@/lib/vistagem/server";
import { paraDataVios } from "@/lib/vistagem/agendamento";
import { buscarPastasPorCnj } from "@/lib/vistagem/sioe";
import { ESCRITORIOS, pastaAtiva, type PastaSioe } from "@/lib/vistagem/triagem";
import { linkPastaVios } from "@/lib/vistagem/vios-links";
import { pedirAtualizacoes } from "./autos-server";
import { COLUNAS_SUGESTAO, paraSugestao } from "./autos-server";
import { campoPorChave, textoDoValor } from "./campos";
import { completarCapa } from "./capa-server";
import { classeEhRito } from "./classe";
import { reparticaoAtual, repartirResponsaveis } from "./entrada-responsaveis";
import { SEM_VALOR_NA_CAPA, impedimentoDoEnvio, impedimentosDaCapa, type EnvioDaLinha } from "./entrada-robo";
import { acompanharEntradasNoRobo, gravarEnvio, gravarEnvioNosPrazos, reservarEnvio } from "./entrada-robo-server";
import { subtipoNoVios, sugerirVinculo, tipoNoVios, type LinhaParaVinculo } from "./entrada-vinculos";
import { TIPOS_VINCULO, type TipoVinculo } from "./vinculos";
import { vincular } from "./vinculos-server";
import type { ValorDeCampo } from "./autos-types";
import { decidirSugestao } from "./sugestoes-server";
import {
  areaDaEntrada,
  clienteDoViosParaParte,
  nomesDaParte,
  classeInformativa,
  coresDaFonte,
  estadoDosAutos,
  lerListaDeProcessos,
  lerRegrasDeArea,
  nomeDaCor,
  palavrasDoCliente,
  partesParaAPasta,
  poloDoCliente,
  progressoDosAutos,
  type EstadoDosAutos,
  type LeituraDaLista,
  type LinhaDaLista,
  type ParteDaPasta,
  type PoloCliente,
  type ProgressoDosAutos,
  type RegraDeArea,
} from "./entrada";
import { ProcessosError } from "./errors";
import { criarParte } from "./partes-server";
import { chaveNome } from "./pessoas";
import { observacaoDaTarefa } from "./prazos";
import { contextoDoPrazo, datasDoEnvio, moverPrazosParaArea, opcoesDePrazo, prazosDosProcessos, type PrazoDoProcesso } from "./prazos-server";
import { agendamentoComDataPropria, faltaNaTarefa, levaRevisorDaPasta, pessoasDaTarefa } from "./tarefas";
import { registrarNoHistorico } from "./processos-server";
import { configuracaoDoSaneamento } from "./saneamento-config-server";
import { db, emLotes, falhou, type Ator } from "./server";
import { mascararCnj } from "./tribunais";

type Linha = Record<string, unknown>;
const digitos = (cnj: unknown) => String(cnj ?? "").replace(/\D/g, "");

/* ------------------------------------------------------------------ leitura do arquivo */

export interface ArquivoLido {
  abas: string[];
  aba: string;
  leitura: LeituraDaLista;
}

/** Lê a lista do cliente (xlsx, xls ou csv): a aba pedida ou a primeira com número de processo. */
/** xlsx (zip, "PK") ou xls (OLE, D0 CF 11 E0): o resto é texto (CSV). */
function ehPlanilhaBinaria(arquivo: Uint8Array): boolean {
  return (arquivo[0] === 0x50 && arquivo[1] === 0x4b) || (arquivo[0] === 0xd0 && arquivo[1] === 0xcf && arquivo[2] === 0x11 && arquivo[3] === 0xe0);
}

function textoDoCsv(arquivo: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(arquivo).replace(/^\uFEFF/, "");
  } catch {
    return new TextDecoder("latin1").decode(arquivo);
  }
}

export async function lerArquivoDaLista(arquivo: Uint8Array, aba?: string | null): Promise<ArquivoLido> {
  let wb: XLSX.WorkBook;
  try {
    // CSV chega como texto: lido como UTF-8 (o padrão de hoje); se não for UTF-8 válido, como Latin-1 (Excel antigo).
    // Sem isso o leitor trata os bytes como Latin-1 e "Réu" vira "RÃ©u" (a coluna não é reconhecida).
    const texto = ehPlanilhaBinaria(arquivo) ? null : textoDoCsv(arquivo);
    wb = texto !== null ? XLSX.read(texto, { type: "string" }) : XLSX.read(arquivo, { type: "array" });
  } catch {
    throw new ProcessosError("O arquivo não pôde ser lido como planilha (xlsx, xls ou csv).", 422);
  }
  const linhasDa = (nome: string) => XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nome], { header: 1, raw: true, defval: null });
  const candidatas = aba && wb.SheetNames.includes(aba) ? [aba] : wb.SheetNames;
  for (const nome of candidatas) {
    const leitura = lerListaDeProcessos(linhasDa(nome), await coresDaFonte(arquivo, nome));
    if (leitura.itens.length || candidatas.length === 1) {
      // A cor só tem sentido de verdade com o .xlsx; a leitura sem cor fica "Preto".
      return { abas: wb.SheetNames, aba: nome, leitura };
    }
  }
  return { abas: wb.SheetNames, aba: candidatas[0] ?? "", leitura: lerListaDeProcessos([]) };
}

/* ------------------------------------------------------------------ configuração (regras de área) */

export async function regrasDeAreaDaEntrada(): Promise<RegraDeArea[]> {
  const { data, error } = await db().from("proc_configuracoes").select("valor").eq("chave", "entrada").maybeSingle();
  if (error) console.error("[processos] regras da entrada:", error.message);
  return lerRegrasDeArea((data?.valor as Linha | null)?.regras_area);
}

/* ------------------------------------------------------------------ prévia */

export interface CadastroExistente {
  id: string;
  ci: string | null;
  area: string | null;
  grupo: string | null;
}

async function cadastrosPorCnj(digitos: string[]): Promise<Map<string, CadastroExistente>> {
  const mapa = new Map<string, CadastroExistente>();
  for (const lote of emLotes(digitos, 200)) {
    const { data, error } = await db().from("proc_processos").select("id, ci, area, grupo_cliente, cnj_digitos").in("cnj_digitos", lote);
    if (error) falhou("procurar os processos já cadastrados", error);
    for (const linha of (data ?? []) as Linha[]) {
      const chave = String(linha.cnj_digitos);
      // Mais de um cadastro com o mesmo número: fica o que tem pasta (CI).
      if (mapa.has(chave) && !linha.ci) continue;
      mapa.set(chave, { id: String(linha.id), ci: (linha.ci as string | null) ?? null, area: (linha.area as string | null) ?? null, grupo: (linha.grupo_cliente as string | null) ?? null });
    }
  }
  return mapa;
}

export interface PreviaDaEntrada {
  abas: string[];
  aba: string;
  colunas: LeituraDaLista["colunas"];
  totais: LeituraDaLista["totais"] & { jaCadastrados: number; comPasta: number; ativo: number; passivo: number; semPolo: number };
  avisos: string[];
  /** As primeiras linhas, para a pessoa conferir a leitura. */
  amostra: (Pick<LinhaDaLista, "linha" | "numeroOriginal" | "cnj" | "cnjCorrigido" | "autor" | "reu" | "valorCausa" | "repetidaDe" | "problema"> & { cor: string; polo: PoloCliente | null; jaCadastrado: CadastroExistente | null })[];
}

export async function previaDaEntrada(arquivo: Uint8Array, opcoes: { aba?: string | null; cliente?: string | null; palavras?: string[] | null }): Promise<PreviaDaEntrada> {
  const { abas, aba, leitura } = await lerArquivoDaLista(arquivo, opcoes.aba);
  const existentes = await cadastrosPorCnj([...new Set(leitura.itens.map((item) => item.cnj).filter((cnj): cnj is string => Boolean(cnj)))]);
  const palavras = opcoes.palavras?.length ? opcoes.palavras : opcoes.cliente ? palavrasDoCliente(opcoes.cliente).slice(0, 1) : [];
  const polo = (item: LinhaDaLista) => (palavras.length ? poloDoCliente(palavras, item.autor, item.reu) : null);
  const unicos = leitura.itens.filter((item) => item.cnj && item.repetidaDe === null);
  return {
    abas,
    aba,
    colunas: leitura.colunas,
    totais: {
      ...leitura.totais,
      jaCadastrados: unicos.filter((item) => existentes.has(item.cnj!)).length,
      comPasta: unicos.filter((item) => existentes.get(item.cnj!)?.ci).length,
      ativo: unicos.filter((item) => polo(item) === "ativo").length,
      passivo: unicos.filter((item) => polo(item) === "passivo").length,
      semPolo: unicos.filter((item) => !polo(item)).length,
    },
    avisos: leitura.avisos,
    amostra: leitura.itens.slice(0, 400).map((item) => ({
      linha: item.linha,
      numeroOriginal: item.numeroOriginal,
      cnj: item.cnj,
      cnjCorrigido: item.cnjCorrigido,
      autor: item.autor,
      reu: item.reu,
      valorCausa: item.valorCausa,
      repetidaDe: item.repetidaDe,
      problema: item.problema,
      cor: nomeDaCor(item.cor),
      polo: polo(item),
      jaCadastrado: item.cnj ? existentes.get(item.cnj) ?? null : null,
    })),
  };
}

/* ------------------------------------------------------------------ criação */

export interface DadosDaEntradaNova {
  nome: string;
  grupoCliente: string | null;
  /** Nome do cliente como o VIOS grava (vai para a capa da pasta). */
  cliente: string | null;
  palavrasCliente: string[];
  arquivoNome: string | null;
  aba: string | null;
}

function dadosOriginais(item: LinhaDaLista): Linha {
  return {
    autor: item.autor,
    reu: item.reu,
    cliente: item.cliente,
    contrario: item.contrario,
    valor_causa: item.valorCausa,
    valor_relacao: item.valorRelacao,
    observacao: item.observacao,
    pasta: item.pasta,
    outras: item.outras,
    dv_nao_confere: item.dvNaoConfere || undefined,
  };
}

/**
 * Cria a entrada: grava o lote e as linhas, cria os processos que faltam (origem "orquestrai", sem pasta) e vincula
 * os que já existem. A área vem da regra (sem capa ainda: Cível, marcada como incerta); a capa e os autos refinam.
 * O grupo do cliente entra em "grupos com todas as áreas" do saneamento, para a sincronização do VIOS trazer as
 * pastas quando forem abertas, em qualquer área.
 */
export async function criarEntrada(arquivo: Uint8Array, dados: DadosDaEntradaNova, ator: Ator): Promise<{ id: string; criados: number; vinculados: number; pendencias: number }> {
  if (!dados.nome.trim()) throw new ProcessosError("Dê um nome à entrada (ex.: Cliente X — transferência 12/2026).", 400);
  const { aba, leitura } = await lerArquivoDaLista(arquivo, dados.aba);
  if (!leitura.itens.length) throw new ProcessosError(leitura.avisos[0] ?? "Nenhum processo lido na planilha.", 422);
  const palavras = dados.palavrasCliente.length ? dados.palavrasCliente : dados.cliente ? palavrasDoCliente(dados.cliente).slice(0, 1) : [];
  const regras = await regrasDeAreaDaEntrada();

  const { data: entrada, error } = await db()
    .from("proc_entradas")
    .insert({
      nome: dados.nome.trim().slice(0, 200),
      grupo_cliente: dados.grupoCliente,
      cliente: dados.cliente,
      palavras_cliente: palavras,
      arquivo_nome: dados.arquivoNome,
      aba,
      colunas: leitura.colunas,
      totais: leitura.totais,
      criado_por: ator.authUserId,
      criado_por_nome: ator.nome,
    })
    .select("id")
    .single();
  if (error) falhou("criar a entrada", error);
  const entradaId = String(entrada.id);

  const gravadas = await gravarLinhasDaEntrada(entradaId, leitura, { palavras, grupoCliente: dados.grupoCliente, cliente: dados.cliente, regras, lista: null, base: 0, jaNaEntrada: new Map() });
  if (dados.grupoCliente) await incluirGrupoTodasAreas(dados.grupoCliente);
  try {
    await partesDoClienteNaEntrada(entradaId, ator);
  } catch (erro) {
    console.error("[processos] partes do cliente na entrada:", erro instanceof Error ? erro.message : erro);
  }
  return { id: entradaId, ...gravadas };
}

/**
 * Grava as linhas lidas de uma lista na entrada: cria os processos que faltam (um por CNJ), vincula os que já existem e
 * sugere a área pela regra. `base` desloca o número das linhas (outra lista na mesma entrada) e `lista` guarda de qual
 * arquivo a linha veio; o processo que já está na entrada vira linha repetida.
 */
async function gravarLinhasDaEntrada(
  entradaId: string,
  leitura: LeituraDaLista,
  dados: { palavras: string[]; grupoCliente: string | null; cliente: string | null; regras: RegraDeArea[]; lista: string | null; base: number; jaNaEntrada: Map<string, number> }
): Promise<{ criados: number; vinculados: number; pendencias: number; repetidas: number }> {
  const { palavras, regras } = dados;
  const existentes = await cadastrosPorCnj([...new Set(leitura.itens.map((item) => item.cnj).filter((cnj): cnj is string => Boolean(cnj)))]);
  const processoDe = new Map<string, string>();
  for (const [cnj, cadastro] of existentes) processoDe.set(cnj, cadastro.id);

  // Processos novos: um por CNJ, na primeira linha em que aparece.
  const novos: Linha[] = [];
  for (const item of leitura.itens) {
    if (!item.cnj || item.repetidaDe !== null || processoDe.has(item.cnj)) continue;
    const polo = palavras.length ? poloDoCliente(palavras, item.autor, item.reu) : null;
    const id = crypto.randomUUID();
    processoDe.set(item.cnj, id);
    novos.push({
      id,
      origem: "orquestrai",
      cnj: mascararCnj(item.cnj),
      grupo_cliente: dados.grupoCliente,
      cliente: dados.cliente,
      polo_cliente: polo === "ativo" ? "Ativo" : polo === "passivo" ? "Passivo" : null,
      valor_acao: item.valorCausa,
    });
  }
  for (const lote of emLotes(novos, 200)) {
    const { error: erroNovos } = await db().from("proc_processos").insert(lote);
    if (erroNovos) falhou("criar os processos da entrada", erroNovos);
  }

  const itens: Linha[] = leitura.itens.map((item) => {
    const polo = palavras.length ? poloDoCliente(palavras, item.autor, item.reu) : null;
    const area = item.cnj ? areaDaEntrada({ cnj: item.cnj, polo }, regras) : null;
    const pendencia = !item.cnj
      ? item.problema === "sem_cnj"
        ? "Linha sem número de processo."
        : "Número de processo inválido: confira com o cliente."
      : item.repetidaDe !== null
        ? `Repete o processo da linha ${item.repetidaDe + dados.base}.`
        : item.cnj && dados.jaNaEntrada.has(item.cnj)
          ? `Já está nesta entrada (linha ${dados.jaNaEntrada.get(item.cnj)}).`
          : null;
    return {
      entrada_id: entradaId,
      processo_id: item.cnj ? processoDe.get(item.cnj) ?? null : null,
      linha: item.linha + dados.base,
      cnj: item.cnj ? mascararCnj(item.cnj) : null,
      numero_original: item.numeroOriginal,
      cnj_corrigido: item.cnjCorrigido,
      dados_originais: { ...dadosOriginais(item), ...(dados.lista ? { lista: dados.lista, linha_na_lista: item.linha } : {}) },
      cor: item.cor,
      repetida_de: item.repetidaDe !== null ? item.repetidaDe + dados.base : item.cnj && dados.jaNaEntrada.has(item.cnj) ? dados.jaNaEntrada.get(item.cnj)! : null,
      problema: item.problema,
      area: area?.area ?? null,
      area_origem: area ? "regra" : null,
      area_motivo: area ? `${area.motivo}${area.incerta ? " (sem a classe da capa ainda: conferir)" : ""}` : null,
      polo_cliente: polo,
      situacao: pendencia ? "pendencia" : "a_conferir",
      pendencia,
    };
  });
  for (const lote of emLotes(itens, 300)) {
    const { error: erroItens } = await db().from("proc_entrada_itens").insert(lote);
    if (erroItens) falhou("gravar as linhas da entrada", erroItens);
  }

  return {
    criados: novos.length,
    vinculados: [...existentes.keys()].length,
    pendencias: itens.filter((item) => item.situacao === "pendencia").length,
    repetidas: itens.filter((item) => item.repetida_de !== null).length,
  };
}

/**
 * Inclui outra lista do mesmo cliente numa entrada que já existe (ex.: processos novos depois da transferência): as
 * linhas ganham números depois das que já estão (a partir do próximo milhar) e guardam o nome do arquivo.
 */
export async function incluirNaEntrada(entradaId: string, arquivo: Uint8Array, dados: { aba: string | null; arquivoNome: string }, ator: Ator) {
  const { data: entrada, error } = await db().from("proc_entradas").select("id, grupo_cliente, cliente, palavras_cliente").eq("id", entradaId).maybeSingle();
  if (error) falhou("ler a entrada", error);
  if (!entrada) throw new ProcessosError("Entrada não encontrada.", 404);
  const { leitura } = await lerArquivoDaLista(arquivo, dados.aba);
  if (!leitura.itens.length) throw new ProcessosError(leitura.avisos[0] ?? "Nenhum processo lido na planilha.", 422);
  const { data: linhas, error: erroLinhas } = await db().from("proc_entrada_itens").select("linha, cnj").eq("entrada_id", entradaId).order("linha");
  if (erroLinhas) falhou("ler as linhas da entrada", erroLinhas);
  const jaNaEntrada = new Map<string, number>();
  let maior = 0;
  for (const linha of linhas ?? []) {
    maior = Math.max(maior, Number(linha.linha));
    const digitos = String(linha.cnj ?? "").replace(/\D/g, "");
    if (digitos && !jaNaEntrada.has(digitos)) jaNaEntrada.set(digitos, Number(linha.linha));
  }
  const nomeDaLista = dados.arquivoNome.replace(/\.(xlsx|xlsm|xls|csv)$/i, "");
  // A mesma lista enviada de novo (corrigida): as linhas que já vieram dela são atualizadas, não duplicadas.
  const { data: daMesmaLista, error: erroMesma } = await db()
    .from("proc_entrada_itens")
    .select("id, linha, cnj, processo_id, polo_cliente")
    .eq("entrada_id", entradaId)
    .eq("dados_originais->>lista", nomeDaLista);
  if (erroMesma) falhou("ler as linhas da lista", erroMesma);
  const jaVieram = new Map((daMesmaLista ?? []).map((linha) => [String(linha.cnj ?? "").replace(/\D/g, ""), linha]));
  const palavras = (entrada.palavras_cliente as string[] | null) ?? [];
  let atualizadas = 0;
  if (jaVieram.size) {
    for (const item of leitura.itens) {
      const existente = item.cnj ? jaVieram.get(item.cnj) : undefined;
      if (!existente) continue;
      const polo = palavras.length ? poloDoCliente(palavras, item.autor, item.reu) : null;
      const { error: erroAtualizar } = await db()
        .from("proc_entrada_itens")
        .update({ dados_originais: { ...dadosOriginais(item), lista: nomeDaLista, linha_na_lista: item.linha }, polo_cliente: polo })
        .eq("id", existente.id as string);
      if (erroAtualizar) falhou("atualizar a linha da lista", erroAtualizar);
      if (polo && existente.processo_id) {
        await db().from("proc_processos").update({ polo_cliente: polo === "ativo" ? "Ativo" : "Passivo" }).eq("id", existente.processo_id as string).is("polo_cliente", null);
      }
      atualizadas += 1;
    }
    leitura.itens = leitura.itens.filter((item) => !(item.cnj && jaVieram.has(item.cnj)));
  }
  const base = jaVieram.size ? Math.floor(Math.min(...(daMesmaLista ?? []).map((linha) => Number(linha.linha))) / 1000) * 1000 : (Math.floor(maior / 1000) + 1) * 1000;
  for (const cnj of jaVieram.keys()) jaNaEntrada.delete(cnj);
  const regras = await regrasDeAreaDaEntrada();
  const gravadas = await gravarLinhasDaEntrada(entradaId, leitura, {
    palavras: (entrada.palavras_cliente as string[] | null) ?? [],
    grupoCliente: (entrada.grupo_cliente as string | null) ?? null,
    cliente: (entrada.cliente as string | null) ?? null,
    regras,
    lista: nomeDaLista,
    base,
    jaNaEntrada,
  });
  if (atualizadas) await classificarEntrada(entradaId);
  try {
    await partesDoClienteNaEntrada(entradaId, ator);
  } catch (erro) {
    console.error("[processos] partes do cliente na entrada:", erro instanceof Error ? erro.message : erro);
  }
  return { ...gravadas, atualizadas, primeiraLinha: base + 1 };
}

/** O grupo do cliente novo passa a vir com todas as áreas na sincronização do VIOS (proc_configuracoes "saneamento"). */
async function incluirGrupoTodasAreas(grupo: string): Promise<void> {
  const atual = await configuracaoDoSaneamento({});
  if (atual.gruposTodasAreas.some((item) => item.trim().toLowerCase() === grupo.trim().toLowerCase())) return;
  const { data, error } = await db().from("proc_configuracoes").select("valor").eq("chave", "saneamento").maybeSingle();
  if (error) {
    console.error("[processos] ler o saneamento para incluir o grupo:", error.message);
    return;
  }
  const valor = ((data?.valor as Linha | null) ?? {}) as Linha;
  const grupos = Array.isArray(valor.grupos_todas_areas) ? (valor.grupos_todas_areas as string[]) : [];
  const { error: erroGravar } = await db()
    .from("proc_configuracoes")
    .upsert({ chave: "saneamento", valor: { ...valor, grupos_todas_areas: [...grupos, grupo] } }, { onConflict: "chave" });
  if (erroGravar) console.error("[processos] incluir o grupo em todas as áreas:", erroGravar.message);
}

/* ------------------------------------------------------------------ leitura das entradas */

export interface EntradaResumo {
  id: string;
  nome: string;
  grupoCliente: string | null;
  cliente: string | null;
  arquivoNome: string | null;
  situacao: string;
  criadoPorNome: string | null;
  criadoEm: string;
  itens: number;
  porSituacao: Record<string, number>;
  /** Download dos autos, contado por processo (linhas repetidas e sem processo ficam de fora). */
  autos: ProgressoDosAutos;
}

/** Os autos de cada processo: documentos anexados e o estado pelos pedidos ao robô. */
async function autosDosProcessos(ids: readonly string[]): Promise<Map<string, { documentos: number; estado: EstadoDosAutos }>> {
  const documentos = new Map<string, number>();
  const pedidos = new Map<string, { status: string; criadoEm: string }[]>();
  // Lotes pequenos: o Supabase devolve no máximo 1000 linhas por consulta, e um processo pode ter vários pedidos.
  for (const lote of emLotes([...ids], 100)) {
    const [docs, peds] = await Promise.all([
      db().from("proc_documentos").select("processo_id").in("processo_id", lote),
      db().from("proc_autos_pedidos").select("processo_id, status, criado_em").in("processo_id", lote),
    ]);
    if (docs.error) falhou("ler os autos dos processos", docs.error);
    if (peds.error) falhou("ler os pedidos de autos", peds.error);
    for (const linha of (docs.data ?? []) as Linha[]) documentos.set(String(linha.processo_id), (documentos.get(String(linha.processo_id)) ?? 0) + 1);
    for (const linha of (peds.data ?? []) as Linha[]) {
      const id = String(linha.processo_id);
      pedidos.set(id, [...(pedidos.get(id) ?? []), { status: String(linha.status), criadoEm: String(linha.criado_em) }]);
    }
  }
  return new Map(ids.map((id) => [id, { documentos: documentos.get(id) ?? 0, estado: estadoDosAutos(documentos.get(id) ?? 0, pedidos.get(id) ?? []) }]));
}

/** Sugestões pendentes (da IA lendo os autos e das fontes oficiais) por processo: o que falta conferir na ficha. */
async function sugestoesAConferir(ids: readonly string[]): Promise<Map<string, number>> {
  const contagem = new Map<string, number>();
  for (const lote of emLotes([...ids], 20)) {
    for (let inicio = 0; ; inicio += 1000) {
      const { data, error } = await db().from("proc_sugestoes").select("processo_id").in("processo_id", lote).eq("situacao", "pendente").order("id").range(inicio, inicio + 999);
      if (error) falhou("contar as sugestões a conferir", error);
      for (const linha of (data ?? []) as Linha[]) contagem.set(String(linha.processo_id), (contagem.get(String(linha.processo_id)) ?? 0) + 1);
      if (!data || data.length < 1000) break;
    }
  }
  return contagem;
}

export async function listarEntradas(): Promise<EntradaResumo[]> {
  const { data, error } = await db()
    .from("proc_entradas")
    .select("id, nome, grupo_cliente, cliente, arquivo_nome, situacao, criado_por_nome, created_at, itens:proc_entrada_itens(situacao, processo_id, repetida_de)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) falhou("listar as entradas", error);
  type ItemDoResumo = { situacao: string; processo_id: string | null; repetida_de: number | null };
  const processosDe = (itens: ItemDoResumo[]) => [...new Set(itens.filter((item) => item.processo_id && item.repetida_de === null).map((item) => item.processo_id as string))];
  const linhas = (data ?? []) as Linha[];
  const autos = await autosDosProcessos([...new Set(linhas.flatMap((linha) => processosDe((linha.itens as ItemDoResumo[] | null) ?? [])))]);
  return linhas.map((linha) => {
    const itens = (linha.itens as ItemDoResumo[] | null) ?? [];
    const porSituacao: Record<string, number> = {};
    for (const item of itens) porSituacao[item.situacao] = (porSituacao[item.situacao] ?? 0) + 1;
    return {
      id: String(linha.id),
      nome: String(linha.nome),
      grupoCliente: (linha.grupo_cliente as string | null) ?? null,
      cliente: (linha.cliente as string | null) ?? null,
      arquivoNome: (linha.arquivo_nome as string | null) ?? null,
      situacao: String(linha.situacao),
      criadoPorNome: (linha.criado_por_nome as string | null) ?? null,
      criadoEm: String(linha.created_at),
      itens: itens.length,
      porSituacao,
      autos: progressoDosAutos(processosDe(itens).map((id) => autos.get(id)?.estado ?? "sem_pedido")),
    };
  });
}

export interface ItemDaEntrada {
  id: string;
  linha: number;
  processoId: string | null;
  cnj: string | null;
  numeroOriginal: string | null;
  cnjCorrigido: boolean;
  dadosOriginais: Linha;
  cor: string;
  repetidaDe: number | null;
  problema: string | null;
  classe: string | null;
  assuntos: string[];
  area: string | null;
  areaOrigem: "regra" | "ia" | "manual" | null;
  areaMotivo: string | null;
  areaConfirmadaPorNome: string | null;
  areaConfirmadaEm: string | null;
  polo: PoloCliente | null;
  situacao: "a_conferir" | "conferido" | "pendencia";
  pendencia: string | null;
  envio: Linha | null;
  pedidoPastaId: string | null;
  /** Do cadastro do processo. */
  processo: {
    ci: string | null;
    acao: string | null;
    tribunal: string | null;
    orgao: string | null;
    cidade: string | null;
    uf: string | null;
    valorAcao: number | null;
    ultimoAndamento: string | null;
    ultimoAndamentoData: string | null;
    datajudConsultadoEm: string | null;
    datajudErro: string | null;
  } | null;
  /**
   * A pasta que o processo já tem no VIOS (base do SIOE, pelo CNJ): com ela o robô não abre outra, só lança as tarefas.
   * null = sem pasta (ou o SIOE não respondeu: `pastaViosErro`).
   */
  pastaVios: { ci: string; area: string | null; cliente: string | null; situacao: string | null; advogado: string | null; ativa: boolean; outras: number } | null;
  /** Campos de transferência (proc_entrada_dados). */
  dados: Linha | null;
  autos: { documentos: number; pedidoAberto: boolean; estado: EstadoDosAutos };
  /** Sugestões pendentes na ficha do processo (campos da entrada, síntese, partes...), à espera de quem confere. */
  sugestoesAConferir: number;
  /** A leitura de entrada pela IA (etapa 3, ou automática quando os autos chegam); null = ainda não lida. */
  leitura: { lidoEm: string; erro: string | null; prazos: number; sugestoes: number; aviso: string | null } | null;
  prazos: PrazoDoProcesso[];
  /** O processo principal deste (recurso, incidente, cumprimento, dependente): o vínculo gravado ou o sugerido. */
  vinculo: VinculoDaLinha | null;
}

export interface VinculoDaLinha {
  /** CNJ do principal, com máscara. */
  principal: string;
  /** A linha da entrada do principal, quando ele está na mesma lista. */
  linhaDoPrincipal: number | null;
  tipo: TipoVinculo;
  motivo: string;
  /** Já gravado nos vínculos do cadastro (não é só sugestão). */
  confirmado: boolean;
  /** A pasta do principal no VIOS (CI), para o robô ligar a pasta nova a ela. */
  pastaDoPrincipal: string | null;
}

/** "Outros números" de cada processo: os do cadastro e os que a IA leu nos autos (sugestões ainda não decididas). */
async function outrosNumerosDosProcessos(ids: string[]): Promise<Map<string, unknown[]>> {
  const mapa = new Map<string, unknown[]>();
  const juntar = (id: string, valor: unknown) => {
    if (valor === null || valor === undefined || valor === "") return;
    mapa.set(id, [...(mapa.get(id) ?? []), ...(Array.isArray(valor) ? valor : [valor])]);
  };
  for (const lote of emLotes(ids, 200)) {
    const [processos, sugestoes] = await Promise.all([
      db().from("proc_processos").select("id, outros_numeros").in("id", lote),
      db().from("proc_sugestoes").select("processo_id, valor").in("processo_id", lote).eq("campo", "outros_numeros").eq("situacao", "pendente"),
    ]);
    if (processos.error) falhou("ler os outros números", processos.error);
    if (sugestoes.error) falhou("ler os outros números sugeridos", sugestoes.error);
    for (const linha of processos.data ?? []) juntar(String(linha.id), linha.outros_numeros);
    for (const linha of sugestoes.data ?? []) juntar(String(linha.processo_id), (linha.valor as { valor?: unknown } | null)?.valor);
  }
  return mapa;
}

/** Os vínculos já gravados no cadastro em que o processo é o vinculado: o CNJ do principal (dígitos) e o tipo. */
async function principaisGravados(ids: string[]): Promise<Map<string, { principal: string; tipo: TipoVinculo }>> {
  const mapa = new Map<string, { principal: string; tipo: TipoVinculo }>();
  const ligacoes: Linha[] = [];
  for (const lote of emLotes(ids, 200)) {
    const { data, error } = await db().from("proc_vinculos").select("vinculado_id, principal_id, tipo").in("vinculado_id", lote);
    if (error) {
      if (/proc_vinculos/i.test(error.message)) return mapa;
      falhou("ler os vínculos", error);
    }
    ligacoes.push(...((data ?? []) as Linha[]));
  }
  const cnjs = new Map<string, string>();
  for (const lote of emLotes([...new Set(ligacoes.map((linha) => String(linha.principal_id)))], 200)) {
    const { data, error } = await db().from("proc_processos").select("id, cnj").in("id", lote);
    if (error) falhou("ler os processos principais", error);
    for (const linha of data ?? []) if (linha.cnj) cnjs.set(String(linha.id), digitos(linha.cnj));
  }
  for (const linha of ligacoes) {
    const principal = cnjs.get(String(linha.principal_id));
    if (principal) mapa.set(String(linha.vinculado_id), { principal, tipo: linha.tipo as TipoVinculo });
  }
  return mapa;
}

/**
 * O vínculo de cada linha da entrada com o processo principal: o já gravado nos vínculos do cadastro ou o sugerido pela
 * classe e pelos números de outros processos lidos nos autos (`sugerirVinculo`), com a pasta do principal no VIOS.
 */
async function vinculosDasLinhas(itens: Linha[], pastasConhecidas?: Map<string, PastaSioe[]>, soDoItem?: string): Promise<Map<string, VinculoDaLinha>> {
  const todos = itens.filter((item) => item.processo_id && item.cnj && item.repetida_de === null);
  // Na conferência de uma linha, só ela é lida (as outras servem de mapa da entrada).
  const validos = soDoItem ? todos.filter((item) => String(item.id) === soDoItem) : todos;
  const ids = [...new Set(validos.map((item) => String(item.processo_id)))];
  const resultado = new Map<string, VinculoDaLinha>();
  if (!ids.length) return resultado;
  const entrada = new Map<string, LinhaParaVinculo>(todos.map((item) => [digitos(item.cnj), { cnj: digitos(item.cnj), linha: Number(item.linha), classe: (item.classe as string | null) ?? null }]));
  const [outros, gravados] = await Promise.all([outrosNumerosDosProcessos(ids), principaisGravados(ids)]);
  const porItem = new Map<string, Omit<VinculoDaLinha, "pastaDoPrincipal">>();
  for (const item of validos) {
    const processoId = String(item.processo_id);
    const gravado = gravados.get(processoId);
    if (gravado) {
      porItem.set(String(item.id), { principal: gravado.principal, linhaDoPrincipal: entrada.get(gravado.principal)?.linha ?? null, tipo: gravado.tipo, motivo: "Vínculo gravado no cadastro.", confirmado: true });
      continue;
    }
    const sugestao = sugerirVinculo(entrada.get(digitos(item.cnj)) as LinhaParaVinculo, outros.get(processoId) ?? [], entrada);
    if (sugestao) porItem.set(String(item.id), { ...sugestao, confirmado: false });
  }
  const pastas = new Map(pastasConhecidas ?? []);
  const faltam = [...new Set([...porItem.values()].map((vinculo) => vinculo.principal))].filter((cnj) => !pastas.has(cnj));
  if (faltam.length) {
    for (const [cnj, lista] of await buscarPastasPorCnj(faltam).catch(() => new Map<string, PastaSioe[]>())) pastas.set(cnj, lista);
  }
  for (const [itemId, vinculo] of porItem) {
    const lista = pastas.get(vinculo.principal) ?? [];
    const pasta = lista.find(pastaAtiva) ?? lista[0] ?? null;
    resultado.set(itemId, { ...vinculo, principal: mascararCnj(vinculo.principal), pastaDoPrincipal: pasta ? String(pasta.ci) : null });
  }
  return resultado;
}

export interface EntradaDetalhe extends Omit<EntradaResumo, "itens" | "porSituacao" | "autos"> {
  palavrasCliente: string[];
  aba: string | null;
  totais: Linha;
  itens: ItemDaEntrada[];
  areas: string[];
  /** O SIOE (espelho do VIOS) não respondeu: não dá para dizer quais já têm pasta. */
  pastaViosErro: string | null;
}

const COLUNAS_ITEM =
  "id, linha, processo_id, cnj, numero_original, cnj_corrigido, dados_originais, cor, repetida_de, problema, classe, assuntos, area, area_origem, area_motivo, area_confirmada_por_nome, area_confirmada_em, polo_cliente, situacao, pendencia, envio, pedido_pasta_id, lido_em, leitura";

async function lerItens(entradaId: string): Promise<Linha[]> {
  const itens: Linha[] = [];
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await db().from("proc_entrada_itens").select(COLUNAS_ITEM).eq("entrada_id", entradaId).order("linha").range(inicio, inicio + 999);
    if (error) falhou("ler as linhas da entrada", error);
    itens.push(...((data ?? []) as Linha[]));
    if (!data || data.length < 1000) break;
  }
  return itens;
}

export async function detalharEntrada(id: string): Promise<EntradaDetalhe> {
  const { data: entrada, error } = await db().from("proc_entradas").select("*").eq("id", id).maybeSingle();
  if (error) falhou("ler a entrada", error);
  if (!entrada) throw new ProcessosError("Entrada não encontrada.", 404);
  const itens = await lerItens(id);
  const ids = [...new Set(itens.map((item) => item.processo_id as string | null).filter((valor): valor is string => Boolean(valor)))];
  const processos = new Map<string, Linha>();
  const dados = new Map<string, Linha>();
  for (const lote of emLotes(ids, 200)) {
    const [p, d] = await Promise.all([
      db().from("proc_processos").select("id, ci, acao, orgao_julgador, cidade, uf, valor_acao, ultimo_andamento_texto, ultimo_andamento_data, datajud_consultado_em, datajud_erro").in("id", lote),
      db().from("proc_entrada_dados").select("*").in("processo_id", lote),
    ]);
    if (p.error) falhou("ler os processos da entrada", p.error);
    if (d.error) falhou("ler os dados de transferência", d.error);
    for (const linha of (p.data ?? []) as Linha[]) processos.set(String(linha.id), linha);
    for (const linha of (d.data ?? []) as Linha[]) dados.set(String(linha.processo_id), linha);
  }
  let pastaViosErro: string | null = null;
  const [autos, prazos, aConferir, pastas] = await Promise.all([
    autosDosProcessos(ids),
    prazosDosProcessos(ids),
    sugestoesAConferir(ids),
    buscarPastasPorCnj(itens.map((item) => digitos(item.cnj))).catch((erro: unknown) => {
      pastaViosErro = erro instanceof Error ? erro.message : String(erro);
      return new Map<string, PastaSioe[]>();
    }),
  ]);
  const vinculos = await vinculosDasLinhas(itens, pastas).catch((erro: unknown) => {
    console.error("[processos] vínculos da entrada:", erro instanceof Error ? erro.message : erro);
    return new Map<string, VinculoDaLinha>();
  });
  const pastaDoItem = (cnj: unknown): ItemDaEntrada["pastaVios"] => {
    const lista = pastas.get(digitos(cnj)) ?? [];
    const pasta = lista.find(pastaAtiva) ?? lista[0];
    if (!pasta) return null;
    return { ci: pasta.ci, area: pasta.area, cliente: pasta.cliente, situacao: pasta.situacao, advogado: pasta.advogadoResponsavel, ativa: pastaAtiva(pasta), outras: lista.length - 1 };
  };
  const texto = (linha: Linha | undefined, chave: string) => (linha?.[chave] as string | null | undefined) ?? null;
  return {
    id: String(entrada.id),
    nome: String(entrada.nome),
    grupoCliente: entrada.grupo_cliente ?? null,
    cliente: entrada.cliente ?? null,
    arquivoNome: entrada.arquivo_nome ?? null,
    situacao: String(entrada.situacao),
    criadoPorNome: entrada.criado_por_nome ?? null,
    criadoEm: String(entrada.created_at),
    palavrasCliente: (entrada.palavras_cliente as string[] | null) ?? [],
    aba: entrada.aba ?? null,
    totais: (entrada.totais as Linha | null) ?? {},
    areas: [...ESCRITORIOS],
    pastaViosErro,
    itens: itens.map((item) => {
      const processoId = (item.processo_id as string | null) ?? null;
      const processo = processoId ? processos.get(processoId) : undefined;
      return {
        id: String(item.id),
        linha: Number(item.linha),
        processoId,
        cnj: texto(item, "cnj"),
        numeroOriginal: texto(item, "numero_original"),
        cnjCorrigido: item.cnj_corrigido === true,
        dadosOriginais: (item.dados_originais as Linha | null) ?? {},
        cor: nomeDaCor(texto(item, "cor")),
        repetidaDe: (item.repetida_de as number | null) ?? null,
        problema: texto(item, "problema"),
        classe: texto(item, "classe"),
        assuntos: (item.assuntos as string[] | null) ?? [],
        area: texto(item, "area"),
        areaOrigem: (item.area_origem as ItemDaEntrada["areaOrigem"]) ?? null,
        areaMotivo: texto(item, "area_motivo"),
        areaConfirmadaPorNome: texto(item, "area_confirmada_por_nome"),
        areaConfirmadaEm: texto(item, "area_confirmada_em"),
        polo: (item.polo_cliente as PoloCliente | null) ?? null,
        situacao: item.situacao as ItemDaEntrada["situacao"],
        pendencia: texto(item, "pendencia"),
        envio: (item.envio as Linha | null) ?? null,
        pedidoPastaId: texto(item, "pedido_pasta_id"),
        processo: processo
          ? {
              ci: texto(processo, "ci"),
              acao: texto(processo, "acao"),
              tribunal: null,
              orgao: texto(processo, "orgao_julgador"),
              cidade: texto(processo, "cidade"),
              uf: texto(processo, "uf"),
              valorAcao: (processo.valor_acao as number | null) ?? null,
              ultimoAndamento: texto(processo, "ultimo_andamento_texto"),
              ultimoAndamentoData: texto(processo, "ultimo_andamento_data"),
              datajudConsultadoEm: texto(processo, "datajud_consultado_em"),
              datajudErro: texto(processo, "datajud_erro"),
            }
          : null,
        pastaVios: pastaDoItem(item.cnj),
        dados: processoId ? dados.get(processoId) ?? null : null,
        sugestoesAConferir: processoId ? aConferir.get(processoId) ?? 0 : 0,
        leitura: (() => {
          const lidoEm = texto(item, "lido_em");
          if (!lidoEm) return null;
          const leitura = (item.leitura as Linha | null) ?? {};
          const valor = (chave: string) => (typeof leitura[chave] === "string" ? (leitura[chave] as string) : null);
          return { lidoEm, erro: valor("erro"), prazos: Number(leitura.prazos ?? 0), sugestoes: Number(leitura.sugestoes ?? 0), aviso: valor("aviso") };
        })(),
        autos: (() => {
          const doProcesso = processoId ? autos.get(processoId) : undefined;
          const estado = doProcesso?.estado ?? "sem_pedido";
          return { documentos: doProcesso?.documentos ?? 0, pedidoAberto: estado === "na_fila", estado };
        })(),
        prazos: processoId ? prazos.get(processoId) ?? [] : [],
        vinculo: vinculos.get(String(item.id)) ?? null,
      };
    }),
  };
}

/* ------------------------------------------------------------------ capa e área */

async function lerItem(itemId: string): Promise<Linha> {
  const { data, error } = await db().from("proc_entrada_itens").select(`${COLUNAS_ITEM}, entrada_id`).eq("id", itemId).maybeSingle();
  if (error) falhou("ler a linha da entrada", error);
  if (!data) throw new ProcessosError("Linha da entrada não encontrada.", 404);
  return data as Linha;
}

/** Quantas capas a entrada consulta ao mesmo tempo: o DataJud é lento (dezenas de segundos) e recusa rajadas. */
const CAPAS_EM_PARALELO = 2;

/**
 * Completa a capa pelo DataJud das linhas ainda não consultadas (classe nula) e reaplica a regra da área. Consulta em
 * paralelo, poucas por vez; não começa outra depois do limite de tempo (a tela repete a rodada enquanto houver
 * restantes). Sem o processo no DataJud, a classe fica vazia (consultada) e a linha ganha a pendência: não volta a ser
 * consultada a cada rodada. Com o DataJud fora do ar ou recusando (tempo esgotado, 429), a linha continua a consultar
 * e a rodada para na hora (`indisponivel`), para não insistir.
 */
export async function completarCapasDaEntrada(
  entradaId: string,
  limiteMs = 45_000
): Promise<{ feitos: number; semDataJud: number; restantes: number; indisponivel: string | null }> {
  const inicio = Date.now();
  // Ainda não consultadas, ou consultadas quando o DataJud estava fora do ar (essas voltam para a fila).
  const falhaDoDataJud = (item: Linha) => item.classe === "" && /^(Não foi possível consultar o DataJud|Capa:)/.test(String(item.pendencia ?? ""));
  const itens = (await lerItens(entradaId)).filter((item) => item.processo_id && item.repetida_de === null && (item.classe === null || falhaDoDataJud(item)));
  const regras = await regrasDeAreaDaEntrada();
  let feitos = 0;
  let semDataJud = 0;
  let proximo = 0;
  let indisponivel: string | null = null;

  async function umaCapa(item: Linha): Promise<boolean> {
    try {
      const capa = await completarCapa(String(item.processo_id));
      if (capa.falhou) {
        // DataJud fora do ar: a linha fica para depois (classe nula), com o motivo à vista.
        indisponivel = capa.aviso;
        await db().from("proc_entrada_itens").update({ pendencia: `${capa.aviso} Tente as capas de novo mais tarde.` }).eq("id", item.id as string);
        return false;
      }
      if (!capa.achou) semDataJud += 1;
      const patch: Linha = { classe: capa.classe ?? "", assuntos: capa.assuntos ?? [] };
      if (item.area_origem !== "manual" && item.area_origem !== "ia" && !item.area_confirmada_em) {
        const area = areaDaEntrada({ cnj: item.cnj as string, classe: capa.classe, assuntos: capa.assuntos, polo: (item.polo_cliente as PoloCliente | null) ?? null }, regras);
        patch.area = area.area;
        patch.area_origem = "regra";
        patch.area_motivo = `${area.motivo}${capa.classe ? ` Classe: ${capa.classe}.` : ""}${area.incerta ? " (conferir)" : ""}`;
      }
      if (!capa.achou) patch.pendencia = capa.aviso ?? "O DataJud não tem o processo: a capa e os autos vêm do robô ou à mão.";
      else if (/DataJud|^Capa:/.test(String(item.pendencia ?? ""))) patch.pendencia = null;
      const { error } = await db().from("proc_entrada_itens").update(patch).eq("id", item.id as string);
      if (error) falhou("gravar a capa da linha da entrada", error);
    } catch (erro) {
      // Um processo que falha não para a rodada: fica com o motivo (a capa pode ser completada pela ficha).
      const { error } = await db()
        .from("proc_entrada_itens")
        .update({ classe: "", pendencia: `Capa: ${erro instanceof Error ? erro.message : String(erro)}` })
        .eq("id", item.id as string);
      if (error) console.error("[processos] capa da entrada:", error.message);
    }
    return true;
  }

  async function trabalhador() {
    while (proximo < itens.length && !indisponivel && Date.now() - inicio <= limiteMs) {
      const item = itens[proximo];
      proximo += 1;
      if (await umaCapa(item)) feitos += 1;
    }
  }

  await Promise.all(Array.from({ length: Math.min(CAPAS_EM_PARALELO, itens.length) }, () => trabalhador()));
  return { feitos, semDataJud, restantes: Math.max(itens.length - feitos, 0), indisponivel };
}

/**
 * A classe que o robô leu no Jus.br junto com os autos completa a linha da entrada que ficou sem a capa do DataJud
 * (fora do ar, ou sem o processo) e refina a área sugerida. Linha com classe do DataJud, área escolhida por pessoa
 * ou pela IA, ou já confirmada, não muda.
 */
export async function classeDoJusbrNaEntrada(processoId: string, classe: string | null | undefined): Promise<number> {
  return classeNaEntrada(processoId, classe, "Jus.br");
}

/**
 * A classe que veio de outra fonte que não o DataJud (a capa do Jus.br junto com os autos, ou a leitura dos autos
 * pela IA) completa as linhas da entrada do processo que estão sem classe e refina a área sugerida pela regra.
 */
export async function classeNaEntrada(processoId: string, classe: string | null | undefined, fonte: string): Promise<number> {
  const nome = classe?.trim();
  if (!nome || !classeInformativa(nome)) return 0;
  const { data, error } = await db()
    .from("proc_entrada_itens")
    .select("id, cnj, classe, assuntos, polo_cliente, area_origem, area_confirmada_em, pendencia")
    .eq("processo_id", processoId)
    .is("repetida_de", null);
  if (error) falhou("ler as linhas da entrada do processo", error);
  const itens = ((data ?? []) as Linha[]).filter((item) => !classeInformativa(item.classe as string | null));
  if (!itens.length) return 0;
  const regras = await regrasDeAreaDaEntrada();
  for (const item of itens) {
    const patch: Linha = { classe: nome };
    if (item.cnj && item.area_origem !== "manual" && item.area_origem !== "ia" && !item.area_confirmada_em) {
      const area = areaDaEntrada({ cnj: item.cnj as string, classe: nome, assuntos: (item.assuntos as string[] | null) ?? [], polo: (item.polo_cliente as PoloCliente | null) ?? null }, regras);
      patch.area = area.area;
      patch.area_origem = "regra";
      patch.area_motivo = `${area.motivo} Classe (${fonte}): ${nome}.${area.incerta ? " (conferir)" : ""}`;
    }
    if (/DataJud|^Capa:/.test(String(item.pendencia ?? ""))) patch.pendencia = null;
    const { error: erro } = await db().from("proc_entrada_itens").update(patch).eq("id", item.id as string);
    if (erro) falhou("gravar a classe na entrada", erro);
  }
  return itens.length;
}

/** Reaplica as regras de área (configuração atual) nas linhas cuja área não foi escolhida por pessoa nem pela IA. */
export async function classificarEntrada(entradaId: string): Promise<{ alteradas: number }> {
  const regras = await regrasDeAreaDaEntrada();
  let alteradas = 0;
  for (const item of await lerItens(entradaId)) {
    if (!item.cnj || item.area_origem === "manual" || item.area_origem === "ia" || item.area_confirmada_em) continue;
    const area = areaDaEntrada({ cnj: item.cnj as string, classe: (item.classe as string | null) || null, assuntos: (item.assuntos as string[] | null) ?? [], polo: (item.polo_cliente as PoloCliente | null) ?? null }, regras);
    if (area.area === item.area) continue;
    const classe = (item.classe as string | null) || null;
    const motivo = `${area.motivo}${classe ? ` Classe: ${classe}.` : ""}${area.incerta ? " (conferir)" : ""}`;
    const { error } = await db().from("proc_entrada_itens").update({ area: area.area, area_origem: "regra", area_motivo: motivo }).eq("id", item.id as string);
    if (error) falhou("reclassificar a linha", error);
    alteradas += 1;
  }
  return { alteradas };
}

/**
 * Confirma a área de uma ou mais linhas (a sugerida ou outra escolhida). Processo sem pasta (criado pela entrada)
 * recebe a área no cadastro; processo que já tem pasta no VIOS fica com a área de lá (a troca de área é no VIOS).
 */
export async function confirmarArea(itemIds: string[], area: string | null, ator: Ator): Promise<{ confirmadas: number; semBase: number }> {
  if (area && !(ESCRITORIOS as readonly string[]).includes(area)) throw new ProcessosError("Área fora da lista do VIOS.", 400);
  let confirmadas = 0;
  let semBase = 0;
  const agora = new Date().toISOString();
  for (const itemId of itemIds.slice(0, 500)) {
    const item = await lerItem(itemId);
    // "Confirmar a sugerida" não vale para a linha sem classe: ali a regra deixou Cível por falta de base, não decidiu.
    if (area === null && item.area_origem === "regra" && !item.classe) {
      semBase += 1;
      continue;
    }
    const escolhida = area ?? (item.area as string | null);
    if (!escolhida || !item.processo_id) continue;
    const manual = area !== null && area !== item.area;
    const { error } = await db()
      .from("proc_entrada_itens")
      .update({
        area: escolhida,
        ...(manual ? { area_origem: "manual", area_motivo: `Escolhida por ${ator.nome ?? "a equipe"}.` } : {}),
        area_confirmada_por: ator.authUserId,
        area_confirmada_por_nome: ator.nome,
        area_confirmada_em: agora,
      })
      .eq("id", itemId);
    if (error) falhou("confirmar a área", error);
    const { data: processo } = await db().from("proc_processos").select("ci, area").eq("id", item.processo_id as string).maybeSingle();
    if (processo && !processo.ci && processo.area !== escolhida) {
      const { error: erroArea } = await db().from("proc_processos").update({ area: escolhida }).eq("id", item.processo_id as string).is("ci", null);
      if (erroArea) falhou("gravar a área no processo", erroArea);
      await registrarNoHistorico(String(item.processo_id), "area", (processo.area as string | null) ?? null, escolhida, ator);
    }
    // Os prazos em curso seguem a área: a lista de tarefas e o fluxo são os dela.
    await moverPrazosParaArea(String(item.processo_id), escolhida);
    confirmadas += 1;
  }
  return { confirmadas, semBase };
}

/** Situação, pendência e polo de uma linha. */
export async function alterarItem(itemId: string, entrada: { situacao?: unknown; pendencia?: unknown; polo?: unknown }): Promise<void> {
  const patch: Linha = {};
  if (entrada.situacao !== undefined) {
    if (!["a_conferir", "conferido", "pendencia"].includes(String(entrada.situacao))) throw new ProcessosError("Situação inválida.", 400);
    patch.situacao = entrada.situacao;
  }
  if (entrada.pendencia !== undefined) patch.pendencia = typeof entrada.pendencia === "string" && entrada.pendencia.trim() ? entrada.pendencia.trim().slice(0, 1000) : null;
  if (entrada.polo !== undefined) patch.polo_cliente = entrada.polo === "ativo" || entrada.polo === "passivo" ? entrada.polo : null;
  if (!Object.keys(patch).length) return;
  const { error } = await db().from("proc_entrada_itens").update(patch).eq("id", itemId);
  if (error) falhou("alterar a linha da entrada", error);
}

/** Pede os autos de todos os processos da entrada (ou só dos escolhidos) ao robô. */
export async function pedirAutosDaEntrada(entradaId: string, itemIds: string[] | null, ator: Ator) {
  const itens = (await lerItens(entradaId)).filter((item) => item.processo_id && item.repetida_de === null && (!itemIds || itemIds.includes(String(item.id))));
  // Só vão ao robô as linhas com a área confirmada: o custo da leitura pela IA é cobrado da área. As outras voltam
  // para a tela, que pede a confirmação antes.
  const semAreaConfirmada = itens.filter((item) => !item.area_confirmada_em).map((item) => ({ item: String(item.id), linha: Number(item.linha), area: (item.area as string | null) ?? null, semBase: item.area_origem === "regra" && !item.classe }));
  const prontos = itens.filter((item) => item.area_confirmada_em);
  const resultado = await pedirAtualizacoes([...new Set(prontos.map((item) => String(item.processo_id)))].slice(0, 500), ator);
  return { ...resultado, semAreaConfirmada };
}

/* ------------------------------------------------------------------ envio ao robô de agendamento */

export type { EnvioDaLinha } from "./entrada-robo";

/**
 * As tarefas aceitas da linha (Prazo, Providência e Compromisso) que ainda não foram ao robô, com o responsável e o
 * revisor da pasta no que estiver vazio.
 */
async function prazosParaOEnvio(item: Linha, processo: Linha | null): Promise<PrazoDoProcesso[]> {
  const processoId = String(item.processo_id);
  const prazos = ((await prazosDosProcessos([processoId])).get(processoId) ?? []).filter(
    (prazo) => prazo.situacao === "aceito" && !(prazo.envio && ["fila", "feito"].includes(String((prazo.envio as Linha).situacao)))
  );
  // Sem responsável ou revisor no prazo, vão os da pasta (o par definido para a área na entrada).
  const daPasta = { responsavel: (processo?.advogado_responsavel as string | null) ?? null, revisor: primeiroAuxiliar(processo ?? undefined) };
  const area = (item.area as string | null) ?? null;
  const hoje = hojeEmSaoPaulo();
  for (const prazo of prazos) {
    const falta = faltaNaTarefa({ ...prazo, area }, hoje);
    if (falta) throw new ProcessosError(`Tarefa "${prazo.ato}": ${falta}`, 422);
    if (prazo.etiqueta === "PRAZO" && !prazo.dataEnviar) throw new ProcessosError(`Tarefa "${prazo.ato}": o fluxo não tem a data do Enviar.`, 422);
    const pessoas = pessoasDaTarefa({ ...prazo, area }, daPasta);
    if (pessoas.falta) throw new ProcessosError(`Tarefa "${prazo.ato}": ${pessoas.falta}`, 422);
    prazo.responsavel = pessoas.responsavel;
    prazo.revisor = pessoas.revisor;
  }
  return prazos;
}

/** As tarefas aceitas no formato do editor da Vistagem (quem valida é `tarefasValidadas`). */
async function agendamentosDosPrazos(item: Linha, prazos: PrazoDoProcesso[]): Promise<Linha[]> {
  // As datas contam no dia do envio: o Enviar calculado na leitura pode já ter passado (o VIOS contaria o Revisar e o
  // Protocolar a partir de hoje e o Protocolar passaria da fatal).
  const contexto = prazos.length ? await contextoDoPrazo(String(item.processo_id), (item.area as string | null) ?? null) : null;
  const hoje = hojeEmSaoPaulo();
  return prazos.map((prazo) => {
    if (prazo.etiqueta !== "PRAZO") return { ...agendamentoComDataPropria(prazo) };
    const datas = contexto ? datasDoEnvio(contexto, prazo, hoje) : { enviar: prazo.dataEnviar as string, fluxoDatas: [] };
    return {
      etiqueta: "PRAZO",
      tarefa: prazo.tarefaNome ?? prazo.ato,
      tarefaId: prazo.tarefaId,
      data: datas.enviar,
      fluxoDatas: datas.fluxoDatas,
      dataFatal: prazo.dataFatal,
      diasPrazo: prazo.dias,
      contagemPrazo: prazo.contagem,
      origemPrazo: prazo.origem === "ia" ? "sugestao_ia" : "atalho",
      responsavel: prazo.responsavel,
      revisor: prazo.revisor,
      // Sem o cabeçalho: a linha da fila já põe "Entrada do cliente: …" na frente da descrição.
      observacao: observacaoDaTarefa(
        null,
        {
          ato: prazo.ato,
          dataIntimacao: prazo.dataIntimacao,
          formaIntimacao: prazo.formaIntimacao,
          pagina: prazo.pagina,
          trecho: prazo.trecho,
          semManifestacao: prazo.semManifestacao,
          dias: prazo.dias,
          origemDias: prazo.origemDias,
          fundamento: prazo.fundamento,
        },
        { explicacao: prazo.calculo?.explicacao ?? [] }
      ),
    };
  });
}

/** A mensagem do erro com o detalhe de cada campo, quando a validação das tarefas traz. */
function mensagemCompleta(erro: unknown): string {
  const mensagem = erro instanceof Error ? erro.message : String(erro);
  const detalhes = (erro as { erros?: Record<string, string> } | null)?.erros;
  return detalhes ? `${mensagem} ${Object.values(detalhes).join(" ")}` : mensagem;
}

/**
 * Manda a linha direto ao robô de agendamento (16/12/2026; antes virava um pedido na Central de Solicitações do
 * Orquestra): a abertura da pasta, com a capa conferida nas listas do VIOS, e as tarefas aceitas (Prazo, Providência e
 * Compromisso), validadas pela mesma regra da vistagem (lista da área, fluxo, feriados, revisor). Não há publicação: as
 * tarefas levam o motivo na observação. Se o processo já tem pasta no VIOS, só as tarefas vão.
 *
 * O que impede o envio (capa com campo vazio ou fora da lista, prazo sem responsável) para aqui, com o motivo, e nada
 * vai ao robô. `emLote` (o botão que manda várias): o motivo fica gravado na linha.
 */
export async function enviarItemAoRobo(
  itemId: string,
  ator: Ator,
  opcoes: { acao?: string | null; escolhas?: EscolhasDaLinha; vinculo?: VinculoParaOVios | null; emLote?: boolean } = {}
): Promise<EnvioDaLinha> {
  const item = await lerItem(itemId);
  const anterior = (item.envio as EnvioDaLinha | null) ?? null;
  const impedimento = impedimentoDoEnvio(anterior, { conferidoNoVios: opcoes.escolhas?.conferidoNoVios === true });
  if (impedimento) throw new ProcessosError(impedimento, 409);
  try {
    return await prepararEMandar(item, anterior, ator, opcoes);
  } catch (erro) {
    const status = (erro as { status?: number } | null)?.status;
    const mensagem = mensagemCompleta(erro);
    // Outra pessoa mandou no meio: a linha já tem o envio dela.
    if (opcoes.emLote && status !== 409) {
      const envio: EnvioDaLinha = { ...(anterior ?? {}), situacao: "erro", erro: mensagem, enviadoEm: new Date().toISOString(), porNome: ator.nome };
      await reservarEnvio(itemId, anterior, envio).catch((falha: unknown) => console.error("[processos] motivo do envio parado:", mensagemCompleta(falha)));
    }
    throw new ProcessosError(mensagem, status ?? 502);
  }
}

async function prepararEMandar(
  item: Linha,
  anterior: EnvioDaLinha | null,
  ator: Ator,
  opcoes: { acao?: string | null; escolhas?: EscolhasDaLinha; vinculo?: VinculoParaOVios | null }
): Promise<EnvioDaLinha> {
  const itemId = String(item.id);
  const cnj = item.processo_id ? lerCnj(String(item.cnj ?? "")) : null;
  if (!cnj) throw new ProcessosError("A linha não tem processo válido.", 422);
  if (!item.area_confirmada_em) throw new ProcessosError("Confirme a área antes de mandar ao robô.", 422);
  const area = String(item.area ?? "");

  const [{ data: entrada }, processos] = await Promise.all([
    db().from("proc_entradas").select("nome, cliente, grupo_cliente").eq("id", item.entrada_id as string).maybeSingle(),
    processosDasLinhas([String(item.processo_id)]),
  ]);
  const processo = processos.get(String(item.processo_id));
  const escolhas: EscolhasDaLinha = {
    ...(opcoes.escolhas ?? {}),
    cliente: opcoes.escolhas?.cliente?.trim() || (processo?.cliente as string | null) || (entrada?.cliente as string | null) || null,
    acao: opcoes.acao?.trim() || opcoes.escolhas?.acao?.trim() || (processo?.acao as string | null) || null,
    // Em lote, a linha que já foi e voltou leva o que a pessoa tinha preenchido na capa (no diálogo, ele já vem de lá).
    capa: opcoes.escolhas ? opcoes.escolhas.capa : anterior?.capa,
  };
  if (!escolhas.cliente) throw new ProcessosError("Informe o cliente da entrada (nome como no VIOS).", 422);
  if (!escolhas.acao) throw new ProcessosError("Escolha a ação do processo (lista do VIOS) antes de mandar ao robô.", 422);

  const prazos = await prazosParaOEnvio(item, processo ?? null);
  const cabecalho = `Entrada do cliente: ${entrada?.nome ?? ""} (ORQESTRAI, sem publicação)`;
  const pasta = await pastaDoCnj(cnj.digitos);
  const pastaCi = anterior?.pastaCi ?? pasta?.ci ?? null;
  const tarefas: TarefaDoPedido[] = await tarefasValidadas(
    { processo: cnj.digitos, escritorio: area, dataReferencia: null },
    pasta,
    await agendamentosDosPrazos(item, prazos)
  );

  const enviadoEm = new Date().toISOString();
  const base: EnvioDaLinha = {
    situacao: "fila",
    grupo: `entrada:${itemId}:${Date.parse(enviadoEm)}`,
    enviadoEm,
    porNome: ator.nome,
    prazos: prazos.map((prazo) => prazo.id),
    capa: escolhas.capa,
    ...(anterior?.sinteseId ? { sinteseId: anterior.sinteseId } : {}),
  };
  const simulado = envioSimulado() && tarefas.length > 0;
  const entrega = {
    id: itemId,
    cnj: mascararCnj(cnj.digitos),
    escritorio: area,
    solicitante: ator.nome,
    autor: ator.nome ?? "ORQESTRAI",
    tarefas,
    grupo: base.grupo as string,
    cabecalho,
  };

  // Já tem pasta (no VIOS ou aberta por esta linha antes de os prazos falharem): só as tarefas.
  if (pastaCi) {
    const naPasta: EnvioDaLinha = { ...base, pastaCi, linkVios: linkPastaVios(pastaCi) };
    if (!tarefas.length) {
      const feito: EnvioDaLinha = { ...naPasta, situacao: "feito", robo: { situacao: "feito", pastaJaExistia: true } };
      await reservarEnvio(itemId, anterior, feito);
      return feito;
    }
    return entregar(itemId, anterior, naPasta, async () => ({
      robo: { situacao: "fila", enviadoEm, simulado, pastaJaExistia: true, tarefasIds: [await enfileirarTarefasNaPasta(entrega, pastaCi)] },
    }));
  }

  if (!(await lerConfiguracoes()).aberturaPastaReal) {
    throw new ProcessosError("A abertura de pasta pelo robô está desligada (Vistagem › Configurações › Robô).", 409);
  }
  const { campos } = await capaDaLinha(item, processo, (entrada?.grupo_cliente as string | null) ?? null, escolhas, ator, { completarPeloCadastro: true, fresco: true, esperarDataJudMs: ESPERA_DATAJUD_ROBO_MS });
  const capaParada = impedimentosDaCapa(campos);
  if (capaParada) throw new ProcessosError(capaParada, 422);
  const partes = await partesDoProcessoParaAPasta(String(item.processo_id));
  return entregar(itemId, anterior, base, async () => {
    const { aberturaId, tarefasIds, erroDasTarefas } = await enfileirarAberturaComTarefas(entrega, {
      origem: { entradaItemId: itemId },
      capa: capaParaOVios(campos),
      partes: partes.map(({ nome, cpf_cnpj, polo }) => ({ nome, cpf_cnpj, polo })),
      vinculo: opcoes.vinculo ?? null,
      observacaoDoCadastro: `Pasta aberta pelo robô a partir da entrada de clientes "${entrada?.nome ?? ""}", linha ${item.linha}${ator.nome ? ` (pedida por ${ator.nome})` : ""}. Conferir e completar o cadastro: partes, valor da causa e monitoramento.`,
    });
    return { robo: { situacao: "fila", enviadoEm, simulado, aberturaId, tarefasIds }, ...(erroDasTarefas ? { prazosForaDaFila: true } : {}) };
  });
}

/**
 * Reserva a linha, chama a fila do robô e grava os ids. Se a fila recusar, a linha volta como estava (com o motivo na
 * mensagem). Se a gravação dos ids falhar depois de a fila aceitar, a linha continua "na fila": o acompanhamento acha o
 * envio pela chave do grupo.
 */
async function entregar(itemId: string, anterior: EnvioDaLinha | null, reserva: EnvioDaLinha, mandar: () => Promise<Partial<EnvioDaLinha>>): Promise<EnvioDaLinha> {
  await reservarEnvio(itemId, anterior, reserva);
  let envio: EnvioDaLinha;
  try {
    envio = { ...reserva, ...(await mandar()) };
  } catch (erro) {
    const { error } = await db().from("proc_entrada_itens").update({ envio: anterior }).eq("id", itemId).eq("envio->>enviadoEm", reserva.enviadoEm ?? "");
    if (error) console.error("[processos] desfazer a reserva do envio:", error.message);
    throw erro;
  }
  await gravarEnvio(itemId, envio).catch(async (erro: unknown) => {
    console.error("[processos] ids do envio da linha:", mensagemCompleta(erro));
    await gravarEnvioNosPrazos(envio).catch(() => undefined);
  });
  return envio;
}

/**
 * Lê na fila do robô o andamento das linhas da entrada (abertura e agendamentos) e, na pasta que abriu, pede a síntese
 * do processo. Roda ao abrir a entrada; a rodada automática faz o mesmo para todas (`acompanharTodasAsEntradas`).
 */
export async function acompanharEnviosDaEntrada(entradaId: string): Promise<void> {
  await acompanharEntradasNoRobo(entradaId);
  await sinteseNasPastasNovas(entradaId).catch((erro: unknown) => console.error("[processos] síntese da pasta nova:", erro instanceof Error ? erro.message : erro));
}

/** A rodada automática (a mesma que lê os envios da Vistagem): as linhas de todas as entradas que estão com o robô. */
export async function acompanharTodasAsEntradas(): Promise<{ consultadas: number; concluidas: number; erros: number }> {
  const { entradas, ...resumo } = await acompanharEntradasNoRobo();
  for (const entradaId of entradas) {
    await sinteseNasPastasNovas(entradaId).catch((erro: unknown) => console.error("[processos] síntese da pasta nova:", erro instanceof Error ? erro.message : erro));
  }
  return resumo;
}

/**
 * Pasta aberta pela entrada: o resumo do processo (síntese da leitura dos autos, aprovada ou ainda sugerida) vai para
 * a síntese da pasta no VIOS pelo robô, uma vez por linha. A pasta que já existia fica como está.
 */
async function sinteseNasPastasNovas(entradaId: string): Promise<void> {
  const itens = (await lerItens(entradaId)).filter((item) => {
    const envio = item.envio as EnvioDaLinha | null;
    return item.processo_id && envio?.situacao === "feito" && envio.pastaCi && !envio.sinteseId && !envio.robo?.pastaJaExistia;
  });
  for (const item of itens) {
    const envio = item.envio as EnvioDaLinha;
    const texto = await sinteseDoProcesso(String(item.processo_id));
    if (!texto) continue;
    // Reserva antes de pedir: a tela e a rodada automática podem passar aqui ao mesmo tempo.
    const { data: reservada, error: erroReserva } = await db()
      .from("proc_entrada_itens")
      .update({ envio: { ...envio, sinteseId: "pedindo" } })
      .eq("id", item.id as string)
      .is("envio->>sinteseId", null)
      .select("id");
    if (erroReserva) falhou("reservar a síntese da pasta nova", erroReserva);
    if (!reservada?.length) continue;
    const sinteseId = await enfileirarSintese({
      ci: String(envio.pastaCi),
      cnj: (item.cnj as string | null) ?? null,
      texto,
      autor: "ORQESTRAI (entrada de cliente)",
      data: paraDataVios(hojeEmSaoPaulo()),
      simular: false,
      materias: [],
      sistemaTribunal: null,
    }).catch((erro: unknown) => {
      console.error("[processos] síntese da pasta nova:", erro instanceof Error ? erro.message : erro);
      return null;
    });
    const { error } = await db().from("proc_entrada_itens").update({ envio: { ...envio, sinteseId } }).eq("id", item.id as string);
    if (error) falhou("gravar a síntese pedida ao robô", error);
  }
}

/** O resumo do processo: o do cadastro ou, sem ele, o que a leitura dos autos sugeriu. */
async function sinteseDoProcesso(processoId: string): Promise<string | null> {
  const { data, error } = await db().from("proc_processos").select("sintese").eq("id", processoId).maybeSingle();
  if (error) falhou("ler o resumo do processo", error);
  const doCadastro = String(data?.sintese ?? "").trim();
  if (doCadastro) return doCadastro;
  const { data: sugestoes, error: erroSugestao } = await db()
    .from("proc_sugestoes")
    .select("valor")
    .eq("processo_id", processoId)
    .eq("situacao", "pendente")
    .eq("tipo", "campo")
    .eq("campo", "sintese")
    .order("criado_em", { ascending: false })
    .limit(1);
  if (erroSugestao) falhou("ler o resumo sugerido", erroSugestao);
  const sugerido = (sugestoes?.[0]?.valor as { valor?: unknown } | undefined)?.valor;
  return typeof sugerido === "string" && sugerido.trim() ? sugerido.trim() : null;
}

/**
 * O cliente entra como parte do processo, no polo dele, com o nome da lista (autor, se ativo; réu, se passivo). A
 * leitura dos autos só cadastra a parte contrária, e o processo criado pela entrada não tem a parte do cliente que
 * a pasta do VIOS traria. Processo que já tem, no polo do cliente, uma parte com o nome dele fica como está.
 */
export async function partesDoClienteNaEntrada(entradaId: string, ator: Ator, limiteMs = 240_000): Promise<{ incluidas: number; restantes: number }> {
  const inicio = Date.now();
  const itens = (await lerItens(entradaId)).filter((item) => item.processo_id && item.repetida_de === null && (item.polo_cliente === "ativo" || item.polo_cliente === "passivo"));
  let incluidas = 0;
  let restantes = 0;
  for (const item of itens) {
    if (Date.now() - inicio > limiteMs) {
      restantes += 1;
      continue;
    }
    const polo = item.polo_cliente as PoloCliente;
    const originais = (item.dados_originais ?? {}) as Record<string, unknown>;
    const celula = typeof originais[polo === "ativo" ? "autor" : "reu"] === "string" ? (originais[polo === "ativo" ? "autor" : "reu"] as string) : null;
    const nomes = nomesDaParte(celula);
    if (!nomes.length) continue;
    const processoId = item.processo_id as string;
    const { data: partes, error: erroPartes } = await db().from("proc_partes").select("polo, papel, pessoa_id, pessoa:proc_pessoas(nome)").eq("processo_id", processoId).eq("polo", polo).eq("papel", "parte");
    if (erroPartes) falhou("ler as partes do processo", erroPartes);
    const nomesNoPolo = (partes ?? []).map((parte) => {
      const pessoa = (Array.isArray(parte.pessoa) ? parte.pessoa[0] : parte.pessoa) as { nome?: string } | null;
      return semAcentoMinusculo(pessoa?.nome ?? "");
    });
    // Uma versão anterior incluiu a célula inteira ("A Ltda e B Ltda") como uma parte só: ela vira a primeira empresa.
    if (nomes.length > 1 && celula) {
      const inteira = semAcentoMinusculo(celula);
      const indice = nomesNoPolo.indexOf(inteira);
      const parte = indice >= 0 ? (partes ?? [])[indice] : null;
      if (parte?.pessoa_id) {
        const { error: erroNome } = await db().from("proc_pessoas").update({ nome: nomes[0], nome_chave: chaveNome(nomes[0]) }).eq("id", parte.pessoa_id as string);
        if (erroNome) falhou("separar o nome do cliente", erroNome);
        nomesNoPolo[indice] = semAcentoMinusculo(nomes[0]);
      }
    }
    const curta = (texto: string) => texto.split(" ").slice(0, 3).join(" ");
    const jaTem = (nome: string) => {
      const chave = semAcentoMinusculo(nome);
      return nomesNoPolo.some((existente) => existente === chave || curta(existente) === curta(chave));
    };
    for (const nome of nomes) {
      if (jaTem(nome)) continue;
      await criarParte(processoId, { polo, papel: "parte", nome: nome.slice(0, 300), enderecos: [], contatos: [] }, ator, "manual", `Incluída pela entrada do cliente (lista): ${nome} (cliente, polo ${polo})`);
      nomesNoPolo.push(semAcentoMinusculo(nome));
      incluidas += 1;
    }
  }
  return { incluidas, restantes };
}

function semAcentoMinusculo(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * As sugestões de campo ainda não decididas de cada processo (o que a leitura dos autos, a de entrada e a capa
 * acharam e ninguém aprovou), para o Excel do saneamento (o pré-cadastro da pasta) mostrar tudo o que se sabe. Por
 * campo, fica a da leitura de entrada; depois, a mais recente. Sem `campos`, todos.
 */
export async function sugestoesPendentesDosProcessos(processos: string[], campos: string[] | null = null): Promise<Map<string, Record<string, string>>> {
  const mapa = new Map<string, Record<string, string>>();
  const prioridade = new Map<string, number>();
  for (const lote of emLotes(processos, 100)) {
    for (let inicio = 0; ; inicio += 1000) {
      let consulta = db().from("proc_sugestoes").select("processo_id, campo, chave, valor, criado_em").in("processo_id", lote).eq("tipo", "campo").eq("situacao", "pendente");
      if (campos) consulta = consulta.in("campo", campos);
      const { data, error } = await consulta.order("criado_em", { ascending: false }).range(inicio, inicio + 999);
      if (error) falhou("ler as sugestões a conferir", error);
      for (const linha of data ?? []) {
        const valor = (linha.valor as { valor?: unknown } | null)?.valor;
        if (valor === null || valor === undefined || valor === "") continue;
        const id = String(linha.processo_id);
        const campo = String(linha.campo);
        const nivel = String(linha.chave ?? "").startsWith("entrada:") ? 2 : 1;
        const chave = `${id}:${campo}`;
        if ((prioridade.get(chave) ?? 0) >= nivel) continue;
        prioridade.set(chave, nivel);
        const doProcesso = mapa.get(id) ?? {};
        doProcesso[campo] = String(valor);
        mapa.set(id, doProcesso);
      }
      if (!data || data.length < 1000) break;
    }
  }
  return mapa;
}

// ---------------------------------------------------------------- responsáveis por área e conferência para o robô

/** Advogado responsável e revisor de uma área da entrada (vão para a capa da pasta e para as tarefas dos prazos). */
export interface ResponsaveisDaArea {
  area: string;
  /** Linhas da entrada nesta área (sem as repetidas) e quantas ainda não têm pasta no VIOS. */
  linhas: number;
  semPasta: number;
  /** O par mais comum entre os processos sem pasta (o que foi definido) e quantos já têm os dois. */
  responsavel: string | null;
  revisor: string | null;
  preenchidos: number;
  /** Quantos processos sem pasta cada pessoa tem como responsável (mais de uma = carteira repartida). */
  reparticao: { nome: string; processos: number }[];
  /** O par das pastas vivas do grupo do cliente nesta área do VIOS (sugestão). */
  sugerido: { responsavel: string | null; revisor: string | null; pastas: number } | null;
  /** Usuários da área no catálogo do VIOS (os nomes que o robô aceita). */
  usuarios: string[];
}

function maisComum(valores: (string | null)[]): string | null {
  const contagem = new Map<string, number>();
  for (const valor of valores) if (valor) contagem.set(valor, (contagem.get(valor) ?? 0) + 1);
  return [...contagem.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

async function processosDasLinhas(ids: string[]): Promise<Map<string, Linha>> {
  const mapa = new Map<string, Linha>();
  for (let inicio = 0; inicio < ids.length; inicio += 200) {
    const { data, error } = await db()
      .from("proc_processos")
      .select(
        "id, ci, cliente, acao, area, advogado_responsavel, auxiliares, fase, data_distribuicao, valor_acao, materia, etiquetas, orgao_julgador, tipo_orgao_julgador, sistema_tribunal, comarca_tribunal, cidade, uf"
      )
      .in("id", ids.slice(inicio, inicio + 200));
    if (error) falhou("ler os processos da entrada", error);
    for (const linha of (data ?? []) as Linha[]) mapa.set(String(linha.id), linha);
  }
  return mapa;
}

/**
 * Os processos das linhas que ainda não têm pasta no VIOS (nem CI no cadastro, nem pasta pelo CNJ no SIOE, ativa ou
 * não, como o robô confere): são esses que recebem o pré-cadastro.
 */
async function processosSemPasta(itens: Linha[], processos: Map<string, Linha>): Promise<Linha[]> {
  const pastas = await buscarPastasPorCnj(itens.map((item) => digitos(item.cnj))).catch(() => new Map<string, PastaSioe[]>());
  const comPasta = new Set(itens.filter((item) => (pastas.get(digitos(item.cnj)) ?? []).length).map((item) => String(item.processo_id)));
  return [...new Set(itens.map((item) => String(item.processo_id)))]
    .map((id) => processos.get(id))
    .filter((processo): processo is Linha => Boolean(processo && !processo.ci && !comPasta.has(String(processo.id))));
}

const primeiroAuxiliar = (processo: Linha | undefined) => (Array.isArray(processo?.auxiliares) ? ((processo.auxiliares as string[])[0] ?? null) : null);

/** As áreas da entrada com o advogado responsável e o revisor de cada uma (o definido e o sugerido pelas pastas do grupo). */
export async function responsaveisDaEntrada(entradaId: string): Promise<ResponsaveisDaArea[]> {
  const { data: entrada, error } = await db().from("proc_entradas").select("grupo_cliente").eq("id", entradaId).maybeSingle();
  if (error) falhou("ler a entrada", error);
  if (!entrada) throw new ProcessosError("Entrada não encontrada.", 404);
  const itens = (await lerItens(entradaId)).filter((item) => item.processo_id && item.repetida_de === null && item.area);
  const processos = await processosDasLinhas([...new Set(itens.map((item) => String(item.processo_id)))]);
  const livres = new Set((await processosSemPasta(itens, processos)).map((processo) => String(processo.id)));
  const areas = [...new Set(itens.map((item) => String(item.area)))].sort();
  return Promise.all(
    areas.map(async (area): Promise<ResponsaveisDaArea> => {
      const daArea = itens.filter((item) => item.area === area);
      const semPasta = [...new Set(daArea.map((item) => String(item.processo_id)))].filter((id) => livres.has(id)).map((id) => processos.get(id)) as Linha[];
      const [par, opcoes] = await Promise.all([
        parDoGrupoNaArea((entrada.grupo_cliente as string | null) ?? null, area).catch(() => null),
        opcoesDePrazo(String(daArea[0].processo_id), area).catch(() => null),
      ]);
      return {
        area,
        linhas: daArea.length,
        semPasta: semPasta.length,
        responsavel: maisComum(semPasta.map((processo) => (processo.advogado_responsavel as string | null) ?? null)),
        revisor: maisComum(semPasta.map((processo) => primeiroAuxiliar(processo))),
        preenchidos: semPasta.filter((processo) => processo.advogado_responsavel && primeiroAuxiliar(processo)).length,
        reparticao: reparticaoAtual(semPasta.map((processo) => (processo.advogado_responsavel as string | null) ?? null)),
        sugerido: par ? { responsavel: par.responsavel, revisor: par.auxiliar, pastas: par.pastas } : null,
        usuarios: (opcoes?.usuarios ?? []).map((usuario) => usuario.nome).sort((a, b) => a.localeCompare(b, "pt-BR")),
      };
    })
  );
}

/**
 * Define de uma vez o advogado responsável e o revisor de todos os processos da área ainda sem pasta (o pré-cadastro da
 * pasta) e dos prazos deles que ainda não foram ao robô: o prazo sem responsável, ou com o par anterior do processo ou da
 * área, recebe o novo; o que alguém escolheu à mão fica como está. Com várias pessoas, a carteira é repartida igualmente
 * entre elas (`repartirResponsaveis`), e o revisor é o fixo ou o colega seguinte da lista (rodízio).
 */
export async function definirResponsaveisDaArea(
  entradaId: string,
  area: string,
  escolha: { responsaveis: string[]; revisor: string | null; rodizio?: boolean },
  ator: Ator
): Promise<{ processos: number; prazos: number; reparticao: { nome: string; processos: number }[] }> {
  const pessoas = [...new Set(escolha.responsaveis.map((nome) => nome.trim()).filter(Boolean))].slice(0, 20);
  const revisor = escolha.revisor?.trim() || null;
  if (!pessoas.length) throw new ProcessosError("Escolha o advogado responsável.", 400);
  if (escolha.rodizio ? pessoas.length < 2 : !revisor) {
    throw new ProcessosError(escolha.rodizio ? "O rodízio de revisor precisa de ao menos duas pessoas." : "Escolha o revisor.", 400);
  }
  const itens = (await lerItens(entradaId)).filter((item) => item.processo_id && item.repetida_de === null && item.area === area);
  const processos = await processosDasLinhas([...new Set(itens.map((item) => String(item.processo_id)))]);
  const semPasta = await processosSemPasta(itens, processos);
  const anterior = {
    responsavel: maisComum(semPasta.map((processo) => (processo.advogado_responsavel as string | null) ?? null)),
    revisor: maisComum(semPasta.map((processo) => primeiroAuxiliar(processo))),
  };
  const pares = repartirResponsaveis(
    semPasta.map((processo) => ({ id: String(processo.id), responsavel: (processo.advogado_responsavel as string | null) ?? null, revisor: primeiroAuxiliar(processo) })),
    pessoas,
    escolha.rodizio ? "rodizio" : { fixo: revisor as string }
  );
  const antesDoProcesso = new Map<string, { responsavel: string | null; revisor: string | null }>();
  let alterados = 0;
  for (const processo of semPasta) {
    const id = String(processo.id);
    const { responsavel, revisor } = pares.get(id) as { responsavel: string; revisor: string };
    const antes = { responsavel: (processo.advogado_responsavel as string | null) ?? null, revisor: primeiroAuxiliar(processo) };
    antesDoProcesso.set(id, antes);
    if (antes.responsavel === responsavel && antes.revisor === revisor) continue;
    const { error } = await db().from("proc_processos").update({ advogado_responsavel: responsavel, auxiliares: [revisor] }).eq("id", id).is("ci", null);
    if (error) falhou("gravar os responsáveis do processo", error);
    if (antes.responsavel !== responsavel) await registrarNoHistorico(id, "advogado_responsavel", antes.responsavel, responsavel, ator);
    if (antes.revisor !== revisor) await registrarNoHistorico(id, "auxiliares", antes.revisor, revisor, ator);
    alterados += 1;
  }
  // Os prazos ainda não enviados dos processos sem pasta: o vazio e o que tinha o par anterior (do processo ou da área)
  // recebem o novo par do processo.
  let prazos = 0;
  const todosOsPrazos = await prazosDosProcessos([...pares.keys()]);
  for (const [processoId, lista] of todosOsPrazos) {
    const par = pares.get(processoId);
    if (!par) continue;
    const { responsavel, revisor } = par;
    const antes = antesDoProcesso.get(processoId);
    for (const prazo of lista) {
      if (!["sugerido", "aceito"].includes(prazo.situacao)) continue;
      if (prazo.envio && ["fila", "feito"].includes(String((prazo.envio as Linha).situacao))) continue;
      const trocaResponsavel = !prazo.responsavel || prazo.responsavel === anterior.responsavel || prazo.responsavel === antes?.responsavel;
      // A Providência não tem revisor, e no Compromisso ele é opcional: o vazio só é preenchido onde a pasta manda o dela.
      const trocaRevisor = prazo.revisor ? prazo.revisor === anterior.revisor || prazo.revisor === antes?.revisor : levaRevisorDaPasta({ ...prazo, area });
      if (!trocaResponsavel && !trocaRevisor) continue;
      const novo = { ...(trocaResponsavel ? { responsavel } : {}), ...(trocaRevisor ? { revisor } : {}) };
      if ((novo.responsavel ?? prazo.responsavel) === prazo.responsavel && (novo.revisor ?? prazo.revisor) === prazo.revisor) continue;
      const { error } = await db().from("proc_prazos").update(novo).eq("id", prazo.id);
      if (error) falhou("gravar o responsável do prazo", error);
      prazos += 1;
    }
  }
  return { processos: alterados, prazos, reparticao: reparticaoAtual([...pares.values()].map((par) => par.responsavel)) };
}

/** O cliente como está no VIOS para a linha: pelos nomes do lado do cliente na lista e, sem eles, pelas partes no DJEN. */
function clienteSugerido(item: Linha, clientes: ClienteDoVios[], grupo: string | null, djen: { ativas: string[]; passivas: string[] } | null): string | null {
  const doGrupo = grupo ? clientes.filter((cliente) => cliente.grupo && chaveNome(cliente.grupo) === chaveNome(grupo)) : [];
  const candidatos = doGrupo.length ? doGrupo : clientes;
  const polo = item.polo_cliente as PoloCliente | null;
  const originais = (item.dados_originais ?? {}) as Record<string, unknown>;
  const celula = polo ? originais[polo === "ativo" ? "autor" : "reu"] : null;
  const daLista = clienteDoViosParaParte(nomesDaParte(typeof celula === "string" ? celula : null), candidatos);
  if (daLista) return daLista;
  if (!djen || !doGrupo.length) return null;
  // Pelo DJEN só entre os clientes do grupo: o nome de uma parte qualquer não pode virar o cliente.
  const doPolo = polo === "ativo" ? djen.ativas : polo === "passivo" ? djen.passivas : [...djen.ativas, ...djen.passivas];
  return clienteDoViosParaParte(doPolo, doGrupo);
}

/** O que a linha manda para a capa da pasta, além do que as fontes do tribunal trazem: o cadastro conferido na entrada. */
function ajustesDaLinha(item: Linha, processo: Linha | undefined, escolhas: EscolhasDaLinha, ator: Ator): AjustesDaCapa {
  const em = new Date().toISOString();
  const ajuste = (valor: string | null | undefined) => (valor?.trim() ? { valor: valor.trim(), por: ator.authUserId, porNome: `${ator.nome ?? "Equipe"} (entrada de cliente)`, em } : null);
  const data = typeof processo?.data_distribuicao === "string" && /^\d{4}-\d{2}-\d{2}/.test(processo.data_distribuicao) ? processo.data_distribuicao.slice(0, 10).split("-").reverse().join("/") : null;
  const numero = processo?.valor_acao == null ? NaN : Number(processo.valor_acao);
  const valor = Number.isFinite(numero) && numero > 0 ? numero.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : null;
  const polo = item.polo_cliente === "ativo" ? "Ativo" : item.polo_cliente === "passivo" ? "Passivo" : null;
  const valores: Partial<Record<ChaveDaCapa, string | null>> = {
    cliente: escolhas.cliente ?? (processo?.cliente as string | null),
    acao: escolhas.acao ?? (processo?.acao as string | null),
    responsavel: escolhas.responsavel ?? (processo?.advogado_responsavel as string | null),
    auxiliar: escolhas.revisor ?? primeiroAuxiliar(processo),
    area: item.area as string | null,
    polo,
    // A fase do cadastro só vale se for uma das do VIOS; senão, a da regra (pelo número e a ação).
    fase: valorNaListaDoVios("fase", processo?.fase as string | null, {}),
    dataAcao: data,
    valor,
    ...(escolhas.capa ?? {}),
  };
  const ajustes: AjustesDaCapa = {};
  for (const [chave, valor] of Object.entries(valores) as [ChaveDaCapa, string | null][]) {
    if (!ehChaveDaCapa(chave)) continue;
    // O campo opcional que a pessoa mandou deixar vazio (ex.: o órgão não está na lista de tipos de vara do VIOS).
    if (valor === SEM_VALOR_NA_CAPA) {
      ajustes[chave] = { valor: null, por: ator.authUserId, porNome: ator.nome, em };
      continue;
    }
    const feito = ajuste(chave === "uf" ? (valorNaListaDoVios("uf", valor, {}) ?? valor) : valor);
    if (feito) ajustes[chave] = feito;
  }
  return ajustes;
}

/** A ação que a leitura dos autos sugeriu (pelo pedido) e ninguém decidiu ainda. */
/** As partes do processo para a pasta nova: as do cadastro e as que a IA leu nos autos e ainda esperam decisão. */
async function partesDoProcessoParaAPasta(processoId: string): Promise<ParteDaPasta[]> {
  const [{ data: cadastro, error: erroCadastro }, { data: sugeridas, error: erroSugeridas }] = await Promise.all([
    db().from("proc_partes").select("polo, papel, ordem, pessoa:proc_pessoas(nome, documento)").eq("processo_id", processoId).order("ordem"),
    db()
      .from("proc_sugestoes")
      .select("valor")
      .eq("processo_id", processoId)
      .eq("situacao", "pendente")
      .eq("tipo", "parte_nova")
      .order("criado_em"),
  ]);
  if (erroCadastro) falhou("ler as partes do processo", erroCadastro);
  if (erroSugeridas) falhou("ler as partes sugeridas", erroSugeridas);
  const pessoaDe = (linha: Linha) => (Array.isArray(linha.pessoa) ? linha.pessoa[0] : linha.pessoa) as Linha | null | undefined;
  return partesParaAPasta([
    ...(cadastro ?? []).map((linha) => ({
      nome: (pessoaDe(linha)?.nome as string | null) ?? null,
      documento: (pessoaDe(linha)?.documento as string | null) ?? null,
      polo: (linha.polo as string | null) ?? null,
      papel: (linha.papel as string | null) ?? null,
      origem: "cadastro" as const,
    })),
    ...(sugeridas ?? []).map((linha) => {
      const valor = (linha.valor ?? {}) as Linha;
      return {
        nome: (valor.nome as string | null) ?? null,
        documento: (valor.documento as string | null) ?? null,
        polo: (valor.polo as string | null) ?? null,
        papel: (valor.papel as string | null) ?? null,
        origem: "ia" as const,
      };
    }),
  ]);
}

async function acaoSugeridaPelaIa(processoId: string): Promise<string | null> {
  const { data, error } = await db()
    .from("proc_sugestoes")
    .select("valor")
    .eq("processo_id", processoId)
    .eq("situacao", "pendente")
    .eq("tipo", "campo")
    .eq("campo", "acao")
    .order("criado_em", { ascending: false })
    .limit(1);
  if (error) falhou("ler a ação sugerida", error);
  const valor = (data?.[0]?.valor as { valor?: unknown } | undefined)?.valor;
  return typeof valor === "string" && valor.trim() && !classeEhRito(valor) ? valor.trim() : null;
}

/** "data_citacao" → "Data citacao": o nome do item quando a sugestão não é de um campo do catálogo. */
const humanizar = (chave: string) => (chave.charAt(0).toUpperCase() + chave.slice(1)).replace(/_/g, " ");

async function sugestoesPendentes(processoId: string): Promise<ConferenciaDaLinha["sugestoes"]> {
  const { data, error } = await db().from("proc_sugestoes").select(COLUNAS_SUGESTAO).eq("processo_id", processoId).eq("situacao", "pendente").order("criado_em").limit(300);
  if (error) falhou("ler as sugestões da IA", error);
  return ((data ?? []) as Record<string, unknown>[]).map((linha) => {
    const sugestao = paraSugestao(linha);
    const item = sugestao.tipo === "campo" && sugestao.campo ? campoPorChave(sugestao.campo) : null;
    const valor = item ? textoDoValor(item, (sugestao.valor as ValorDeCampo).valor) : sugestao.resumo;
    return {
      id: sugestao.id,
      tipo: sugestao.tipo,
      campo: item?.rotulo ?? humanizar(sugestao.campo ?? sugestao.item),
      valor: String(valor ?? "").replace(/^[\s\S]*?\(IA, leitura dos autos\):\s*/, "").slice(0, 400),
      resumo: sugestao.resumo,
      pagina: sugestao.pagina,
    };
  });
}

/** Campo da capa ↔ coluna do pré-cadastro (proc_processos), para o que as fontes do tribunal não trouxeram. */
const CAPA_NO_CADASTRO: Partial<Record<ChaveDaCapa, string>> = {
  vara: "orgao_julgador",
  tipoVara: "tipo_orgao_julgador",
  sistema: "sistema_tribunal",
  orgao: "comarca_tribunal",
  cidade: "cidade",
  uf: "uf",
  materias: "materia",
  etiqueta: "etiquetas",
};

/**
 * O que o pré-cadastro já tem para os campos que o tribunal deixou vazios, só com valores das listas do VIOS (16/12/2026:
 * "São Paulo" em UF e "TJSP" em Sistema do tribunal iam como estavam e o robô parava). A matéria, sem a do cadastro, sai
 * dos assuntos do processo.
 */
function doCadastroParaACapa(item: Linha, processo: Linha | undefined, campos: CampoDaCapa[], listas: Partial<ListasDoVios>): Partial<Record<ChaveDaCapa, string>> {
  const saida: Partial<Record<ChaveDaCapa, string>> = {};
  const cnj = lerCnj(String(item.cnj ?? ""));
  const valorDe = (chave: ChaveDaCapa) => campos.find((campo) => campo.chave === chave)?.valor ?? null;
  for (const campo of campos) {
    const coluna = CAPA_NO_CADASTRO[campo.chave];
    if (!coluna || campo.valor) continue;
    const bruto = processo?.[coluna];
    const texto = Array.isArray(bruto) ? bruto.filter(Boolean).join("; ") : typeof bruto === "string" ? bruto : null;
    const valor = campo.chave === "cidade" ? cidadeDoVios(texto, cnj) : valorNaListaDoVios(campo.chave, texto, listas);
    if (valor) saida[campo.chave] = valor;
  }
  if (!saida.materias && !valorDe("materias")) {
    const assuntos = Array.isArray(item.assuntos) ? item.assuntos.filter((assunto): assunto is string => typeof assunto === "string") : [];
    const materia = materiaDoVios(assuntos, listas.materias ?? []);
    if (materia) saida.materias = materia;
  }
  // A vara pelo nome da lista do VIOS ("2ª Vara Cível da Comarca de X" → 2ª e "Vara Cível"); fora dela, não vai.
  if (saida.tipoVara) {
    const naLista = varaNaLista(saida.vara ?? valorDe("vara"), saida.tipoVara, saida.cidade ?? valorDe("cidade"), listas.tiposVara ?? []);
    if (naLista.fora || !naLista.tipo) delete saida.tipoVara;
    else saida.tipoVara = naLista.tipo;
    if (naLista.vara && !valorDe("vara")) saida.vara = naLista.vara;
  }
  return saida;
}

/** As listas do VIOS da capa e os tipos de órgão julgador do cadastro (a Triagem Manual não confere a vara na lista). */
async function listasDaEntrada(): Promise<ListasDoVios> {
  return { ...(await listasDaCapa()), tiposVara: varasDoVios.tiposVara };
}

/**
 * A capa da linha: as fontes do tribunal, o que a pessoa escolheu e o cadastro, conferida nas listas do VIOS. A tela
 * mostra o que veio do cadastro à parte, para conferir (`doCadastro`); no envio (`completarPeloCadastro`) ele já entra.
 */
async function capaDaLinha(
  item: Linha,
  processo: Linha | undefined,
  grupo: string | null,
  escolhas: EscolhasDaLinha,
  ator: Ator,
  opcoes: { completarPeloCadastro: boolean; esperarDataJudMs: number; fresco?: boolean }
): Promise<{ dados: CapaSemListas["dados"]; campos: CampoDaCapa[]; doCadastro: Partial<Record<ChaveDaCapa, string>>; listas: ListasDoVios; sugerido: string | null }> {
  const cliente = escolhas.cliente ?? (processo?.cliente as string | null) ?? null;
  const doGrupo = grupo ?? (cliente ? await grupoDoCliente(cliente, null).catch(() => null) : null);
  const [capa, listas] = await Promise.all([
    capaDosDados(
      { numero: String(item.cnj), area: (item.area as string | null) ?? null, grupo: doGrupo, cliente, demandaRisco: false },
      ajustesDaLinha(item, processo, escolhas, ator),
      { fresco: opcoes.fresco, esperarDataJudMs: opcoes.esperarDataJudMs }
    ),
    listasDaEntrada(),
  ]);
  const sugerido = clienteSugerido(item, listas.clientes ?? [], grupo, capa.dados.djen);
  const dados = cliente ? capa.dados : { ...capa.dados, cliente: sugerido };
  const ajustes: AjustesDaCapa =
    cliente || !sugerido ? capa.ajustes : { ...capa.ajustes, cliente: { valor: sugerido, por: null, porNome: "sugestão pela lista", em: new Date().toISOString() } };
  const campos = montarCapa(dados, { ajustes, listas });
  const doCadastro = doCadastroParaACapa(item, processo, campos, listas);
  if (!opcoes.completarPeloCadastro || !Object.keys(doCadastro).length) return { dados, campos, doCadastro, listas, sugerido };
  const completas = { ...escolhas, capa: { ...doCadastro, ...(escolhas.capa ?? {}) } };
  return { dados, campos: montarCapa(dados, { ajustes: ajustesDaLinha(item, processo, completas, ator), listas }), doCadastro, listas, sugerido };
}

/** O que a pessoa conferiu na linha antes de mandar ao robô. `capa`: campos da capa preenchidos à mão. */
export interface EscolhasDaLinha {
  cliente?: string | null;
  acao?: string | null;
  responsavel?: string | null;
  revisor?: string | null;
  capa?: Partial<Record<ChaveDaCapa, string>>;
  /** Sugestões da IA que a pessoa conferiu e aprova junto (o saneamento do processo antes de a pasta abrir). */
  aprovar?: string[];
  /** Ligar a pasta nova à do processo principal (CNJ), com o tipo e o "Tipo de vínculo" do VIOS; null = sem vínculo. */
  vinculo?: { principal: string; tipo: string; subtipo?: string | null } | null;
  /** O robô parou no meio da última vez e a pessoa conferiu no VIOS que a pasta (ou o prazo) não foi gravada. */
  conferidoNoVios?: boolean;
}

/** A conferência da linha antes do robô: a capa que a pasta teria, o cliente sugerido, os responsáveis e os prazos. */
export interface ConferenciaDaLinha {
  item: string;
  linha: number;
  cnj: string;
  area: string | null;
  areaConfirmada: boolean;
  pastaCi: string | null;
  cliente: string | null;
  clienteSugerido: string | null;
  acao: string | null;
  responsavel: string | null;
  revisor: string | null;
  prazos: (Pick<PrazoDoProcesso, "id" | "etiqueta" | "ato" | "situacao" | "dataFatal" | "data" | "hora" | "horaFim" | "area" | "responsavel" | "revisor"> & { tarefa: string | null; enviado: boolean })[];
  campos: CampoDaCapa[];
  envio: EnvioDaLinha | null;
  /**
   * O que o pré-cadastro do processo já tem para os campos da capa que as fontes do tribunal deixaram vazios (vara,
   * matéria, etiquetas…): a tela já os traz preenchidos, para conferir.
   */
  doCadastro: Partial<Record<ChaveDaCapa, string>>;
  /** As sugestões da IA ainda sem decisão: o campo, o valor proposto e a página dos autos. */
  sugestoes: { id: string; tipo: string; campo: string; valor: string; resumo: string; pagina: number | null }[];
  /** As partes que o robô inclui na pasta nova, além do cliente (do cadastro e as que a IA leu nos autos). */
  partes: ParteDaPasta[];
  /** O processo principal sugerido (ou já gravado) e o "Tipo de vínculo" do VIOS que vai com ele. */
  vinculo: (VinculoDaLinha & { subtipo: string | null }) | null;
  /** Para escolher: os clientes do grupo no VIOS (os de mais pastas primeiro) e as listas do cadastro do VIOS. */
  opcoes: {
    clientes: string[];
    acoes: string[];
    usuarios: string[];
    materias: string[];
    sistemas: string[];
    etiquetas: string[];
    tiposVara: string[];
    varas: string[];
    tiposVinculo: { valor: string; rotulo: string }[];
  };
}

/**
 * Quanto a conferência espera o DataJud: é ele que traz os assuntos (Matéria) e o sistema do tribunal fora do e-SAJ, e
 * leva de 10 s a 1 min. A capa abre sem ele; faltando um dos dois, a tela pede de novo, por trás, com a espera longa.
 */
const ESPERA_DATAJUD_TELA_MS = { curta: 2_500, longa: 70_000 };

export async function conferenciaDaLinha(itemId: string, escolhas: EscolhasDaLinha = {}, ator: Ator, opcoes: { esperarDataJud?: boolean } = {}): Promise<ConferenciaDaLinha> {
  const item = await lerItem(itemId);
  if (!item.processo_id || !item.cnj) throw new ProcessosError("A linha não tem processo válido.", 422);
  const processoId = String(item.processo_id);
  const [{ data: entrada }, processos, prazosPorProcesso, pastas] = await Promise.all([
    db().from("proc_entradas").select("grupo_cliente, cliente").eq("id", item.entrada_id as string).maybeSingle(),
    processosDasLinhas([processoId]),
    prazosDosProcessos([processoId]),
    buscarPastasPorCnj([digitos(item.cnj)]).catch(() => new Map<string, PastaSioe[]>()),
  ]);
  const processo = processos.get(processoId);
  // A ação: a escolhida, a do cadastro ou a que a IA leu no pedido da inicial; nunca o rito que a capa do tribunal traz.
  const acaoInicial = escolhas.acao ?? (processo?.acao as string | null) ?? (await acaoSugeridaPelaIa(processoId));
  if (acaoInicial) escolhas = { ...escolhas, acao: acaoInicial };
  const grupo = (entrada?.grupo_cliente as string | null) ?? null;
  const pastaVios = [...pastas.values()].flat();
  const pasta = pastaVios.find((existente) => pastaAtiva(existente)) ?? pastaVios[0] ?? null;
  const cliente = escolhas.cliente ?? (processo?.cliente as string | null) ?? null;
  const envio = (item.envio as EnvioDaLinha | null) ?? null;
  const { campos, doCadastro, listas, sugerido } = await capaDaLinha(item, processo, grupo, escolhas, ator, {
    completarPeloCadastro: false,
    esperarDataJudMs: opcoes.esperarDataJud ? ESPERA_DATAJUD_TELA_MS.longa : ESPERA_DATAJUD_TELA_MS.curta,
  });
  const valorDe = (chave: ChaveDaCapa) => campos.find((campo) => campo.chave === chave)?.valor ?? null;
  return {
    item: itemId,
    linha: Number(item.linha),
    cnj: String(item.cnj),
    area: (item.area as string | null) ?? null,
    areaConfirmada: Boolean(item.area_confirmada_em),
    pastaCi: pasta ? String(pasta.ci) : null,
    cliente,
    clienteSugerido: sugerido,
    acao: classeEhRito(valorDe("acao")) ? null : valorDe("acao"),
    responsavel: valorDe("responsavel"),
    revisor: valorDe("auxiliar"),
    prazos: (prazosPorProcesso.get(processoId) ?? [])
      .filter((prazo) => prazo.situacao === "sugerido" || prazo.situacao === "aceito")
      .map((prazo) => ({
        id: prazo.id,
        etiqueta: prazo.etiqueta,
        ato: prazo.ato,
        situacao: prazo.situacao,
        dataFatal: prazo.dataFatal,
        data: prazo.data,
        hora: prazo.hora,
        horaFim: prazo.horaFim,
        tarefa: prazo.tarefaNome,
        area: prazo.area,
        responsavel: prazo.responsavel,
        revisor: prazo.revisor,
        enviado: Boolean(prazo.envio && ["fila", "feito"].includes(String((prazo.envio as Linha).situacao))),
      })),
    campos,
    envio,
    // Na linha que voltou com erro, o que a pessoa já tinha preenchido vem por cima do cadastro.
    doCadastro: { ...doCadastro, ...(envio?.situacao === "erro" ? (envio.capa ?? {}) : {}) },
    sugestoes: await sugestoesPendentes(processoId),
    partes: await partesDoProcessoParaAPasta(processoId),
    vinculo: await (async () => {
      const vinculo = (await vinculosDasLinhas(await lerItens(String(item.entrada_id)), undefined, itemId).catch(() => new Map<string, VinculoDaLinha>())).get(itemId);
      if (!vinculo) return null;
      const noVios = tipoNoVios(vinculo.tipo);
      return { ...vinculo, subtipo: noVios ? subtipoNoVios(noVios, (item.classe as string | null) ?? null) : null };
    })(),
    opcoes: {
      clientes: (listas.clientes ?? [])
        .filter((existente) => grupo && existente.grupo && chaveNome(existente.grupo) === chaveNome(grupo))
        .sort((a, b) => b.pastas - a.pastas)
        .map((existente) => existente.nome),
      acoes: listas.acoes ?? [],
      usuarios: listas.usuarios,
      materias: listas.materias,
      sistemas: listas.sistemas,
      etiquetas: listas.etiquetas ?? [],
      tiposVara: [...(listas.tiposVara ?? [])],
      varas: varasDoVios.varas,
      tiposVinculo: TIPOS_VINCULO.map((tipo) => ({ valor: tipo.valor, rotulo: tipo.rotulo })),
    },
  };
}

/**
 * "Conferido: abrir a pasta e agendar": confirma a área, grava no pré-cadastro o cliente, a ação e os responsáveis,
 * marca a linha como conferida e manda ao robô a abertura (com a capa) e os prazos aceitos. O prazo aceito sem
 * responsável ou revisor leva os da pasta. Com a capa incompleta ou fora das listas do VIOS, nada vai: o erro diz o que
 * falta.
 */
export async function conferirEMandarAoRobo(itemId: string, escolhas: EscolhasDaLinha, ator: Ator): Promise<EnvioDaLinha> {
  const item = await lerItem(itemId);
  if (!item.processo_id || !item.cnj) throw new ProcessosError("A linha não tem processo válido.", 422);
  if (!item.area) throw new ProcessosError("Escolha a área antes.", 422);
  const impedimento = impedimentoDoEnvio((item.envio as EnvioDaLinha | null) ?? null, { conferidoNoVios: escolhas.conferidoNoVios === true });
  if (impedimento) throw new ProcessosError(impedimento, 409);
  const processoId = String(item.processo_id);
  // Primeiro o saneamento: as sugestões da IA que a pessoa conferiu entram no cadastro (e na capa, por ele).
  const falhas: string[] = [];
  for (const id of (escolhas.aprovar ?? []).slice(0, 300)) {
    try {
      await decidirSugestao(id, { acao: "aprovar" }, ator);
    } catch (erro) {
      falhas.push(erro instanceof Error ? erro.message : String(erro));
    }
  }
  if (falhas.length) console.error("[processos] sugestões não aprovadas na conferência:", falhas.join("; "));
  const processo = (await processosDasLinhas([processoId])).get(processoId);
  const cliente = escolhas.cliente?.trim() || (processo?.cliente as string | null) || null;
  const responsavel = escolhas.responsavel?.trim() || (processo?.advogado_responsavel as string | null) || null;
  const revisor = escolhas.revisor?.trim() || primeiroAuxiliar(processo);
  const acao = escolhas.acao?.trim() || (processo?.acao as string | null) || null;
  if (!cliente) throw new ProcessosError("Escolha o cliente como está no VIOS.", 422);
  if (!responsavel || !revisor) throw new ProcessosError("Escolha o advogado responsável e o revisor (pode ser de uma vez, pela área).", 422);
  if (!acao) throw new ProcessosError("Escolha a ação do processo.", 422);
  const vinculo = escolhas.vinculo ? await vinculoParaOEnvio(item, escolhas.vinculo) : null;

  if (!item.area_confirmada_em) await confirmarArea([itemId], null, ator);
  // O pré-cadastro: só no processo que ainda não tem pasta (a sincronização do VIOS manda no que tem CI).
  if (processo && !processo.ci) {
    const mudancas: Record<string, unknown> = {};
    if (processo.cliente !== cliente) mudancas.cliente = cliente;
    if (processo.acao !== acao) mudancas.acao = acao;
    if (processo.advogado_responsavel !== responsavel) mudancas.advogado_responsavel = responsavel;
    if (primeiroAuxiliar(processo) !== revisor) mudancas.auxiliares = [revisor];
    if (Object.keys(mudancas).length) {
      const { error } = await db().from("proc_processos").update(mudancas).eq("id", processoId).is("ci", null);
      if (error) falhou("gravar o pré-cadastro da pasta", error);
      for (const [campo, novo] of Object.entries(mudancas)) {
        const antes = campo === "auxiliares" ? primeiroAuxiliar(processo) : ((processo[campo] as string | null) ?? null);
        await registrarNoHistorico(processoId, campo, antes, Array.isArray(novo) ? String(novo[0]) : String(novo), ator);
      }
    }
  }
  // As tarefas aceitas sem responsável ou revisor levam os da pasta (a Providência não tem revisor).
  for (const prazo of (await prazosDosProcessos([processoId])).get(processoId) ?? []) {
    if (prazo.situacao !== "aceito" || (prazo.responsavel && prazo.revisor)) continue;
    const pessoas = pessoasDaTarefa({ ...prazo, area: (item.area as string | null) ?? prazo.area }, { responsavel, revisor });
    if (pessoas.responsavel === prazo.responsavel && pessoas.revisor === prazo.revisor) continue;
    const { error } = await db().from("proc_prazos").update({ responsavel: pessoas.responsavel, revisor: pessoas.revisor }).eq("id", prazo.id);
    if (error) falhou("gravar o responsável do prazo", error);
  }
  const { error: erroSituacao } = await db().from("proc_entrada_itens").update({ situacao: "conferido", pendencia: null }).eq("id", itemId);
  if (erroSituacao) falhou("marcar a linha como conferida", erroSituacao);
  // O vínculo também fica no cadastro, quando o principal está nele (a ficha mostra o principal e os vinculados).
  if (vinculo) {
    try {
      await vincular(processoId, { numero: vinculo.principal, papel: "principal", tipo: vinculo.tipo }, ator);
    } catch (erro) {
      const status = (erro as { status?: number }).status;
      if (status !== 404 && status !== 409) console.error("[processos] vínculo no cadastro:", erro instanceof Error ? erro.message : erro);
    }
  }
  return enviarItemAoRobo(itemId, ator, { acao, escolhas: { ...escolhas, cliente, acao, responsavel, revisor }, vinculo: vinculo?.paraORobo ?? null });
}

/**
 * O vínculo escolhido na conferência, conferido: o principal precisa ter pasta no VIOS (a pasta nova é ligada a ela).
 * Principal da mesma entrada ainda sem pasta: mande a linha dele antes. Conexa e RJ do devedor ficam só no cadastro
 * (o VIOS só liga apenso, incidente e recurso).
 */
async function vinculoParaOEnvio(item: Linha, escolha: { principal: string; tipo: string; subtipo?: string | null }): Promise<{ principal: string; tipo: TipoVinculo; paraORobo: VinculoParaOVios | null }> {
  const principal = digitos(escolha.principal);
  if (principal.length !== 20) throw new ProcessosError("O número do processo principal precisa ser o CNJ completo.", 422);
  if (principal === digitos(item.cnj)) throw new ProcessosError("O processo não pode ser vinculado a ele mesmo.", 422);
  const tipo = TIPOS_VINCULO.find((opcao) => opcao.valor === escolha.tipo)?.valor;
  if (!tipo) throw new ProcessosError("Escolha o tipo do vínculo.", 422);
  const noVios = tipoNoVios(tipo);
  if (!noVios) return { principal: mascararCnj(principal), tipo, paraORobo: null };
  const lista = (await buscarPastasPorCnj([principal])).get(principal) ?? [];
  const pasta = lista.find(pastaAtiva) ?? lista[0] ?? null;
  if (!pasta) {
    const daEntrada = (await lerItens(String(item.entrada_id))).find((outro) => digitos(outro.cnj) === principal && outro.repetida_de === null);
    throw new ProcessosError(
      daEntrada
        ? `O principal (linha ${daEntrada.linha}) ainda não tem pasta no VIOS: mande a linha ${daEntrada.linha} antes e, quando a pasta dela abrir, mande esta.`
        : "O principal ainda não tem pasta no VIOS: desmarque o vínculo (ligue depois no VIOS) ou abra antes a pasta do principal.",
      422
    );
  }
  return {
    principal: mascararCnj(principal),
    tipo,
    paraORobo: { pasta_principal: String(pasta.ci), tipo: noVios, subtipo: escolha.subtipo?.trim() || subtipoNoVios(noVios, (item.classe as string | null) ?? null) },
  };
}

/** O grupo do cliente no VIOS e os grupos para escolher (sem ele não há par sugerido, clientes do grupo nem etiqueta). */
export async function grupoDaEntrada(entradaId: string): Promise<{ grupo: string | null; grupos: string[] }> {
  const [{ data, error }, listas] = await Promise.all([
    db().from("proc_entradas").select("grupo_cliente").eq("id", entradaId).maybeSingle(),
    listasDaCapa().catch(() => null),
  ]);
  if (error) falhou("ler a entrada", error);
  const grupos = [...new Set((listas?.clientes ?? []).map((cliente) => cliente.grupo?.trim()).filter((grupo): grupo is string => Boolean(grupo)))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return { grupo: (data?.grupo_cliente as string | null) ?? null, grupos };
}

/** Define o grupo do cliente da entrada e dos processos dela ainda sem pasta e sem grupo. */
export async function definirGrupoDaEntrada(entradaId: string, grupo: string, ator: Ator): Promise<{ processos: number }> {
  const nome = grupo.trim().slice(0, 200);
  if (!nome) throw new ProcessosError("Escolha o grupo.", 400);
  const { error } = await db().from("proc_entradas").update({ grupo_cliente: nome }).eq("id", entradaId);
  if (error) falhou("gravar o grupo da entrada", error);
  const ids = [...new Set((await lerItens(entradaId)).map((item) => item.processo_id).filter(Boolean).map(String))];
  let processos = 0;
  for (const lote of emLotes(ids, 200)) {
    const { data, error: erroProcessos } = await db().from("proc_processos").update({ grupo_cliente: nome }).in("id", lote).is("ci", null).is("grupo_cliente", null).select("id");
    if (erroProcessos) falhou("gravar o grupo nos processos", erroProcessos);
    for (const linha of (data ?? []) as Linha[]) {
      await registrarNoHistorico(String(linha.id), "grupo_cliente", null, nome, ator);
      processos += 1;
    }
  }
  await incluirGrupoTodasAreas(nome);
  return { processos };
}
