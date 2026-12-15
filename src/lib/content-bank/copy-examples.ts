/**
 * Legendas que o Marketing reescreveu depois da IA: entram no prompt como
 * referência de estilo e estrutura (não de fatos). Para ensinar um caso novo,
 * acrescente o exemplo aqui com o que a IA errou na versão dela.
 */
export interface ApprovedCaption {
  tipo: string;
  tema: string;
  /** O que a versão da IA errou e a do Marketing corrigiu. */
  licoes: string[];
  legenda: string;
}

export const LEGENDAS_APROVADAS: ApprovedCaption[] = [
  {
    tipo: "artigo (podcast sobre um artigo de sócio)",
    tema: "Wagner Armani no podcast Direito Empresarial Café com Leite, 03/12/2026",
    licoes: [
      "Abrir pelo tema, não pelo nome da pessoa: a primeira frase diz do que se trata.",
      'Apresentar a pessoa no texto com o papel no escritório e o nome curto da arte ("Nosso sócio Dr. Wagner Armani"), sem linha "Por:".',
      "Desenvolver em dois parágrafos o que a conversa aborda e por que importa para a prática e o mercado, em termos gerais, sem inventar fatos.",
      'Fechar com a disponibilidade ("O episódio está disponível no YouTube e Spotify.") e, em outra linha, "Confira pelos links disponíveis na bio."',
      "Hashtags do tema e da pessoa (#wagnerarmani), sem hashtag de plataforma ou formato genérico (#youtube, #spotify, #podcast).",
    ],
    legenda: `Sociedades de assessores de investimentos foram tema de uma nova conversa sobre Direito Empresarial.

Nosso sócio Dr. Wagner Armani participou do podcast Direito Empresarial Café com Leite, apresentado pela professora Amanda Athayde, para discutir o artigo “Sociedades de Assessores de Investimentos”, escrito em coautoria com Jéssica Zaramella.

A conversa aborda aspectos jurídicos e societários relacionados à estruturação dessas sociedades e à atividade de assessoria de investimentos, aproximando a produção acadêmica de questões relevantes para o mercado de capitais.

A participação também abre espaço para aprofundar um tema que envolve organização societária, regulação e os desafios encontrados na prática desse segmento.

O episódio está disponível no YouTube e Spotify.

Confira pelos links disponíveis na bio.

.
.
.

Hashtags:

#bismarchipires #wagnerarmani #direitoempresarial #direitosocietario #societario #mercadodecapitais #assessoresdeinvestimentos #investimentos #podcastjuridico #producaoacademica #campinas #sp`,
  },
];

export function approvedCaptionsBlock(): string {
  return LEGENDAS_APROVADAS.map(
    (example, index) =>
      `Exemplo ${index + 1} (${example.tipo}; ${example.tema})\nO que a IA errou e o Marketing corrigiu:\n${example.licoes.map((licao) => `- ${licao}`).join("\n")}\nLegenda aprovada:\n${example.legenda}`,
  ).join("\n\n---\n\n");
}
