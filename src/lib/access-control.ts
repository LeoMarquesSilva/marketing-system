/**
 * Catálogo de seções acessíveis e presets de acesso, usados para decidir o que
 * cada usuário vê no sistema (sidebar + guard de rotas).
 *
 * O acesso de um usuário é dado por `users.permissions` (array de chaves de
 * seção). Quando null/vazio, cai no comportamento legado (role/department).
 */

import {
  canAccessGustavoContent,
  isGustavoContentPath,
} from "@/lib/gustavo-content/access";
import { CONTENT_CHOICES_PATH, canSeeContentChoices } from "@/lib/content-escolhas";
import { CONTENT_SETTINGS_PATH } from "@/lib/content-generator/settings";
import { isContentManager } from "@/lib/content-areas";

export interface AccessSection {
  key: string; // rota base
  label: string;
  admin?: boolean;
  /** Liberação só manual (nunca entra em preset de lote, exceto Administrador). */
  manualOnly?: boolean;
  /** Sempre visível para usuário autenticado e ativo — não depende de checkbox. */
  alwaysAllowed?: boolean;
}

/** Tela inicial de todo usuário logado (dados da pessoa, pendências, atalhos e equipe). */
export const HOME_PATH = "/";
/** Dashboard do Planner de marketing: até 10/11/2026 era a rota "/". */
export const MARKETING_DASHBOARD_PATH = "/painel-marketing";
/** Chave antiga do dashboard, ainda gravada em `users.permissions` de quem não foi salvo de novo. */
const LEGACY_DASHBOARD_KEY = "/";

/** Troca a chave antiga do dashboard ("/") pela rota nova, sem duplicar. */
function withCurrentKeys(keys: string[]): string[] {
  if (!keys.includes(LEGACY_DASHBOARD_KEY)) return keys;
  const mapped = keys.map((key) => (key === LEGACY_DASHBOARD_KEY ? MARKETING_DASHBOARD_PATH : key));
  return [...new Set(mapped)];
}

/** Seções do sistema (chave = rota base usada no menu e nas rotas). */
export const ACCESS_SECTIONS: AccessSection[] = [
  { key: MARKETING_DASHBOARD_PATH, label: "Dashboard de marketing" },
  { key: "/planner", label: "Planner de Marketing (quadro)" },
  { key: "/solicitacoes", label: "Planner de Marketing (solicitações)" },
  { key: "/conteudo/roteiros", label: "Gerador de conteúdo (posts)" },
  { key: "/conteudo/boletim", label: "Gerador de newsletter" },
  { key: "/conteudo/reels", label: "Gerador de conteúdo (roteiros de Reels)" },
  { key: "/conteudo/cronograma", label: "Calendário editorial", alwaysAllowed: true },
  { key: "/conteudo/aprovacao-reels", label: "Aprovação de Reels", alwaysAllowed: true },
  { key: "/clima", label: "Clima organizacional" },
  { key: "/instagram-insights", label: "Métricas (Instagram)" },
  { key: "/linkedin-insights", label: "Métricas (LinkedIn)" },
  { key: "/ga4-insights", label: "Métricas (site GA4)" },
  { key: "/trafego-pago", label: "Tráfego pago" },
  { key: "/vios-tarefas", label: "Planner de Marketing (tarefas do VIOS)" },
  { key: "/operacoes-legais", label: "Operações Legais", admin: true, manualOnly: true },
  { key: "/operacoes-legais/vistagem", label: "Vistagem de Publicações BP", manualOnly: true },
  { key: "/operacoes-legais/processos", label: "Processos e Pessoas (cadastro, autos, Rec. Crédito)", manualOnly: true },
  { key: "/operacoes-legais/processos/trabalhista", label: "Carteira Trabalhista (só os processos trabalhistas: saneamento, autos e acordos)", manualOnly: true },
  { key: "/operacoes-legais/pauta", label: "Pauta de Audiências (distribuição, troca de titular e backup)", manualOnly: true },
  { key: "/operacoes-legais/pastas", label: "Central de Solicitações · controladoria (Pendências e Check)", manualOnly: true },
  { key: "/operacoes-legais/mala-direta", label: "Mala Direta · controladoria (validar, SharePoint, protocolo e modelos)", manualOnly: true },
  { key: "/operacoes-legais/gestao-prazos", label: "Gestão de Prazos · acompanhamento (marca o que conta como fatal e confere com o VIOS)", manualOnly: true },
  { key: "/operacoes-legais/planner", label: "Planner de Operações Legais", manualOnly: true },
  { key: "/eventos", label: "Gestão de eventos" },
  { key: "/facilities", label: "Gestão de Fornecedores e Prestadores de Serviços (Facilities)", manualOnly: true },
  { key: "/limpeza", label: "Limpeza de hoje · marcar os ambientes limpos (equipe da limpeza)", manualOnly: true },
  { key: "/cafe-cultura", label: "Café com Cultura", manualOnly: true },
  { key: "/email-marketing", label: "E-mail marketing" },
  { key: "/certificados", label: "Certificados" },
  { key: "/nfc", label: "NFC Hub" },
  { key: "/meus-clientes", label: "Cadastro de clientes e NPS", alwaysAllowed: true },
  { key: "/fotos-colaboradores", label: "Fotos dos colaboradores" },
  { key: "/usuarios", label: "Usuários" },
  { key: "/custos-projetos", label: "Custos de projetos" },
  { key: "/icp", label: "ICP (cliente ideal)", manualOnly: true },
  { key: "/rh", label: "RH (férias, dados cadastrais, organograma, boas práticas e gestão de PDI)", manualOnly: true },
  { key: "/rh/comunicados", label: "Comunicados · publicar para toda a empresa", manualOnly: true },
  { key: "/pe27", label: "PE27 · Planejamento 2027 (só leitura)", manualOnly: true },
  { key: "/pe27/editar", label: "PE27 · editar decisões, alavancas e metas", manualOnly: true },
  { key: "/documentario", label: "Minidocumentário 10 anos (ver e aprovar)", manualOnly: true },
  { key: "/documentario/editar", label: "Minidocumentário 10 anos · editar, gravar e subir acervo", manualOnly: true },
  { key: "/documentario/acervo/enviar", label: "Minidocumentário 10 anos · só subir e catalogar fotos do acervo (junto com “ver e aprovar”)", manualOnly: true },
  { key: "/lexnextlab", label: "LexNext Lab · clientes, briefings e propostas (nem admin entra sem esta chave)", manualOnly: true },
  { key: "/admin", label: "Configurações", admin: true },
];

const ALL_KEYS = ACCESS_SECTIONS.map((s) => s.key);
const VALID_PERMISSION_KEYS = new Set(ALL_KEYS);

/** Chaves liberadas apenas manualmente (por usuário), nunca via preset em lote. */
export const MEUS_CLIENTES_KEY = "/meus-clientes";
export const CAFE_CULTURA_KEY = "/cafe-cultura";
export const OPERACOES_LEGAIS_KEY = "/operacoes-legais";
export const VISTAGEM_KEY = "/operacoes-legais/vistagem";
export const PROCESSOS_KEY = "/operacoes-legais/processos";
/** Só a Carteira Trabalhista (carteira, acordos e a ficha dos processos trabalhistas), sem o resto de Processos. */
export const TRABALHISTA_KEY = "/operacoes-legais/processos/trabalhista";
/** Cadastro de pessoas: parte do módulo de Processos (mesma liberação). */
export const PESSOAS_PATH = "/operacoes-legais/pessoas";
/** Pauta de Audiências: advogados, coordenação e controladoria (liberação própria, fora do "só admin" de Operações Legais). */
export const PAUTA_KEY = "/operacoes-legais/pauta";
/**
 * Central de Solicitações (antes "Central de Solicitações"): a chave é da controladoria (Pendências e Check); solicitar é
 * aberto às áreas jurídicas.
 */
export const PASTAS_KEY = "/operacoes-legais/pastas";
/** Solicitações (acompanhar os próprios pedidos) e Solicitar cadastro: as telas da Central sem a chave. */
export const PASTAS_SOLICITACOES_PATH = "/operacoes-legais/pastas/solicitacoes";
/** Solicitar cadastro: o pedido de abertura de pasta, com as tarefas no editor da Vistagem. */
export const PASTAS_SOLICITAR_PATH = "/operacoes-legais/pastas/solicitacoes/novo";
/** Check da Central: o que o robô fez, como o Check da Vistagem. */
export const PASTAS_CHECK_PATH = "/operacoes-legais/pastas/check";
/**
 * Mala Direta: a chave é da controladoria (validar, SharePoint, protocolo e modelos); pedir uma mala direta e conferir
 * os próprios processos é aberto a quem pede abertura de pasta (as áreas jurídicas).
 */
export const MALA_DIRETA_KEY = "/operacoes-legais/mala-direta";
/** Nova mala direta (o pedido do jurídico). */
export const MALA_DIRETA_NOVA_PATH = "/operacoes-legais/mala-direta/nova";
/** Conferência do jurídico: os processos de cada advogado responsável. */
export const MALA_DIRETA_CONFERENCIA_PATH = "/operacoes-legais/mala-direta/conferencia";
/** Modelos (.docx): só a controladoria. */
export const MALA_DIRETA_MODELOS_PATH = "/operacoes-legais/mala-direta/modelos";
/**
 * Gestão de Prazos (FATAIS e D-1 da Insolvência): a Insolvência abre e preenche as colunas do jurídico; a chave é de quem
 * acompanha ("Computável como fatal?" e conferir com o VIOS na hora).
 */
export const GESTAO_PRAZOS_KEY = "/operacoes-legais/gestao-prazos";
export const OPS_PLANNER_KEY = "/operacoes-legais/planner";
export const TEAM_SURVEYS_KEY = "/operacoes-legais/pesquisas";
export const ICP_KEY = "/icp";
export const FACILITIES_KEY = "/facilities";
/** Facilities > Limpeza de hoje: quem faz a limpeza marca os ambientes no celular. */
export const CLEANING_KEY = "/limpeza";
export const PE27_KEY = "/pe27";
/** Chave de permissão (não é rota): edição no PE27 para quem não é admin. */
export const PE27_EDIT_KEY = "/pe27/editar";
/** Minidocumentário dos 10 anos: contém tópicos biográficos dos sócios. */
export const DOCUMENTARIO_KEY = "/documentario";
/** Chave de permissão (não é rota): editar, conduzir a gravação e subir acervo. */
export const DOCUMENTARIO_EDIT_KEY = "/documentario/editar";
/** Chave de permissão (não é rota): só subir e catalogar o acervo, junto com a de ver. */
export const DOCUMENTARIO_ACERVO_KEY = "/documentario/acervo/enviar";
export const MANUAL_ONLY_KEYS = ACCESS_SECTIONS.filter((s) => s.manualOnly).map((s) => s.key);

const NON_ADMIN_KEYS = ACCESS_SECTIONS.filter(
  (s) => !s.admin && !s.manualOnly && !s.alwaysAllowed
).map((s) => s.key);

/** Presets de acesso (preenchem os checkboxes; o salvo é a lista final). */
export const ACCESS_PRESETS: Record<string, string[]> = {
  "Colaborador de conteúdo": ["/conteudo/roteiros"],
  "Marketing completo": [...NON_ADMIN_KEYS],
  Administrador: [...ALL_KEYS],
};

/**
 * Trava de teste do PDI (Meu PDI, página do plano, gestão e API): com true, só admin
 * abre. Ligada em 16/11/2026 a pedido do usuário enquanto o módulo está em teste;
 * para liberar, trocar para false ("/pdi" volta a ser de todos e "/rh/pdi" do RH).
 */
export const PDI_ADMIN_ONLY = true;

export function isPdiPath(pathname: string): boolean {
  return pathname === "/pdi" || pathname.startsWith("/pdi/") || pathname === "/rh/pdi" || pathname.startsWith("/rh/pdi/");
}

/**
 * Trava de lançamento das Reuniões 1:1 (telas e API): com true, só RH completo ("/rh") e admin
 * abrem. Pedido do usuário em 19/11/2026: "não subir na visão dos usuários, apenas do RH e admins".
 * Para liberar, trocar para false ("/1-1" passa a ser de todos e "/rh/1-1" do RH).
 */
export const ONE_ON_ONE_HR_ONLY = true;

export function isOneOnOnePath(pathname: string): boolean {
  return pathname === "/1-1" || pathname.startsWith("/1-1/") || pathname === "/rh/1-1" || pathname.startsWith("/rh/1-1/");
}

function hasRhKey(profile: AccessProfile | null | undefined): boolean {
  return isAdminRole(profile) || Boolean(profile?.permissions?.includes("/rh"));
}

/** Gestão das 1:1 (/rh/1-1): RH completo e admin. */
export function canManageOneOnOne(profile: AccessProfile | null | undefined): boolean {
  return hasRhKey(profile);
}

/** Quem vê as 1:1 enquanto a trava estiver ligada. */
export function canSeeOneOnOne(profile: AccessProfile | null | undefined): boolean {
  return ONE_ON_ONE_HR_ONLY ? hasRhKey(profile) : true;
}

/**
 * Trava de lançamento do Feedback contínuo (telas, API e sino): com true, só RH completo e admin.
 * Decisão de 23/11/2026 (docs/feedz/proposta-feedback.md). Para liberar, trocar para false.
 */
export const FEEDBACK_HR_ONLY = true;

export function isFeedbackPath(pathname: string): boolean {
  return pathname === "/feedback" || pathname.startsWith("/feedback/") || pathname === "/rh/feedback" || pathname.startsWith("/rh/feedback/");
}

/** Gestão do feedback (/rh/feedback): RH completo e admin. */
export function canManageFeedback(profile: AccessProfile | null | undefined): boolean {
  return hasRhKey(profile);
}

/** Quem usa o feedback (e o sino geral) enquanto a trava estiver ligada. */
export function canSeeFeedback(profile: AccessProfile | null | undefined): boolean {
  return FEEDBACK_HR_ONLY ? hasRhKey(profile) : true;
}

/**
 * Trava de lançamento da Avaliação de competências (telas e API): com true, só RH completo e admin.
 * Decisão de 24/11/2026 (docs/feedz/proposta-avaliacao.md). Para liberar, trocar para false.
 */
export const REVIEW_HR_ONLY = true;

export function isReviewPath(pathname: string): boolean {
  return pathname === "/avaliacao" || pathname.startsWith("/avaliacao/") || pathname === "/rh/avaliacao" || pathname.startsWith("/rh/avaliacao/");
}

/** Gestão da avaliação (/rh/avaliacao): RH completo e admin. */
export function canManageReview(profile: AccessProfile | null | undefined): boolean {
  return hasRhKey(profile);
}

/** Quem usa "Minhas avaliações" enquanto a trava estiver ligada. */
export function canSeeReview(profile: AccessProfile | null | undefined): boolean {
  return REVIEW_HR_ONLY ? hasRhKey(profile) : true;
}

/**
 * Trava de lançamento dos Comunicados (telas, API, mural da tela inicial e janela de entrada):
 * com true, só RH completo e admin. Decisão de 24/11/2026 (docs/feedz/proposta-comunicados.md).
 * Para liberar, trocar para false.
 */
export const COMMS_HR_ONLY = true;

/** Chave de permissão: publicar comunicados para toda a empresa sem ser do RH (ex.: Marketing). */
export const COMMS_PUBLISH_KEY = "/rh/comunicados";

export function isCommsPath(pathname: string): boolean {
  return (
    pathname === "/comunicados" ||
    pathname.startsWith("/comunicados/") ||
    pathname === COMMS_PUBLISH_KEY ||
    pathname.startsWith(`${COMMS_PUBLISH_KEY}/`)
  );
}

/** Quem lê comunicados (página, mural e janela de entrada) enquanto a trava estiver ligada. */
export function canSeeComms(profile: AccessProfile | null | undefined): boolean {
  return COMMS_HR_ONLY ? hasRhKey(profile) : true;
}

/**
 * Quem vê a Gestão no menu: RH, admin, área Marketing e quem tem a chave. Líderes também publicam
 * (só para a própria equipe), mas entram pelo botão da página; a API refaz a conta.
 */
export function canPublishCommsToAll(profile: AccessProfile | null | undefined): boolean {
  if (COMMS_HR_ONLY) return hasRhKey(profile);
  return hasRhKey(profile) || profile?.department === "Marketing" || Boolean(profile?.permissions?.includes(COMMS_PUBLISH_KEY));
}

/**
 * Trava de lançamento do mural de Celebrações (telas e API): com true, só RH completo e admin.
 * O bloco de aniversários da tela inicial continua para todos. Decisão de 24/11/2026
 * (docs/feedz/proposta-celebracoes.md). Para liberar, trocar para false.
 */
export const CELEB_HR_ONLY = true;

export function isCelebrationsPath(pathname: string): boolean {
  return (
    pathname === "/celebracoes" ||
    pathname.startsWith("/celebracoes/") ||
    pathname === "/rh/celebracoes" ||
    pathname.startsWith("/rh/celebracoes/")
  );
}

/** Quem vê o mural (e publica conquistas e avisos) enquanto a trava estiver ligada. */
export function canSeeCelebrations(profile: AccessProfile | null | undefined): boolean {
  return CELEB_HR_ONLY ? hasRhKey(profile) : true;
}

/**
 * Trava de lançamento do Painel do gestor (/equipe, /rh/equipe, API, cartão da tela inicial e resumo
 * semanal): com true, só RH completo e admin. Decisão de 26/11/2026 (docs/feedz/proposta-painel-gestor.md).
 * O painel lê PDI, 1:1 e Feedback, então só faz sentido liberar depois deles. Para liberar, trocar para false.
 */
export const TEAM_PANEL_HR_ONLY = true;

export function isTeamPanelPath(pathname: string): boolean {
  return pathname === "/equipe" || pathname.startsWith("/equipe/") || pathname === "/rh/equipe" || pathname.startsWith("/rh/equipe/");
}

/** Quem abre "Minha equipe" enquanto a trava estiver ligada (depois, todos: quem não lidera vê o aviso). */
export function canSeeTeamPanel(profile: AccessProfile | null | undefined): boolean {
  return TEAM_PANEL_HR_ONLY ? hasRhKey(profile) : true;
}

/** Gestão do painel (/rh/equipe: cobertura por gestor e configurações): RH completo e admin. */
export function canManageTeamPanel(profile: AccessProfile | null | undefined): boolean {
  return hasRhKey(profile);
}

/**
 * Trava de lançamento da Gamificação (/gamificacao, /rh/gamificacao e API): com true, só RH completo e
 * admin. Decisão de 26/11/2026 (docs/feedz/proposta-gamificacao.md). Os pontos vêm de PDI, 1:1, Feedback,
 * Comunicados e Celebrações, então só faz sentido liberar depois deles. Para liberar, trocar para false.
 */
export const GAMI_HR_ONLY = true;

export function isGamificationPath(pathname: string): boolean {
  return pathname === "/gamificacao" || pathname.startsWith("/gamificacao/") || pathname === "/rh/gamificacao" || pathname.startsWith("/rh/gamificacao/");
}

/** Quem vê a própria pontuação e dá pontos aos colegas enquanto a trava estiver ligada. */
export function canSeeGamification(profile: AccessProfile | null | undefined): boolean {
  return GAMI_HR_ONLY ? hasRhKey(profile) : true;
}

/** Gestão da gamificação (/rh/gamificacao: ranking, prêmios e configurações): RH completo e admin. */
export function canManageGamification(profile: AccessProfile | null | undefined): boolean {
  return hasRhKey(profile);
}

/** Gestão do mural (/rh/celebracoes): RH completo e admin. */
export function canManageCelebrations(profile: AccessProfile | null | undefined): boolean {
  return hasRhKey(profile);
}

/** Rotas sempre acessíveis para qualquer usuário autenticado. */
export const ALWAYS_ALLOWED_PATHS = [
  "/perfil",
  "/alterar-senha",
  "/briefings",
  "/minhas-fotos",
  "/fotos-eventos",
  "/cafe-com-cultura",
  "/conteudo/cronograma",
  "/conteudo/aprovacao-reels",
  MEUS_CLIENTES_KEY,
  // Peças de campanha do planner para quem vai postar (ex.: sócios).
  "/entregas",
  // O que o Marketing concluiu para a própria pessoa (a API só devolve o que ela pediu).
  "/minhas-entregas",
  // Atualização da própria ficha cadastral (Pessoas e Cultura).
  "/minha-ficha",
  // Links de boas-vindas da própria área (Pessoas e Cultura).
  "/meus-links",
  // Votação do BP Awards (o comitê fica em /rh/bp-awards, só com RH).
  "/bp-awards",
  // PDI: o próprio plano e o da equipe que a pessoa lidera (o servidor confere; a gestão fica em /rh/pdi).
  ...(PDI_ADMIN_ONLY ? [] : ["/pdi"]),
  // Resposta às pesquisas com a equipe (o servidor confere se a pessoa está no público).
  "/pesquisa",
  // Confirmação de presença na festa de 10 anos (o servidor confere se a pessoa é da equipe).
  "/festa-10-anos",
  // Envio dos convites da festa aos clientes: cada remetente vê só os seus (o servidor confere).
  "/convites-festa",
  // Votação das degustações de drinks no celular (quem foi ao bar vota; a lista fica na degustação).
  "/degustacao",
];

/**
 * Rotas sensíveis que exigem permissão explícita mesmo no modo legado (perfil sem
 * `permissions` configuradas não ganha acesso automático, ao contrário do resto do
 * catálogo): "/rh" (dados de RH).
 */

/** Página inicial do colaborador de conteúdo (desempenho no Instagram). */
export const CONTENT_HOME_PATH = "/conteudo/inicio";
const CONTENT_KEY = "/conteudo/roteiros";

/** Quem tem acesso ao conteúdo enxerga toda a subárvore /conteudo. */
function hasContentAccess(allowed: string[]): boolean {
  return allowed.some((k) => k === CONTENT_KEY || k.startsWith("/conteudo"));
}

export interface AccessProfile {
  role?: string | null;
  permissions?: string[] | null;
  id?: string;
  /** Indicador de navegação; a autorização de dados é refeita no servidor. */
  ferias_view_enabled?: boolean | null;
  /** Membership do módulo Posicionamento Gustavo — nunca inferir por nome. */
  gustavo_content_member?: boolean | null;
  /** Participa de algum espaço do Planner de Operações Legais (ops_space_members). */
  ops_planner_member?: boolean | null;
  department?: string | null;
  /** Papel na Vistagem (controladoria ou juridico); a área é refeita no servidor. */
  vistagem_papel?: string | null;
}

/** Métricas de redes sociais: Resumo (/metricas) + uma página por canal. */
export const METRICS_SUMMARY_PATH = "/metricas";
export const METRICS_CHANNEL_PATHS = ["/instagram-insights", "/linkedin-insights", "/ga4-insights"] as const;

/** Postagens da equipe: desempenho no Instagram dos posts de cada área. */
export const TEAM_POSTS_PATH = "/postagens-equipe";

export function isTeamPostsPath(pathname: string): boolean {
  return pathname === TEAM_POSTS_PATH || pathname.startsWith(`${TEAM_POSTS_PATH}/`);
}

/**
 * Indicador de menu e rota para Postagens da equipe: Marketing, quem já vê o
 * Instagram Insights e líderes de área (mesma flag de liderança de Férias).
 * O recorte por área é refeito no servidor.
 */
export function canSeeTeamPosts(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  if ((profile.role ?? "").toLowerCase() === "designer") return true;
  if ((profile.department ?? "").trim().toLowerCase() === "marketing") return true;
  if (profile.permissions?.includes("/instagram-insights")) return true;
  return profile.ferias_view_enabled === true;
}

/** Usuários com acesso à página Fotos Colaboradores (além do catálogo de permissões). */
const COLLABORATOR_PHOTOS_USER_IDS = new Set([
  "2f08c695-770e-47ce-b4e4-ce27fa414df8", // Leonardo Marques
  "73b4ed1a-6adf-4f61-9f5d-3fcce646d6b7", // Valentina Iacovacci
]);

export function hasCollaboratorPhotosAccess(
  profile: AccessProfile | null | undefined
): boolean {
  if (!profile?.id) return false;
  return COLLABORATOR_PHOTOS_USER_IDS.has(profile.id);
}

/** MTK/admin: sobe galeria, apaga fotos e edita categorias de uso. */
export function isCollaboratorPhotosManager(
  profile: AccessProfile | null | undefined
): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  if (hasCollaboratorPhotosAccess(profile)) return true;
  return Boolean(
    profile.permissions?.some((k) => k === "/usuarios" || k === "/fotos-colaboradores")
  );
}

export function isAdminRole(profile: AccessProfile | null | undefined): boolean {
  return (profile?.role ?? "").toLowerCase() === "admin";
}

/** Usuários não-admin que podem excluir solicitações (tarefas) no Planner. */
const DELETE_REQUESTS_USER_IDS = new Set([
  "73b4ed1a-6adf-4f61-9f5d-3fcce646d6b7", // Valentina Iacovacci
]);

export function canDeleteMarketingRequests(
  profile: AccessProfile | null | undefined
): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  return Boolean(profile.id && DELETE_REQUESTS_USER_IDS.has(profile.id));
}

/** Painel do Café com Cultura: admin ou liberação manual em Usuários. */
export function hasCafeCulturaAccess(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  return Boolean(profile.permissions?.includes(CAFE_CULTURA_KEY));
}

/** Operações Legais: por enquanto só admin. Depois libera para o departamento. */
export function hasOperacoesLegaisAccess(profile: AccessProfile | null | undefined): boolean {
  return isAdminRole(profile);
}

/**
 * Pesquisas com a equipe (criar, enviar e ver resultados): só admin, sem
 * liberação manual em Usuários (decisão dos embaixadores do PE27). Responder é
 * aberto a quem está no público da pesquisa.
 */
export function hasTeamSurveysAccess(profile: AccessProfile | null | undefined): boolean {
  return isAdminRole(profile);
}

export function isTeamSurveysPath(pathname: string): boolean {
  return pathname === TEAM_SURVEYS_KEY || pathname.startsWith(`${TEAM_SURVEYS_KEY}/`);
}

/**
 * PE27 (Planejamento Estratégico 2027): admin ou liberação manual em Usuários
 * (nunca pelo modo legado). A chave `/pe27` só lê; `/pe27/editar` também
 * decide, edita e cria (consultores Camila e Zamboni, desde 10/11/2026).
 */
export function hasPe27Access(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  return Boolean(profile.permissions?.some((key) => key === PE27_KEY || key === PE27_EDIT_KEY));
}

export function canEditPe27(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  return Boolean(profile.permissions?.includes(PE27_EDIT_KEY));
}

export function isPe27Path(pathname: string): boolean {
  return pathname === PE27_KEY || pathname.startsWith(`${PE27_KEY}/`);
}

/**
 * Perfil liberado só para o PE27 (ex.: consultores externos Camila Gracioli e
 * Carlos Zamboni): não enxerga nada além do módulo, nem as telas abertas a
 * todo usuário logado (Meus Clientes, fotos, calendário editorial…).
 */
export function isPe27OnlyProfile(profile: AccessProfile | null | undefined): boolean {
  if (!profile || isAdminRole(profile)) return false;
  const permissions = profile.permissions ?? [];
  return permissions.length > 0 && permissions.every((key) => key === PE27_KEY || key === PE27_EDIT_KEY);
}

/**
 * Minidocumentário dos 10 anos: admin ou liberação manual em Usuários (nunca pelo
 * modo legado). `/documentario` vê e registra as próprias decisões (sócios);
 * `/documentario/editar` também edita, conduz a gravação e sobe o acervo.
 */
export function hasDocumentarioAccess(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  return Boolean(profile.permissions?.some((key) => key === DOCUMENTARIO_KEY || key === DOCUMENTARIO_EDIT_KEY));
}

export function canEditDocumentario(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  return Boolean(profile.permissions?.includes(DOCUMENTARIO_EDIT_KEY));
}

/**
 * Subir, catalogar e excluir arquivos do acervo: quem edita o projeto, ou quem vê
 * o documentário e tem a chave só do acervo (não mexe no documento, nas gravações
 * nem nas decisões dos sócios).
 */
export function canUploadDocumentarioAcervo(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (canEditDocumentario(profile)) return true;
  return hasDocumentarioAccess(profile) && Boolean(profile.permissions?.includes(DOCUMENTARIO_ACERVO_KEY));
}

export function isDocumentarioPath(pathname: string): boolean {
  return pathname === DOCUMENTARIO_KEY || pathname.startsWith(`${DOCUMENTARIO_KEY}/`);
}

/** LexNext Lab (clientes, briefings e propostas do Lab): chave manual em Usuários. */
export const LEXNEXTLAB_KEY = "/lexnextlab";

/**
 * Só quem tem a chave /lexnextlab, inclusive admin (desde 10/12/2026: Samuel, Leonardo
 * Marques, Vinicius e Felipe). A página pública do briefing (/briefing/<token>) não passa por aqui.
 */
export function hasLexNextLabAccess(profile: AccessProfile | null | undefined): boolean {
  return Boolean(profile?.permissions?.includes(LEXNEXTLAB_KEY));
}

export function isLexNextLabPath(pathname: string): boolean {
  return pathname === LEXNEXTLAB_KEY || pathname.startsWith(`${LEXNEXTLAB_KEY}/`);
}

/**
 * Fora do módulo, o perfil só-PE27 abre apenas a troca de senha e a confirmação da festa
 * de 10 anos (os consultores foram convidados e confirmam pela mesma página da equipe).
 */
const PE27_ONLY_EXTRA_PATHS = ["/alterar-senha", "/festa-10-anos"];

/** Processos e Pessoas (substituto do VIOS): admin ou liberação manual em Usuários. */
export function hasProcessosAccess(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  return Boolean(profile.permissions?.includes(PROCESSOS_KEY));
}

/** Carteira Trabalhista: quem tem Processos inteiro ou a liberação só da Trabalhista. */
export function hasTrabalhistaAccess(profile: AccessProfile | null | undefined): boolean {
  if (hasProcessosAccess(profile)) return true;
  return Boolean(profile?.permissions?.includes(TRABALHISTA_KEY));
}

/** Telas que a liberação só da Trabalhista abre; na ficha, as rotas da API conferem se o processo é trabalhista. */
export function isTelaDaTrabalhista(pathname: string): boolean {
  if (pathname === TRABALHISTA_KEY || pathname.startsWith(`${TRABALHISTA_KEY}/`)) return true;
  if (pathname === `${PROCESSOS_KEY}/acordos-trabalhistas`) return true;
  return /^\/operacoes-legais\/processos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pathname);
}

/** Uma tela de Processos e Pessoas: Processos inteiro abre todas; a liberação da Trabalhista, só as dela. */
export function canSeeProcessosPath(profile: AccessProfile | null | undefined, pathname: string): boolean {
  if (hasProcessosAccess(profile)) return true;
  return isTelaDaTrabalhista(pathname) && hasTrabalhistaAccess(profile);
}

export function isProcessosPath(pathname: string): boolean {
  return [PROCESSOS_KEY, PESSOAS_PATH].some((base) => pathname === base || pathname.startsWith(`${base}/`));
}

/** Pauta de Audiências: admin ou liberação manual em Usuários. */
export function hasPautaAccess(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  return Boolean(profile.permissions?.includes(PAUTA_KEY));
}

export function isPautaPath(pathname: string): boolean {
  return pathname === PAUTA_KEY || pathname.startsWith(`${PAUTA_KEY}/`);
}

/** Central de Solicitações, a parte da controladoria (Pendências e Check): admin ou liberação manual em Usuários. */
export function hasPastasAccess(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  return Boolean(profile.permissions?.includes(PASTAS_KEY));
}

/** Departamentos (cadastro de usuários) que pedem abertura de pasta, como no Power Apps da Central de Solicitações. */
const DEPARTAMENTOS_QUE_PEDEM_PASTA = new Set([
  "civel",
  "insolvencia",
  "trabalhista",
  "tributario",
  "recuperacao de credito",
  "contratos",
  "comercial",
  "operacoes legais",
  "distressed deals",
  "reestruturacao",
  "consultoria estrategica",
  "socio",
]);

/** Pedir abertura de pasta: quem trata, as áreas jurídicas e quem já usa a Vistagem, a Pauta ou Processos. */
export function canRequestPastas(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (hasPastasAccess(profile) || hasVistagemAccess(profile) || hasPautaAccess(profile) || hasProcessosAccess(profile) || hasTrabalhistaAccess(profile)) {
    return true;
  }
  const departamento = (profile.department ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
  return DEPARTAMENTOS_QUE_PEDEM_PASTA.has(departamento);
}

export function isPastasPath(pathname: string): boolean {
  return pathname === PASTAS_KEY || pathname.startsWith(`${PASTAS_KEY}/`);
}

/** Solicitar cadastro e Solicitações abrem para quem pode pedir; as Pendências e o Check, só para a controladoria. */
export function canSeePastasPath(profile: AccessProfile | null | undefined, pathname: string): boolean {
  if (pathname === PASTAS_SOLICITACOES_PATH || pathname.startsWith(`${PASTAS_SOLICITACOES_PATH}/`)) return canRequestPastas(profile);
  return hasPastasAccess(profile);
}

/** Onde a Central abre: a controladoria nas Pendências; quem pede, em Solicitar cadastro. */
export function entradaDaCentral(profile: AccessProfile | null | undefined): string {
  return hasPastasAccess(profile) ? PASTAS_KEY : PASTAS_SOLICITAR_PATH;
}

/** Mala Direta, a parte da controladoria: admin ou liberação manual em Usuários. */
export function hasMalaDiretaAccess(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  return Boolean(profile.permissions?.includes(MALA_DIRETA_KEY));
}

/** Pedir uma mala direta e conferir os próprios processos: a controladoria e quem pede abertura de pasta. */
export function canRequestMalaDireta(profile: AccessProfile | null | undefined): boolean {
  return hasMalaDiretaAccess(profile) || canRequestPastas(profile);
}

export function isMalaDiretaPath(pathname: string): boolean {
  return pathname === MALA_DIRETA_KEY || pathname.startsWith(`${MALA_DIRETA_KEY}/`);
}

/** Os modelos são só da controladoria; o resto (lista, nova, conferência e a página do lote) abre para quem pede. */
export function canSeeMalaDiretaPath(profile: AccessProfile | null | undefined, pathname: string): boolean {
  if (pathname === MALA_DIRETA_MODELOS_PATH || pathname.startsWith(`${MALA_DIRETA_MODELOS_PATH}/`)) return hasMalaDiretaAccess(profile);
  return canRequestMalaDireta(profile);
}

/** Gestão de Prazos, quem acompanha: admin ou liberação manual em Usuários. */
export function acompanhaGestaoPrazos(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  return Boolean(profile.permissions?.includes(GESTAO_PRAZOS_KEY));
}

/** Abre e preenche a Gestão de Prazos: quem acompanha e a Insolvência (a mesma regra da política gestao_prazos_pode_ver). */
export function hasGestaoPrazosAccess(profile: AccessProfile | null | undefined): boolean {
  if (acompanhaGestaoPrazos(profile)) return true;
  const departamento = (profile?.department ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  return departamento === "insolvencia";
}

export function isGestaoPrazosPath(pathname: string): boolean {
  return pathname === GESTAO_PRAZOS_KEY || pathname.startsWith(`${GESTAO_PRAZOS_KEY}/`);
}

/** Painel de Vistagem e agendamento: admin ou liberação manual em Usuários. */
export function hasVistagemAccess(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  return Boolean(profile.permissions?.includes(VISTAGEM_KEY));
}

export function isVistagemPath(pathname: string): boolean {
  return pathname === VISTAGEM_KEY || pathname.startsWith(`${VISTAGEM_KEY}/`);
}

/** Papel na Vistagem: a controladoria vê todas as abas e áreas; o jurídico, a Visão geral e a aba Vistagem, só das suas áreas. */
export type PapelVistagem = "controladoria" | "juridico";

export const VISTAGEM_JURIDICO_PATH = `${VISTAGEM_KEY}/juridico`;

/** Admin e quem tem a Vistagem sem papel marcado são controladoria; sem acesso, null. */
export function papelVistagem(profile: AccessProfile | null | undefined): PapelVistagem | null {
  if (!hasVistagemAccess(profile)) return null;
  if (isAdminRole(profile)) return "controladoria";
  return profile?.vistagem_papel === "juridico" ? "juridico" : "controladoria";
}

/** Configurações da Vistagem (regras, IA, vistadores): só admin. */
export const VISTAGEM_CONFIGURACOES_PATH = `${VISTAGEM_KEY}/configuracoes`;

/**
 * Tela da Vistagem que o perfil pode abrir: o jurídico abre a Visão geral (só a página, não as abas abaixo dela) e
 * a aba Vistagem; as configurações, só admin.
 */
export function canSeeVistagemPath(profile: AccessProfile | null | undefined, pathname: string): boolean {
  if (pathname === VISTAGEM_CONFIGURACOES_PATH || pathname.startsWith(`${VISTAGEM_CONFIGURACOES_PATH}/`)) return isAdminRole(profile);
  const papel = papelVistagem(profile);
  if (papel === "controladoria") return true;
  if (papel !== "juridico") return false;
  return pathname === VISTAGEM_KEY || pathname === VISTAGEM_JURIDICO_PATH || pathname.startsWith(`${VISTAGEM_JURIDICO_PATH}/`);
}

/** Por onde a pessoa entra na Vistagem: o jurídico, pela aba Vistagem (a Visão geral é consulta); os outros, pela Visão geral. */
export function entradaDaVistagem(profile: AccessProfile | null | undefined): string {
  return papelVistagem(profile) === "juridico" ? VISTAGEM_JURIDICO_PATH : VISTAGEM_KEY;
}

/**
 * Planner de Operações Legais: admin, quem participa de algum espaço (vem do
 * organograma) ou liberação manual em Usuários. Os dados são recortados por
 * espaço no servidor.
 */
export function hasOpsPlannerAccess(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  if (profile.ops_planner_member === true) return true;
  return Boolean(profile.permissions?.includes(OPS_PLANNER_KEY));
}

export function isOpsPlannerPath(pathname: string): boolean {
  return pathname === OPS_PLANNER_KEY || pathname.startsWith(`${OPS_PLANNER_KEY}/`);
}

/**
 * ICP (receita por cliente): admin ou liberação manual em Usuários. A chave
 * nunca vem do modo legado — sem `/icp` marcado, só admin vê.
 */
export function hasIcpAccess(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  return Boolean(profile.permissions?.includes(ICP_KEY));
}

/**
 * Facilities: fornecedores, contratos e manutenção (valores, contratos e dados de pagamento): admin ou
 * liberação manual em Usuários. Sem `/facilities` marcado, só admin vê.
 */
export function hasFacilitiesAccess(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isAdminRole(profile)) return true;
  return Boolean(profile.permissions?.includes(FACILITIES_KEY));
}

export function isFacilitiesPath(pathname: string): boolean {
  return pathname === FACILITIES_KEY || pathname.startsWith(`${FACILITIES_KEY}/`);
}

/** Limpeza de hoje: a equipe da limpeza (chave /limpeza) e quem cuida de Facilities, que confere e pode marcar por ela. */
export function hasCleaningAccess(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  return hasFacilitiesAccess(profile) || Boolean(profile.permissions?.includes(CLEANING_KEY));
}

export function isCleaningPath(pathname: string): boolean {
  return pathname === CLEANING_KEY || pathname.startsWith(`${CLEANING_KEY}/`);
}

/** Só da limpeza (sem Facilities): entra direto na lista do dia. */
function isCleaningOnlyProfile(profile: AccessProfile | null | undefined): boolean {
  return Boolean(profile?.permissions?.includes(CLEANING_KEY)) && !hasFacilitiesAccess(profile);
}

export function isManualOnlyKey(key: string): boolean {
  return MANUAL_ONLY_KEYS.includes(key);
}

/**
 * Normaliza a lista salva em `users.permissions`:
 * - remove chaves inválidas
 * - array vazio → null (regra legada por cargo/área)
 */
export function normalizePermissionsInput(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const keys = withCurrentKeys(raw.filter((k): k is string => typeof k === "string")).filter((k) =>
    VALID_PERMISSION_KEYS.has(k)
  );
  // Mantém ordem do catálogo para UI estável.
  const ordered = ALL_KEYS.filter((k) => keys.includes(k));
  return ordered.length > 0 ? ordered : null;
}

/**
 * Seções permitidas explicitamente. Retorna null quando não há permissões
 * definidas (usar regra legada). Admin sempre tem tudo.
 */
export function resolveAllowedSections(
  profile: AccessProfile | null | undefined
): string[] | null {
  if (!profile) return null;
  // Admin nunca é limitado pelo catálogo (acesso total, inclusive rotas futuras).
  if (isAdminRole(profile)) return null;
  if (profile.permissions && profile.permissions.length > 0) {
    return withCurrentKeys(profile.permissions);
  }
  return null;
}

/** O usuário pode acessar a rota informada? */
export function canAccessPath(
  profile: AccessProfile | null | undefined,
  pathname: string
): boolean {
  if (isPe27OnlyProfile(profile)) {
    return isPe27Path(pathname) || PE27_ONLY_EXTRA_PATHS.includes(pathname);
  }

  // LexNext Lab: só a chave libera (admin sem a chave não entra).
  if (isLexNextLabPath(pathname)) return hasLexNextLabAccess(profile);

  if (pathname === HOME_PATH) return canSeeHome(profile);

  if (PDI_ADMIN_ONLY && isPdiPath(pathname)) return isAdminRole(profile);

  if (isOneOnOnePath(pathname)) {
    // Gestão (/rh/1-1) é sempre do RH; "Minhas 1:1" segue a trava de lançamento.
    if (pathname === "/rh/1-1" || pathname.startsWith("/rh/1-1/")) return canManageOneOnOne(profile);
    return canSeeOneOnOne(profile);
  }

  if (isFeedbackPath(pathname)) {
    // Gestão (/rh/feedback) é sempre do RH; "Feedback" segue a trava de lançamento.
    if (pathname === "/rh/feedback" || pathname.startsWith("/rh/feedback/")) return canManageFeedback(profile);
    return canSeeFeedback(profile);
  }

  if (isReviewPath(pathname)) {
    // Gestão (/rh/avaliacao) é sempre do RH; "Minhas avaliações" segue a trava de lançamento.
    if (pathname === "/rh/avaliacao" || pathname.startsWith("/rh/avaliacao/")) return canManageReview(profile);
    return canSeeReview(profile);
  }

  if (isCommsPath(pathname)) {
    // Comunicados: tudo segue a trava de lançamento. Depois dela, a Gestão abre para quem publica
    // (RH, Marketing, chave e líderes); quem não publica recebe 403 da API.
    return canSeeComms(profile);
  }

  if (isCelebrationsPath(pathname)) {
    // Celebrações: o mural segue a trava de lançamento; a Gestão é sempre do RH.
    if (pathname === "/rh/celebracoes" || pathname.startsWith("/rh/celebracoes/")) return canManageCelebrations(profile);
    return canSeeCelebrations(profile);
  }

  if (isTeamPanelPath(pathname)) {
    // Painel do gestor: "Minha equipe" segue a trava de lançamento; a Gestão é sempre do RH.
    if (pathname === "/rh/equipe" || pathname.startsWith("/rh/equipe/")) return canManageTeamPanel(profile);
    return canSeeTeamPanel(profile);
  }

  if (isGamificationPath(pathname)) {
    // Gamificação: a tela do colaborador segue a trava de lançamento; a Gestão é sempre do RH.
    if (pathname === "/rh/gamificacao" || pathname.startsWith("/rh/gamificacao/")) return canManageGamification(profile);
    return canSeeGamification(profile);
  }

  if (ALWAYS_ALLOWED_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return true;
  }

  if (isCleaningPath(pathname)) {
    return hasCleaningAccess(profile);
  }

  if (isVistagemPath(pathname)) {
    return canSeeVistagemPath(profile, pathname);
  }

  if (isOpsPlannerPath(pathname)) {
    return hasOpsPlannerAccess(profile);
  }

  if (isTeamSurveysPath(pathname)) {
    return hasTeamSurveysAccess(profile);
  }

  if (isProcessosPath(pathname)) {
    return canSeeProcessosPath(profile, pathname);
  }

  if (isPautaPath(pathname)) {
    return hasPautaAccess(profile);
  }

  if (isPastasPath(pathname)) {
    return canSeePastasPath(profile, pathname);
  }

  if (isGestaoPrazosPath(pathname)) {
    return hasGestaoPrazosAccess(profile);
  }

  if (isPe27Path(pathname)) {
    return hasPe27Access(profile);
  }

  if (isDocumentarioPath(pathname)) {
    return hasDocumentarioAccess(profile);
  }

  // Escolhas da equipe: mesma regra do menu (Marketing, admin e líderes); a API recorta por área.
  if (pathname === CONTENT_CHOICES_PATH) {
    return canSeeContentChoices(profile);
  }

  // Configurações do Gerador de conteúdo: equipe de Marketing (admin, designer e área Marketing).
  if (pathname === CONTENT_SETTINGS_PATH) {
    return isContentManager(profile);
  }

  const isOperacoesLegaisRoute =
    pathname === OPERACOES_LEGAIS_KEY || pathname.startsWith(`${OPERACOES_LEGAIS_KEY}/`);
  if (isOperacoesLegaisRoute) {
    return hasOperacoesLegaisAccess(profile);
  }

  if (pathname === ICP_KEY || pathname.startsWith(`${ICP_KEY}/`)) {
    return hasIcpAccess(profile);
  }

  if (isTeamPostsPath(pathname)) {
    return canSeeTeamPosts(profile);
  }

  const isFeriasRoute =
    pathname === "/rh" ||
    pathname === "/rh/ferias" ||
    pathname.startsWith("/rh/ferias/") ||
    pathname === "/ferias" ||
    pathname.startsWith("/ferias/");
  if (isFeriasRoute) {
    if (isAdminRole(profile)) return true;
    const permissions = profile?.permissions ?? [];
    return permissions.includes("/rh") || profile?.ferias_view_enabled === true;
  }

  const isOtherRhRoute = pathname.startsWith("/rh/");
  if (isOtherRhRoute) {
    if (isAdminRole(profile)) return true;
    const permissions = profile?.permissions ?? [];
    return permissions.includes("/rh");
  }

  const manualOnlyKey = MANUAL_ONLY_KEYS.find(
    (key) => pathname === key || pathname.startsWith(key + "/")
  );
  if (manualOnlyKey) {
    if (isAdminRole(profile)) return true;
    return Boolean(profile?.permissions?.includes(manualOnlyKey));
  }

  const isFotosRoute =
    pathname === "/fotos-colaboradores" || pathname.startsWith("/fotos-colaboradores/");

  if (isFotosRoute) {
    return isCollaboratorPhotosManager(profile);
  }

  if (isGustavoContentPath(pathname)) {
    return canAccessGustavoContent(profile);
  }

  // Resumo de Métricas: quem vê ao menos um canal (o conteúdo é recortado por canal no servidor).
  if (pathname === METRICS_SUMMARY_PATH) {
    return METRICS_CHANNEL_PATHS.some((channel) => canAccessPath(profile, channel));
  }

  const allowed = resolveAllowedSections(profile);
  if (!allowed) return true; // sem permissões explícitas → regra legada decide
  if (pathname.startsWith("/conteudo") && hasContentAccess(allowed)) {
    return true;
  }

  return allowed.some((key) => pathname === key || pathname.startsWith(key + "/"));
}

/**
 * Trava de lançamento da tela inicial ("/"): com true, só admin enxerga. Ficou
 * ligada de 10 a 11/11/2026; desde então a tela é de todos (decisão do usuário).
 */
export const HOME_ADMIN_ONLY = false;

/** Quem abre a tela inicial. O perfil liberado só para o PE27 nunca abre. */
export function canSeeHome(profile: AccessProfile | null | undefined): boolean {
  if (!profile || isPe27OnlyProfile(profile)) return false;
  return HOME_ADMIN_ONLY ? isAdminRole(profile) : true;
}

/**
 * Para onde a pessoa vai ao entrar (e quando tenta abrir o que não pode): a
 * tela inicial, para quem a enxerga; os demais seguem entrando pela primeira
 * seção liberada, como antes dela existir.
 */
export function firstAllowedPath(profile: AccessProfile | null | undefined): string {
  if (isPe27OnlyProfile(profile)) return PE27_KEY;
  // Equipe da limpeza: o trabalho dela é a lista do dia, aberta direto no celular.
  if (isCleaningOnlyProfile(profile)) return CLEANING_KEY;
  if (canSeeHome(profile)) return HOME_PATH;
  const allowed = resolveAllowedSections(profile);
  if (!allowed || allowed.length === 0) return MARKETING_DASHBOARD_PATH;
  // Colaborador de conteúdo cai na tela de desempenho.
  if (hasContentAccess(allowed) && !allowed.includes(MARKETING_DASHBOARD_PATH)) return CONTENT_HOME_PATH;
  const primeiro = allowed.includes(MARKETING_DASHBOARD_PATH) ? MARKETING_DASHBOARD_PATH : allowed[0];
  // A chave de edição do PE27 não é uma página: entra pela Visão geral do módulo.
  if (primeiro === PE27_EDIT_KEY) return PE27_KEY;
  if (primeiro === DOCUMENTARIO_EDIT_KEY || primeiro === DOCUMENTARIO_ACERVO_KEY) return DOCUMENTARIO_KEY;
  // O jurídico entra direto na aba Vistagem, onde está o trabalho dele.
  return primeiro === VISTAGEM_KEY ? entradaDaVistagem(profile) : primeiro;
}

/**
 * Só admin altera convite da Festa de 10 anos em Meus Clientes.
 * Gestores com `/meus-clientes` veem a opção, mas ela fica inativa.
 */
export function canEditPartyInvite(profile: AccessProfile | null | undefined): boolean {
  return isAdminRole(profile);
}
