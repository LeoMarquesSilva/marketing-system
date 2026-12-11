/**
 * Qual área paga a IA do saneamento de um processo (10/12/2026: cada área tem o seu projeto na OpenAI). A ordem:
 * a área do cadastro do processo; senão, a área CONFIRMADA de uma linha da Entrada de clientes (a sugerida não vale:
 * sugestão não é decisão); senão, nenhuma, e a chamada usa a chave de reserva.
 */
export interface LinhaDaEntradaParaCobranca {
  area: string | null;
  areaConfirmadaEm: string | null;
  repetidaDe: string | null;
}

export function escolherAreaDeCobranca(areaDoProcesso: string | null | undefined, linhas: LinhaDaEntradaParaCobranca[]): string | null {
  const doProcesso = areaDoProcesso?.trim();
  if (doProcesso) return doProcesso;
  const confirmadas = linhas
    .filter((linha) => linha.areaConfirmadaEm && !linha.repetidaDe && linha.area?.trim())
    .sort((a, b) => String(b.areaConfirmadaEm).localeCompare(String(a.areaConfirmadaEm)));
  return confirmadas[0]?.area?.trim() ?? null;
}

export const MENSAGEM_SEM_AREA = "Defina a área do processo antes de pedir os autos: o custo da leitura pela IA é cobrado da área.";
