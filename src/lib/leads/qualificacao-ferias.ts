/**
 * Qualificação de leads do e-book "Férias coletivas" (produto da área Trabalhista, dez/2026).
 * Mesma régua da 6x1: 16 pontos, quente a partir de 11, frio até 5; quem pede contato e usa (ou avalia)
 * férias coletivas é quente; quem não usa férias coletivas é frio (ou morno, se pedir contato).
 */

import {
  classificarCom,
  validarRespostasDe,
  type PerguntaQualificacao,
  type RegraQualificacao,
  type RespostasQualificacao,
  type ResultadoQualificacao,
} from "./qualificacao";

export const PRODUTO_FERIAS = "ebook-ferias-coletivas";

export const PERGUNTAS_FERIAS: PerguntaQualificacao[] = [
  {
    id: "situacao",
    titulo: "A empresa vai dar férias coletivas neste fim de ano?",
    opcoes: [
      { valor: "organizando", rotulo: "Sim, e ainda estamos organizando", pontos: 3 },
      { valor: "avaliando-2027", rotulo: "Estamos avaliando para 2027", pontos: 2 },
      { valor: "pronto", rotulo: "Sim, já está tudo comunicado e pago", pontos: 1 },
      { valor: "nao-usa", rotulo: "Não usamos férias coletivas", pontos: 0 },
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
    id: "casos",
    titulo: "Há setores que não podem parar, empregados com menos de 12 meses ou menores de 18 anos?",
    opcoes: [
      { valor: "varios", rotulo: "Sim, mais de um desses casos", pontos: 3 },
      { valor: "um", rotulo: "Sim, um deles", pontos: 2 },
      { valor: "nao-sei", rotulo: "Não sei", pontos: 1 },
      { valor: "nao", rotulo: "Não", pontos: 0 },
    ],
  },
  {
    id: "norma",
    titulo: "A empresa já conferiu o que a convenção coletiva diz sobre férias coletivas?",
    opcoes: [
      { valor: "nao", rotulo: "Não conferimos", pontos: 3 },
      { valor: "duvidas", rotulo: "Temos dúvidas", pontos: 2 },
      { valor: "sim", rotulo: "Sim, já conferimos", pontos: 0 },
    ],
  },
  {
    id: "contato",
    titulo: "Quer que o Dr. Daniel Pressatto revise o planejamento das férias coletivas da sua empresa?",
    opcoes: [
      { valor: "sim", rotulo: "Sim, quero ser contatado", pontos: 4 },
      { valor: "depois", rotulo: "Talvez mais adiante", pontos: 1 },
      { valor: "nao", rotulo: "Não por enquanto", pontos: 0 },
    ],
  },
];

export const REGRA_FERIAS: RegraQualificacao = {
  fora: {
    pergunta: "situacao",
    valor: "nao-usa",
    motivo: "Não usa férias coletivas.",
    motivoComContato: "Pediu contato, mas disse não usar férias coletivas.",
  },
  contato: { pergunta: "contato", valor: "sim" },
  quenteAPartirDe: 11,
  frioAte: 5,
};

export const REGRAS_TEMPERATURA_FERIAS = [
  "Quente: pediu contato com o sócio, ou somou 11 pontos ou mais (de 16).",
  "Frio: não usa férias coletivas, ou somou até 5 pontos.",
  "Morno: os demais (6 a 10 pontos, sem pedido de contato).",
];

export function validarRespostasFerias(respostas: RespostasQualificacao): string | null {
  return validarRespostasDe(PERGUNTAS_FERIAS, respostas);
}

export function classificarLeadFerias(respostas: RespostasQualificacao): ResultadoQualificacao {
  return classificarCom(PERGUNTAS_FERIAS, REGRA_FERIAS, respostas);
}
