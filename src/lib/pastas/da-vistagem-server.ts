import "server-only";

import { cnjDoPedido, departamentoDoPedido, descricaoDasTarefas } from "./pedido";
import { db, falhou } from "./server";
import type { TarefaDoPedido } from "./tipos";

/**
 * Publicação sem pasta no VIOS, conferida pela controladoria (01/12/2026): no lugar do item na Central do SharePoint,
 * vira um pedido na Central de Solicitações, com as tarefas como a Vistagem gravou. A fila manda ao robô (abre a pasta e
 * lança as tarefas); o que ele não conseguir fica com o cadastro. Repetir não cria outro: devolve o pedido que já existe.
 * Este arquivo não importa a Vistagem (que o chama), para não fechar um ciclo de módulos.
 */
export async function pedidoDaVistagem(entrada: {
  publicacaoId: string;
  numeroProcesso: string;
  escritorio: string | null;
  cliente: string | null;
  demandaRisco: boolean;
  dataPublicacao: string | null;
  observacao: string;
  tarefas: TarefaDoPedido[];
  solicitante: string | null;
  solicitanteAuthId: string | null;
}): Promise<string> {
  const { data: existente, error: erroExistente } = await db()
    .from("pastas_solicitacoes")
    .select("id")
    .eq("publicacao_id", entrada.publicacaoId)
    .neq("status", "cancelado")
    .maybeSingle();
  if (erroExistente) falhou("conferir o pedido da publicação", erroExistente);
  if (existente) return String(existente.id);

  const { data: usuario } = entrada.solicitanteAuthId
    ? await db().from("users").select("id").eq("auth_id", entrada.solicitanteAuthId).maybeSingle()
    : { data: null };
  const principal = entrada.tarefas.find((tarefa) => tarefa.etiqueta === "PRAZO") ?? entrada.tarefas[0] ?? null;
  const agora = new Date().toISOString();
  const escritorio = entrada.escritorio ?? null;
  const { data, error } = await db()
    .from("pastas_solicitacoes")
    .insert({
      tipo: entrada.tarefas.length ? "abertura_agendamentos" : "abertura",
      status: "pendente",
      origem: "vistagem",
      publicacao_id: entrada.publicacaoId,
      processo: cnjDoPedido(entrada.numeroProcesso) ?? entrada.numeroProcesso,
      descricao: descricaoDasTarefas(entrada.tarefas),
      observacao: entrada.observacao,
      departamento: escritorio ? departamentoDoPedido(escritorio) : null,
      area: escritorio,
      escritorio,
      cliente: entrada.cliente,
      demanda_risco: entrada.demandaRisco,
      data_referencia: entrada.dataPublicacao,
      tarefas: entrada.tarefas,
      enviar_responsavel: principal?.responsavel ?? null,
      enviar_data: principal?.data ?? null,
      revisar_responsavel: principal?.revisor ?? null,
      solicitante: entrada.solicitante,
      solicitante_user_id: usuario?.id ?? null,
      criado_em: agora,
      atualizado_em: agora,
    })
    .select("id")
    .single();
  if (error) falhou("criar o pedido de abertura de pasta da publicação", error);
  const id = String(data.id);
  const { error: erroHistorico } = await db()
    .from("pastas_historico")
    .insert({ solicitacao_id: id, por: entrada.solicitante, acao: "Pedido da Vistagem (publicação sem pasta)", detalhe: `${entrada.tarefas.length} tarefa(s) conferida(s) pela controladoria` });
  if (erroHistorico) console.error("[pastas] histórico:", erroHistorico.message);
  return id;
}
