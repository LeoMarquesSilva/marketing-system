/**
 * Qualificação de leads dos materiais de produto (e-books com formulário).
 * Cada material tem as suas perguntas (3 a 5) e uma régua: a soma dos pontos e duas regras diretas
 * (pediu contato / não é público do produto) classificam o lead em frio, morno ou quente.
 */

export type Temperatura = "frio" | "morno" | "quente";

export interface OpcaoPergunta {
  valor: string;
  rotulo: string;
  pontos: number;
}

export interface PerguntaQualificacao {
  id: string;
  titulo: string;
  ajuda?: string;
  opcoes: OpcaoPergunta[];
}

export interface RegraQualificacao {
  /** Resposta que indica que a empresa não é público do produto (fica fria, ou morna se pedir contato). */
  fora: { pergunta: string; valor: string; motivo: string; motivoComContato: string };
  /** Resposta que pede contato com o sócio (quente, se a empresa for público do produto). */
  contato: { pergunta: string; valor: string };
  quenteAPartirDe: number;
  frioAte: number;
}

export type RespostasQualificacao = Record<string, string>;

export interface ResultadoQualificacao {
  pontos: number;
  temperatura: Temperatura;
  /** Por que caiu nessa faixa (mostrado para a equipe, não para o lead). */
  motivo: string;
}

export const TEMPERATURA_ROTULO: Record<Temperatura, string> = {
  frio: "Frio",
  morno: "Morno",
  quente: "Quente",
};

export const pontuacaoMaxima = (perguntas: PerguntaQualificacao[]) =>
  perguntas.reduce((soma, p) => soma + Math.max(...p.opcoes.map((o) => o.pontos)), 0);

/** Confere se todas as perguntas foram respondidas com uma opção válida. */
export function validarRespostasDe(perguntas: PerguntaQualificacao[], respostas: RespostasQualificacao): string | null {
  for (const pergunta of perguntas) {
    const valor = respostas[pergunta.id];
    if (!valor) return `Responda: ${pergunta.titulo}`;
    if (!pergunta.opcoes.some((o) => o.valor === valor)) return `Resposta inválida em: ${pergunta.titulo}`;
  }
  return null;
}

export function pediuContato(regra: RegraQualificacao, respostas: RespostasQualificacao): boolean {
  return respostas[regra.contato.pergunta] === regra.contato.valor;
}

export function classificarCom(
  perguntas: PerguntaQualificacao[],
  regra: RegraQualificacao,
  respostas: RespostasQualificacao
): ResultadoQualificacao {
  const pontos = perguntas.reduce((soma, pergunta) => {
    const opcao = pergunta.opcoes.find((o) => o.valor === respostas[pergunta.id]);
    return soma + (opcao?.pontos ?? 0);
  }, 0);
  const maximo = pontuacaoMaxima(perguntas);
  const fora = respostas[regra.fora.pergunta] === regra.fora.valor;
  const contato = pediuContato(regra, respostas);

  // Pedido de contato vale mais que a soma, desde que a empresa seja público do produto.
  if (contato && !fora) return { pontos, temperatura: "quente", motivo: "Pediu para conversar com o sócio." };
  if (fora) {
    return contato
      ? { pontos, temperatura: "morno", motivo: regra.fora.motivoComContato }
      : { pontos, temperatura: "frio", motivo: regra.fora.motivo };
  }
  const motivo = `Somou ${pontos} de ${maximo} pontos.`;
  if (pontos >= regra.quenteAPartirDe) return { pontos, temperatura: "quente", motivo };
  if (pontos <= regra.frioAte) return { pontos, temperatura: "frio", motivo };
  return { pontos, temperatura: "morno", motivo };
}
