import type { SupabaseClient } from "@supabase/supabase-js";
import { ehTrabalhista, reclamanteDaPublicacao, sinteseLimpa, type ParteDoDjen, type PartesNoVios } from "./sintese-reclamante";

/**
 * Grava `sintese` e `reclamante` nas publicações (regras em sintese-reclamante.ts). Recebe os clientes do Supabase para
 * servir à rotina do servidor e ao script de preenchimento das antigas (scripts/publicacoes-sintese-reclamante.mts).
 * Só grava o que mudou.
 */

export interface ClientesSinteseReclamante {
  orquestra: SupabaseClient;
  sioe: SupabaseClient;
  sama: SupabaseClient;
}

/**
 * - `ids` / `arquivoId`: as publicações indicadas (triagem de um arquivo, pendência resolvida);
 * - `rotina`: as que ainda estão na esteira e as captadas nos últimos 3 dias (pega as duplicidades do dia);
 * - `todas`: a tabela inteira (só o script).
 */
export type FiltroSinteseReclamante = { ids: string[] } | { arquivoId: string } | { rotina: true } | { todas: true };

export interface ResumoSinteseReclamante {
  publicacoes: number;
  comSintese: number;
  comReclamante: number;
  atualizadas: number;
  /** As colunas ainda não existem (o SQL não rodou): nada é gravado. */
  semColunas?: boolean;
}

/** Publicações que saíram da esteira: a rotina não confere de novo. */
const FORA_DA_ESTEIRA = ["checado", "descartada", "duplicidade"];
const POR_CONSULTA = 200;
const PAGINA = 1000;
/** Processos consultados ao mesmo tempo no SAMA (como na parte contrária da Pauta). */
const SIMULTANEOS = 8;
const DIA = 24 * 60 * 60 * 1000;

interface Linha {
  id: string;
  status: string;
  pasta_ci: string | null;
  cliente: string | null;
  numero_processo: string | null;
  processo_digitos: string | null;
  justica: string | null;
  djen_partes: ParteDoDjen[] | null;
  duplicidade_de: string | null;
  sintese: string | null;
  reclamante: string | null;
}

const COLUNAS = "id, status, pasta_ci, cliente, numero_processo, processo_digitos, justica, djen_partes, duplicidade_de, sintese, reclamante";

type Pagina = (de: number, ate: number) => PromiseLike<{ data: unknown[] | null; error: { message: string; code?: string } | null }>;

class ColunasAusentes extends Error {}

function falhou(acao: string, erro: { message: string; code?: string } | null): never {
  if (erro?.code === "42703" || /column .*(sintese|reclamante).* does not exist/i.test(erro?.message ?? "")) throw new ColunasAusentes();
  throw new Error(`Falha ao ${acao}: ${erro?.message ?? "sem resposta"}`);
}

function emLotes<T>(itens: readonly T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho));
  return lotes;
}

async function todasAsPaginas(pagina: Pagina): Promise<Linha[]> {
  const linhas: Linha[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await pagina(de, de + PAGINA - 1);
    if (error) falhou("carregar as publicações", error);
    linhas.push(...((data ?? []) as Linha[]));
    if ((data ?? []).length < PAGINA) return linhas;
  }
}

async function carregarLinhas(db: SupabaseClient, filtro: FiltroSinteseReclamante, agora: Date): Promise<Linha[]> {
  const tabela = () => db.from("vistagem_publicacoes").select(COLUNAS);
  if ("ids" in filtro) {
    const lotes = await Promise.all(
      emLotes([...new Set(filtro.ids)], POR_CONSULTA).map((ids) => todasAsPaginas((de, ate) => tabela().in("id", ids).order("id").range(de, ate)))
    );
    return lotes.flat();
  }
  if ("arquivoId" in filtro) return todasAsPaginas((de, ate) => tabela().eq("kurier_arquivo_id", filtro.arquivoId).order("id").range(de, ate));
  if ("todas" in filtro) return todasAsPaginas((de, ate) => tabela().order("id").range(de, ate));
  const desde = new Date(agora.getTime() - 3 * DIA).toISOString();
  const [naEsteira, recentes] = await Promise.all([
    todasAsPaginas((de, ate) => tabela().not("status", "in", `(${FORA_DA_ESTEIRA.join(",")})`).order("id").range(de, ate)),
    todasAsPaginas((de, ate) => tabela().gte("created_at", desde).order("id").range(de, ate)),
  ]);
  return [...new Map([...naEsteira, ...recentes].map((linha) => [linha.id, linha])).values()];
}

/** A duplicidade não passa pela triagem: usa a pasta e o cliente da principal. */
async function principais(db: SupabaseClient, linhas: Linha[]): Promise<Map<string, { pasta_ci: string | null; cliente: string | null }>> {
  const ids = [...new Set(linhas.filter((l) => l.duplicidade_de && !l.pasta_ci).map((l) => l.duplicidade_de as string))];
  const mapa = new Map<string, { pasta_ci: string | null; cliente: string | null }>();
  for (const lote of emLotes(ids, POR_CONSULTA)) {
    const { data, error } = await db.from("vistagem_publicacoes").select("id, pasta_ci, cliente").in("id", lote);
    if (error) falhou("carregar as publicações principais", error);
    for (const row of (data ?? []) as { id: string; pasta_ci: string | null; cliente: string | null }[]) mapa.set(row.id, row);
  }
  return mapa;
}

/** Síntese por CI no SIOE (`processos_completo.observacoes`). */
export async function sintesesDoSioe(sioe: SupabaseClient, cis: string[]): Promise<Map<string, string | null>> {
  const mapa = new Map<string, string | null>();
  for (const lote of emLotes([...new Set(cis)], POR_CONSULTA)) {
    const { data, error } = await sioe.from("processos_completo").select("ci, observacoes").in("ci", lote);
    if (error) throw new Error(`Falha ao ler a síntese no SIOE: ${error.message}`);
    for (const row of (data ?? []) as { ci: string | number; observacoes: string | null }[]) {
      const ci = String(row.ci);
      mapa.set(ci, mapa.get(ci) ?? sinteseLimpa(row.observacoes));
    }
  }
  return mapa;
}

/** Partes do processo no VIOS (cópia do SAMA): qualquer tarefa do processo traz os dois polos; vale a mais recente. */
export async function partesNoViosPorCnj(sama: SupabaseClient, cnjs: string[]): Promise<Map<string, PartesNoVios>> {
  const mapa = new Map<string, PartesNoVios>();
  for (const lote of emLotes([...new Set(cnjs)], SIMULTANEOS)) {
    await Promise.all(
      lote.map(async (cnj) => {
        const { data, error } = await sama
          .from("vios_tarefas")
          .select("cliente, partes_ativas, partes_passivas")
          .eq("nro_cnj", cnj)
          .not("partes_ativas", "is", null)
          .order("updated_at", { ascending: false })
          .limit(1);
        if (error) throw new Error(`Falha ao ler as partes do processo no SAMA: ${error.message}`);
        const tarefa = (data ?? [])[0] as { cliente: string | null; partes_ativas: string[] | string | null; partes_passivas: string[] | string | null } | undefined;
        if (tarefa) mapa.set(cnj, { ativas: tarefa.partes_ativas, passivas: tarefa.partes_passivas, cliente: tarefa.cliente });
      })
    );
  }
  return mapa;
}

export async function preencherSinteseEReclamante(
  clientes: ClientesSinteseReclamante,
  filtro: FiltroSinteseReclamante,
  opcoes: { aplicar?: boolean; agora?: Date } = {}
): Promise<ResumoSinteseReclamante & { mudancas: { id: string; sintese: string | null; reclamante: string | null }[] }> {
  const resumo = { publicacoes: 0, comSintese: 0, comReclamante: 0, atualizadas: 0, mudancas: [] as { id: string; sintese: string | null; reclamante: string | null }[] };
  let linhas: Linha[];
  try {
    linhas = await carregarLinhas(clientes.orquestra, filtro, opcoes.agora ?? new Date());
  } catch (erro) {
    if (erro instanceof ColunasAusentes) return { ...resumo, semColunas: true };
    throw erro;
  }
  resumo.publicacoes = linhas.length;
  if (!linhas.length) return resumo;

  const daPrincipal = await principais(clientes.orquestra, linhas);
  const pastaDe = (linha: Linha) => (linha.pasta_ci ?? (linha.duplicidade_de ? daPrincipal.get(linha.duplicidade_de)?.pasta_ci : null) ?? "").replace(/\D/g, "");
  const clienteDe = (linha: Linha) => linha.cliente ?? (linha.duplicidade_de ? daPrincipal.get(linha.duplicidade_de)?.cliente : null) ?? null;
  const trabalhista = (linha: Linha) => ehTrabalhista(linha.justica, linha.processo_digitos);

  const [sinteses, vios] = await Promise.all([
    sintesesDoSioe(clientes.sioe, linhas.map(pastaDe).filter(Boolean)),
    partesNoViosPorCnj(clientes.sama, linhas.filter((l) => trabalhista(l) && l.numero_processo).map((l) => l.numero_processo as string)),
  ]);

  for (const linha of linhas) {
    const pasta = pastaDe(linha);
    const sintese = pasta ? sinteses.get(pasta) ?? null : null;
    const reclamante = reclamanteDaPublicacao({
      trabalhista: trabalhista(linha),
      vios: linha.numero_processo ? vios.get(linha.numero_processo) ?? null : null,
      djenPartes: linha.djen_partes,
      cliente: clienteDe(linha),
    });
    if (sintese) resumo.comSintese += 1;
    if (reclamante) resumo.comReclamante += 1;
    if (sintese !== linha.sintese || reclamante !== linha.reclamante) resumo.mudancas.push({ id: linha.id, sintese, reclamante });
  }

  if (opcoes.aplicar === false) return resumo;
  for (const lote of emLotes(resumo.mudancas, 10)) {
    await Promise.all(
      lote.map(async ({ id, sintese, reclamante }) => {
        const { error } = await clientes.orquestra.from("vistagem_publicacoes").update({ sintese, reclamante }).eq("id", id);
        if (error) falhou("gravar a síntese e o reclamante", error);
        resumo.atualizadas += 1;
      })
    );
  }
  return resumo;
}
