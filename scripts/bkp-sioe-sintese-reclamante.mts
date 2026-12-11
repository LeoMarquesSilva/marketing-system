/**
 * Leva a síntese do processo e o reclamante ao BKP do SIOE (sp_publicacoes), que o racional de Publicações do painel
 * Escritório lê. Só mexe nessas duas colunas.
 *
 *   npx tsx --env-file=.env scripts/bkp-sioe-sintese-reclamante.mts [--desde=2026-11-01] [--aplicar]
 *
 * - Linhas do Orquestra (com orquestra_id): os valores de vistagem_publicacoes, como o BKP passa a gravar.
 * - Linhas da lista do SharePoint (sem orquestra_id), criadas desde --desde: a síntese pela CI da pasta e o reclamante
 *   pelo VIOS (só Justiça do Trabalho), com as mesmas regras de sintese-reclamante.ts.
 *
 * Sem --aplicar só mostra quantas mudam. Exige a SQL 20261211230000 do financeiro-bp (colunas no SIOE).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ehTrabalhista, reclamanteDaPublicacao } from "@/lib/vistagem/sintese-reclamante";
import { partesNoViosPorCnj, sintesesDoSioe } from "@/lib/vistagem/sintese-reclamante-lote";

const APLICAR = process.argv.includes("--aplicar");
const DESDE = process.argv.find((arg) => arg.startsWith("--desde="))?.slice(8) ?? "2026-11-01";
if (!/^\d{4}-\d{2}-\d{2}$/.test(DESDE)) throw new Error("--desde=AAAA-MM-DD");

const cliente = (url: string | undefined, chave: string | undefined) => createClient(url ?? "", chave ?? "", { auth: { persistSession: false } });
const orquestra = cliente(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const sioe = cliente(process.env.SIOE_SUPABASE_URL, process.env.SIOE_SUPABASE_SERVICE_ROLE_KEY);
const sama = cliente(process.env.SAMA_SUPABASE_URL, process.env.SAMA_SUPABASE_SERVICE_ROLE_KEY);

interface LinhaBkp {
  sp_id: number;
  orquestra_id: string | null;
  criado: string | null;
  numero_processo: string | null;
  pasta: string | null;
  cliente_principal: string | null;
  sintese: string | null;
  reclamante: string | null;
}

const emLotes = <T,>(itens: T[], tamanho: number) => Array.from({ length: Math.ceil(itens.length / tamanho) }, (_, i) => itens.slice(i * tamanho, (i + 1) * tamanho));

async function paginas<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error) throw new Error(error.message);
    linhas.push(...((data ?? []) as T[]));
    if ((data ?? []).length < 1000) return linhas;
  }
}

const COLUNAS = "sp_id, orquestra_id, criado, numero_processo, pasta, cliente_principal, sintese, reclamante";
const teste = await sioe.from("sp_publicacoes").select(COLUNAS).limit(1);
if (teste.error) {
  console.log(`O BKP do SIOE ainda não tem as colunas (rode a SQL 20261211230000 do financeiro-bp): ${teste.error.message}`);
  process.exitCode = 1;
} else {
  const [doOrquestra, daLista] = await Promise.all([
    paginas<LinhaBkp>((de, ate) => sioe.from("sp_publicacoes").select(COLUNAS).not("orquestra_id", "is", null).order("sp_id").range(de, ate)),
    paginas<LinhaBkp>((de, ate) => sioe.from("sp_publicacoes").select(COLUNAS).is("orquestra_id", null).gte("criado", DESDE).order("sp_id").range(de, ate)),
  ]);

  const mudancas: { sp_id: number; sintese: string | null; reclamante: string | null }[] = [];
  const anotar = (linha: LinhaBkp, sintese: string | null, reclamante: string | null) => {
    if (sintese !== linha.sintese || reclamante !== linha.reclamante) mudancas.push({ sp_id: linha.sp_id, sintese, reclamante });
  };

  // Do Orquestra: o que está em vistagem_publicacoes.
  const daVistagem = new Map<string, { sintese: string | null; reclamante: string | null }>();
  for (const lote of emLotes(doOrquestra.map((linha) => linha.orquestra_id as string), 200)) {
    const { data, error } = await orquestra.from("vistagem_publicacoes").select("id, sintese, reclamante").in("id", lote);
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as { id: string; sintese: string | null; reclamante: string | null }[]) daVistagem.set(row.id, row);
  }
  for (const linha of doOrquestra) {
    const vistagem = daVistagem.get(linha.orquestra_id as string);
    if (vistagem) anotar(linha, vistagem.sintese, vistagem.reclamante);
  }

  // Da lista do SharePoint: CI da pasta ("PROCESSO PRINCIPAL - CI 51853") e CNJ sem o incidente ("…/50002").
  const ciDe = (pasta: string | null) => pasta?.match(/CI\s*(\d+)/i)?.[1] ?? null;
  const cnjDe = (numero: string | null) => numero?.match(/\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/)?.[0] ?? null;
  const trabalhista = (linha: LinhaBkp) => {
    const cnj = cnjDe(linha.numero_processo);
    return Boolean(cnj) && ehTrabalhista(null, cnj);
  };
  const [sinteses, vios] = await Promise.all([
    sintesesDoSioe(sioe, daLista.map((linha) => ciDe(linha.pasta)).filter((ci): ci is string => Boolean(ci))),
    partesNoViosPorCnj(sama, daLista.filter(trabalhista).map((linha) => cnjDe(linha.numero_processo) as string)),
  ]);
  for (const linha of daLista) {
    const ci = ciDe(linha.pasta);
    const cnj = cnjDe(linha.numero_processo);
    const reclamante = reclamanteDaPublicacao({
      trabalhista: trabalhista(linha),
      vios: cnj ? vios.get(cnj) ?? null : null,
      djenPartes: null,
      cliente: linha.cliente_principal,
    });
    anotar(linha, ci ? sinteses.get(ci) ?? null : null, reclamante);
  }

  console.log(`BKP do SIOE — do Orquestra: ${doOrquestra.length}; da lista do SharePoint desde ${DESDE}: ${daLista.length}`);
  console.log(`  a gravar: ${mudancas.length} (com síntese: ${mudancas.filter((m) => m.sintese).length}, com reclamante: ${mudancas.filter((m) => m.reclamante).length})`);
  if (!APLICAR) {
    console.log("  sem --aplicar, nada gravado");
  } else {
    let gravadas = 0;
    for (const lote of emLotes(mudancas, 10)) {
      await Promise.all(
        lote.map(async ({ sp_id, sintese, reclamante }) => {
          const { error } = await (sioe as SupabaseClient).from("sp_publicacoes").update({ sintese, reclamante }).eq("sp_id", sp_id);
          if (error) throw new Error(`sp_id ${sp_id}: ${error.message}`);
          gravadas += 1;
        })
      );
    }
    console.log(`  gravadas: ${gravadas}`);
  }
}
