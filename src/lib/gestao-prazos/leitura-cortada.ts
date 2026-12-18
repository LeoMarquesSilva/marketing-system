/**
 * O banco do SAMA corta a leitura que passa de 8 s. A primeira leitura inteira de `vios_tarefas` depois da carga do VIOS
 * passa disso (13,5 s medidos em 18/12/2026): a lista das 6h15 falhou de 15 a 18/12 e a das 12h20 saiu. A leitura seguinte
 * aproveita o que a cortada já fez (6,4 e 8,0 s nas manhãs de 18 e 17/12) e as outras são rápidas. Por isso a cortada é
 * repetida; qualquer outro erro volta na hora.
 */

/** Quatro leituras de 8 s e as pausas dão 35 s, dentro dos 60 s das rotas. */
export const TENTATIVAS = 4;
const PAUSA_MS = 1_000;

type Erro = { message: string; code?: string } | null;

export const foiCortada = (erro: Erro): boolean => erro?.code === "57014" || /statement timeout/i.test(erro?.message ?? "");

/** Lê; se o banco cortar por tempo, lê de novo. `ler` monta a consulta a cada vez. Na última, devolve o erro. */
export async function lerDeNovoSeCortada<T extends { error: Erro }>(ler: () => PromiseLike<T>, contexto: string, pausaMs = PAUSA_MS): Promise<T> {
  for (let tentativa = 1; ; tentativa++) {
    const resposta = await ler();
    if (!foiCortada(resposta.error) || tentativa >= TENTATIVAS) return resposta;
    console.warn(`[gestao-prazos] ${contexto}: leitura cortada por tempo (${tentativa} de ${TENTATIVAS})`);
    await new Promise((seguir) => setTimeout(seguir, pausaMs));
  }
}
