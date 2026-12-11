/**
 * Modelos de briefing do LexNext Lab. Ao criar um briefing, o modelo é copiado para
 * `lab_briefings.sections`: mudar o texto aqui não mexe em briefings já enviados.
 *
 * Os ids de seções, perguntas, opções e módulos são estáveis: as respostas ficam
 * gravadas por id.
 */

import type { BriefingSection, ModuleCard } from "./types";

export const BRIEFING_TEMPLATES = ["sistema-marketing-agencia"] as const;
export type BriefingTemplate = (typeof BRIEFING_TEMPLATES)[number];

export const BRIEFING_TEMPLATE_INFO: Record<
  BriefingTemplate,
  { label: string; description: string; defaultTitle: string; defaultIntro: (contact: string | null) => string }
> = {
  "sistema-marketing-agencia": {
    label: "Sistema de marketing para agência",
    description:
      "Mapa dos processos da agência, os módulos de marketing que já temos no ORQESTRAI, aprovação de posts pelo cliente, portal do cliente e prioridades.",
    defaultTitle: "Briefing do sistema de marketing",
    defaultIntro: (contact) =>
      [
        `${contact ? `${contact}, obrigado` : "Obrigado"} pela conversa. Este briefing é o ponto de partida do sistema: com ele entendemos como a agência funciona hoje e o que precisa existir primeiro.`,
        "Responda com calma e do seu jeito. Tudo é salvo sozinho, então dá para parar e voltar pelo mesmo link quantas vezes precisar, e nenhuma pergunta é obrigatória.",
        "A parte mais importante é o Mapa dos processos: conte cada passo como você explicaria para alguém que acabou de entrar na agência, inclusive o que parece óbvio.",
      ].join("\n\n"),
  },
};

/** Módulos de marketing que já rodam no ORQESTRAI (o que foi mostrado na apresentação). */
export const ORQESTRAI_MARKETING_MODULES: ModuleCard[] = [
  {
    id: "planner",
    group: "Produção",
    name: "Planner de solicitações",
    icon: "kanban",
    summary: "Quadro com todos os pedidos de peças, do pedido à entrega.",
    bullets: [
      "Quem pede preenche um formulário com o briefing, o prazo e os arquivos",
      "Colunas por etapa (a fazer, em produção, em revisão, ajustes, concluído), cada card com responsável",
      "Cronômetro de horas por tarefa, que trava se alguém esquecer ligado",
      "Comentários e pedidos de ajuste dentro do próprio card",
    ],
  },
  {
    id: "dashboard",
    group: "Produção",
    name: "Dashboard de produção",
    icon: "dashboard",
    summary: "Os números da equipe tirados do Planner.",
    bullets: [
      "Pedidos por etapa, por área e por pessoa",
      "Prazo cumprido e prazo estourado",
      "Horas registradas por pessoa e por tipo de peça",
    ],
  },
  {
    id: "calendario",
    group: "Produção",
    name: "Calendário editorial",
    icon: "calendar",
    summary: "O mês de posts planejado por dia, com o responsável por cada pauta.",
    bullets: [
      "Visão do mês e da semana",
      "Acompanhamento do que foi entregue e do que está atrasado",
      "Cobrança de quem está devendo pauta",
    ],
  },
  {
    id: "gerador",
    group: "Criação com IA",
    name: "Gerador de posts com IA",
    icon: "sparkles",
    summary: "A IA busca notícias do tema, dá nota de potencial e escreve o carrossel.",
    bullets: [
      "Busca diária em fontes escolhidas por assunto",
      "Nota de 0 a 10 antes de escrever, para não gastar com pauta fraca",
      "Aprende com o que engajou no Instagram e com as correções da equipe",
      "Avisa quando o assunto já foi postado",
    ],
  },
  {
    id: "estudio",
    group: "Criação com IA",
    name: "Estúdio de peças",
    icon: "wand",
    summary: "Os modelos de arte viram peças que qualquer pessoa da equipe preenche.",
    bullets: [
      "O designer sobe o modelo do Illustrator e marca os textos que mudam",
      "A equipe preenche os campos e a IA distribui o texto nos slides",
      "Recorte de foto no navegador e exportação em PNG",
      "A peça pronta vai direto para o card do Planner",
    ],
  },
  {
    id: "revisor",
    group: "Criação com IA",
    name: "Revisor de arte com IA",
    icon: "scan",
    summary: "Compara a arte com o texto aprovado antes de publicar.",
    bullets: [
      "Aponta frase cortada, palavra faltando e erro de digitação, slide a slide",
      "Pede o ajuste ao designer com um clique",
      "Na revisão seguinte, confere se foi corrigido",
    ],
  },
  {
    id: "legendas",
    group: "Criação com IA",
    name: "Legendas prontas",
    icon: "message",
    summary: "A IA lê a arte e escreve a legenda e a mensagem de divulgação.",
    bullets: [
      "Segue o guia de escrita da casa",
      "Aprende com as legendas que a equipe reescreve",
    ],
  },
  {
    id: "fila",
    group: "Criação com IA",
    name: "Fila do que postar",
    icon: "list",
    summary: "Banco de posts prontos, na ordem do que vence primeiro.",
    bullets: [
      "Notícia fresca vai para a frente e a vencida sai da fila",
      "Post com data marcada ou atemporal",
      "Desempate pelo alcance de cada tipo de post",
    ],
  },
  {
    id: "entregas",
    group: "Entrega e aprovação",
    name: "Entregas para quem pediu",
    icon: "package",
    summary: "Quem pediu vê a arte pronta no sistema, em carrossel, sem baixar nada.",
    bullets: [
      "Aviso quando o pedido é concluído",
      "Histórico de tudo o que já foi entregue",
    ],
  },
  {
    id: "aprovacao-videos",
    group: "Entrega e aprovação",
    name: "Aprovação de vídeos",
    icon: "clapperboard",
    summary: "Quem aparece no vídeo assiste e aprova a edição antes de publicar.",
    bullets: [
      "Aprova ou pede ajuste dentro do sistema",
      "Contador de pendências no menu",
    ],
  },
  {
    id: "metricas",
    group: "Resultados e relacionamento",
    name: "Métricas de redes sociais",
    icon: "trending",
    summary: "Instagram, LinkedIn e site num lugar só, com comparação de período.",
    bullets: [
      "Instagram e site coletados sozinhos todo dia (posts, stories, seguidores, alcance, visitas)",
      "LinkedIn por importação do relatório da rede",
      "Leitura do período escrita pela IA",
      "Acompanhamento de perfis concorrentes",
    ],
  },
  {
    id: "email",
    group: "Resultados e relacionamento",
    name: "E-mail marketing",
    icon: "mail",
    summary: "Campanhas, contatos e listas, com aberturas e cliques medidos.",
    bullets: [
      "Montagem e envio de campanhas",
      "Contatos, empresas e listas",
      "Acompanhamento de cada envio",
    ],
  },
  {
    id: "newsletter",
    group: "Resultados e relacionamento",
    name: "Gerador de newsletter",
    icon: "newspaper",
    summary: "Escolhem-se as notícias da edição e a IA redige cada uma.",
    bullets: [
      "Texto editável antes de sair",
      "Revisão e assinatura de quem responde pelo conteúdo",
    ],
  },
  {
    id: "whatsapp",
    group: "Resultados e relacionamento",
    name: "Leads do WhatsApp",
    icon: "chat",
    summary: "As conversas que chegam pelos anúncios, num só lugar.",
    bullets: [
      "Aviso no celular quando chega contato novo",
      "Respostas rápidas e etiquetas",
      "Resumo da conversa pela IA para encaminhar a quem vai atender",
    ],
  },
  {
    id: "fotos",
    group: "Resultados e relacionamento",
    name: "Fotos de eventos",
    icon: "camera",
    summary: "Cada pessoa encontra as próprias fotos do evento pelo rosto.",
    bullets: [
      "Galeria por link para convidados, sem login",
      "Download de todas as fotos de uma vez",
    ],
  },
  {
    id: "materiais",
    group: "Resultados e relacionamento",
    name: "Links de materiais",
    icon: "link",
    summary: "Uma página com os arquivos para o cliente ou parceiro baixar, em vez de anexo no e-mail.",
    bullets: ["Logos, textos e peças num link só", "Atualiza sem mandar e-mail de novo"],
  },
];

const PROCESS_SUGGESTIONS = [
  { id: "onboarding", name: "Chegada de um cliente novo", hint: "Do contrato assinado até o primeiro post: acessos, reunião, identidade, planejamento." },
  { id: "planejamento", name: "Planejamento do mês", hint: "Quando começa, quem participa, como vira calendário." },
  { id: "pedido", name: "Pedido de peça ou post", hint: "Por onde o pedido chega, quem registra, como vira tarefa." },
  { id: "copy", name: "Criação do texto (copy e legenda)", hint: "Quem escreve, com base em quê, quem revisa." },
  { id: "arte", name: "Criação da arte e do vídeo", hint: "Ferramentas, modelos, quanto tempo leva, quem grava e edita." },
  { id: "revisao-interna", name: "Revisão interna", hint: "Quem confere antes de ir ao cliente e o que é conferido." },
  { id: "aprovacao-cliente", name: "Aprovação do cliente", hint: "Como manda, como o cliente responde, quantas idas e vindas." },
  { id: "publicacao", name: "Agendamento e publicação", hint: "Quem posta, em qual ferramenta, em quais redes." },
  { id: "relatorio", name: "Relatório de resultados", hint: "De onde tira os números, quem escreve a análise, como envia." },
  { id: "trafego", name: "Tráfego pago", hint: "Briefing da campanha, verba, criação dos anúncios, acompanhamento." },
  { id: "urgencias", name: "Pedidos urgentes e fora do combinado", hint: "Como chegam, como são cobrados, o que atrapalha." },
  { id: "comercial", name: "Proposta, contrato e cobrança", hint: "Da primeira conversa com um cliente novo até a fatura do mês." },
];

const SERVICE_OPTIONS = [
  { id: "redes", label: "Gestão de redes sociais" },
  { id: "design", label: "Criação de peças e design" },
  { id: "video", label: "Vídeo e Reels (gravação e edição)" },
  { id: "trafego", label: "Tráfego pago" },
  { id: "site", label: "Site e landing page" },
  { id: "email", label: "E-mail marketing" },
  { id: "identidade", label: "Identidade visual" },
  { id: "foto", label: "Fotografia" },
  { id: "imprensa", label: "Assessoria de imprensa" },
  { id: "eventos", label: "Eventos" },
  { id: "estrategia", label: "Consultoria e estratégia" },
];

const SEGMENT_OPTIONS = [
  { id: "saude", label: "Saúde" },
  { id: "varejo", label: "Varejo e e-commerce" },
  { id: "alimentacao", label: "Alimentação e restaurantes" },
  { id: "imobiliario", label: "Imobiliário e construção" },
  { id: "educacao", label: "Educação" },
  { id: "servicos-profissionais", label: "Serviços profissionais (advocacia, contabilidade)" },
  { id: "industria", label: "Indústria" },
  { id: "tecnologia", label: "Tecnologia" },
  { id: "moda-beleza", label: "Moda e beleza" },
  { id: "turismo-eventos", label: "Turismo e eventos" },
];

const CONTRACT_OPTIONS = [
  { id: "mensal", label: "Mensalidade fixa" },
  { id: "job", label: "Job avulso" },
  { id: "campanha", label: "Campanha com prazo" },
  { id: "resultado", label: "Por resultado" },
];

const TOOL_OPTIONS = [
  { id: "trello", label: "Trello" },
  { id: "asana", label: "Asana" },
  { id: "clickup", label: "ClickUp" },
  { id: "notion", label: "Notion" },
  { id: "monday", label: "Monday" },
  { id: "mlabs", label: "mLabs" },
  { id: "etus", label: "Etus" },
  { id: "reportei", label: "Reportei" },
  { id: "meta", label: "Meta Business Suite" },
  { id: "canva", label: "Canva" },
  { id: "adobe", label: "Adobe (Illustrator, Photoshop, Premiere)" },
  { id: "figma", label: "Figma" },
  { id: "drive", label: "Google Drive" },
  { id: "planilhas", label: "Planilhas" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "rd", label: "RD Station" },
];

const PLATFORM_OPTIONS = [
  { id: "instagram", label: "Instagram" },
  { id: "facebook", label: "Facebook" },
  { id: "tiktok", label: "TikTok" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "youtube", label: "YouTube" },
  { id: "pinterest", label: "Pinterest" },
  { id: "x", label: "X (Twitter)" },
  { id: "google-perfil", label: "Perfil da empresa no Google" },
  { id: "meta-ads", label: "Meta Ads" },
  { id: "google-ads", label: "Google Ads" },
  { id: "tiktok-ads", label: "TikTok Ads" },
  { id: "linkedin-ads", label: "LinkedIn Ads" },
  { id: "ga4", label: "Google Analytics (site)" },
  { id: "whatsapp-business", label: "WhatsApp Business" },
];

const PORTAL_VIEW_OPTIONS = [
  { id: "metricas", label: "Números das redes (seguidores, alcance, engajamento)" },
  { id: "comparativo", label: "Comparação com o mês anterior" },
  { id: "posts", label: "Posts publicados e o resultado de cada um" },
  { id: "calendario", label: "Calendário do mês" },
  { id: "aprovacoes", label: "Posts esperando aprovação" },
  { id: "relatorios", label: "Relatórios mensais em PDF" },
  { id: "anuncios", label: "Resultado dos anúncios e verba gasta" },
  { id: "pedidos", label: "Pedidos à agência e o andamento" },
  { id: "contrato", label: "Contrato, escopo e o que já foi usado do pacote" },
  { id: "financeiro", label: "Faturas e boletos" },
  { id: "marca", label: "Materiais da marca (logo, fontes, manual)" },
];

/** Sistema de marketing para agência (primeiro uso: Versa Publicidade, dez/2026). "{cliente}" vira o nome do cliente. */
const MARKETING_AGENCY_SECTIONS: BriefingSection[] = [
  {
    id: "agencia",
    icon: "building",
    title: "A agência hoje",
    summary: "Equipe, clientes, serviços e ferramentas",
    intro: "Uma fotografia de como a agência está hoje. Números aproximados já ajudam.",
    questions: [
      {
        id: "respondente",
        type: "campos",
        title: "Quem está respondendo",
        help: "Para a gente saber com quem falar sobre as respostas.",
        fields: [
          { id: "nome", label: "Nome", kind: "texto", placeholder: "Nome e sobrenome" },
          { id: "cargo", label: "Cargo", kind: "texto", placeholder: "Ex.: sócia e diretora" },
          { id: "email", label: "E-mail", kind: "email", placeholder: "nome@agencia.com.br" },
          { id: "whatsapp", label: "WhatsApp", kind: "telefone", placeholder: "(19) 99999-9999" },
        ],
      },
      {
        id: "agencia-dados",
        type: "campos",
        title: "A agência",
        fields: [
          { id: "fundacao", label: "Ano de fundação", kind: "ano", placeholder: "Ex.: 2015" },
          { id: "cidade", label: "Cidade", kind: "texto", placeholder: "Onde fica a sede" },
          { id: "site", label: "Site", kind: "texto", placeholder: "www…" },
          { id: "instagram", label: "Instagram", kind: "texto", placeholder: "@perfil" },
        ],
      },
      { id: "diferencial", type: "paragrafo", attach: true, title: "O que diferencia a {cliente}?", help: "O foco da agência e o que os clientes dizem quando explicam por que ficam com vocês. Se tiver apresentação ou portfólio, anexe." },
      {
        id: "equipe",
        type: "quantidades",
        title: "Quantas pessoas em cada função?",
        help: "Freelancers fixos também contam. Deixe em branco o que não existe.",
        unit: "pessoas",
        items: [
          { id: "diretoria", label: "Sócios e diretoria" },
          { id: "atendimento", label: "Atendimento" },
          { id: "planejamento", label: "Planejamento e estratégia" },
          { id: "social", label: "Social media" },
          { id: "redacao", label: "Redação" },
          { id: "design", label: "Design" },
          { id: "video", label: "Vídeo e edição" },
          { id: "trafego", label: "Tráfego pago" },
          { id: "freelancers", label: "Freelancers fixos" },
        ],
        other: true,
        addLabel: "Adicionar função",
        extraLabel: "Função ou cargo",
      },
      {
        id: "aprovador-interno",
        type: "pessoas",
        title: "Quem aprova o trabalho antes de ir ao cliente?",
        help: "O cargo vem das funções que você informou acima.",
        rolesFrom: "equipe",
      },
      {
        id: "carteira",
        type: "campos",
        title: "Clientes",
        fields: [
          { id: "ativos", label: "Clientes ativos hoje", kind: "numero", suffix: "clientes" },
          { id: "novos-12m", label: "Clientes que entraram nos últimos 12 meses", kind: "numero", suffix: "clientes" },
        ],
      },
      { id: "segmentos", type: "multipla", title: "De quais segmentos são os clientes?", options: SEGMENT_OPTIONS, other: true },
      { id: "contratos", type: "multipla", title: "Como são os contratos?", options: CONTRACT_OPTIONS, other: true },
      { id: "servicos", type: "multipla", title: "Quais serviços a agência vende?", options: SERVICE_OPTIONS, other: true },
      {
        id: "volume",
        type: "quantidades",
        title: "Quanto sai por mês, somando todos os clientes?",
        help: "Números aproximados já ajudam.",
        unit: "por mês",
        items: [
          { id: "feed", label: "Posts no feed" },
          { id: "stories", label: "Stories" },
          { id: "reels", label: "Reels e vídeos" },
          { id: "artes", label: "Artes avulsas" },
          { id: "campanhas", label: "Campanhas de anúncio" },
          { id: "relatorios", label: "Relatórios para clientes" },
        ],
        other: true,
        addLabel: "Adicionar tipo de peça",
        extraLabel: "Tipo de peça",
      },
      { id: "ferramentas", type: "multipla", title: "Quais ferramentas vocês usam hoje?", options: TOOL_OPTIONS, other: true },
      { id: "ferramentas-dores", type: "paragrafo", attach: true, title: "O que incomoda nessas ferramentas?", help: "O que falta, o que é caro, onde a informação se perde entre uma e outra. Prints ajudam." },
    ],
  },
  {
    id: "processos",
    icon: "route",
    title: "Mapa dos processos",
    summary: "Cada processo, passo a passo",
    intro:
      "A parte mais importante do briefing. Para cada processo, escreva os passos na ordem em que acontecem, quem faz e onde trava. Os processos abaixo são só um ponto de partida: preencha os que existem na {cliente}, marque \"Não fazemos\" nos que não existem e acrescente os que faltam. Se já tiver algo escrito, anexe na etapa Documentos.",
    questions: [
      { id: "mapa", type: "processos", title: "Processos da agência", suggestions: PROCESS_SUGGESTIONS, rolesFrom: "equipe" },
    ],
  },
  {
    id: "orqestrai",
    icon: "layers",
    title: "Módulos que já existem",
    summary: "O que vimos no ORQESTRAI",
    intro:
      "Estes são os módulos de marketing que já rodam no ORQESTRAI, o sistema que apresentamos. Diga quais fazem sentido para a {cliente}: o que for essencial entra primeiro, e o comentário ajuda a adaptar ao jeito da agência.",
    questions: [{ id: "modulos", type: "modulos", title: "Quais destes módulos a {cliente} precisa?", modules: ORQESTRAI_MARKETING_MODULES }],
  },
  {
    id: "aprovacao",
    icon: "badge-check",
    title: "Aprovação de posts",
    summary: "Como o cliente aprova o que vai ao ar",
    intro:
      "O módulo novo que você pediu: a agência manda os posts e o cliente aprova, comenta ou pede ajuste num lugar só, com tudo registrado. As respostas abaixo definem como ele vai funcionar.",
    questions: [
      { id: "aprovacao-hoje", type: "paragrafo", attach: true, title: "Como o cliente aprova hoje?", help: "Por onde vai (WhatsApp, e-mail, Drive, alguma ferramenta), como ele responde e o que costuma dar errado. Prints de uma aprovação real ajudam muito." },
      {
        id: "aprovacao-forma",
        type: "escolha",
        title: "O cliente aprova post a post ou o mês todo?",
        options: [
          { id: "post", label: "Post a post" },
          { id: "mes", label: "O calendário do mês de uma vez" },
          { id: "ambos", label: "Depende do cliente" },
        ],
        other: true,
      },
      {
        id: "aprovadores",
        type: "escolha",
        title: "Quem aprova do lado do cliente?",
        options: [
          { id: "uma", label: "Uma pessoa só" },
          { id: "qualquer", label: "Várias pessoas, basta uma aprovar" },
          { id: "todas", label: "Várias pessoas, todas precisam aprovar" },
          { id: "sequencia", label: "Em etapas (ex.: marketing do cliente, depois a diretoria)" },
        ],
        other: true,
      },
      {
        id: "aprovacao-interna",
        type: "escolha",
        title: "Antes de ir para o cliente, alguém da agência aprova?",
        options: [
          { id: "sim", label: "Sim, sempre" },
          { id: "as-vezes", label: "Às vezes" },
          { id: "nao", label: "Não, vai direto" },
        ],
      },
      {
        id: "ajustes",
        type: "campos",
        title: "Ajustes e prazo de aprovação",
        fields: [
          { id: "rodadas", label: "Rodadas de ajuste incluídas por peça", kind: "numero", suffix: "rodadas" },
          { id: "prazo-horas", label: "Prazo para o cliente responder", kind: "numero", suffix: "horas" },
        ],
      },
      {
        id: "sem-resposta",
        type: "escolha",
        title: "Se o cliente não responde até o prazo, o que acontece?",
        options: [
          { id: "espera", label: "O post espera a aprovação" },
          { id: "automatica", label: "Fica aprovado depois do prazo" },
          { id: "lembrete", label: "O sistema lembra o cliente e avisa a agência" },
        ],
        other: true,
      },
      {
        id: "canal-aprovacao",
        type: "multipla",
        title: "Como o cliente prefere receber os posts para aprovar?",
        options: [
          { id: "link-whatsapp", label: "Link no WhatsApp, sem precisar de senha" },
          { id: "email", label: "E-mail" },
          { id: "portal", label: "Entrando no portal com login" },
        ],
        other: true,
      },
      {
        id: "comentarios",
        type: "multipla",
        title: "O que o cliente precisa conseguir fazer ao revisar?",
        options: [
          { id: "aprovar-tudo", label: "Aprovar vários posts de uma vez" },
          { id: "comentar-arte", label: "Marcar um ponto na arte e comentar" },
          { id: "sugerir-legenda", label: "Sugerir mudança na legenda" },
          { id: "versoes", label: "Comparar a versão nova com a anterior" },
          { id: "anexar", label: "Mandar arquivo ou foto junto com o pedido" },
        ],
        other: true,
      },
      {
        id: "depois-aprovado",
        type: "escolha",
        title: "Depois de aprovado, quem publica?",
        options: [
          { id: "manual", label: "Alguém da agência agenda e publica" },
          { id: "automatico", label: "O sistema agenda e publica sozinho" },
          { id: "avisa", label: "O sistema só avisa que pode publicar" },
        ],
        other: true,
      },
      { id: "aprovacao-extra", type: "paragrafo", title: "O que mais não pode faltar nessa aprovação?" },
    ],
  },
  {
    id: "portal",
    icon: "monitor",
    title: "Portal do cliente",
    summary: "O que o cliente vê ao entrar",
    intro:
      "A área em que o seu cliente entra com login e acompanha a conta: os números das redes, o que está para aprovar e o que já foi feito. Aqui você define o que ele vê e o que fica só com a agência.",
    questions: [
      { id: "portal-ver", type: "multipla", title: "O que o cliente deve ver ao entrar?", options: PORTAL_VIEW_OPTIONS, other: true },
      { id: "portal-nao-ver", type: "paragrafo", title: "O que ele não pode ver?", help: "Ex.: comentários internos da equipe, horas gastas, peças ainda em produção." },
      { id: "portal-relatorio", type: "paragrafo", attach: true, title: "Como é o relatório que vocês mandam hoje?", help: "Formato, de quanto em quanto tempo, de onde vêm os números e quem escreve a análise. Anexe um relatório de exemplo (pode tirar os dados sensíveis)." },
      {
        id: "portal-acessos",
        type: "campos",
        title: "Quantas pessoas de cada cliente entrariam no portal?",
        fields: [{ id: "pessoas", label: "Pessoas por cliente, em média", kind: "numero", suffix: "pessoas" }],
      },
      {
        id: "portal-marca",
        type: "escolha",
        title: "Com qual marca o portal aparece para o cliente?",
        options: [
          { id: "agencia", label: "Só a marca da {cliente}" },
          { id: "agencia-cliente", label: "A marca da {cliente} com o logo do cliente" },
          { id: "indiferente", label: "Tanto faz" },
        ],
        other: true,
      },
      { id: "portal-dominio", type: "texto", title: "Gostaria de um endereço próprio?", help: "Ex.: portal.suaagencia.com.br. Se não tiver ideia, deixe em branco.", placeholder: "Ex.: clientes.suaagencia.com.br" },
      {
        id: "portal-pedidos",
        type: "escolha",
        title: "O cliente pode fazer pedidos pela plataforma?",
        options: [
          { id: "sim", label: "Sim, com formulário de pedido" },
          { id: "nao", label: "Não, os pedidos continuam pelo atendimento" },
          { id: "talvez", label: "Quero conversar sobre isso" },
        ],
      },
    ],
  },
  {
    id: "contas",
    icon: "share",
    title: "Contas e redes",
    summary: "Plataformas, acessos e volume",
    intro: "Para saber o que o sistema precisa ler de cada cliente e como entrar nas contas.",
    questions: [
      { id: "plataformas", type: "multipla", title: "Quais plataformas vocês gerenciam pelos clientes?", options: PLATFORM_OPTIONS, other: true },
      {
        id: "contas",
        type: "quantidades",
        title: "Quantos perfis e contas vocês cuidam hoje?",
        help: "Somando todos os clientes.",
        unit: "contas",
        items: [
          { id: "instagram", label: "Instagram" },
          { id: "facebook", label: "Facebook" },
          { id: "tiktok", label: "TikTok" },
          { id: "linkedin", label: "LinkedIn" },
          { id: "youtube", label: "YouTube" },
          { id: "anuncios", label: "Contas de anúncio (Meta, Google, TikTok)" },
        ],
        other: true,
        addLabel: "Adicionar rede",
        extraLabel: "Rede ou plataforma",
      },
      {
        id: "acessos",
        type: "escolha",
        title: "Onde ficam os acessos das contas?",
        options: [
          { id: "agencia", label: "No gerenciador de negócios da agência" },
          { id: "cliente", label: "No gerenciador do cliente, com a agência como parceira" },
          { id: "senha", label: "Com login e senha das contas" },
          { id: "misto", label: "Varia de cliente para cliente" },
        ],
        other: true,
      },
      { id: "agendamento", type: "texto", title: "Por qual ferramenta vocês agendam os posts hoje?", placeholder: "Ex.: mLabs, Meta Business Suite" },
    ],
  },
  {
    id: "prioridades",
    icon: "flag",
    title: "Prioridades",
    summary: "Por onde começar",
    intro: "O sistema é montado por módulos. Estas respostas dizem o que vem primeiro.",
    questions: [
      { id: "dores", type: "paragrafo", title: "Quais são as três maiores dores da agência hoje?" },
      { id: "primeiro-modulo", type: "paragrafo", title: "Se só uma parte do sistema ficasse pronta no primeiro mês, qual seria?" },
      { id: "indispensavel", type: "paragrafo", title: "O que é indispensável, a ponto de vocês não usarem o sistema sem isso?" },
      {
        id: "uso",
        type: "campos",
        title: "Uso e investimento atual",
        help: "Valores aproximados já ajudam. Se preferir não dizer, deixe em branco.",
        fields: [
          { id: "usuarios", label: "Pessoas da agência que vão usar o sistema", kind: "numero", suffix: "pessoas" },
          { id: "gasto", label: "Gasto mensal com as ferramentas que ele substituiria", kind: "moeda" },
        ],
      },
      {
        id: "prazo",
        type: "escolha",
        title: "Para quando gostaria de começar a usar?",
        options: [
          { id: "ja", label: "O quanto antes" },
          { id: "1-mes", label: "Em até 1 mês" },
          { id: "3-meses", label: "Em até 3 meses" },
          { id: "sem-data", label: "Ainda sem data" },
        ],
        other: true,
      },
      { id: "algo-mais", type: "paragrafo", title: "Quer contar mais alguma coisa?" },
    ],
  },
  {
    id: "documentos",
    icon: "paperclip",
    title: "Documentos",
    summary: "Arquivos que ajudam a entender a agência",
    intro:
      "Anexe o que já existe: vale PDF, planilha, apresentação, imagem ou print. Pode tirar valores e dados sensíveis. Cada arquivo pode ter até 30 MB e dá para mandar vários de uma vez.",
    questions: [
      { id: "doc-processos", type: "anexos", title: "Processos escritos", help: "Fluxogramas, checklists, manuais internos, prints do quadro de tarefas." },
      { id: "doc-relatorios", type: "anexos", title: "Relatórios que vocês mandam aos clientes", help: "Um exemplo de relatório mensal ajuda a desenhar o portal do cliente." },
      { id: "doc-controles", type: "anexos", title: "Planilhas e controles", help: "Calendário editorial, controle de pedidos, horas, aprovações." },
      { id: "doc-comercial", type: "anexos", title: "Contratos e propostas modelo", help: "Modelo de contrato, proposta comercial, escopo de serviço." },
      { id: "doc-agencia", type: "anexos", title: "Apresentação e materiais da agência", help: "Apresentação institucional, portfólio, manual de marca." },
      { id: "doc-outros", type: "anexos", title: "Outros documentos" },
    ],
  },
];

/** Troca "{cliente}" pelo nome do cliente em todos os textos do modelo. */
function withClientName<T>(value: T, clientName: string): T {
  if (typeof value === "string") return value.replaceAll("{cliente}", clientName) as T;
  if (Array.isArray(value)) return value.map((item) => withClientName(item, clientName)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, withClientName(item, clientName)])
    ) as T;
  }
  return value;
}

/** Cópia das seções do modelo, já com o nome do cliente (vai para `lab_briefings.sections`). */
export function briefingTemplateSections(template: BriefingTemplate, clientName: string): BriefingSection[] {
  switch (template) {
    case "sistema-marketing-agencia":
      return withClientName(MARKETING_AGENCY_SECTIONS, clientName.trim() || "agência");
  }
}

export function isBriefingTemplate(value: string): value is BriefingTemplate {
  return (BRIEFING_TEMPLATES as readonly string[]).includes(value);
}
