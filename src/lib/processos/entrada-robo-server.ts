import "server-only";

import type { LinhaDoRobo } from "@/lib/pastas/pedido";
import { avisarErrosDoRobo } from "@/lib/vistagem/aviso-erro-robo-server";
import { sama } from "@/lib/vistagem/sama";
import { aberturaDaEntrada, envioAchadoNaFila, envioDepoisDoRobo, envioPerdido, enviosDosPrazos, type AberturaDaEntrada, type EnvioDaLinha } from "./entrada-robo";
import { ProcessosError } from "./errors";
import { gravarEnvioDoPrazo } from "./prazos-server";
import { db, emLotes, falhou } from "./server";

/**
 * O envio da linha da Entrada de clientes no robô: a reserva (para o mesmo processo não ir duas vezes) e o andamento,
 * lido direto na fila do SAMA (16/12/2026; antes passava pela Central de Solicitações do Orquestra).
 */

type Linha = Record<string, unknown>;
interface LinhaComEnvio {
  id: string;
  entrada_id: string;
  processo_id: string | null;
  cnj: string | null;
  envio: EnvioDaLinha;
}

/**
 * Marca a linha "na fila" antes de chamar o robô, só se ninguém a mandou nesse meio-tempo (dois cliques, duas pessoas):
 * quem chega depois leva o erro e nada vai em dobro.
 */
export async function reservarEnvio(itemId: string, anterior: EnvioDaLinha | null, envio: EnvioDaLinha): Promise<void> {
  const reserva = db().from("proc_entrada_itens").update({ envio, pedido_pasta_id: null }).eq("id", itemId);
  const { data, error } = await (!anterior ? reserva.is("envio", null) : anterior.enviadoEm ? reserva.eq("envio->>enviadoEm", anterior.enviadoEm) : reserva.is("envio->>enviadoEm", null)).select("id");
  if (error) falhou("reservar o envio da linha", error);
  if (!data?.length) throw new ProcessosError("Esta linha acabou de ir ao robô por outra pessoa. Atualize a página.", 409);
}

/** Grava o envio da linha, se ele ainda for o mesmo (o horário do envio é a chave), e o dos prazos que foram junto. */
export async function gravarEnvio(itemId: string, envio: EnvioDaLinha): Promise<boolean> {
  const { data, error } = await db().from("proc_entrada_itens").update({ envio }).eq("id", itemId).eq("envio->>enviadoEm", envio.enviadoEm ?? "").select("id");
  if (error) falhou("registrar o envio da linha", error);
  if (!data?.length) return false;
  await gravarEnvioNosPrazos(envio);
  return true;
}

export async function gravarEnvioNosPrazos(envio: EnvioDaLinha): Promise<void> {
  for (const doPrazo of enviosDosPrazos(envio)) await gravarEnvioDoPrazo(doPrazo.prazoId, doPrazo.envio);
}

/** As linhas da fila do SAMA pelos ids e, para o envio que ficou sem eles, pela chave do grupo. */
async function lerFilaDoRobo(envios: EnvioDaLinha[]): Promise<{ porId: Map<string, LinhaDoRobo>; porGrupo: Map<string, { id: string; operacao: string }[]> }> {
  const ids = [...new Set(envios.flatMap((envio) => [envio.robo?.aberturaId, ...(envio.robo?.tarefasIds ?? [])]).filter((id): id is string => Boolean(id)))];
  const grupos = [...new Set(envios.filter((envio) => !envio.robo?.aberturaId && !envio.robo?.tarefasIds?.length).map((envio) => envio.grupo).filter((grupo): grupo is string => Boolean(grupo)))];
  const porId = new Map<string, LinhaDoRobo>();
  const porGrupo = new Map<string, { id: string; operacao: string }[]>();
  for (const lote of emLotes(ids, 100)) {
    const { data, error } = await sama().from("vios_agendamentos").select("id, status, erro, simular, resultado").in("id", lote);
    if (error) throw new ProcessosError(`Falha ao consultar a fila do robô: ${error.message}`, 502);
    for (const linha of (data ?? []) as LinhaDoRobo[]) porId.set(linha.id, linha);
  }
  for (const lote of emLotes(grupos, 50)) {
    const { data, error } = await sama().from("vios_agendamentos").select("id, operacao, grupo").in("grupo", lote);
    if (error) throw new ProcessosError(`Falha ao consultar a fila do robô: ${error.message}`, 502);
    for (const linha of (data ?? []) as { id: string; operacao: string; grupo: string }[]) porGrupo.set(linha.grupo, [...(porGrupo.get(linha.grupo) ?? []), linha]);
  }
  return { porId, porGrupo };
}

/**
 * Lê na fila do robô o andamento das linhas que estão com ele (de uma entrada ou de todas) e grava o que mudou: a CI da
 * pasta no processo, o resultado nos prazos e, no erro, o aviso no WhatsApp de Operações Legais. Roda ao abrir a
 * entrada e na rodada automática; quem grava a mudança é quem avisa.
 */
export async function acompanharEntradasNoRobo(entradaId?: string): Promise<{ consultadas: number; concluidas: number; erros: number; entradas: string[] }> {
  const consulta = db().from("proc_entrada_itens").select("id, entrada_id, processo_id, cnj, envio").eq("envio->>situacao", "fila").limit(1000);
  const { data, error } = await (entradaId ? consulta.eq("entrada_id", entradaId) : consulta);
  if (error) falhou("ler as linhas que estão com o robô", error);
  const itens = (data ?? []) as unknown as LinhaComEnvio[];
  const resumo = { consultadas: itens.length, concluidas: 0, erros: 0, entradas: [] as string[] };
  if (!itens.length) return resumo;

  const { porId, porGrupo } = await lerFilaDoRobo(itens.map((item) => item.envio));
  const errosNovos: { numeroProcesso: string | null; erro: string | null }[] = [];
  const entradas = new Set<string>();
  for (const item of itens) {
    let envio = item.envio;
    const doGrupo = envio.grupo ? porGrupo.get(envio.grupo) : undefined;
    if (doGrupo?.length) {
      // A fila aceitou e a gravação dos ids falhou: acha pela chave do grupo e acompanha a partir da próxima leitura.
      await gravarEnvio(item.id, envioAchadoNaFila(envio, doGrupo));
      continue;
    }
    if (envioPerdido(envio, Date.now())) {
      const erro = "O envio não chegou à fila do robô: mande a linha de novo.";
      envio = { ...envio, situacao: "erro", erro };
    } else {
      const novo = envioDepoisDoRobo(envio, {
        abertura: envio.robo?.aberturaId ? (porId.get(envio.robo.aberturaId) ?? null) : null,
        tarefas: envio.robo?.tarefasIds?.[0] ? (porId.get(envio.robo.tarefasIds[0]) ?? null) : null,
      });
      if (!novo) continue;
      envio = novo;
    }
    const { data: gravada, error: erroItem } = await db().from("proc_entrada_itens").update({ envio }).eq("id", item.id).eq("envio->>situacao", "fila").select("id");
    if (erroItem) falhou("atualizar o envio da linha", erroItem);
    if (!gravada?.length) continue;
    await gravarEnvioNosPrazos(envio);
    if (envio.pastaCi && item.processo_id) await gravarPastaNoProcesso(item.processo_id, envio.pastaCi);
    entradas.add(item.entrada_id);
    if (envio.situacao === "feito") resumo.concluidas += 1;
    else {
      resumo.erros += 1;
      errosNovos.push({ numeroProcesso: item.cnj, erro: envio.erro ?? null });
    }
  }
  if (errosNovos.length) await avisarErrosDoRobo(errosNovos);
  resumo.entradas = [...entradas];
  return resumo;
}

/** A CI da pasta aberta no processo da entrada e no que se saneou antes de ela existir (a fila de gravação no VIOS). */
async function gravarPastaNoProcesso(processoId: string, pastaCi: string): Promise<void> {
  const { error } = await db().from("proc_processos").update({ ci: pastaCi }).eq("id", processoId).is("ci", null);
  if (error) console.error("[processos] CI da pasta aberta pela entrada:", error.message);
  const { error: erroFila } = await db().from("proc_vios_envios").update({ ci: pastaCi }).eq("processo_id", processoId).is("ci", null);
  if (erroFila) console.error("[processos] CI na fila de gravação do VIOS:", erroFila.message);
}

/** Quantos dias para trás a Conferência mostra (como as pastas abertas pela Triagem Manual). */
const DIAS_NA_CONFERENCIA = 90;

/** As linhas da Entrada de clientes que foram ao robô, a mais nova primeiro, para Conferência › Abertura de pasta. */
export async function listarAberturasDaEntrada(): Promise<AberturaDaEntrada[]> {
  const desde = new Date(Date.now() - DIAS_NA_CONFERENCIA * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await db()
    .from("proc_entrada_itens")
    .select("id, linha, cnj, area, envio, processo_id, entrada_id")
    .not("envio", "is", null)
    .gte("envio->>enviadoEm", desde)
    .order("id")
    .limit(1000);
  if (error) falhou("ler as pastas pedidas na Entrada de clientes", error);
  const itens = (data ?? []) as Linha[];
  if (!itens.length) return [];
  const processos = new Map<string, string | null>();
  for (const lote of emLotes([...new Set(itens.map((item) => item.processo_id).filter(Boolean).map(String))], 200)) {
    const { data: linhas, error: erroProcessos } = await db().from("proc_processos").select("id, cliente").in("id", lote);
    if (erroProcessos) falhou("ler os clientes da Entrada", erroProcessos);
    for (const linha of (linhas ?? []) as Linha[]) processos.set(String(linha.id), (linha.cliente as string | null) ?? null);
  }
  const { data: entradas, error: erroEntradas } = await db().from("proc_entradas").select("id, nome").in("id", [...new Set(itens.map((item) => String(item.entrada_id)))]);
  if (erroEntradas) falhou("ler as entradas de clientes", erroEntradas);
  const nomes = new Map(((entradas ?? []) as Linha[]).map((entrada) => [String(entrada.id), (entrada.nome as string | null) ?? null]));
  return itens
    .map((item) =>
      aberturaDaEntrada({
        id: String(item.id),
        linha: Number(item.linha),
        cnj: (item.cnj as string | null) ?? null,
        area: (item.area as string | null) ?? null,
        envio: item.envio as EnvioDaLinha | null,
        cliente: item.processo_id ? (processos.get(String(item.processo_id)) ?? null) : null,
        entrada: { id: String(item.entrada_id), nome: nomes.get(String(item.entrada_id)) ?? null },
      })
    )
    .filter((item): item is AberturaDaEntrada => Boolean(item))
    .sort((a, b) => Date.parse(b.enviadaEm) - Date.parse(a.enviadaEm));
}
