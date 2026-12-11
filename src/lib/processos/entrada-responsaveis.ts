/**
 * Responsáveis da área na entrada de cliente: um par para todos os processos ou a carteira repartida igualmente entre
 * várias pessoas (ex.: a equipe de Rec. Crédito recebe as pastas novas do cliente em partes iguais). Sem banco.
 */

export interface ProcessoParaRepartir {
  id: string;
  /** O responsável e o revisor que o processo já tem (para mexer no mínimo ao reaplicar). */
  responsavel: string | null;
  revisor: string | null;
}

export interface ParDoProcesso {
  responsavel: string;
  revisor: string;
}

/** Revisor de quem é responsável na repartição: um nome fixo ou o colega seguinte da lista (rodízio). */
export type RevisorDaReparticao = { fixo: string } | "rodizio";

/**
 * Reparte os processos entre as pessoas em partes iguais (no máximo 1 de diferença). O processo que já está com uma
 * das pessoas fica com ela enquanto couber na parte dela, para que reaplicar a mesma escolha não troque nada; o resto vai
 * para quem tem menos, na ordem dos processos. O revisor é o fixo (ou, quando o fixo é o próprio responsável, o colega
 * seguinte) ou, no rodízio, o colega seguinte da lista.
 */
export function repartirResponsaveis(processos: ProcessoParaRepartir[], pessoas: string[], revisor: RevisorDaReparticao): Map<string, ParDoProcesso> {
  const nomes = [...new Set(pessoas.map((nome) => nome.trim()).filter(Boolean))];
  if (!nomes.length) throw new Error("Escolha ao menos uma pessoa.");
  if (revisor === "rodizio" && nomes.length < 2) throw new Error("O rodízio de revisor precisa de ao menos duas pessoas.");
  const total = processos.length;
  const base = Math.floor(total / nomes.length);
  const sobra = total % nomes.length;
  // Quem já tem mais processos fica com as partes maiores (sobra), para mexer no mínimo.
  const jaTem = new Map(nomes.map((nome) => [nome, processos.filter((processo) => processo.responsavel === nome).length]));
  const ordem = [...nomes].sort((a, b) => (jaTem.get(b) ?? 0) - (jaTem.get(a) ?? 0) || nomes.indexOf(a) - nomes.indexOf(b));
  const meta = new Map(ordem.map((nome, posicao) => [nome, base + (posicao < sobra ? 1 : 0)]));
  const contagem = new Map(nomes.map((nome) => [nome, 0]));
  const responsavelDe = new Map<string, string>();
  for (const processo of processos) {
    const atual = processo.responsavel;
    if (!atual || !meta.has(atual) || (contagem.get(atual) ?? 0) >= (meta.get(atual) ?? 0)) continue;
    responsavelDe.set(processo.id, atual);
    contagem.set(atual, (contagem.get(atual) ?? 0) + 1);
  }
  for (const processo of processos) {
    if (responsavelDe.has(processo.id)) continue;
    // Quem está mais longe da própria parte (proporcionalmente) recebe; empate pela ordem da lista.
    const escolhido = nomes
      .filter((nome) => (contagem.get(nome) ?? 0) < (meta.get(nome) ?? 0))
      .sort((a, b) => (contagem.get(a) ?? 0) / (meta.get(a) || 1) - (contagem.get(b) ?? 0) / (meta.get(b) || 1) || nomes.indexOf(a) - nomes.indexOf(b))[0];
    responsavelDe.set(processo.id, escolhido);
    contagem.set(escolhido, (contagem.get(escolhido) ?? 0) + 1);
  }
  const seguinte = (nome: string) => nomes[(nomes.indexOf(nome) + 1) % nomes.length];
  const resultado = new Map<string, ParDoProcesso>();
  for (const processo of processos) {
    const responsavel = responsavelDe.get(processo.id) as string;
    let doRevisor = revisor === "rodizio" ? seguinte(responsavel) : revisor.fixo.trim();
    if (doRevisor === responsavel) doRevisor = nomes.length > 1 ? seguinte(responsavel) : doRevisor;
    resultado.set(processo.id, { responsavel, revisor: doRevisor });
  }
  return resultado;
}

/** Quantos processos cada pessoa tem como responsável (a repartição atual da área), da que tem mais para a que tem menos. */
export function reparticaoAtual(responsaveis: (string | null)[]): { nome: string; processos: number }[] {
  const contagem = new Map<string, number>();
  for (const nome of responsaveis) if (nome) contagem.set(nome, (contagem.get(nome) ?? 0) + 1);
  return [...contagem.entries()].map(([nome, processos]) => ({ nome, processos })).sort((a, b) => b.processos - a.processos || a.nome.localeCompare(b.nome, "pt-BR"));
}
