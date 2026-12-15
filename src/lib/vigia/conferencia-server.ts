import "server-only";

import { tarefasParaOCheck } from "@/lib/pastas/check";
import type { Solicitacao } from "@/lib/pastas/tipos";
import { lerConfiguracoes } from "@/lib/vistagem/configuracoes-server";
import { calendarioDoPrazoNoTribunal, expedienteDoTribunal, fatalComExpediente, type DiaDoTribunal } from "@/lib/vistagem/dias-dos-tribunais";
import { criarCalendario, fatalPorContagem } from "@/lib/vistagem/dias-uteis";
import { carregarFeriados } from "@/lib/vistagem/feriados";
import { agendamentoResumo, COLUNAS_AGENDAMENTO, type AgendamentoRow } from "@/lib/vistagem/juridico-server";
import { sama } from "@/lib/vistagem/sama";
import type { AgendamentoResumo } from "@/lib/vistagem/types";
import { admin, hojeEmSaoPaulo } from "@/lib/vistagem/server";
import { abrirChamado } from "./chamado-server";
import {
  chamadoDaConferencia,
  conferirAbertura,
  conferirLancamento,
  destinoDoLink,
  mensagemDaConferencia,
  publicacaoDaDescricao,
  semRepetir,
  suspeitasDeRepetida,
  type AberturaParaConferir,
  type ContextoDaConferencia,
  type Inconsistencia,
  type LancamentoParaConferir,
  type TarefaNoViosAgora,
  type TotaisDaConferencia,
} from "./conferencia";
import { abrirRodada, avisarRodadaComErro, emLotes, fecharRodada, registrarInconsistencias, semChamado, todasAsLinhas } from "./registro-server";

/**
 * O agente diário (pedido de 15/12/2026): lê o que foi mandado agendar nos últimos 7 dias, confere no VIOS (a cópia do
 * SAMA, relida de madrugada e ao meio-dia), abre um chamado no Responsum com as inconsistências novas e avisa no
 * WhatsApp. As regras estão em `conferencia.ts`.
 */

/** Pelo dia em que a publicação foi liberada (ou entrou), e não só pela entrada: há as que demoram a sair da fila. */
const DIAS_CONFERIDOS = 7;
/** Cópia mais velha que isto não serve para dizer que falta tarefa no VIOS. */
const COPIA_VALE_MS = 30 * 60 * 60_000;

const digitos = (texto: unknown) => String(texto ?? "").replace(/\D/g, "");

const COLUNAS_DO_VIOS = "ci, ci_do_processo, tarefa, data_para_conclusao, responsaveis, vios_status, nro_cnj, sincronizado_em";
type LinhaDoVios = {
  ci: string; ci_do_processo: string | null; tarefa: string | null; data_para_conclusao: string | null; responsaveis: unknown;
  vios_status: string | null; nro_cnj: string | null; sincronizado_em: string | null;
};

function tarefaAgora(linha: LinhaDoVios): TarefaNoViosAgora {
  const responsaveis = Array.isArray(linha.responsaveis) ? linha.responsaveis : [];
  return {
    ci: digitos(linha.ci),
    tarefa: linha.tarefa,
    pasta: linha.ci_do_processo,
    cnj: linha.nro_cnj,
    data: linha.data_para_conclusao?.slice(0, 10) ?? null,
    responsaveis: responsaveis.map((nome) => (typeof nome === "string" ? nome : String((nome as { nome?: string })?.nome ?? ""))).filter(Boolean),
    situacao: linha.vios_status,
    lidaEm: linha.sincronizado_em,
  };
}

async function lerDoVios(coluna: "ci" | "ci_do_processo", valores: string[], tamanho: number): Promise<TarefaNoViosAgora[]> {
  const db = sama();
  const lotes = await Promise.all(
    emLotes([...new Set(valores)], tamanho).map((lote) =>
      todasAsLinhas<LinhaDoVios>("ler as tarefas do VIOS", (de, ate) => db.from("vios_tarefas").select(COLUNAS_DO_VIOS).in(coluna, lote).order("id").range(de, ate))
    )
  );
  return lotes.flat().map(tarefaAgora);
}

/** Quando a cópia do VIOS foi lida pela última vez. */
export async function leituraDoVios(): Promise<string | null> {
  const { data, error } = await sama().from("vios_tarefas").select("sincronizado_em").order("sincronizado_em", { ascending: false, nullsFirst: false }).limit(1);
  if (error) throw new Error(`vigia, ler a data da cópia do VIOS: ${error.message}`);
  return (data?.[0]?.sincronizado_em as string | undefined) ?? null;
}

type LinhaDaPublicacao = {
  id: string; numero_processo: string | null; status: string; pasta_ci: string | null; area_processo: string | null;
  agendamentos_cancelados: unknown[] | null; central_item_id: string | null; checado_por: string | null;
  data_publicacao: string | null; tribunal: string | null; djen_orgao: string | null;
};

const TRAZ_AGENDAMENTO = ["pronto_para_agendar", "agendado", "checado", "abertura_pasta"];

/** Avisos que o robô deixou em cada lançamento (linha da fila do SAMA). */
async function avisosDoRobo(ids: string[]): Promise<Map<string, string[]>> {
  const avisos = new Map<string, string[]>();
  for (const lote of emLotes([...new Set(ids)])) {
    const { data, error } = await sama().from("vios_agendamentos").select("id, avisos:resultado->avisos").in("id", lote);
    if (error) throw new Error(`vigia, ler os avisos do robô: ${error.message}`);
    for (const linha of (data ?? []) as { id: string; avisos: unknown }[]) if (Array.isArray(linha.avisos)) avisos.set(linha.id, linha.avisos.map(String));
  }
  return avisos;
}

/**
 * A fatal que vale hoje: a da vistagem pode ter sido contada antes da regra dos dias sem expediente do tribunal (07 e
 * 08/12/2026). Nunca antes da que está gravada: a pessoa pode ter escolhido uma data maior no calendário.
 */
function fatalQueVale(tarefa: AgendamentoResumo, publicacao: LinhaDaPublicacao, feriados: string[], dias: readonly DiaDoTribunal[]): string | null {
  if (!tarefa.dataFatal) return null;
  const { semExpediente } = expedienteDoTribunal(publicacao, dias);
  const ehDiaDePrazo = calendarioDoPrazoNoTribunal(feriados, semExpediente);
  const gravada = fatalComExpediente(tarefa.dataFatal, semExpediente, ehDiaDePrazo);
  const refeita = tarefa.diasPrazo && publicacao.data_publicacao ? fatalPorContagem(publicacao.data_publicacao, tarefa.diasPrazo, tarefa.contagemPrazo ?? "uteis", ehDiaDePrazo) : gravada;
  return refeita > gravada ? refeita : gravada;
}

async function lerLancamentos(desde: string, feriados: string[]): Promise<{ lancamentos: LancamentoParaConferir[]; aberturas: AberturaParaConferir[] }> {
  const db = admin();
  const [{ diasDosTribunais }, publicacoes, pedidos] = await Promise.all([
    lerConfiguracoes(),
    todasAsLinhas<LinhaDaPublicacao>("ler as publicações", (de, ate) =>
      db
        .from("vistagem_publicacoes")
        .select("id, numero_processo, status, pasta_ci, area_processo, agendamentos_cancelados, central_item_id, checado_por, data_publicacao, tribunal, djen_orgao")
        // As que estão na Central do SharePoint entram todas: o que vale é o dia em que o pedido foi cumprido (abaixo).
        .or(`created_at.gte.${desde},conferido_em.gte.${desde},status.eq.abertura_pasta`)
        .in("status", TRAZ_AGENDAMENTO)
        .order("id")
        .range(de, ate)
    ),
    todasAsLinhas<Pick<Solicitacao, "id" | "processo" | "area" | "tarefas" | "robo"> & { pasta_ci: string | null; atualizado_em: string | null; conferido_por: string | null }>("ler os pedidos de pasta", (de, ate) =>
      db.from("pastas_solicitacoes").select("id, processo, area, tarefas, robo, pasta_ci, atualizado_em, conferido_por").eq("origem", "orquestra").eq("robo->>situacao", "feito").gte("criado_em", desde).order("id").range(de, ate)
    ),
  ]);

  const linhas = (
    await Promise.all(
      emLotes(publicacoes.map((publicacao) => publicacao.id)).map((lote) =>
        todasAsLinhas<AgendamentoRow & { envio_atualizado_em: string | null }>("ler os agendamentos", (de, ate) =>
          db.from("vistagem_agendamentos").select(`${COLUNAS_AGENDAMENTO}, envio_atualizado_em`).in("publicacao_id", lote).order("id").range(de, ate)
        )
      )
    )
  ).flat();
  const porPublicacao = new Map<string, typeof linhas>();
  for (const linha of linhas) porPublicacao.set(linha.publicacao_id, [...(porPublicacao.get(linha.publicacao_id) ?? []), linha]);
  const avisos = await avisosDoRobo(linhas.flatMap((linha) => (linha.sama_agendamento_id ? [linha.sama_agendamento_id] : [])));

  const lancamentos: LancamentoParaConferir[] = publicacoes
    .filter((publicacao) => publicacao.status !== "abertura_pasta")
    .map((publicacao) => {
      const tarefas = porPublicacao.get(publicacao.id) ?? [];
      const resumos = tarefas.map(agendamentoResumo);
      return {
        id: publicacao.id,
        processo: publicacao.numero_processo,
        pasta: publicacao.pasta_ci,
        area: publicacao.area_processo,
        dataPublicacao: publicacao.data_publicacao,
        encerrado: publicacao.status === "agendado" || publicacao.status === "checado",
        checadoPorPessoa: Boolean(publicacao.checado_por),
        devolvido: Boolean(publicacao.agendamentos_cancelados?.length),
        tarefas: resumos,
        fatais: Object.fromEntries(
          resumos.flatMap((tarefa) => {
            const fatal = fatalQueVale(tarefa, publicacao, feriados, diasDosTribunais);
            return fatal ? [[tarefa.id, fatal]] : [];
          })
        ),
        gravadaEm: Object.fromEntries(tarefas.map((linha) => [linha.id, linha.envio_atualizado_em])),
        avisosDoRobo: [...new Set(tarefas.flatMap((linha) => avisos.get(linha.sama_agendamento_id ?? "") ?? []))],
      };
    });
  for (const pedido of pedidos) {
    if (pedido.robo?.simulado || !pedido.tarefas?.length) continue;
    const tarefas = tarefasParaOCheck(pedido).map((tarefa) => ({ ...tarefa, id: `${pedido.id}:${tarefa.id}` }));
    lancamentos.push({
      id: pedido.id,
      processo: pedido.processo,
      pasta: pedido.pasta_ci,
      area: pedido.area,
      dataPublicacao: null,
      encerrado: true,
      checadoPorPessoa: Boolean(pedido.conferido_por),
      devolvido: false,
      tarefas,
      fatais: {},
      gravadaEm: Object.fromEntries(tarefas.map((tarefa) => [tarefa.id, pedido.robo?.enviadoEm ?? pedido.atualizado_em])),
      avisosDoRobo: pedido.robo?.abertura?.avisos ?? [],
    });
  }

  const daCentral = publicacoes.filter((publicacao) => publicacao.status === "abertura_pasta" && publicacao.central_item_id);
  const itens = new Map<string, { status: string; link_vios: string | null; feito_em: string | null }>();
  for (const lote of emLotes(daCentral.map((publicacao) => publicacao.central_item_id!))) {
    const { data, error } = await db.from("pastas_solicitacoes").select("sharepoint_id, status, link_vios, feito_em, sharepoint_modificado_em").in("sharepoint_id", lote);
    if (error) throw new Error(`vigia, ler a Central do SharePoint: ${error.message}`);
    for (const linha of data ?? []) itens.set(String(linha.sharepoint_id), { status: linha.status, link_vios: linha.link_vios, feito_em: linha.feito_em ?? linha.sharepoint_modificado_em });
  }
  const aberturas = daCentral.flatMap((publicacao) => {
    const item = itens.get(String(publicacao.central_item_id));
    return item?.feito_em && Date.parse(item.feito_em) >= Date.parse(desde) ? [{ id: publicacao.id, processo: publicacao.numero_processo, area: publicacao.area_processo, situacao: item.status, linkVios: item.link_vios, feitoEm: item.feito_em }] : [];
  });
  return { lancamentos, aberturas };
}

export interface ResultadoDaConferencia {
  itens: Inconsistencia[];
  totais: TotaisDaConferencia;
}

/** Das CIs suspeitas, as que são de outra publicação do Orquestra (fora dos dias lidos) e a publicação escrita na descrição das demais. */
async function origemDasSuspeitas(cis: string[]): Promise<{ doOrquestra: string[]; publicacaoNoVios: Map<string, string> }> {
  const doOrquestra: string[] = [];
  const publicacaoNoVios = new Map<string, string>();
  for (const lote of emLotes(cis)) {
    const [conhecidas, descricoes] = await Promise.all([
      admin().from("vistagem_agendamentos").select("vios_tarefa_id").in("vios_tarefa_id", lote),
      sama().from("vios_tarefas").select("ci, descricao").in("ci", lote),
    ]);
    const erro = conhecidas.error ?? descricoes.error;
    if (erro) throw new Error(`vigia, ler as tarefas repetidas: ${erro.message}`);
    doOrquestra.push(...(conhecidas.data ?? []).map((linha) => digitos(linha.vios_tarefa_id)));
    for (const linha of (descricoes.data ?? []) as { ci: string; descricao: string | null }[]) {
      const publicacao = publicacaoDaDescricao(linha.descricao);
      if (publicacao) publicacaoNoVios.set(digitos(linha.ci), publicacao);
    }
  }
  return { doOrquestra, publicacaoNoVios };
}

/** Só confere (não grava, não avisa): as inconsistências de agora. Null: a cópia do VIOS está velha demais. */
export async function conferirAgendamentos(agora = new Date()): Promise<ResultadoDaConferencia | { copiaVelha: string | null }> {
  const copiaAte = await leituraDoVios();
  if (!copiaAte || agora.getTime() - Date.parse(copiaAte) > COPIA_VALE_MS) return { copiaVelha: copiaAte };
  const desde = new Date(agora.getTime() - DIAS_CONFERIDOS * 24 * 60 * 60_000).toISOString();
  const feriados = await carregarFeriados();
  const { lancamentos, aberturas } = await lerLancamentos(desde, feriados);

  const destinos = aberturas.map((abertura) => destinoDoLink(abertura.linkVios));
  const cis = lancamentos.flatMap((lancamento) => lancamento.tarefas.flatMap((tarefa) => [tarefa.viosTarefaId, ...(tarefa.viosTarefas ?? []).map((t) => t.ci)])).map(digitos).filter(Boolean);
  const noVios = new Map((await lerDoVios("ci", [...cis, ...destinos.flatMap((d) => (d.tarefa ? [d.tarefa] : []))], 150)).map((tarefa) => [tarefa.ci, tarefa]));
  // As pastas das tarefas achadas e as das publicações em que alguma tarefa ficou sem CI ou com a CI fora do VIOS.
  const falta = (tarefa: AgendamentoResumo) => (tarefa.viosTarefas?.length ? tarefa.viosTarefas.some((t) => !noVios.has(digitos(t.ci))) : !noVios.has(digitos(tarefa.viosTarefaId)));
  const semCi = lancamentos.flatMap((l) => (l.pasta && l.tarefas.some(falta) ? [l.pasta] : []));
  const pastas = [...[...noVios.values()].flatMap((tarefa) => (tarefa.pasta ? [tarefa.pasta] : [])), ...semCi];
  const naPasta = new Map<string, TarefaNoViosAgora[]>();
  for (const tarefa of await lerDoVios("ci_do_processo", [...pastas, ...destinos.flatMap((d) => (d.pasta ? [d.pasta] : []))], 60)) {
    if (tarefa.pasta) naPasta.set(tarefa.pasta, [...(naPasta.get(tarefa.pasta) ?? []), tarefa]);
  }

  const doOrquestra = new Set(cis);
  const suspeitas = await origemDasSuspeitas(suspeitasDeRepetida(lancamentos, { noVios, naPasta, doOrquestra }));
  for (const ci of suspeitas.doOrquestra) doOrquestra.add(ci);

  const contexto: ContextoDaConferencia = { noVios, naPasta, doOrquestra, publicacaoNoVios: suspeitas.publicacaoNoVios, hoje: hojeEmSaoPaulo(), copiaAte, ehDiaUtil: criarCalendario(feriados) };
  const itens = semRepetir([
    ...lancamentos.flatMap((lancamento) => conferirLancamento(lancamento, contexto)),
    ...aberturas.flatMap((abertura) => conferirAbertura(abertura, contexto)),
  ]);
  return { itens, totais: { publicacoes: lancamentos.length + aberturas.length, tarefas: new Set(cis).size, copiaAte } };
}

export interface RodadaDaConferencia {
  jaRodou?: boolean;
  achadas: number;
  novas: number;
  chamado: string | null;
  mensagem: string | null;
  /** Só na simulação: o chamado que seria aberto. */
  previa?: { titulo: string; descricao: string } | null;
  enviado: boolean;
}

/**
 * A rodada do dia: confere, abre o chamado com as inconsistências que ainda não estão em nenhum e avisa no grupo.
 * `simular` não grava nada, não abre chamado e não manda mensagem; `refazer` roda de novo no mesmo dia.
 */
export async function rodarConferencia(opcoes: { simular?: boolean; refazer?: boolean } = {}): Promise<RodadaDaConferencia> {
  const agora = new Date();
  const { simular = false, refazer = false } = opcoes;
  const rodada = simular ? null : await abrirRodada("conferencia", hojeEmSaoPaulo(), refazer);
  if (!simular && !rodada) return { jaRodou: true, achadas: 0, novas: 0, chamado: null, mensagem: null, enviado: false };
  try {
    const conferencia = await conferirAgendamentos(agora);
    if ("copiaVelha" in conferencia) {
      const desde = conferencia.copiaVelha ? `desde ${new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(conferencia.copiaVelha))}` : "";
      const mensagem = `🔎 *Conferência dos agendamentos*\n\n⚠️ Não consegui conferir hoje: a leitura do VIOS no SAMA está parada ${desde}`.trimEnd() + ".";
      const envio = rodada ? await fecharRodada(rodada, { resumo: { copiaVelha: conferencia.copiaVelha }, mensagem }) : null;
      return { achadas: 0, novas: 0, chamado: null, mensagem, enviado: Boolean(envio?.enviado) };
    }
    const { itens, totais } = conferencia;
    // Na simulação a tabela pode ainda não existir: mostra tudo o que foi achado.
    const aAbrir = simular ? new Set(itens.map((item) => item.chave)) : await semChamado(itens.map((item) => item.chave));
    const novas = itens.filter((item) => aAbrir.has(item.chave));
    const previa = novas.length ? chamadoDaConferencia(novas, totais, agora) : null;

    let chamado: { id: string; url: string } | null = null;
    let erroDoChamado: string | null = null;
    if (previa && !simular) {
      const ocorrencias = novas.map((item) => ({ chave: item.chave, robo: item.regra, processo: item.processo, detalhe: item.texto, ocorridoEm: agora.toISOString() }));
      await registrarInconsistencias(ocorrencias, null);
      try {
        chamado = await abrirChamado(previa);
        await registrarInconsistencias(ocorrencias, chamado.id);
      } catch (erro) {
        erroDoChamado = erro instanceof Error ? erro.message : String(erro);
        console.error("[vigia] chamado:", erroDoChamado);
      }
    }
    const situacaoDoChamado = !previa ? null : simular ? { url: "(link do chamado)" } : chamado ? { url: chamado.url } : { erro: erroDoChamado ?? "" };
    const mensagem = mensagemDaConferencia(novas, totais, situacaoDoChamado, agora);
    const envio = rodada
      ? await fecharRodada(rodada, { resumo: { ...totais, achadas: itens.length, novas: novas.map((item) => item.chave) }, mensagem, chamadoId: chamado?.id, erro: erroDoChamado })
      : null;
    return { achadas: itens.length, novas: novas.length, chamado: chamado?.url ?? null, mensagem, enviado: Boolean(envio?.enviado), ...(simular ? { previa } : {}) };
  } catch (erro) {
    if (rodada) await avisarRodadaComErro(rodada, "a conferência dos agendamentos", erro);
    throw erro;
  }
}
