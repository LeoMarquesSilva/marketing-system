import "server-only";

import { hojeEmBrasilia, somarDias } from "@/lib/audiencias/agenda";
import { loadEhDiaUtil } from "@/lib/ops-planner/business-days-server";
import { chaveNome } from "@/lib/vistagem/agendamento";
import { sama } from "@/lib/vistagem/sama";
import { AREAS_DA_INSOLVENCIA, DIAS_NA_LISTA, PROTOCOLAR, REVISAR, cisAnteriores, precisaConferir, type TarefaVios } from "./montar";
import { COLUNAS_VIOS, conferirComVios, fotosDe, pessoasDaInsolvencia, tarefasPorCi } from "./prazos-server";
import {
  DIAS_DA_REVISAO,
  TAREFAS_24H,
  candidatas,
  cisSeguintes,
  herdarOrientacao,
  linhaDaOrientacao,
  opcoesDoQuadro,
  paraOrientacao,
  paraRedistribuicao,
  problemaDoPedido,
  prontasParaRevisao,
  resolvida,
  trocaJaNoVios,
  type Candidata,
  type DiaDeRedistribuicoes,
  type LinhaOrientacao,
  type ModoDoRobo,
  type Orientacao,
  type PedidoDeRedistribuicao,
  type QuadroOrientacao,
  type Redistribuicao,
} from "./redistribuicoes";
import { enfileirarRedistribuicao, respostasDoRobo } from "./robo-redistribuicao";
import { GestaoPrazosError, db, exigirQueAcompanha, falhou, type Ator } from "./server";
import { LIMITE_TEXTO } from "./tipos";

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const EM_ANDAMENTO = ["pendente", "enviado", "erro"];
/** Situações em que uma pessoa, ou a cópia do VIOS, ainda pode mudar a troca. */
const FORA_DO_ROBO = ["pendente", "erro"];
/** Trocas que estão com o robô. */
const COM_O_ROBO = ["enviado"];
/** Passado isto sem a linha aparecer na fila, o pedido não chegou ao robô. */
const ESPERA_DA_FILA_MS = 2 * 60_000;
const NAO_CHEGOU = "A troca não chegou à fila do robô.";
type Linha = Record<string, unknown>;

const daInsolvencia = () => sama().from("vios_tarefas").select(COLUNAS_VIOS).in("area_do_processo", [...AREAS_DA_INSOLVENCIA]);

async function tarefasDe24h(dia: string): Promise<TarefaVios[]> {
  const { data, error } = await daInsolvencia()
    .in("tarefa", [...TAREFAS_24H])
    .eq("vios_status", "Aberta")
    .lte("data_para_conclusao", dia)
    .gte("data_para_conclusao", somarDias(dia, -DIAS_NA_LISTA));
  if (error) falhou("ler as tarefas de 24 horas do VIOS", error);
  return data as TarefaVios[];
}

/** Os Protocolar abertos com data entre `de` e `ate`, e as tarefas do fluxo de cada um. */
async function fluxosAbertos(de: string, ate: string): Promise<{ protocolares: TarefaVios[]; porCi: Map<string, TarefaVios> }> {
  const protocolares: TarefaVios[] = [];
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await daInsolvencia()
      .eq("tarefa", PROTOCOLAR)
      .eq("vios_status", "Aberta")
      .gte("data_para_conclusao", de)
      .lte("data_para_conclusao", ate)
      .order("ci")
      .range(inicio, inicio + 999);
    if (error) falhou("ler os prazos do VIOS", error);
    protocolares.push(...(data as TarefaVios[]));
    if (data.length < 1000) break;
  }
  const etapas = await tarefasPorCi(protocolares.flatMap((p) => cisAnteriores(p.ci)));
  return { protocolares, porCi: new Map([...protocolares, ...etapas].map((t) => [t.ci, t])) };
}

const igual = (atual: Linha, nova: LinhaOrientacao) =>
  (Object.keys(nova) as (keyof LinhaOrientacao)[]).every((k) => JSON.stringify(atual[k] ?? null) === JSON.stringify(nova[k] ?? null));
const chaveDa = (quadro: unknown, ci: unknown) => `${quadro}:${ci}`;

/**
 * Monta ou confere os quadros do dia: as tarefas de 24 horas abertas até hoje, o que está pronto para revisão e o que ficou
 * pendente no dia anterior. Como nos FATAIS, atualiza as colunas do VIOS e não mexe no que as pessoas escreveram.
 */
export async function conferirOrientacoes(dia: string): Promise<{ novas: number; atualizadas: number; trocasNoVios: number }> {
  const [de24h, fluxos, existentes, anteriores] = await Promise.all([
    tarefasDe24h(dia),
    fluxosAbertos(dia, somarDias(dia, DIAS_DA_REVISAO)),
    db().from("gestao_orientacoes").select("*").eq("dia", dia),
    db().from("gestao_orientacoes").select("*").lt("dia", dia).gte("dia", somarDias(dia, -15)).order("dia", { ascending: true }),
  ]);
  if (existentes.error) falhou("ler os quadros do dia", existentes.error);
  if (anteriores.error) falhou("ler o dia anterior", anteriores.error);
  const atuais = new Map((existentes.data as Linha[]).map((l) => [chaveDa(l.quadro, l.ci), l]));
  const antes = new Map((anteriores.data as Linha[]).map((l) => [chaveDa(l.quadro, l.ci), paraOrientacao(l)]));

  // Do último dia com lista continua o que a equipe ainda cobrava ou tinha incluído à mão, enquanto estiver aberto no VIOS.
  const ultimoDia = (anteriores.data as Linha[]).at(-1)?.dia;
  const queContinuam = [...antes.values()].filter((o) => o.dia === ultimoDia && !o.removida && !resolvida(o) && (o.status || o.incluidaPor));

  const lidas = new Map([...de24h, ...fluxos.porCi.values()].map((t) => [t.ci, t]));
  const lerFaltantes = async (cis: string[]) => {
    for (const t of await tarefasPorCi(cis.filter((ci) => !lidas.has(ci)))) lidas.set(t.ci, t);
  };
  const daLista = [...queContinuam.map((o) => o.ci), ...[...atuais.values()].map((l) => String(l.ci))];
  await lerFaltantes(daLista);
  await lerFaltantes(daLista.flatMap(cisSeguintes));

  const doDia = new Map<string, { quadro: QuadroOrientacao; tarefa: TarefaVios; incluidaPor: string | null }>();
  const por = (quadro: QuadroOrientacao, tarefa: TarefaVios | undefined, incluidaPor: string | null = null) => {
    if (!tarefa?.data_para_conclusao || tarefa.vios_status !== "Aberta") return;
    const chave = chaveDa(quadro, tarefa.ci);
    if (!doDia.has(chave)) doDia.set(chave, { quadro, tarefa, incluidaPor });
  };
  for (const t of de24h) por("24h", t);
  for (const t of prontasParaRevisao(fluxos.protocolares, fluxos.porCi)) por("revisao", t);
  for (const o of queContinuam) por(o.quadro, lidas.get(o.ci), o.incluidaPor);

  const novas = [...doDia].filter(([chave]) => !atuais.has(chave));
  if (novas.length) {
    const inserir = novas.map(([chave, { quadro, tarefa, incluidaPor }]) => ({
      dia,
      quadro,
      data_tarefa: tarefa.data_para_conclusao,
      ...linhaDaOrientacao(tarefa, lidas),
      ...herdarOrientacao(antes.get(chave)),
      incluida_por: incluidaPor,
    }));
    const { error } = await db().from("gestao_orientacoes").upsert(inserir, { onConflict: "dia,quadro,ci", ignoreDuplicates: true });
    if (error) falhou("gravar os quadros do dia", error);
  }

  const mudancas = [...atuais.values()].flatMap((l) => {
    const t = lidas.get(String(l.ci));
    if (!t) return [];
    const nova = linhaDaOrientacao(t, lidas);
    return igual(l, nova) ? [] : [{ id: String(l.id), nova }];
  });
  const respostas = await Promise.all(mudancas.map(({ id, nova }) => db().from("gestao_orientacoes").update(nova).eq("id", id)));
  const comErro = respostas.find((r) => r.error);
  if (comErro) falhou("atualizar os quadros com o VIOS", comErro.error);

  const trocasNoVios = await confirmarPelaCopia();
  const registro = await db().from("gestao_prazos_dias").update({ orientacoes_em: new Date().toISOString() }).eq("dia", dia);
  if (registro.error) falhou("registrar o dia", registro.error);
  return { novas: novas.length, atualizadas: mudancas.length, trocasNoVios };
}

/** Só muda a troca que ainda está numa das situações de `de`: dois cliques não viram dois pedidos. */
async function mudarVios(ids: string[], de: string[], campos: Linha): Promise<Redistribuicao[]> {
  const { data, error } = await db()
    .from("gestao_redistribuicoes")
    .update({ ...campos, vios_em: new Date().toISOString() })
    .in("id", ids)
    .in("vios", de)
    .select("*");
  if (error) falhou("atualizar a redistribuição", error);
  return (data as Linha[]).map(paraRedistribuicao);
}

/** A troca que a cópia do VIOS já mostra vira "OK" sozinha, tenha sido feita pelo robô ou por alguém direto lá. */
async function confirmarPelaCopia(): Promise<number> {
  const { data, error } = await db().from("gestao_redistribuicoes").select("*").in("vios", FORA_DO_ROBO);
  if (error) falhou("ler as redistribuições", error);
  const abertas = (data as Linha[]).map(paraRedistribuicao);
  const porCi = new Map((await tarefasPorCi(abertas.map((r) => r.ci))).map((t) => [t.ci, t]));
  const feitas = abertas.filter((r) => {
    const t = porCi.get(r.ci);
    return t && trocaJaNoVios(r, t);
  });
  if (feitas.length) await mudarVios(feitas.map((r) => r.id), FORA_DO_ROBO, { vios: "ok", vios_por: "VIOS", vios_detalhe: null });
  return feitas.length;
}

async function modoDoRobo(): Promise<ModoDoRobo> {
  const { data, error } = await db().from("gestao_prazos_config").select("redistribuicao_vios").maybeSingle();
  if (error) falhou("ler a configuração do robô", error);
  return (data?.redistribuicao_vios as ModoDoRobo | undefined) ?? "manual";
}

/** Traz da fila do robô o resultado das trocas que estão com ele. */
async function atualizarPeloRobo(): Promise<void> {
  const { data, error } = await db().from("gestao_redistribuicoes").select("id, fila_id, vios_em").in("vios", COM_O_ROBO);
  if (error) falhou("ler as redistribuições", error);
  const enviadas = (data ?? []) as { id: string; fila_id: string; vios_em: string }[];
  const respostas = new Map((await respostasDoRobo(enviadas.map((e) => e.fila_id))).map((r) => [r.id, r]));
  for (const { id, fila_id, vios_em } of enviadas) {
    const r = respostas.get(fila_id);
    let campos: Linha | null = null;
    if (!r) campos = Date.now() - Date.parse(vios_em) > ESPERA_DA_FILA_MS ? { vios: "erro", vios_por: "Robô", vios_detalhe: NAO_CHEGOU } : null;
    else if (r.status === "erro") campos = { vios: "erro", vios_por: "Robô", vios_detalhe: r.erro };
    else if (r.status === "concluido" && r.simular) campos = { vios: "pendente", vios_por: null, vios_detalhe: "O robô simulou a troca sem erro. Nada foi gravado no VIOS." };
    else if (r.status === "concluido") campos = { vios: "ok", vios_por: "Robô", vios_detalhe: r.avisos.join(" ") || null };
    if (campos) await mudarVios([id], COM_O_ROBO, campos);
  }
}

/** Reserva a troca antes de pôr na fila, já com o id que ela terá lá. */
async function mandarAoRobo(r: Redistribuicao, modo: ModoDoRobo): Promise<Redistribuicao> {
  if (modo === "manual") return r;
  const filaId = crypto.randomUUID();
  const enviada = aMudada(await mudarVios([r.id], FORA_DO_ROBO, { vios: "enviado", vios_por: null, vios_detalhe: null, fila_id: filaId }));
  try {
    await enfileirarRedistribuicao(enviada, filaId, modo === "simular");
    return enviada;
  } catch (e) {
    return aMudada(await mudarVios([r.id], COM_O_ROBO, { vios: "erro", vios_por: "Robô", vios_detalhe: e instanceof GestaoPrazosError ? e.message : NAO_CHEGOU }));
  }
}

function aMudada([r]: Redistribuicao[]): Redistribuicao {
  if (!r) throw new GestaoPrazosError("Esta troca acabou de mudar. Atualize a página.", 409);
  return r;
}

/** Os três quadros de um dia (sem `dia`: hoje ou, fora de dia útil, o último com lista). */
export async function lerRedistribuicoes(pedido: string | null, ator: Ator): Promise<DiaDeRedistribuicoes> {
  if (pedido && !DIA.test(pedido)) throw new GestaoPrazosError("Dia inválido.");
  const hoje = hojeEmBrasilia();
  const lerDias = async () => {
    const { data, error } = await db().from("gestao_prazos_dias").select("dia, orientacoes_em, vios_lido_em").order("dia", { ascending: false }).limit(90);
    if (error) falhou("ler os dias", error);
    return data as { dia: string; orientacoes_em: string | null; vios_lido_em: string | null }[];
  };
  let todos = await lerDias();
  if (!pedido || pedido === hoje) {
    const deHoje = todos.find((d) => d.dia === hoje);
    if (precisaConferir(deHoje?.orientacoes_em ?? null, new Date()) && (deHoje || (await loadEhDiaUtil())(hoje))) {
      if (!deHoje) await conferirComVios(hoje);
      await conferirOrientacoes(hoje);
      todos = await lerDias();
    }
  }
  const dias = todos.filter((d) => d.orientacoes_em);
  const dia = pedido ?? (dias.some((d) => d.dia === hoje) ? hoje : (dias[0]?.dia ?? hoje));
  await atualizarPeloRobo();
  const [{ redistribuicoes: doDia, orientacoes }, deAntes, pessoas, robo] = await Promise.all([
    quadrosEntre(dia, dia),
    dia === hoje ? trocasAbertasAntesDe(hoje) : [],
    pessoasDaInsolvencia(),
    modoDoRobo(),
  ]);
  const redistribuicoes = [...deAntes, ...doDia];
  const nomes = [...redistribuicoes.flatMap((r) => [r.responsavel, r.novoResponsavel, r.pedidoPor]), ...orientacoes.flatMap((o) => [...o.responsaveis, o.atualizadoPor])];
  return {
    dia,
    hoje,
    dias: dias.map((d) => d.dia),
    redistribuicoes,
    orientacoes,
    viosLidoEm: todos.find((d) => d.dia === dia)?.vios_lido_em ?? null,
    pessoas,
    fotos: await fotosDe([...nomes, ...pessoas, ator.nome]),
    eu: ator.nome,
    acompanha: ator.acompanha,
    robo,
  };
}

/** A troca que ainda não está no VIOS continua na lista de hoje, para ninguém esquecer dela. */
async function trocasAbertasAntesDe(dia: string): Promise<Redistribuicao[]> {
  const { data, error } = await db().from("gestao_redistribuicoes").select("*").in("vios", EM_ANDAMENTO).lt("dia", dia).order("dia").order("protocolar_em").order("ci");
  if (error) falhou("ler as redistribuições", error);
  return (data as Linha[]).map(paraRedistribuicao);
}

async function quadrosEntre(de: string, ate: string): Promise<{ redistribuicoes: Redistribuicao[]; orientacoes: Orientacao[] }> {
  const ler = async (tabela: "gestao_redistribuicoes" | "gestao_orientacoes", ordem: string) => {
    const linhas: Linha[] = [];
    for (let inicio = 0; ; inicio += 1000) {
      const { data, error } = await db().from(tabela).select("*").gte("dia", de).lte("dia", ate).order("dia").order(ordem).order("ci").range(inicio, inicio + 999);
      if (error) falhou("ler os quadros", error);
      linhas.push(...(data as Linha[]));
      if (data.length < 1000) return linhas;
    }
  };
  const [trocas, orientacoes] = await Promise.all([ler("gestao_redistribuicoes", "protocolar_em"), ler("gestao_orientacoes", "data_tarefa")]);
  return {
    redistribuicoes: trocas.map(paraRedistribuicao).filter((r) => r.vios !== "desfeita"),
    orientacoes: orientacoes.map(paraOrientacao).filter((o) => !o.removida),
  };
}

export async function lerMesDeRedistribuicoes(mes: string | null): Promise<{ mes: string; redistribuicoes: Redistribuicao[]; orientacoes: Orientacao[] }> {
  if (!mes || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new GestaoPrazosError("Mês inválido.");
  const [ano, m] = mes.split("-").map(Number);
  return { mes, ...(await quadrosEntre(`${mes}-01`, new Date(Date.UTC(ano, m, 0)).toISOString().slice(0, 10))) };
}

/** O que dá para redistribuir hoje: Enviar e Revisar abertos, inclusive os de Protocolar vencido há até 30 dias. */
export async function lerCandidatas(ator: Ator): Promise<Candidata[]> {
  exigirQueAcompanha(ator);
  const [{ protocolares, porCi }, { data, error }] = await Promise.all([
    fluxosAbertos(somarDias(hojeEmBrasilia(), -DIAS_NA_LISTA), "2100-01-01"),
    db().from("gestao_redistribuicoes").select("ci").in("vios", EM_ANDAMENTO),
  ]);
  if (error) falhou("ler as redistribuições", error);
  const emAndamento = new Set((data ?? []).map((l) => String(l.ci)));
  return candidatas(protocolares, porCi).filter((c) => !emAndamento.has(c.ci));
}

export async function redistribuir({ itens }: Linha, ator: Ator): Promise<Redistribuicao[]> {
  exigirQueAcompanha(ator);
  if (!Array.isArray(itens) || !itens.length || itens.length > 50) throw new GestaoPrazosError("Escolha de 1 a 50 tarefas.");
  const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const pedidos: PedidoDeRedistribuicao[] = itens.map((i: Linha) => ({
    ci: String(i?.ci ?? ""),
    responsavel: String(i?.responsavel ?? ""),
    novoResponsavel: texto(i?.novoResponsavel),
    novaData: texto(i?.novaData),
  }));

  const [abertas, pessoas, ehDiaUtil] = await Promise.all([lerCandidatas(ator), pessoasDaInsolvencia(), loadEhDiaUtil()]);
  const porCi = new Map(abertas.map((c) => [c.ci, c]));
  const equipe = new Set(pessoas.map(chaveNome));
  const hoje = hojeEmBrasilia();
  const linhas = pedidos.map((p) => {
    const c = porCi.get(p.ci);
    if (!c) throw new GestaoPrazosError(`A tarefa CI ${p.ci} não está mais aberta no VIOS ou já tem uma troca em andamento.`, 409);
    if (p.novoResponsavel && !equipe.has(chaveNome(p.novoResponsavel))) throw new GestaoPrazosError(`CI ${p.ci}: ${p.novoResponsavel} não é da Insolvência.`);
    const problema = problemaDoPedido(p, c, { hoje, ehDiaUtil });
    if (problema) throw new GestaoPrazosError(`CI ${p.ci}: ${problema}`);
    return {
      dia: hoje,
      ci: c.ci,
      tipo: c.tipo,
      ci_processo: c.ciProcesso,
      cnj: c.cnj,
      area: c.area,
      carteira: c.carteira,
      tarefa: c.tarefa,
      data_tarefa: c.data,
      protocolar_ci: c.protocolarCi,
      protocolar_em: c.protocolarEm,
      responsavel: p.responsavel,
      novo_responsavel: p.novoResponsavel,
      nova_data: p.novaData,
      pedido_por: ator.nome,
    };
  });
  const { data, error } = await db().from("gestao_redistribuicoes").insert(linhas).select("*");
  if (error?.code === "23505") throw new GestaoPrazosError("Uma dessas tarefas já tem uma troca em andamento. Atualize a página.", 409);
  if (error) falhou("gravar as redistribuições", error);
  const modo = await modoDoRobo();
  const gravadas: Redistribuicao[] = [];
  for (const l of data as Linha[]) gravadas.push(await mandarAoRobo(paraRedistribuicao(l), modo));
  return gravadas;
}

/** ok: a pessoa trocou direto no VIOS · desfazer: sai da lista, sem mexer no VIOS · tentar: manda ao robô de novo. */
export async function mudarRedistribuicao(id: string, acao: unknown, ator: Ator): Promise<Redistribuicao> {
  exigirQueAcompanha(ator);
  const { data, error } = await db().from("gestao_redistribuicoes").select("*").eq("id", id).maybeSingle();
  if (error) falhou("ler a redistribuição", error);
  if (!data) throw new GestaoPrazosError("Redistribuição não encontrada.", 404);
  const r = paraRedistribuicao(data);
  if (r.vios === "enviado") throw new GestaoPrazosError("Esta troca está com o robô. Espere a resposta dele.", 409);
  if (!FORA_DO_ROBO.includes(r.vios)) throw new GestaoPrazosError("Esta troca já foi concluída.", 409);
  if (acao === "ok") return aMudada(await mudarVios([id], FORA_DO_ROBO, { vios: "ok", vios_por: ator.nome, vios_detalhe: null }));
  if (acao === "desfazer") return aMudada(await mudarVios([id], FORA_DO_ROBO, { vios: "desfeita", vios_por: ator.nome }));
  if (acao !== "tentar") throw new GestaoPrazosError("Ação inválida.");
  const modo = await modoDoRobo();
  if (modo === "manual") throw new GestaoPrazosError("O robô ainda não grava as trocas. Troque no VIOS e marque OK.", 409);
  return mandarAoRobo(r, modo);
}

/** Inclui à mão uma tarefa que a regra não traz (orientação, cancelamento, revisão que já pode ser feita). */
export async function incluirOrientacao(corpo: Record<string, unknown>, ator: Ator): Promise<Orientacao> {
  const { quadro } = corpo;
  const ci = String(corpo.ci ?? "").replace(/\D/g, "");
  if (!ci) throw new GestaoPrazosError("Informe a CI da tarefa.");
  if (quadro !== "24h" && quadro !== "revisao") throw new GestaoPrazosError("Quadro inválido.");
  const lidas = new Map((await tarefasPorCi([ci, ...cisSeguintes(ci)])).map((t) => [t.ci, t]));
  const t = lidas.get(ci);
  if (!t?.data_para_conclusao) throw new GestaoPrazosError(`Não encontrei a tarefa CI ${ci} na cópia do VIOS (lida às 2h e às 12h).`, 404);
  if (!(AREAS_DA_INSOLVENCIA as readonly (string | null)[]).includes(t.area_do_processo)) throw new GestaoPrazosError(`A CI ${ci} é de outra área (${t.area_do_processo ?? "sem área"}).`);
  if (quadro === "revisao" && t.tarefa !== REVISAR) throw new GestaoPrazosError(`A CI ${ci} não é de um "2. REVISAR". Informe a CI do Revisar.`);
  const dia = hojeEmBrasilia();
  const temLista = await db().from("gestao_prazos_dias").select("dia").eq("dia", dia).maybeSingle();
  if (!temLista.data) throw new GestaoPrazosError("Hoje não tem lista: ela só é montada em dia útil.", 409);
  const { data, error } = await db()
    .from("gestao_orientacoes")
    .upsert(
      { dia, quadro, data_tarefa: t.data_para_conclusao, ...linhaDaOrientacao(t, lidas), incluida_por: ator.nome, removida: false, atualizado_por: ator.nome, atualizado_em: new Date().toISOString() },
      { onConflict: "dia,quadro,ci" }
    )
    .select("*")
    .single();
  if (error) falhou("incluir a tarefa", error);
  return paraOrientacao(data);
}

/** Um campo por vez (status ou observação), ou tirar da lista uma tarefa incluída à mão. */
export async function preencherOrientacao(id: string, corpo: Record<string, unknown>, ator: Ator): Promise<Orientacao> {
  const atual = await db().from("gestao_orientacoes").select("quadro, incluida_por").eq("id", id).maybeSingle();
  if (atual.error) falhou("ler a tarefa", atual.error);
  if (!atual.data) throw new GestaoPrazosError("Tarefa não encontrada.", 404);
  const { quadro, incluida_por: incluidaPor } = atual.data as { quadro: QuadroOrientacao; incluida_por: string | null };
  const texto = typeof corpo.valor === "string" ? corpo.valor.trim().slice(0, LIMITE_TEXTO) || null : null;
  let campos: Linha;
  if (corpo.campo === "observacao") campos = { observacao: texto };
  else if (corpo.campo === "status") {
    if (texto && !opcoesDoQuadro(quadro).some((o) => o.valor === texto)) throw new GestaoPrazosError("Escolha um status da lista.");
    campos = { status: texto };
  } else if (corpo.campo === "removida") {
    if (!incluidaPor) throw new GestaoPrazosError("Só sai da lista a tarefa incluída à mão.");
    campos = { removida: true };
  } else throw new GestaoPrazosError("Campo inválido.");
  const { data, error } = await db()
    .from("gestao_orientacoes")
    .update({ ...campos, atualizado_por: ator.nome, atualizado_em: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single();
  if (error) falhou("salvar o preenchimento", error);
  return paraOrientacao(data);
}
