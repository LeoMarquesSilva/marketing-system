/**
 * "2 publicações neste processo" (pedido de 14/12/2026): publicações do mesmo processo e da mesma data que não são
 * duplicidade (o texto ou o ID é outro). A Vistagem avisa, para ninguém vistar uma sem saber da outra. Contam as já
 * vistadas; as duplicidades e as descartadas, não. Só a mesma data: em qualquer data, quase metade da fila teria o selo.
 */
import type { PublicacaoStatus } from "./types";

export type SituacaoNoProcesso = "a_vistar" | "na_triagem" | "vistada";

export interface PublicacoesNoProcesso {
  /** Contando a própria. */
  total: number;
  /** As outras do processo, na mesma data. */
  outras: { situacao: SituacaoNoProcesso; vistadaPor: string | null }[];
}

export interface LinhaDoProcesso {
  id: string;
  processo_digitos: string | null;
  data_publicacao: string | null;
  status: PublicacaoStatus;
  vistado_por: string | null;
}

/** Status que não contam: não são mais uma publicação a tratar. */
export const FORA_DA_CONTAGEM: readonly PublicacaoStatus[] = ["duplicidade", "descartada"];

/** Os 20 dígitos do CNJ, como em `processo_digitos`; null sem número completo. */
export function digitosDoProcesso(numero: string | null): string | null {
  const digitos = (numero ?? "").replace(/\D/g, "").slice(0, 20);
  return digitos.length === 20 ? digitos : null;
}

function situacaoDe(status: PublicacaoStatus): SituacaoNoProcesso {
  if (status === "juridico_vistar") return "a_vistar";
  if (status === "captada" || status === "triagem_pendente") return "na_triagem";
  return "vistada";
}

/** Para cada publicação com outra do mesmo processo e da mesma data, quantas são e como estão. As sozinhas ficam de fora. */
export function publicacoesNoProcesso(linhas: LinhaDoProcesso[], nomes: ReadonlyMap<string, string>): Map<string, PublicacoesNoProcesso> {
  const grupos = new Map<string, LinhaDoProcesso[]>();
  for (const linha of linhas) {
    if (!linha.processo_digitos || !linha.data_publicacao || FORA_DA_CONTAGEM.includes(linha.status)) continue;
    const chave = `${linha.processo_digitos}|${linha.data_publicacao}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), linha]);
  }
  const resultado = new Map<string, PublicacoesNoProcesso>();
  for (const grupo of grupos.values()) {
    if (grupo.length < 2) continue;
    for (const linha of grupo) {
      resultado.set(linha.id, {
        total: grupo.length,
        outras: grupo
          .filter((outra) => outra.id !== linha.id)
          .map((outra) => {
            const situacao = situacaoDe(outra.status);
            return { situacao, vistadaPor: situacao === "vistada" && outra.vistado_por ? nomes.get(outra.vistado_por) || null : null };
          }),
      });
    }
  }
  return resultado;
}

/** Texto da etiqueta. */
export function rotuloNoProcesso(item: PublicacoesNoProcesso): string {
  return `${item.total} publicações neste processo`;
}

function lista(itens: string[]): string {
  return itens.length < 2 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

/** Explicação da etiqueta: quantas outras há, em que pé estão e quem já vistou. `data` já formatada (dd/mm/aaaa). */
export function explicacaoNoProcesso(item: PublicacoesNoProcesso, data: string): string {
  const quantas = (situacao: SituacaoNoProcesso) => item.outras.filter((outra) => outra.situacao === situacao).length;
  const vistadas = quantas("vistada");
  const nomes = [...new Set(item.outras.flatMap((outra) => (outra.vistadaPor ? [outra.vistadaPor] : [])))];
  const por = nomes.length ? ` por ${lista(nomes)}` : "";
  const uma = item.outras.length === 1;
  const partes = [
    quantas("a_vistar") ? (uma ? "ainda a vistar" : `${quantas("a_vistar")} a vistar`) : "",
    quantas("na_triagem") ? (uma ? "ainda na triagem" : `${quantas("na_triagem")} na triagem`) : "",
    vistadas ? (uma ? `já vistada${por}` : `${vistadas} já ${vistadas === 1 ? "vistada" : "vistadas"}${por}`) : "",
  ].filter(Boolean);
  const abertura = `Este processo tem mais ${item.outras.length} ${uma ? "publicação" : "publicações"} de ${data}: ${lista(partes)}.`;
  return `${abertura} Não ${uma ? "entrou" : "entraram"} como duplicidade: o texto ou o ID é diferente. Confira ${uma ? "as duas" : "todas"} antes de agendar.`;
}
