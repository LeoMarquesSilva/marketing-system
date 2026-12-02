import "server-only";

import { pedidoDaVistagem } from "@/lib/pastas/da-vistagem-server";
import type { TarefaDoPedido } from "@/lib/pastas/tipos";
import { paraDataVios } from "./agendamento";
import { registrarNoBkpSemFalhar } from "./bkp-sioe-server";
import type { PublicacaoParaCentral } from "./central";
import { VistagemError } from "./errors";
import { admin, falhou } from "./server";
import type { ResultadoCentral } from "./types";

const COLUNAS =
  "numero_processo, processo_sufixo, numero_processo_original, grupo_cliente, cliente, escritorio_responsavel, area_processo, demanda_risco, teor, observacao_vistagem, publicacao_esocial, sugestao_triagem, vistado_por, revistado_por, data_publicacao";

const COLUNAS_TAREFA =
  "id, ordem, tarefa_id, etiqueta, tarefa, data, data_fatal, dias_prazo, contagem_prazo, origem_prazo, hora, hora_fim, data_limite, responsavel, responsavel_id, revisor, revisor_id, observacao, fluxo_datas";

/** Duas chamadas ao mesmo tempo (a tela e o cron) não criam dois itens: a segunda espera este intervalo. */
const INTERVALO_ENTRE_TENTATIVAS_MS = 2 * 60_000;

type LinhaDaPublicacao = PublicacaoParaCentral & {
  area_processo: string | null;
  vistado_por: string | null;
  revistado_por: string | null;
  /** Conta o prazo marcado no calendário (regra da insolvência). */
  data_publicacao: string | null;
};

type LinhaDaTarefa = Record<string, unknown>;

/** A tarefa como a Vistagem gravou, no formato do pedido (o robô lança na pasta). */
function tarefaDoPedido(linha: LinhaDaTarefa): TarefaDoPedido {
  const texto = (valor: unknown) => (valor === null || valor === undefined || valor === "" ? null : String(valor));
  return {
    etiqueta: linha.etiqueta as TarefaDoPedido["etiqueta"],
    tarefa: String(linha.tarefa ?? ""),
    tarefaId: String(linha.tarefa_id ?? ""),
    data: String(linha.data ?? ""),
    dataFatal: texto(linha.data_fatal),
    diasPrazo: typeof linha.dias_prazo === "number" ? linha.dias_prazo : null,
    contagemPrazo: (texto(linha.contagem_prazo) as TarefaDoPedido["contagemPrazo"]) ?? null,
    origemPrazo: texto(linha.origem_prazo),
    hora: texto(linha.hora),
    horaFim: texto(linha.hora_fim),
    dataLimite: texto(linha.data_limite),
    responsavel: String(linha.responsavel ?? ""),
    responsavelId: String(linha.responsavel_id ?? ""),
    revisor: texto(linha.revisor),
    revisorId: texto(linha.revisor_id),
    observacao: texto(linha.observacao),
    fluxoDatas: Array.isArray(linha.fluxo_datas) ? (linha.fluxo_datas as TarefaDoPedido["fluxoDatas"]) : [],
  };
}

/**
 * Publicação com status "abertura_pasta" (sem pasta no VIOS, conferida): vira um pedido na Central de Solicitações, que vai
 * ao robô (abre a pasta e lança as tarefas). Antes de 01/12/2026 era um item na Central do SharePoint. O trabalho do
 * jurídico já está gravado: se falhar, o erro fica na publicação (a Conferência mostra, com "Tentar de novo") e o cron
 * da Kurier tenta outra vez. O `central_item_id` guarda "pasta:<id do pedido>"; pedido já criado não é criado de novo.
 */
export async function enviarParaCentral(id: string): Promise<ResultadoCentral> {
  const db = admin();
  const agora = new Date().toISOString();
  const limite = new Date(Date.now() - INTERVALO_ENTRE_TENTATIVAS_MS).toISOString();
  const { data, error } = await db
    .from("vistagem_publicacoes")
    .update({ central_tentativa_em: agora })
    .eq("id", id)
    .eq("status", "abertura_pasta")
    .is("central_item_id", null)
    .or(`central_tentativa_em.is.null,central_tentativa_em.lt."${limite}"`)
    .select(COLUNAS)
    .maybeSingle();
  if (error) falhou("marcar o envio à Central do SharePoint", error);
  if (!data) {
    const { data: atual, error: erroAtual } = await db.from("vistagem_publicacoes").select("status, central_item_id, central_erro").eq("id", id).maybeSingle();
    if (erroAtual) falhou("consultar o envio à Central do SharePoint", erroAtual);
    if (atual?.central_item_id) return { itemId: atual.central_item_id, erro: null };
    if (atual?.status !== "abertura_pasta") return { itemId: null, erro: "Esta publicação não está aguardando a abertura de pasta." };
    return { itemId: null, erro: atual.central_erro ?? "O envio à Central já está em andamento. Tente de novo em instantes." };
  }

  try {
    const publicacao = data as unknown as LinhaDaPublicacao & { numero_processo: string | null; numero_processo_original: string };
    const { data: tarefas, error: erroTarefas } = await db.from("vistagem_agendamentos").select(COLUNAS_TAREFA).eq("publicacao_id", id).order("ordem", { ascending: true });
    if (erroTarefas) throw new VistagemError(`Não foi possível ler as tarefas: ${erroTarefas.message}`, 500);
    const autor = publicacao.revistado_por ?? publicacao.vistado_por;
    const { data: pessoa } = autor ? await db.from("users").select("name").eq("auth_id", autor).maybeSingle() : { data: null };
    const vistadaPor = (pessoa?.name as string | null | undefined) ?? null;
    const observacao = [
      [publicacao.data_publicacao ? `Publicação de ${paraDataVios(publicacao.data_publicacao)}` : "Publicação", vistadaPor ? `vistada por ${vistadaPor}` : null].filter(Boolean).join(" · "),
      publicacao.observacao_vistagem?.trim() || null,
      publicacao.teor?.trim() || null,
    ]
      .filter(Boolean)
      .join("\n\n");
    const pedidoId = await pedidoDaVistagem({
      publicacaoId: id,
      numeroProcesso: publicacao.numero_processo ?? publicacao.numero_processo_original,
      escritorio: publicacao.escritorio_responsavel,
      cliente: publicacao.cliente?.trim() || publicacao.sugestao_triagem?.cliente?.trim() || null,
      demandaRisco: publicacao.demanda_risco === true,
      dataPublicacao: publicacao.data_publicacao,
      observacao,
      tarefas: ((tarefas ?? []) as LinhaDaTarefa[]).map(tarefaDoPedido),
      solicitante: vistadaPor,
      solicitanteAuthId: autor,
    });
    const itemId = `pasta:${pedidoId}`;
    const { error: erroGravar } = await db
      .from("vistagem_publicacoes")
      .update({ central_item_id: itemId, central_enviada_em: new Date().toISOString(), central_erro: null })
      .eq("id", id);
    if (erroGravar) console.error("[vistagem] item criado na Central, mas sem gravar o id na publicação", id, itemId, erroGravar.message);
    await registrarNoBkpSemFalhar([id]);
    return { itemId, erro: null };
  } catch (erro) {
    const mensagem = (erro instanceof Error ? erro.message : String(erro)).slice(0, 1000);
    console.error("[vistagem] Central do SharePoint", id, mensagem);
    const { error: erroGravar } = await db.from("vistagem_publicacoes").update({ central_erro: mensagem }).eq("id", id);
    if (erroGravar) console.error("[vistagem] gravar o erro da Central", id, erroGravar.message);
    return { itemId: null, erro: mensagem };
  }
}

/** "Tentar de novo" da Conferência: aqui o erro volta para quem clicou. */
export async function reenviarParaCentral(id: string): Promise<ResultadoCentral> {
  const resultado = await enviarParaCentral(id);
  if (resultado.erro) throw new VistagemError(resultado.erro, 502);
  return resultado;
}

/** Rede de segurança do cron: tenta de novo o que não chegou à Central. */
export async function repassarPendentesACentral(): Promise<{ pendentes: number; enviadas: number; erros: number }> {
  const { data, error } = await admin().from("vistagem_publicacoes").select("id").eq("status", "abertura_pasta").is("central_item_id", null).limit(50);
  if (error) falhou("listar o que falta enviar à Central do SharePoint", error);
  const ids = (data ?? []).map((row: { id: string }) => row.id);
  let enviadas = 0;
  for (const id of ids) {
    if ((await enviarParaCentral(id)).itemId) enviadas += 1;
  }
  return { pendentes: ids.length, enviadas, erros: ids.length - enviadas };
}
