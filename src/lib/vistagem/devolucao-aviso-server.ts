import "server-only";

import { avisarNoTeams } from "@/lib/notifications/avisos-teams-server";
import { avisarNoNavegador, type AvisoNoNavegador } from "@/lib/notifications/navegador-server";
import {
  avisoDaDevolucao,
  esperaQuemVistou,
  horaDoLembrete,
  lembreteDaDevolucao,
  motivoCurto,
  origemDaDevolucao,
  processoDaDevolucao,
  quemRefaz,
  type DevolucaoParaRefazer,
  type PublicacaoDevolvida,
} from "./devolucao-aviso";
import { criarCalendario } from "./dias-uteis";
import { carregarFeriados } from "./feriados";
import { admin, falhou } from "./server";

const COLUNAS =
  "id, numero_processo, numero_processo_original, status, vistado_por, revistado_por, revistado_em, reaberta_em, transferido_em, devolvido_por, devolvido_em, devolucao_motivo, devolucao_origem";

interface Pessoa {
  id: string;
  auth_id: string;
  name: string | null;
  is_active: boolean | null;
}

async function pessoasPorLogin(ids: (string | null)[]): Promise<Map<string, Pessoa>> {
  const unicos = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!unicos.length) return new Map();
  const { data, error } = await admin().from("users").select("id, auth_id, name, is_active").in("auth_id", unicos);
  if (error) falhou("carregar quem vistou e quem devolveu", error);
  return new Map(((data ?? []) as Pessoa[]).map((pessoa) => [pessoa.auth_id, pessoa]));
}

const mensagemDe = (erro: unknown) => (erro instanceof Error ? erro.message : String(erro));

/** Manda o aviso pelos dois caminhos: o navegador (para quem ativou) e o chat privado do Teams (quando ligado). */
async function avisarPessoa(pessoa: Pessoa, publicacao: PublicacaoDevolvida, tipo: "devolucao" | "lembrete", aviso: AvisoNoNavegador): Promise<{ avisada: boolean; motivo?: string }> {
  const [navegador, teams] = await Promise.all([
    avisarNoNavegador([pessoa.id], aviso),
    avisarNoTeams({ chave: `${tipo}:${publicacao.id}:${publicacao.devolvido_em}`, userId: pessoa.id, publicacaoId: publicacao.id, aviso }),
  ]);
  if (navegador.enviados > 0 || teams.naFila) return { avisada: true };
  return { avisada: false, motivo: `navegador: ${navegador.erro ?? "a pessoa ainda não ativou os avisos"}; Teams: ${teams.motivo}` };
}

/**
 * Na hora da devolução, avisa quem vistou (navegador e Teams). Nunca lança: a devolução já valeu. Quem devolveu a própria
 * vistagem não recebe aviso do que acabou de fazer.
 */
export async function avisarDevolucao(id: string): Promise<{ avisada: boolean; motivo?: string }> {
  try {
    const { data, error } = await admin().from("vistagem_publicacoes").select(COLUNAS).eq("id", id).maybeSingle();
    if (error) falhou("carregar a vistagem devolvida", error);
    const publicacao = data as PublicacaoDevolvida | null;
    if (!publicacao || !esperaQuemVistou(publicacao)) return { avisada: false, motivo: "a devolução não está mais pendente" };
    const quem = quemRefaz(publicacao);
    if (!quem) return { avisada: false, motivo: "sem registro de quem vistou" };
    if (quem === publicacao.devolvido_por) return { avisada: false, motivo: "quem devolveu foi quem vistou" };
    const pessoas = await pessoasPorLogin([quem, publicacao.devolvido_por]);
    const pessoa = pessoas.get(quem);
    if (!pessoa || pessoa.is_active === false) return { avisada: false, motivo: "quem vistou não está mais ativo" };
    const devolveu = publicacao.devolvido_por ? pessoas.get(publicacao.devolvido_por)?.name ?? null : null;
    return await avisarPessoa(pessoa, publicacao, "devolucao", avisoDaDevolucao(publicacao, devolveu));
  } catch (erro) {
    console.error("[vistagem] aviso da devolução:", mensagemDe(erro));
    return { avisada: false, motivo: mensagemDe(erro) };
  }
}

/**
 * Lembrete das devolvidas que seguem sem vistar 2 horas úteis depois, uma vez por devolução. Roda de 5 em 5 minutos
 * nos dias úteis, junto com os lembretes da Pauta. Marca no banco antes de mandar: duas rodadas ao mesmo tempo não
 * repetem o lembrete.
 */
export async function lembrarDevolucoes(agora = new Date()): Promise<{ lembradas: number; semAviso: number }> {
  const db = admin();
  const { data, error } = await db
    .from("vistagem_publicacoes")
    .select(`${COLUNAS}, devolucao_lembrete_em`)
    .eq("status", "juridico_vistar")
    .not("devolvido_em", "is", null)
    .limit(500);
  // Sem a coluna (migração 20261217110000 ainda não rodou) não há lembrete: sem a marca, ele sairia a cada rodada.
  if (error && /devolucao_lembrete_em/.test(error.message)) return { lembradas: 0, semAviso: 0 };
  if (error) falhou("carregar as vistagens devolvidas", error);
  const pendentes = ((data ?? []) as (PublicacaoDevolvida & { devolucao_lembrete_em: string | null })[]).filter(esperaQuemVistou);
  if (!pendentes.length) return { lembradas: 0, semAviso: 0 };
  const ehDiaUtil = criarCalendario(await carregarFeriados().catch(() => [] as string[]));
  const naHora = pendentes.filter((publicacao) => horaDoLembrete(publicacao, agora, ehDiaUtil));
  if (!naHora.length) return { lembradas: 0, semAviso: 0 };

  const pessoas = await pessoasPorLogin(naHora.flatMap((publicacao) => [quemRefaz(publicacao), publicacao.devolvido_por]));
  const resultado = { lembradas: 0, semAviso: 0 };
  for (const publicacao of naHora) {
    const pessoa = pessoas.get(quemRefaz(publicacao) ?? "");
    const marcar = db
      .from("vistagem_publicacoes")
      .update({ devolucao_lembrete_em: agora.toISOString() })
      .eq("id", publicacao.id)
      .eq("status", "juridico_vistar")
      .eq("devolvido_em", publicacao.devolvido_em);
    const { data: marcada, error: erroMarcar } = await (publicacao.devolucao_lembrete_em
      ? marcar.eq("devolucao_lembrete_em", publicacao.devolucao_lembrete_em)
      : marcar.is("devolucao_lembrete_em", null)
    )
      .select("id")
      .maybeSingle();
    if (erroMarcar) {
      console.error("[vistagem] marcar o lembrete da devolução:", erroMarcar.message);
      continue;
    }
    if (!marcada) continue;
    if (!pessoa || pessoa.is_active === false) {
      resultado.semAviso += 1;
      continue;
    }
    const devolveu = publicacao.devolvido_por ? pessoas.get(publicacao.devolvido_por)?.name ?? null : null;
    const { avisada } = await avisarPessoa(pessoa, publicacao, "lembrete", lembreteDaDevolucao(publicacao, devolveu, agora));
    if (avisada) resultado.lembradas += 1;
    else resultado.semAviso += 1;
  }
  return resultado;
}

/** As vistagens devolvidas que esperam por esta pessoa, da mais antiga para a mais nova (sino do ORQESTRAI). */
export async function devolucoesParaRefazer(authUserId: string): Promise<DevolucaoParaRefazer[]> {
  const { data, error } = await admin()
    .from("vistagem_publicacoes")
    .select(COLUNAS)
    .eq("status", "juridico_vistar")
    .not("devolvido_em", "is", null)
    .or(`vistado_por.eq.${authUserId},revistado_por.eq.${authUserId}`)
    .order("devolvido_em", { ascending: true })
    .limit(100);
  if (error) falhou("carregar as vistagens devolvidas", error);
  const minhas = ((data ?? []) as PublicacaoDevolvida[]).filter((publicacao) => quemRefaz(publicacao) === authUserId && esperaQuemVistou(publicacao));
  if (!minhas.length) return [];
  const pessoas = await pessoasPorLogin(minhas.map((publicacao) => publicacao.devolvido_por)).catch(() => new Map<string, Pessoa>());
  return minhas.map((publicacao) => ({
    id: publicacao.id,
    processo: processoDaDevolucao(publicacao),
    motivo: motivoCurto(publicacao.devolucao_motivo),
    por: publicacao.devolvido_por ? pessoas.get(publicacao.devolvido_por)?.name ?? null : null,
    em: publicacao.devolvido_em as string,
    origem: origemDaDevolucao(publicacao),
  }));
}
