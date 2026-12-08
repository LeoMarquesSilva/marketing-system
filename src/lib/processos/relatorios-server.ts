import "server-only";

import { randomUUID } from "crypto";
import { ProcessosError } from "./errors";
import { carregarParaPlanilha } from "./processos-server";
import { carregarCarteira } from "./rec-credito-server";
import { relatorioDaCarteira, relatorioDoCadastro, type DadosDoRelatorio } from "./relatorios-dados";
import { montarPlanilhaDoRelatorio } from "./relatorios-excel";
import { MODELOS_PRONTOS, modeloDoCorpo, modelosGuardados, nomeDoArquivo, type ModeloDeRelatorio } from "./relatorios";
import { db, falhou, type Ator } from "./server";
import { ehTrabalhista } from "./trabalhista";
import { itensTrabalhistasPorProcesso } from "./trabalhista-server";

/** Modelos de relatório salvos pela equipe: valem para todos, em proc_configuracoes (chave "relatorios"). */
const CHAVE = "relatorios";
const LIMITE_DE_MODELOS = 200;
/** Colunas que precisam dos pedidos e afastamentos trabalhistas. */
const COLUNAS_COM_ITENS = new Set(["_pedidos_detalhe", "_afastamentos", "pedidos"]);

async function lerGuardados(): Promise<ModeloDeRelatorio[]> {
  const { data, error } = await db().from("proc_configuracoes").select("valor").eq("chave", CHAVE).maybeSingle();
  if (error) falhou("carregar os modelos de relatório", error);
  return modelosGuardados(data?.valor ?? null);
}

async function gravar(modelos: ModeloDeRelatorio[], ator: Ator): Promise<void> {
  const { error } = await db()
    .from("proc_configuracoes")
    .upsert({ chave: CHAVE, valor: { modelos }, atualizado_por_nome: ator.nome, updated_at: new Date().toISOString() }, { onConflict: "chave" });
  if (error) falhou("salvar o modelo de relatório", error);
}

/** Os grupos de cliente do cadastro, para escolher no relatório. */
async function gruposDeCliente(): Promise<string[]> {
  const grupos = new Map<string, string>();
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await db().from("proc_processos").select("grupo_cliente").not("grupo_cliente", "is", null).order("id").range(inicio, inicio + 999);
    if (error) falhou("carregar os grupos de cliente", error);
    for (const linha of data ?? []) {
      const grupo = typeof linha.grupo_cliente === "string" ? linha.grupo_cliente.trim() : "";
      if (grupo && !grupos.has(grupo.toLowerCase())) grupos.set(grupo.toLowerCase(), grupo);
    }
    if (!data || data.length < 1000) break;
  }
  return [...grupos.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export async function modelosDeRelatorio(): Promise<{ prontos: ModeloDeRelatorio[]; salvos: ModeloDeRelatorio[]; grupos: string[] }> {
  const [salvos, grupos] = await Promise.all([lerGuardados(), gruposDeCliente()]);
  return { prontos: MODELOS_PRONTOS, salvos: salvos.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")), grupos };
}

/** Salva o modelo (novo, ou o salvo de mesmo id). Um modelo pronto não muda: sai uma cópia com o nome dado. */
export async function salvarModeloDeRelatorio(corpo: unknown, ator: Ator): Promise<ModeloDeRelatorio> {
  const dados = modeloDoCorpo(corpo);
  const guardados = await lerGuardados();
  const existente = dados.id ? guardados.find((modelo) => modelo.id === dados.id) : undefined;
  if (guardados.some((modelo) => modelo.id !== existente?.id && modelo.nome.toLowerCase() === dados.nome.toLowerCase())) {
    throw new ProcessosError("Já existe um modelo salvo com esse nome.");
  }
  if (!existente && guardados.length >= LIMITE_DE_MODELOS) throw new ProcessosError(`São no máximo ${LIMITE_DE_MODELOS} modelos salvos: exclua algum antes.`);
  const modelo: ModeloDeRelatorio = { ...dados, id: existente?.id ?? randomUUID(), pronto: false, atualizadoPorNome: ator.nome, atualizadoEm: new Date().toISOString() };
  await gravar(existente ? guardados.map((item) => (item.id === modelo.id ? modelo : item)) : [...guardados, modelo], ator);
  return modelo;
}

export async function excluirModeloDeRelatorio(id: string, ator: Ator): Promise<void> {
  const guardados = await lerGuardados();
  if (!guardados.some((modelo) => modelo.id === id)) throw new ProcessosError("Modelo não encontrado.", 404);
  await gravar(
    guardados.filter((modelo) => modelo.id !== id),
    ator
  );
}

const agora = () => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date());
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

/** Gera o Excel do relatório como está na tela (salvo ou não). */
export async function gerarRelatorio(corpo: unknown): Promise<{ arquivo: Buffer; nome: string; total: number }> {
  const dados = modeloDoCorpo(corpo);
  const modelo: ModeloDeRelatorio = { ...dados, id: dados.id ?? "avulso", pronto: false };
  let relatorio: DadosDoRelatorio;
  if (modelo.fonte === "carteira") {
    const { linhas, indicesAte } = await carregarCarteira();
    relatorio = relatorioDaCarteira(modelo, linhas, agora(), indicesAte);
  } else {
    const processos = await carregarParaPlanilha(null);
    // Pedidos e afastamentos só quando o relatório tem as colunas deles (e só dos trabalhistas).
    const comItens = modelo.colunas.some((chave) => COLUNAS_COM_ITENS.has(chave)) && (!modelo.areas.length || modelo.areas.includes("trabalhista"));
    const itens = comItens ? await itensTrabalhistasPorProcesso(processos.filter((processo) => ehTrabalhista(processo.valores.area)).map((processo) => processo.id)) : new Map();
    relatorio = relatorioDoCadastro(
      modelo,
      processos.map((processo) => ({ ...processo, itens: itens.get(processo.id) })),
      agora()
    );
  }
  return { arquivo: montarPlanilhaDoRelatorio(relatorio), nome: nomeDoArquivo(modelo.nome, hoje()), total: relatorio.total };
}
