import type { Item, Modelo, ReferenciaDoItem, SaidaDoProcesso, SituacaoReferencia } from "./tipos";

/**
 * A referência da Reiteração de Renúncia: a nossa última saída do processo (renúncia ou substabelecimento sem reserva),
 * que o robô acha no Jus.br. Decisões de 14/12/2026: as reiterações não contam; sem número que se possa citar (eproc,
 * e-SAJ…), a peça cita a data; sem referência, a peça não é gerada.
 */

export const CAMPO_REFERENCIA = "REFERENCIA";

/** O modelo cita a última renúncia: cada processo da mala espera o robô achar a dele. */
export function modeloUsaReferencia(modelo: Pick<Modelo, "campos"> | { campos: string[] | null } | null | undefined): boolean {
  return (modelo?.campos ?? []).some((c) => c.toUpperCase() === CAMPO_REFERENCIA);
}

export const SITUACOES_REFERENCIA: readonly SituacaoReferencia[] = ["achou", "nao_achou", "nao_encontrado", "erro"];

/** O que aparece na prévia enquanto a referência não existe (a peça de verdade não sai assim). */
export const REFERENCIA_A_LOCALIZAR = "o Id [a localizar]";

export function dataCompleta(dia: string): string {
  return dia.split("-").reverse().join("/");
}

/** O texto do campo REFERENCIA, depois de "conforme": "o Id b87ecad" ou "a renúncia juntada em 04/11/2026". */
export function textoDaReferencia(saida: Pick<SaidaDoProcesso, "tipo" | "id" | "data">): string {
  if (saida.id) return `o Id ${saida.id}`;
  return saida.tipo === "renuncia" ? `a renúncia juntada em ${dataCompleta(saida.data)}` : `o substabelecimento sem reserva de poderes juntado em ${dataCompleta(saida.data)}`;
}

function textoLimpo(valor: unknown, limite: number): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim().replace(/\s+/g, " ").slice(0, limite) : null;
}

/** Uma saída como o robô mandou (ou como está no banco). O Id vai na petição: fora do formato do tribunal, é recusado. */
export function lerSaidaDoProcesso(bruto: unknown): SaidaDoProcesso | null {
  if (!bruto || typeof bruto !== "object") return null;
  const s = bruto as Record<string, unknown>;
  if (s.tipo !== "renuncia" && s.tipo !== "substabelecimento") return null;
  if (typeof s.data !== "string" || !/^(19|20)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s.data)) return null;
  const id = s.id === null || s.id === undefined ? null : s.id;
  // Justiça do Trabalho: o código do rodapé (b87ecad). PJe dos estados e TRF3: o número do documento na lista.
  if (id !== null && (typeof id !== "string" || !/^([0-9a-f]{7}|\d{5,11})$/.test(id))) return null;
  return {
    tipo: s.tipo,
    id: id as string | null,
    data: s.data,
    documento: textoLimpo(s.documento, 240) ?? "",
    assinante: textoLimpo(s.assinante, 120),
    confirmada: s.confirmada === true,
    motivo: textoLimpo(s.motivo, 300),
  };
}

export function mesmaSaida(a: SaidaDoProcesso | null | undefined, b: SaidaDoProcesso | null | undefined): boolean {
  return Boolean(a && b) && a!.id === b!.id && a!.data === b!.data && a!.documento === b!.documento;
}

/** A referência guardada no processo (coluna `referencia`). Null: o robô ainda não terminou a busca. */
export function lerReferencia(bruto: unknown, buscadaEm: string | null | undefined): ReferenciaDoItem | null {
  if (!bruto || typeof bruto !== "object" || !buscadaEm) return null;
  const r = bruto as Record<string, unknown>;
  const situacao = r.situacao as SituacaoReferencia;
  if (!SITUACOES_REFERENCIA.includes(situacao)) return null;
  return {
    situacao,
    escolhida: lerSaidaDoProcesso(r.escolhida),
    saidas: (Array.isArray(r.saidas) ? r.saidas : []).map(lerSaidaDoProcesso).filter((s): s is SaidaDoProcesso => s !== null),
    mensagem: textoLimpo(r.mensagem, 300),
    escolhidaPor: textoLimpo(r.escolhidaPor, 120),
    buscadaEm,
  };
}

/** Na Justiça do Trabalho toda peça tem Id: sem ele, é o PDF do Jus.br que veio sem o rodapé. */
export function faltaOId(item: Pick<Item, "cnj" | "referencia">): boolean {
  const escolhida = item.referencia?.escolhida;
  return Boolean(escolhida && !escolhida.id && (item.cnj ?? "").replace(/\D/g, "")[13] === "5");
}

/** O que falta, ou o que conferir, na referência de um processo (null: nada). */
export function avisoDaReferencia(item: Pick<Item, "cnj" | "referencia">): string | null {
  const r = item.referencia;
  if (!r) return item.cnj ? null : "Sem CNJ, o robô não procura a última renúncia: a peça não sai.";
  if (r.escolhida) {
    if (faltaOId(item)) return "O PDF do Jus.br veio sem o Id desta peça: a petição cita a data. Confira nos autos antes de gerar a peça.";
    if (r.escolhidaPor) return null;
    const maisNova = r.saidas.find((s) => !s.confirmada && s.data >= r.escolhida!.data && !mesmaSaida(s, r.escolhida));
    return maisNova ? `Há outra juntada, de ${dataCompleta(maisNova.data)}, que o robô não confirmou. Confira antes de gerar a peça.` : null;
  }
  if (r.saidas.length) return "O robô não confirmou qual é a nossa última renúncia: escolha a certa. Sem ela, a peça não sai.";
  if (r.situacao === "nao_achou") return "O robô não achou renúncia nem substabelecimento sem reserva do escritório: a peça não sai.";
  if (r.situacao === "nao_encontrado") return "O Jus.br não mostra este processo: a peça não sai sem a última renúncia.";
  return `A busca da última renúncia falhou${r.mensagem ? ` (${r.mensagem.replace(/\.$/, "")})` : ""}: a peça não sai.`;
}
