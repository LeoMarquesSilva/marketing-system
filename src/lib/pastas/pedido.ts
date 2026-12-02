import { ETIQUETA_VIOS, paraDataVios, revisorFicaNaTarefa } from "@/lib/vistagem/agendamento";
import { lerCnj } from "@/lib/vistagem/capa-abertura";
import { tarefasViosDoResultado } from "@/lib/vistagem/fila-vios";
import { ESCRITORIOS } from "@/lib/vistagem/triagem";
import { linkPastaVios } from "@/lib/vistagem/vios-links";
import type { DadosDoPedido, RoboDoPedido, StatusSolicitacao, TarefaCriada, TarefaDoPedido } from "./tipos";

/**
 * O pedido novo de abertura de pasta (01/12/2026): o jurídico informa o processo pelo CNJ, a área, o cliente e a ação,
 * e escolhe as tarefas no editor da Vistagem. O Orquestra manda ao robô: abre a pasta (se ainda não existe) e lança as
 * tarefas nela. Funções puras (a parte com banco e fila fica em pedido-server.ts).
 */

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const LIMITE_OBSERVACAO = 60_000;

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.replace(/\r\n/g, "\n").trim() : "";
}

export type ErrosDoPedido = Partial<Record<"processo" | "escritorio" | "cliente" | "tipoAcao" | "dataReferencia" | "observacao", string>>;

/** Lê e confere os dados do pedido (as tarefas o servidor valida como na vistagem). */
export function lerPedido(corpo: unknown): { dados: DadosDoPedido; erros: ErrosDoPedido } {
  const c = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const data = texto(c.dataReferencia);
  const dados: DadosDoPedido = {
    processo: texto(c.processo),
    escritorio: texto(c.escritorio),
    cliente: texto(c.cliente) || null,
    tipoAcao: texto(c.tipoAcao) || null,
    demandaRisco: c.demandaRisco === true,
    dataReferencia: DIA.test(data) ? data : null,
    observacao: texto(c.observacao),
  };
  const erros: ErrosDoPedido = {};
  if (!dados.processo) erros.processo = "Informe o número do processo (CNJ).";
  else if (!lerCnj(dados.processo)) erros.processo = "Número de processo inválido: o CNJ tem 20 dígitos (0000000-00.0000.0.00.0000).";
  if (!(ESCRITORIOS as readonly string[]).includes(dados.escritorio)) erros.escritorio = "Escolha a área.";
  if (!dados.cliente) erros.cliente = "Informe o cliente.";
  if (!dados.tipoAcao) erros.tipoAcao = "Escolha a ação.";
  if (data && !dados.dataReferencia) erros.dataReferencia = "Data inválida.";
  if (dados.observacao.length > LIMITE_OBSERVACAO) erros.observacao = "Texto longo demais.";
  return { dados, erros };
}

/** "0012559-98.2026.5.15.0045" a partir do que foi digitado (com ou sem a máscara). */
export function cnjDoPedido(processo: string): string | null {
  const cnj = lerCnj(processo);
  if (!cnj) return null;
  const d = cnj.digitos;
  return `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16, 20)}`;
}

/** Descrição do pedido na lista ("DESCRIÇÃO DO PRAZO" do Power Apps): as tarefas pedidas, ou só a abertura. */
export function descricaoDasTarefas(tarefas: Pick<TarefaDoPedido, "tarefa">[]): string {
  const nomes = [...new Set(tarefas.map((tarefa) => tarefa.tarefa.trim()).filter(Boolean))];
  if (!nomes.length) return "Só abrir a pasta";
  const texto = nomes.join(" · ");
  return texto.length > 250 ? `${texto.slice(0, 247)}…` : texto;
}

/** Departamento do VIOS da área (a Cível | Insolvência é da Insolvência), em maiúsculas como a lista usava. */
export function departamentoDoPedido(escritorio: string): string {
  return (escritorio === "Cível | Insolvência" ? "Insolvência" : escritorio).toUpperCase();
}

/* ------------------------------------------------------------------ fila do robô */

const TIPO_NA_FILA: Record<TarefaDoPedido["etiqueta"], string> = { PRAZO: "Prazo", PROVIDENCIA: "Providências", COMPROMISSO: "Compromisso" };

/** Cabeçalho da descrição de cada tarefa no VIOS (no lugar do "Publicação de…" da vistagem). */
export function cabecalhoDoPedido(solicitante: string | null): string {
  return `Pedido de abertura de pasta${solicitante ? ` de ${solicitante}` : ""} (ORQESTRAI)`;
}

/**
 * A linha `criar` da fila do SAMA com todas as tarefas do pedido, lançadas direto na pasta (o mesmo lançamento da
 * vistagem: fluxo, responsáveis, revisor e Ciência repetida). Sem a CI (a pasta ainda vai ser aberta), a fila põe a CI
 * quando a abertura terminar (`depende_de`). `pedido_pasta`: o robô não fala em publicação nos textos.
 */
export function linhaDasTarefas(
  pedido: {
    id: string;
    cnj: string;
    pastaCi: string | null;
    escritorio: string;
    solicitante: string | null;
    /** Pedido da Vistagem: "Publicação de dd/mm/aaaa" no lugar do cabeçalho do pedido, e o texto dela na descrição. */
    cabecalho?: string;
    textoPublicacao?: string | null;
  },
  tarefas: TarefaDoPedido[],
  opcoes: { simular: boolean }
): Record<string, unknown> | null {
  const primeira = tarefas[0];
  if (!primeira) return null;
  const cabecalho = pedido.cabecalho ?? cabecalhoDoPedido(pedido.solicitante);
  return {
    tipo: TIPO_NA_FILA[primeira.etiqueta],
    tarefa: primeira.tarefa,
    tarefa_id: primeira.tarefaId,
    etiqueta_id: String(ETIQUETA_VIOS[primeira.etiqueta]),
    observacao: cabecalho,
    passo_texto: cabecalho,
    data: paraDataVios(primeira.data),
    pasta: pedido.pastaCi ?? pedido.cnj,
    pasta_tipo: "Processo",
    ci_pasta: pedido.pastaCi,
    responsavel: primeira.responsavel,
    revisor: primeira.revisor,
    simular: opcoes.simular,
    lancamento: {
      comunicacao_id: null,
      comunicacoes_equivalentes: [],
      data_publicacao: null,
      texto_publicacao: pedido.textoPublicacao?.trim() || null,
      agendar_na_pasta: true,
      pedido_pasta: true,
      tarefas: tarefas.map((tarefa, indice) => {
        const cienciaNf = tarefa.tarefa.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase() === "CIENCIA NF";
        return {
          chave: `${pedido.id}:${indice + 1}`,
          tarefa_id: tarefa.tarefaId,
          tarefa: tarefa.tarefa,
          etiqueta_id: String(ETIQUETA_VIOS[tarefa.etiqueta]),
          data: paraDataVios(tarefa.data),
          hora: tarefa.hora,
          hora_fim: tarefa.hora ? tarefa.horaFim : null,
          data_limite: tarefa.dataLimite && tarefa.dataLimite !== tarefa.data ? paraDataVios(tarefa.dataLimite) : null,
          responsavel: tarefa.responsavel,
          revisor: tarefa.revisor,
          revisor_na_tarefa: Boolean(tarefa.revisor) && revisorFicaNaTarefa(tarefa.tarefa, pedido.escritorio),
          observacao: cienciaNf ? cabecalho : [cabecalho, tarefa.observacao?.trim()].filter(Boolean).join("\n"),
          justificativa: cienciaNf ? tarefa.observacao?.trim() || null : null,
          fluxo_datas: tarefa.fluxoDatas.map((datada) => ({
            caminho: datada.caminho,
            ...(datada.data ? { data: paraDataVios(datada.data) } : {}),
            ...(datada.responsaveis?.length ? { responsaveis: datada.responsaveis } : {}),
          })),
        };
      }),
    },
  };
}

/* ------------------------------------------------------------------ resultado do robô */

/** Uma linha da fila do SAMA como o Orquestra lê. */
export interface LinhaDoRobo {
  id: string;
  status: "pendente" | "enviado" | "processando" | "concluido" | "erro" | string;
  erro: string | null;
  simular: boolean;
  resultado: Record<string, unknown> | null;
}

const NA_FILA = new Set(["pendente", "enviado", "processando"]);

function ciDaAbertura(linha: LinhaDoRobo | null): string | null {
  const ci = linha?.resultado?.ci_pasta ?? linha?.resultado?.processos_id;
  return ci !== undefined && ci !== null && /^\d+$/.test(String(ci)) ? String(ci) : null;
}

/** O que o robô criou, pela linha das tarefas (resultado.tarefas[] com chave, ci_vios, data). */
function tarefasCriadas(linha: LinhaDoRobo | null): TarefaCriada[] {
  const lista = (linha?.resultado as { tarefas?: Record<string, unknown>[] } | null)?.tarefas;
  if (!Array.isArray(lista)) return [];
  return lista.map((item) => ({
    ...(typeof item.chave === "string" ? { chave: item.chave } : {}),
    tarefa: String(item.tarefa ?? ""),
    ci: item.ci_vios !== undefined && item.ci_vios !== null && String(item.ci_vios) !== "" ? String(item.ci_vios) : null,
    data: typeof item.data === "string" ? item.data : null,
    erro: typeof item.erro === "string" ? item.erro : null,
  }));
}

/** Como as tarefas ficaram no VIOS (resultado.tarefas_vios), pela chave da tarefa no pedido: o Check compara. */
function tarefasNoVios(linha: LinhaDoRobo | null): RoboDoPedido["tarefasVios"] {
  const mapa = tarefasViosDoResultado(linha?.resultado ?? null);
  return mapa.size ? Object.fromEntries(mapa) : undefined;
}

/** O que a abertura da pasta deixou: a ATUALIZAÇÃO DE CADASTRO (com o CI) e os avisos do robô (o que fazer à mão). */
function oQueAAberturaDeixou(linha: LinhaDoRobo | null): RoboDoPedido["abertura"] {
  if (!linha?.resultado) return null;
  const avisos = (linha.resultado as { avisos?: unknown }).avisos;
  return {
    tarefas: tarefasCriadas(linha),
    avisos: Array.isArray(avisos) ? avisos.filter((aviso): aviso is string => typeof aviso === "string" && aviso.trim() !== "") : [],
  };
}

/**
 * Onde o pedido está, pelas linhas da fila: a abertura (se houve) e a das tarefas (se houve). Termina "A checar" (o
 * Check) com a CI da pasta, o que o robô criou e como ficou no VIOS; qualquer erro devolve o pedido às Pendências da
 * controladoria com a mensagem do robô.
 */
export function andamentoNoRobo(
  robo: RoboDoPedido,
  linhas: { abertura: LinhaDoRobo | null; tarefas: LinhaDoRobo | null },
  pastaCiAtual: string | null
): { robo: RoboDoPedido; status: StatusSolicitacao; pastaCi: string | null; linkVios: string | null } | null {
  const { abertura, tarefas } = linhas;
  const pastaCi = ciDaAbertura(abertura) ?? pastaCiAtual;
  const link = pastaCi ? linkPastaVios(pastaCi) : null;
  if (abertura?.status === "erro") {
    return { robo: { ...robo, situacao: "erro", erro: `Abertura da pasta: ${abertura.erro ?? "erro sem detalhe"}` }, status: "pendente", pastaCi, linkVios: link };
  }
  if (tarefas?.status === "erro") {
    return {
      robo: { ...robo, situacao: "erro", erro: `Tarefas: ${tarefas.erro ?? "erro sem detalhe"}`, tarefas: tarefasCriadas(tarefas) },
      status: "pendente",
      pastaCi,
      linkVios: link,
    };
  }
  const aberturaPronta = !abertura || abertura.status === "concluido";
  const tarefasProntas = !robo.tarefasIds?.length || tarefas?.status === "concluido";
  if (aberturaPronta && tarefasProntas && (abertura || tarefas)) {
    // Simulação: nada foi gravado no VIOS; o pedido volta ao cadastro.
    if (abertura?.simular || tarefas?.simular) {
      return { robo: { ...robo, situacao: "erro", erro: "O robô rodou em simulação: nada foi gravado no VIOS." }, status: "pendente", pastaCi, linkVios: link };
    }
    if (!pastaCi) {
      return { robo: { ...robo, situacao: "erro", erro: "O robô terminou sem a CI da pasta: confira no VIOS." }, status: "pendente", pastaCi, linkVios: link };
    }
    return {
      robo: {
        ...robo,
        situacao: "feito",
        erro: null,
        tarefas: tarefasCriadas(tarefas),
        tarefasVios: tarefasNoVios(tarefas),
        abertura: abertura ? oQueAAberturaDeixou(abertura) : null,
      },
      status: "conferir",
      pastaCi,
      linkVios: link,
    };
  }
  if ((abertura && NA_FILA.has(abertura.status)) || (tarefas && NA_FILA.has(tarefas.status))) return null;
  return null;
}
