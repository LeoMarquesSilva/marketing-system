import "server-only";

import { TAREFA_DA_PASTA_NOVA, tarefasDaAbertura, type CapaDoVios, type ParteParaOVios, type VinculoParaOVios } from "@/lib/vistagem/capa-abertura";
import { paraDataVios } from "@/lib/vistagem/agendamento";
import { criarCalendario } from "@/lib/vistagem/dias-uteis";
import { carregarFeriados } from "@/lib/vistagem/feriados";
import { enfileirarAberturaDePasta, envioSimulado, sama, tipoDeTarefaPorNome } from "@/lib/vistagem/sama";
import { hojeEmSaoPaulo } from "@/lib/vistagem/server";
import { documentoDoCliente } from "@/lib/vistagem/sioe";
import { linhaDasTarefas } from "./pedido";
import type { TarefaDoPedido } from "./tipos";

/**
 * A entrega ao robô de quem pede a pasta sem publicação: a Central de Solicitações do Orquestra e, desde 16/12/2026, a
 * Entrada de clientes direto. A abertura vai na frente e as tarefas esperam por ela (`depende_de`): a fila põe a CI nelas.
 */
export interface EntregaAoRobo {
  /** Id do pedido ou da linha da entrada: abre a chave de cada tarefa (`<id>:<n>`). */
  id: string;
  /** CNJ com a máscara. */
  cnj: string;
  escritorio: string;
  /** Quem pediu: aparece na descrição das tarefas e como responsável pelo envio na fila. */
  solicitante: string | null;
  autor: string;
  tarefas: TarefaDoPedido[];
  /** A chave do grupo na fila: uma por envio, para o reenvio não esbarrar na do anterior. */
  grupo: string;
  /** No lugar de "Pedido de abertura de pasta de Fulano (ORQESTRAI)". */
  cabecalho?: string;
  textoPublicacao?: string | null;
}

/** As tarefas da entrega na fila, numa linha só. `depende_de`: só rodam depois da abertura. */
async function enfileirarTarefas(entrega: EntregaAoRobo, onde: { pastaCi: string } | { dependeDe: string }): Promise<string> {
  const pastaCi = "pastaCi" in onde ? onde.pastaCi : null;
  const { id, cnj, escritorio, solicitante, cabecalho, textoPublicacao } = entrega;
  const linha = linhaDasTarefas({ id, cnj, pastaCi, escritorio, solicitante, cabecalho, textoPublicacao }, entrega.tarefas, { simular: envioSimulado() });
  const { data, error } = await sama()
    .from("vios_agendamentos")
    .insert({
      ...linha,
      status: "pendente",
      operacao: "criar",
      grupo: entrega.grupo,
      ...("dependeDe" in onde ? { depende_de: onde.dependeDe, chave_idempotencia: `${entrega.grupo}:t` } : {}),
      origem_sistema: "orquestrai-pastas",
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message ?? "sem retorno");
  return String(data.id);
}

/** O processo já tem pasta: só as tarefas, lançadas nela. Lança se a fila recusar (nada foi enviado). */
export function enfileirarTarefasNaPasta(entrega: EntregaAoRobo, pastaCi: string): Promise<string> {
  return enfileirarTarefas(entrega, { pastaCi });
}

/**
 * A abertura da pasta e, logo atrás, as tarefas. Lança se a fila recusar a abertura (nada foi enviado); se recusar só as
 * tarefas, a abertura já foi: volta com `erroDasTarefas`, e quem chamou decide o que fazer com elas.
 */
export async function enfileirarAberturaComTarefas(
  entrega: EntregaAoRobo,
  abertura: {
    origem: { pedidoId: string } | { entradaItemId: string };
    capa: CapaDoVios;
    partes?: ParteParaOVios[];
    vinculo?: VinculoParaOVios | null;
    /** A observação da ATUALIZAÇÃO DE CADASTRO que a pasta nova leva. */
    observacaoDoCadastro: string;
  }
): Promise<{ aberturaId: string; tarefasIds: string[]; erroDasTarefas: string | null }> {
  const { capa, partes, vinculo } = abertura;
  const [tipo, feriados, clienteCpfCnpj] = await Promise.all([
    tipoDeTarefaPorNome(TAREFA_DA_PASTA_NOVA),
    carregarFeriados().catch(() => [] as string[]),
    capa.cliente ? documentoDoCliente(capa.cliente).catch(() => null) : Promise.resolve(null),
  ]);
  const hoje = hojeEmSaoPaulo();
  const aberturaId = await enfileirarAberturaDePasta({
    ...abertura.origem,
    capa: { ...capa, ...(clienteCpfCnpj ? { clienteCpfCnpj } : {}), ...(partes?.length ? { partes } : {}), ...(vinculo ? { vinculo } : {}) },
    autor: entrega.autor,
    data: paraDataVios(hoje),
    simular: false,
    tarefas: tarefasDaAbertura(tipo, hoje, criarCalendario(feriados)).map((tarefa) => ({ ...tarefa, observacao: abertura.observacaoDoCadastro })),
    grupo: entrega.grupo,
  });
  if (!entrega.tarefas.length) return { aberturaId, tarefasIds: [], erroDasTarefas: null };
  try {
    return { aberturaId, tarefasIds: [await enfileirarTarefas(entrega, { dependeDe: aberturaId })], erroDasTarefas: null };
  } catch (erro) {
    const erroDasTarefas = erro instanceof Error ? erro.message : String(erro);
    console.error("[pastas] tarefas na fila do robô:", erroDasTarefas);
    return { aberturaId, tarefasIds: [], erroDasTarefas };
  }
}
