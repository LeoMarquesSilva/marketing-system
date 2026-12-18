import "server-only";

import { hojeEmBrasilia, somarDias } from "@/lib/audiencias/agenda";
import { loadEhDiaUtil } from "@/lib/ops-planner/business-days-server";
import { pessoasPorNome } from "@/lib/vistagem/pessoas-server";
import { sama } from "@/lib/vistagem/sama";
import { lerDeNovoSeCortada } from "./leitura-cortada";
import { AREAS_DA_INSOLVENCIA, PROTOCOLAR, cisAnteriores, herdar, linhaDoVios, montarListas, mudouNoVios, precisaConferir, type PreenchimentoAnterior, type TarefaVios } from "./montar";
import { GestaoPrazosError, db, exigirQueAcompanha, falhou, type Ator } from "./server";
import {
  CAMPOS_ACOMPANHAMENTO,
  CAMPOS_JURIDICO,
  LIMITE_TEXTO,
  COLUNA_DO_CAMPO,
  OPCOES_REAGENDADO,
  cumpridoAntes,
  paraPrazo,
  type CampoEditavel,
  type ListaDoDia,
  type MudancaDoPrazo,
  type PrazoAntigo,
  type PrazoDoDia,
} from "./tipos";

export const COLUNAS_VIOS = "ci, ci_do_processo, data_para_conclusao, nro_cnj, area_do_processo, tarefa, tarefa_pai, grupo_cliente, responsaveis, vios_status, data_conclusao, sincronizado_em";
const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Um `in (...)` muito longo estoura o endereço da consulta: vai em partes. */
export async function tarefasPorCi(cis: string[]): Promise<TarefaVios[]> {
  const unicas = [...new Set(cis)];
  const partes: string[][] = [];
  for (let i = 0; i < unicas.length; i += 200) partes.push(unicas.slice(i, i + 200));
  const respostas = await Promise.all(partes.map((p) => sama().from("vios_tarefas").select(COLUNAS_VIOS).in("ci", p)));
  return respostas.flatMap(({ data, error }) => {
    if (error) falhou("ler as tarefas do VIOS", error);
    return (data ?? []) as TarefaVios[];
  });
}

async function protocolaresDoVios(dia: string): Promise<TarefaVios[]> {
  const consulta = () => sama().from("vios_tarefas").select(COLUNAS_VIOS).eq("tarefa", PROTOCOLAR).in("area_do_processo", [...AREAS_DA_INSOLVENCIA]);
  const [doDia, vencidos] = await Promise.all([
    lerDeNovoSeCortada(() => consulta().eq("data_para_conclusao", dia), "prazos do dia"),
    lerDeNovoSeCortada(() => consulta().lt("data_para_conclusao", dia).eq("vios_status", "Aberta"), "prazos vencidos"),
  ]);
  if (doDia.error) falhou("ler os prazos do VIOS", doDia.error);
  if (vencidos.error) falhou("ler os prazos do VIOS", vencidos.error);
  return [...doDia.data, ...vencidos.data] as TarefaVios[];
}

/**
 * Monta ou confere a lista do dia com a cópia do VIOS: inclui os prazos novos e atualiza as colunas do VIOS. Nunca tira uma
 * linha nem mexe no que as pessoas preencheram; o prazo reagendado ou cancelado no VIOS continua na lista com o aviso.
 */
export async function conferirComVios(dia: string): Promise<{ novos: number; atualizados: number }> {
  const [protocolares, existentes] = await Promise.all([protocolaresDoVios(dia), db().from("gestao_prazos").select("*").eq("dia", dia)]);
  if (existentes.error) falhou("ler a lista do dia", existentes.error);
  const atuais = new Map((existentes.data as Record<string, unknown>[]).map((l) => [String(l.ci), l]));

  // Os que já estão na lista e mudaram de data não vêm mais na consulta do dia: são lidos pela CI.
  const lidos = new Set(protocolares.map((t) => t.ci));
  const queSairam = await tarefasPorCi([...atuais.keys()].filter((ci) => !lidos.has(ci)));
  const todos = [...protocolares, ...queSairam];
  const etapas = await tarefasPorCi(todos.flatMap((t) => cisAnteriores(t.ci)));
  const porCi = new Map(etapas.map((t) => [t.ci, t]));

  const { linhas, antigos } = montarListas(dia, protocolares, porCi);
  const novas = linhas.filter((l) => !atuais.has(l.ci));
  if (novas.length) {
    const { data, error } = await db()
      .from("gestao_prazos")
      .select("ci, dia, enviado, revisado, protocolado, responsavel_revisao")
      .in("ci", novas.map((l) => l.ci))
      .lt("dia", dia)
      .gte("dia", somarDias(dia, -15))
      .order("dia", { ascending: true });
    if (error) falhou("ler o dia anterior", error);
    const anteriores = new Map((data as PreenchimentoAnterior[]).map((a) => [a.ci, a]));
    // Todas as linhas com as mesmas colunas: o PostgREST grava null nas que faltarem em alguma.
    const inserir = novas.map((l) => ({ ...l, enviado: null, revisado: null, protocolado: null, responsavel_revisao: null, ...herdar(anteriores.get(l.ci)) }));
    const gravou = await db().from("gestao_prazos").upsert(inserir, { onConflict: "dia,ci", ignoreDuplicates: true });
    if (gravou.error) falhou("gravar a lista do dia", gravou.error);
  }

  const mudancas = todos.flatMap((t) => {
    const atual = atuais.get(t.ci);
    if (!atual) return [];
    const nova = linhaDoVios(t, porCi);
    return mudouNoVios(atual, nova) ? [{ id: String(atual.id), nova }] : [];
  });
  const respostas = await Promise.all(mudancas.map(({ id, nova }) => db().from("gestao_prazos").update(nova).eq("id", id)));
  const comErro = respostas.find((r) => r.error);
  if (comErro) falhou("atualizar os prazos com o VIOS", comErro.error);

  const leituras = protocolares.map((t) => t.sincronizado_em).filter((s): s is string => Boolean(s)).sort();
  const doDia = await db()
    .from("gestao_prazos_dias")
    .upsert({ dia, atualizado_em: new Date().toISOString(), vios_lido_em: leituras.at(-1) ?? null, antigos }, { onConflict: "dia" });
  if (doDia.error) falhou("registrar o dia", doDia.error);
  return { novos: novas.length, atualizados: mudancas.length };
}

/** A rotina da manhã e a do meio-dia: só em dia útil. */
export async function rodarRotina(): Promise<{ dia: string; diaUtil: boolean; novos: number; atualizados: number }> {
  const dia = hojeEmBrasilia();
  const ehDiaUtil = await loadEhDiaUtil();
  if (!ehDiaUtil(dia)) return { dia, diaUtil: false, novos: 0, atualizados: 0 };
  return { dia, diaUtil: true, ...(await conferirComVios(dia)) };
}

interface LinhaDoDia {
  dia: string;
  atualizado_em: string;
  vios_lido_em: string | null;
  antigos: PrazoAntigo[] | null;
}

async function diasComLista(): Promise<LinhaDoDia[]> {
  const { data, error } = await db().from("gestao_prazos_dias").select("dia, atualizado_em, vios_lido_em, antigos").order("dia", { ascending: false }).limit(90);
  if (error) falhou("ler os dias", error);
  return data as LinhaDoDia[];
}

/** A Insolvência, para "Responsável pela Revisão". */
export async function pessoasDaInsolvencia(): Promise<string[]> {
  const { data, error } = await db().from("users").select("name").eq("department", "Insolvência").neq("is_active", false).order("name");
  if (error) falhou("ler a equipe", error);
  return (data ?? []).map((u) => String(u.name ?? "").trim()).filter(Boolean);
}

/** As fotos do RH e dos usuários, pelo nome. Se a leitura falhar, a tela mostra as iniciais. */
export async function fotosDe(nomes: (string | null)[]): Promise<Record<string, string>> {
  try {
    return (await pessoasPorNome(nomes)).fotos;
  } catch (e) {
    console.error("[gestao-prazos] fotos", e);
    return {};
  }
}

/** A lista de um dia (sem `dia`: hoje ou, fora de dia útil, o último com lista). A de hoje é montada na primeira abertura. */
export async function lerDia(pedido: string | null, ator: Ator): Promise<ListaDoDia> {
  if (pedido && !DIA.test(pedido)) throw new GestaoPrazosError("Dia inválido.");
  const hoje = hojeEmBrasilia();
  let dias = await diasComLista();
  if (!pedido || pedido === hoje) {
    const deHoje = dias.find((d) => d.dia === hoje);
    if (precisaConferir(deHoje?.atualizado_em ?? null, new Date()) && (deHoje || (await loadEhDiaUtil())(hoje))) {
      await conferirComVios(hoje);
      dias = await diasComLista();
    }
  }
  const dia = pedido ?? (dias.some((d) => d.dia === hoje) ? hoje : (dias[0]?.dia ?? hoje));
  const [prazos, pessoas] = await Promise.all([prazosEntre(dia, dia), pessoasDaInsolvencia()]);
  const fotos = await fotosDe([...prazos.flatMap((p) => [...p.responsaveisProtocolo, p.revisorVios, p.responsavelRevisao, p.atualizadoPor]), ...pessoas, ator.nome]);
  const registro = dias.find((d) => d.dia === dia);
  return {
    dia,
    hoje,
    dias: dias.map((d) => d.dia),
    prazos,
    antigos: ator.acompanha ? (registro?.antigos ?? []) : [],
    viosLidoEm: registro?.vios_lido_em ?? null,
    pessoas,
    fotos,
    eu: ator.nome,
    acompanha: ator.acompanha,
  };
}

/** Os prazos da tela e do Excel. O D-1 que já estava na lista e aparece no VIOS como protocolado antes fica no banco, mas sai daqui. */
async function prazosEntre(de: string, ate: string): Promise<PrazoDoDia[]> {
  const prazos: PrazoDoDia[] = [];
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await db()
      .from("gestao_prazos")
      .select("*")
      .gte("dia", de)
      .lte("dia", ate)
      .order("dia")
      .order("data_tarefa")
      .order("ci")
      .range(inicio, inicio + 999);
    if (error) falhou("ler os prazos", error);
    prazos.push(...(data as Record<string, unknown>[]).map(paraPrazo));
    if (data.length < 1000) return prazos.filter((p) => !cumpridoAntes(p));
  }
}

/** O mês inteiro, para o Excel (uma aba por dia, como a planilha). */
export async function lerMes(mes: string | null): Promise<{ mes: string; prazos: PrazoDoDia[] }> {
  if (!mes || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new GestaoPrazosError("Mês inválido.");
  const [ano, m] = mes.split("-").map(Number);
  const ultimo = new Date(Date.UTC(ano, m, 0)).toISOString().slice(0, 10);
  return { mes, prazos: await prazosEntre(`${mes}-01`, ultimo) };
}

function valorValido(campo: CampoEditavel, valor: unknown): boolean | string | null {
  if (valor === null || valor === undefined || valor === "") return null;
  if (campo === "enviado" || campo === "revisado" || campo === "protocolado" || campo === "computavelFatal") {
    if (typeof valor !== "boolean") throw new GestaoPrazosError("Responda Sim ou Não.");
    return valor;
  }
  if (typeof valor !== "string") throw new GestaoPrazosError("Valor inválido.");
  const texto = valor.trim().slice(0, campo === "responsavelRevisao" ? 120 : LIMITE_TEXTO);
  if (campo === "reagendado" && !OPCOES_REAGENDADO.some((o) => o.valor === texto)) throw new GestaoPrazosError("Escolha uma opção da lista.");
  return texto || null;
}

/** Um campo por vez: duas pessoas na mesma linha não apagam o que a outra marcou. O histórico sai pelo gatilho do banco. */
export async function preencher(id: string, corpo: Record<string, unknown>, ator: Ator): Promise<PrazoDoDia> {
  const campo = corpo.campo as CampoEditavel;
  const doJuridico = (CAMPOS_JURIDICO as readonly string[]).includes(campo);
  if (!doJuridico && !(CAMPOS_ACOMPANHAMENTO as readonly string[]).includes(campo)) throw new GestaoPrazosError("Campo inválido.");
  if (!doJuridico) exigirQueAcompanha(ator);
  const { data, error } = await db()
    .from("gestao_prazos")
    .update({ [COLUNA_DO_CAMPO[campo]]: valorValido(campo, corpo.valor), atualizado_por: ator.nome, atualizado_em: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) falhou("salvar o preenchimento", error);
  if (!data) throw new GestaoPrazosError("Prazo não encontrado.", 404);
  return paraPrazo(data);
}

export async function historico(id: string): Promise<MudancaDoPrazo[]> {
  const { data, error } = await db().from("gestao_prazos_historico").select("id, campo, de, para, por, em").eq("prazo_id", id).order("id", { ascending: false }).limit(100);
  if (error) falhou("ler o histórico", error);
  return data as MudancaDoPrazo[];
}
