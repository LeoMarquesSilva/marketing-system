/**
 * Qualificação de leads do e-book "Fim da escala 6x1" (produto da área Trabalhista).
 * Quem baixa o e-book pelo formulário responde 5 perguntas; a soma dos pontos e duas regras
 * diretas classificam o lead em frio, morno ou quente. A régua fica em ./qualificacao.ts.
 *
 * Perguntas validadas pela área Trabalhista (e-mail "Produtos Wagner e Pressato", nov/2026).
 */

import {
  classificarCom,
  validarRespostasDe,
  type PerguntaQualificacao,
  type RegraQualificacao,
  type RespostasQualificacao,
  type ResultadoQualificacao,
} from "./qualificacao";

export {
  TEMPERATURA_ROTULO,
  type OpcaoPergunta,
  type PerguntaQualificacao,
  type RespostasQualificacao,
  type ResultadoQualificacao,
  type Temperatura,
} from "./qualificacao";

export const PRODUTO_6X1 = "ebook-fim-escala-6x1";

export const PERGUNTAS_6X1: PerguntaQualificacao[] = [
  {
    id: "exposicao",
    titulo: "Hoje, sua empresa tem colaboradores em escala 6x1 ou com jornada acima de 40 horas semanais?",
    opcoes: [
      { valor: "maioria", rotulo: "Sim, a maior parte da equipe", pontos: 3 },
      { valor: "parte", rotulo: "Sim, parte da equipe", pontos: 2 },
      { valor: "nao", rotulo: "Não", pontos: 0 },
    ],
  },
  {
    id: "porte",
    titulo: "Quantos colaboradores a empresa tem?",
    opcoes: [
      { valor: "ate-50", rotulo: "Até 50", pontos: 1 },
      { valor: "51-200", rotulo: "De 51 a 200", pontos: 2 },
      { valor: "mais-200", rotulo: "Mais de 200", pontos: 3 },
    ],
  },
  {
    id: "estagio",
    titulo: "Em que pé está a adaptação da empresa às novas jornadas?",
    opcoes: [
      { valor: "nao-comecou", rotulo: "Ainda não começamos", pontos: 3 },
      { valor: "levantando", rotulo: "Estamos levantando o impacto", pontos: 2 },
      { valor: "plano", rotulo: "Já temos um plano definido", pontos: 1 },
      { valor: "concluida", rotulo: "Já adaptamos tudo", pontos: 0 },
    ],
  },
  {
    id: "prazo",
    titulo: "Quando a empresa pretende tomar decisões sobre o tema?",
    opcoes: [
      { valor: "30-dias", rotulo: "Nos próximos 30 dias", pontos: 3 },
      { valor: "ate-dez-2026", rotulo: "Até dezembro de 2026", pontos: 2 },
      { valor: "2027", rotulo: "Em 2027", pontos: 1 },
      { valor: "nao-sei", rotulo: "Ainda não sei", pontos: 0 },
    ],
  },
  {
    id: "contato",
    titulo: "Quer conversar com o Dr. Daniel Pressatto sobre a adequação da sua empresa?",
    opcoes: [
      { valor: "sim", rotulo: "Sim, quero ser contatado", pontos: 4 },
      { valor: "depois", rotulo: "Talvez mais adiante", pontos: 1 },
      { valor: "nao", rotulo: "Não por enquanto", pontos: 0 },
    ],
  },
];

/** Pontuação máxima (16). Quente a partir de 11; frio até 5; morno no meio. */
export const PONTOS_QUENTE = 11;
export const PONTOS_FRIO_ATE = 5;

export const REGRA_6X1: RegraQualificacao = {
  fora: {
    pergunta: "exposicao",
    valor: "nao",
    motivo: "Não tem escala 6x1 nem jornada acima de 40 h.",
    motivoComContato: "Pediu contato, mas disse não ter escala 6x1 nem jornada acima de 40 h.",
  },
  contato: { pergunta: "contato", valor: "sim" },
  quenteAPartirDe: PONTOS_QUENTE,
  frioAte: PONTOS_FRIO_ATE,
};

export const REGRAS_TEMPERATURA = [
  "Quente: pediu contato com o sócio, ou somou 11 pontos ou mais (de 16).",
  "Frio: não tem escala 6x1 nem jornada acima de 40 h, ou somou até 5 pontos.",
  "Morno: os demais (6 a 10 pontos, sem pedido de contato).",
];

/** Confere se todas as perguntas foram respondidas com uma opção válida. */
export function validarRespostas(respostas: RespostasQualificacao): string | null {
  return validarRespostasDe(PERGUNTAS_6X1, respostas);
}

export function classificarLead(respostas: RespostasQualificacao): ResultadoQualificacao {
  return classificarCom(PERGUNTAS_6X1, REGRA_6X1, respostas);
}
