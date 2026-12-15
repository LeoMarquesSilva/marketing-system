import { duracao } from "@/lib/robos/saude";
import { diaEmSaoPaulo } from "@/lib/vistagem/resumo-sla";

/**
 * Aviso diário de tudo que está parado há mais de 1 dia (pedido de 15/12/2026): o que ficou no robô (agendamento, pasta,
 * autos, protocolo), o que está sem agendamento nas telas e as rotinas que deixaram de rodar. Sai todo dia útil enquanto
 * continuar parado, sempre com há quanto tempo.
 */

const DIA_MS = 24 * 60 * 60_000;

export interface ItemParado {
  rotulo: string;
  /** Instante em que parou. */
  desde: string;
  detalhe?: string | null;
}

export interface GrupoParado {
  titulo: string;
  itens: ItemParado[];
}

/** Robô trabalha todo dia: mais de 24 horas corridas. */
export const paradoNoRobo = (desde: string, agora: Date): boolean => agora.getTime() - Date.parse(desde) > DIA_MS;

/** Tempo entre os dois instantes contando só os dias úteis: o que chegou na sexta não está parado na segunda cedo. */
export function tempoUtil(desde: string, agora: Date, ehDiaUtil: (iso: string) => boolean): number {
  let total = 0;
  const fim = agora.getTime();
  for (let inicio = Date.parse(desde); inicio < fim; ) {
    const dia = diaEmSaoPaulo(new Date(inicio));
    // São Paulo não tem horário de verão desde 2019.
    const proximoDia = Date.parse(`${dia}T00:00:00-03:00`) + DIA_MS;
    const ate = Math.min(proximoDia, fim);
    if (ehDiaUtil(dia)) total += ate - inicio;
    inicio = ate;
  }
  return total;
}

/**
 * Com as pessoas: mais de 1 dia útil. A rodada é depois das 12h, o prazo da vistagem do dia anterior (resumo do Teams):
 * de manhã, tudo o que chegou ontem cedo ainda estaria na lista.
 */
export const paradoComPessoas = (desde: string, agora: Date, ehDiaUtil: (iso: string) => boolean): boolean => tempoUtil(desde, agora, ehDiaUtil) > DIA_MS;

const ITENS_POR_GRUPO = 5;
const dataEHora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** O mesmo processo com mais de uma publicação parada sai uma vez, com a mais antiga. */
function porRotulo(itens: ItemParado[]): ItemParado[] {
  const grupos = new Map<string, ItemParado[]>();
  for (const item of itens) grupos.set(item.rotulo, [...(grupos.get(item.rotulo) ?? []), item]);
  return [...grupos.values()].map((iguais) => (iguais.length > 1 ? { ...iguais[0], rotulo: `${iguais[0].rotulo}, ${iguais.length} vezes` } : iguais[0]));
}

/** A mensagem do dia, do mais antigo para o mais novo em cada grupo, com as filas que não deu para ler. Nada a dizer, null. */
export function mensagemDosParados(grupos: GrupoParado[], agora: Date, semResposta: string[] = []): string | null {
  const comItens = grupos.filter((grupo) => grupo.itens.length);
  if (!comItens.length && !semResposta.length) return null;
  const quando = agora.toISOString();
  const total = comItens.reduce((soma, grupo) => soma + grupo.itens.length, 0);
  const blocos = comItens.map((grupo) => {
    const itens = porRotulo([...grupo.itens].sort((a, b) => a.desde.localeCompare(b.desde)));
    // O mesmo motivo em todos sai uma vez só, no título.
    const motivos = new Set(itens.map((item) => item.detalhe ?? ""));
    const motivoUnico = itens.length > 1 && motivos.size === 1 ? itens[0].detalhe : null;
    const linhas = itens.slice(0, ITENS_POR_GRUPO).map((item) => `• ${item.rotulo}: há ${duracao(item.desde, quando)}${item.detalhe && !motivoUnico ? `. ${item.detalhe}` : ""}`);
    if (itens.length > ITENS_POR_GRUPO) linhas.push(`• … e mais ${itens.length - ITENS_POR_GRUPO}`);
    return [`*${grupo.titulo}*: ${grupo.itens.length}`, ...(motivoUnico ? [motivoUnico] : []), ...linhas].join("\n");
  });
  return [`⏰ *Parado há mais de 1 dia* (${dataEHora.format(agora).replace(", ", " às ")})`, total === 0 ? "Nada parado no que consegui ler." : total === 1 ? "1 item parado." : `${total} itens parados.`, ...blocos, ...(semResposta.length ? [`Não consegui ler hoje: ${semResposta.join(", ")}.`] : [])].join("\n\n");
}
