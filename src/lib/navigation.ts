/**
 * Catálogo da navegação do ORQESTRAI, organizado por frentes.
 *
 * Frente (Marketing, Relacionamento / Comercial, Pessoas e Cultura…) →
 * funcionalidade (um item na sidebar) → páginas. Funcionalidade com mais de
 * uma página vira abas no cabeçalho. Sidebar e cabeçalho leem deste arquivo
 * para que os nomes nunca divirjam.
 *
 * A visibilidade replica a regra de acesso da sidebar; a autorização de
 * verdade continua em `canAccessPath` e no servidor.
 */

import type { LucideIcon } from "lucide-react";
import {
  AlarmClock,
  Award,
  Building2,
  ClipboardPen,
  BookCheck,
  CalendarClock,
  CalendarHeart,
  CalendarCheck,
  CalendarRange,
  Camera,
  ChartNoAxesColumn,
  ClipboardCheck,
  ClipboardList,
  Clapperboard,
  Coffee,
  Columns3,
  Compass,
  Contact,
  Crosshair,
  Film,
  FolderPlus,
  FileStack,
  Heart,
  House,
  IdCard,
  LayoutDashboard,
  Link2,
  Mail,
  Medal,
  Megaphone,
  MessageCircleHeart,
  MessageSquareHeart,
  Network,
  Newspaper,
  Nfc,
  PackageCheck,
  Palmtree,
  PartyPopper,
  Gauge,
  UserMinus,
  PenLine,
  Scale,
  Gavel,
  BookUser,
  Settings,
  Sparkles,
  Sprout,
  SquareKanban,
  Ticket,
  TrendingUp,
  Trophy,
  SprayCan,
  Truck,
  User,
  Users,
  UsersRound,
  Wallet,
  Wand2,
} from "lucide-react";
import {
  HOME_PATH,
  MARKETING_DASHBOARD_PATH,
  canSeeHome,
  TEAM_POSTS_PATH,
  canSeeTeamPosts,
  TEAM_SURVEYS_KEY,
  hasTeamSurveysAccess,
  isTeamSurveysPath,
  PE27_KEY,
  hasPe27Access,
  DOCUMENTARIO_KEY,
  hasDocumentarioAccess,
  isDocumentarioPath,
  isPe27Path,
  isPe27OnlyProfile,
  hasCafeCulturaAccess,
  hasCleaningAccess,
  hasFacilitiesAccess,
  hasIcpAccess,
  hasOperacoesLegaisAccess,
  hasOpsPlannerAccess,
  canSeeProcessosPath,
  isProcessosPath,
  hasPautaAccess,
  isPautaPath,
  canSeePastasPath,
  isPastasPath,
  canSeeMalaDiretaPath,
  isMalaDiretaPath,
  GESTAO_PRAZOS_KEY,
  hasGestaoPrazosAccess,
  isGestaoPrazosPath,
  MALA_DIRETA_KEY,
  MALA_DIRETA_NOVA_PATH,
  MALA_DIRETA_CONFERENCIA_PATH,
  MALA_DIRETA_MODELOS_PATH,
  PASTAS_CHECK_PATH,
  PASTAS_KEY,
  PASTAS_SOLICITACOES_PATH,
  PASTAS_SOLICITAR_PATH,
  entradaDaCentral,
  canSeeVistagemPath,
  entradaDaVistagem,
  isAdminRole,
  isPdiPath,
  PDI_ADMIN_ONLY,
  isOneOnOnePath,
  canSeeOneOnOne,
  canManageOneOnOne,
  isFeedbackPath,
  canSeeFeedback,
  canManageFeedback,
  isReviewPath,
  canSeeReview,
  canManageReview,
  isCommsPath,
  canSeeComms,
  canPublishCommsToAll,
  isCelebrationsPath,
  canSeeCelebrations,
  canManageCelebrations,
  isTeamPanelPath,
  canSeeTeamPanel,
  canManageTeamPanel,
  isGamificationPath,
  canSeeGamification,
  canManageGamification,
  isCleaningPath,
  isFacilitiesPath,
  isOpsPlannerPath,
  isVistagemPath,
  isCollaboratorPhotosManager,
  resolveAllowedSections,
  hasLexNextLabAccess,
  isLexNextLabPath,
  type AccessProfile,
} from "@/lib/access-control";
import { isContentCollaborator, isContentManager } from "@/lib/content-areas";
import { CONTENT_CHOICES_PATH, canSeeContentChoices } from "@/lib/content-escolhas";
import { CONTENT_SETTINGS_PATH } from "@/lib/content-generator/settings";
import { MY_DELIVERIES_PATH } from "@/lib/request-files/domain";
import { canAccessGustavoContent } from "@/lib/gustavo-content/access";
import {
  FACILITIES_ASSETS_PATH,
  FACILITIES_CONTRACTS_PATH,
  FACILITIES_MAINTENANCE_PATH,
  FACILITIES_SUPPLIERS_PATH,
} from "@/lib/facilities/types";
import { hasHrAccess } from "@/lib/rh/access";
import { REELS_APPROVAL_HREF } from "@/hooks/use-reel-deliveries-pending";
import { CONVITES_FESTA_PATH, convitesFestaNoMenu } from "@/lib/festa-convite-menu";

/** E-mail marketing: abas Campanhas/Contatos/Empresas/Listas/Progresso + engrenagem de Configurações. */
const EMAIL_MARKETING_KEY = "/email-marketing";

export type NavPage = {
  href: string;
  /** Nome da página nas abas do cabeçalho. */
  label: string;
};

export type NavFeature = {
  id: string;
  /** Nome na sidebar. */
  label: string;
  /** Nome no cabeçalho, quando o da sidebar precisa ser mais curto. */
  title?: string;
  /** No cabeçalho, sem o nome da frente em cima do título (ex.: "Vistagem de Publicações BP" já diz o que é). */
  semFrenteNoTopo?: boolean;
  /** Rótulo da barra inferior do celular. */
  shortLabel?: string;
  icon: LucideIcon;
  pages: NavPage[];
  /**
   * Página de configurações do módulo: fica na engrenagem do canto direito do cabeçalho, não nas abas.
   * Por padrão só admin vê; `visivel` libera para outros perfis (ex.: Marketing no Gerador de conteúdo).
   */
  configuracoes?: NavPage & { visivel?: (profile: NavProfile | null | undefined) => boolean };
  /** Por onde o perfil entra na funcionalidade (link da sidebar), quando não é a primeira aba liberada. */
  entrada?: (profile: NavProfile | null | undefined) => string;
};

export type NavFront = {
  id: string;
  label: string;
  /** Atalhos do topo: aparecem sem título de frente. */
  untitled?: boolean;
  /** Começa fechada na sidebar até a pessoa abrir ou navegar para ela. */
  collapsedByDefault?: boolean;
  features: NavFeature[];
};

/** Funcionalidade já filtrada por acesso; `href` é a primeira página liberada. */
export type VisibleNavFeature = NavFeature & { href: string };
export type VisibleNavFront = Omit<NavFront, "features"> & { features: VisibleNavFeature[] };

export const NAV_FRONTS: NavFront[] = [
  {
    id: "geral",
    label: "Visão geral",
    untitled: true,
    features: [
      {
        // Tela inicial de todo mundo: a pessoa, as pendências dela, atalhos e a equipe.
        id: "inicio",
        label: "Início",
        icon: House,
        pages: [{ href: HOME_PATH, label: "Início" }],
      },
    ],
  },
  {
    id: "estrategia",
    label: "Estratégia",
    features: [
      {
        // Planejamento Estratégico 2027: insumos do workshop, revisão dos sócios e, depois, plano tático. Admin edita; a chave /pe27 dá só leitura.
        id: "pe27",
        label: "PE27 · Planejamento 2027",
        title: "PE27 · Planejamento Estratégico 2027",
        shortLabel: "PE27",
        icon: Compass,
        pages: [
          { href: PE27_KEY, label: "Visão geral" },
          // Dinâmica 1: o que aproximou e afastou da Visão, Missão, Valores e Propósito.
          { href: `${PE27_KEY}/dinamica-1`, label: "Dinâmica 1 · Aproximou e afastou" },
          // Dinâmica 2: alavancas e metas por dimensão, com a decisão dos sócios.
          { href: `${PE27_KEY}/insumos`, label: "Dinâmica 2 · Alavancas e metas" },
        ],
      },
    ],
  },
  {
    id: "marketing",
    label: "Marketing",
    features: [
      {
        // Números do Planner (solicitações, SLA, timesheet): era a rota "/" até 10/11/2026.
        id: "dashboard",
        label: "Dashboard",
        title: "Dashboard de marketing",
        icon: LayoutDashboard,
        pages: [{ href: MARKETING_DASHBOARD_PATH, label: "Dashboard" }],
      },
      {
        // Desempenho no Instagram dos posts que a pessoa pediu (colaborador de conteúdo).
        id: "meu-desempenho",
        label: "Meu desempenho",
        shortLabel: "Desempenho",
        icon: ChartNoAxesColumn,
        pages: [{ href: "/conteudo/inicio", label: "Meu desempenho" }],
      },
      {
        id: "planner",
        label: "Planner de Marketing",
        shortLabel: "Planner Mkt",
        icon: Columns3,
        pages: [
          { href: "/planner", label: "Quadro" },
          { href: "/solicitacoes", label: "Solicitações" },
          { href: "/vios-tarefas", label: "Tarefas do VIOS" },
        ],
      },
      {
        id: "gerador-conteudo",
        label: "Gerador de conteúdo",
        shortLabel: "Conteúdo",
        icon: Sparkles,
        pages: [
          { href: "/conteudo/roteiros", label: "Posts" },
          { href: "/conteudo/reels", label: "Roteiros de Reels" },
          // Quem escolheu, descartou ou trouxe cada matéria (Marketing, admin e líderes).
          { href: CONTENT_CHOICES_PATH, label: "Escolhas da equipe" },
        ],
        // Fontes, regras da IA, busca e aprendizado com o Instagram: equipe de Marketing.
        configuracoes: { href: CONTENT_SETTINGS_PATH, label: "Configurações", visivel: (profile) => isContentManager(profile) },
      },
      {
        // Peças a partir dos modelos do Illustrator (campos + IA), exportadas em PNG.
        id: "estudio-pecas",
        label: "Estúdio de peças",
        shortLabel: "Estúdio",
        icon: Wand2,
        pages: [{ href: "/conteudo/estudio", label: "Estúdio de peças" }],
      },
      {
        // Minidocumentário dos 10 anos ("O que construímos juntos"): projeto, aprovação dos sócios,
        // gravações, roteiro do dia e acervo histórico. Só admin e quem tiver a chave /documentario.
        id: "documentario",
        label: "Minidocumentário 10 anos",
        title: "Minidocumentário · O que construímos juntos",
        shortLabel: "Documentário",
        icon: Film,
        pages: [
          { href: DOCUMENTARIO_KEY, label: "Projeto" },
          { href: `${DOCUMENTARIO_KEY}/aprovacao`, label: "Aprovação dos sócios" },
          { href: `${DOCUMENTARIO_KEY}/gravacoes`, label: "Gravações" },
          { href: `${DOCUMENTARIO_KEY}/dia`, label: "Dia da gravação" },
          { href: `${DOCUMENTARIO_KEY}/acervo`, label: "Acervo" },
        ],
      },
      {
        // Item próprio: é onde o colaborador aprova o vídeo que gravou, com contador de pendências.
        id: "aprovacao-reels",
        label: "Aprovação de Reels",
        shortLabel: "Reels",
        icon: Clapperboard,
        pages: [{ href: REELS_APPROVAL_HREF, label: "Aprovação de Reels" }],
      },
      {
        // O que o Marketing concluiu a partir dos pedidos da pessoa: arte em carrossel, sem aprovação.
        // Aviso no sino quando a tarefa entra em "Concluído" no Planner.
        id: "minhas-entregas",
        label: "Minhas entregas",
        shortLabel: "Entregas",
        icon: PackageCheck,
        pages: [{ href: MY_DELIVERIES_PATH, label: "Minhas entregas" }],
      },
      {
        id: "gerador-newsletter",
        label: "Gerador de newsletter",
        shortLabel: "Newsletter",
        icon: Newspaper,
        pages: [{ href: "/conteudo/boletim", label: "Newsletter" }],
      },
      {
        id: "calendario-editorial",
        label: "Calendário editorial",
        shortLabel: "Calendário",
        icon: CalendarRange,
        pages: [{ href: "/conteudo/cronograma", label: "Calendário editorial" }],
      },
      {
        // Coordenadores, gestores e sócios acompanham os posts da própria área.
        id: "postagens-equipe",
        label: "Postagens da equipe",
        shortLabel: "Postagens",
        icon: UsersRound,
        pages: [{ href: TEAM_POSTS_PATH, label: "Postagens da equipe" }],
      },
      {
        id: "posicionamento-socios",
        label: "Posicionamento dos sócios",
        shortLabel: "Sócios",
        icon: PenLine,
        pages: [{ href: "/conteudo/gustavo", label: "Posicionamento dos sócios" }],
      },
      {
        id: "metricas",
        label: "Métricas de redes sociais",
        shortLabel: "Métricas",
        icon: TrendingUp,
        pages: [
          { href: "/metricas", label: "Resumo" },
          { href: "/instagram-insights", label: "Instagram" },
          { href: "/linkedin-insights", label: "LinkedIn" },
          { href: "/ga4-insights", label: "Site (GA4)" },
        ],
      },
      {
        id: "trafego-pago",
        label: "Tráfego pago",
        shortLabel: "Tráfego",
        icon: Megaphone,
        pages: [{ href: "/trafego-pago", label: "Tráfego pago" }],
      },
      {
        id: "email-marketing",
        label: "E-mail marketing",
        shortLabel: "E-mail",
        icon: Mail,
        pages: [
          { href: EMAIL_MARKETING_KEY, label: "Campanhas" },
          { href: `${EMAIL_MARKETING_KEY}/contatos`, label: "Contatos" },
          { href: `${EMAIL_MARKETING_KEY}/empresas`, label: "Empresas" },
          { href: `${EMAIL_MARKETING_KEY}/listas`, label: "Listas" },
          { href: `${EMAIL_MARKETING_KEY}/progresso`, label: "Progresso" },
          { href: `${EMAIL_MARKETING_KEY}/materiais`, label: "Materiais" },
        ],
        // Domínio de envio (DNS), rastreio, plano do Resend e integrações (RD, SIOE).
        configuracoes: { href: `${EMAIL_MARKETING_KEY}/configuracoes`, label: "Configurações" },
      },
      {
        id: "certificados",
        label: "Certificados",
        icon: Award,
        pages: [{ href: "/certificados", label: "Certificados" }],
      },
      {
        id: "fotos",
        label: "Fotos institucionais",
        shortLabel: "Fotos",
        icon: Camera,
        pages: [
          { href: "/minhas-fotos", label: "Minhas fotos" },
          { href: "/fotos-eventos", label: "Fotos de eventos" },
          { href: "/fotos-colaboradores", label: "Fotos dos colaboradores" },
        ],
      },
      {
        id: "nfc",
        label: "NFC Hub",
        shortLabel: "NFC",
        icon: Nfc,
        pages: [{ href: "/nfc", label: "NFC Hub" }],
      },
    ],
  },
  {
    id: "relacionamento",
    label: "Relacionamento / Comercial",
    features: [
      {
        id: "clientes",
        label: "Cadastro de clientes",
        shortLabel: "Clientes",
        icon: Contact,
        pages: [{ href: "/meus-clientes", label: "Cadastro de clientes" }],
      },
      {
        // Festa de 10 anos: só para quem é responsável por algum convite (e admins), até o dia da festa.
        id: "convites-festa",
        label: "Convites da festa",
        shortLabel: "Convites",
        icon: PartyPopper,
        pages: [{ href: CONVITES_FESTA_PATH, label: "Convites da festa" }],
      },
      {
        id: "nps",
        label: "Gestão de NPS",
        shortLabel: "NPS",
        icon: MessageSquareHeart,
        pages: [{ href: "/meus-clientes/nps", label: "Gestão de NPS" }],
      },
      {
        id: "icp",
        label: "ICP (cliente ideal)",
        title: "ICP (perfil de cliente ideal)",
        shortLabel: "ICP",
        icon: Crosshair,
        pages: [{ href: "/icp", label: "ICP" }],
      },
    ],
  },
  {
    id: "pessoas",
    label: "Pessoas e Cultura",
    features: [
      {
        // Painel do gestor (substitui o do Feedz): a equipe num lugar só, com PDI, 1:1, feedback,
        // avaliação, comunicados e datas por pessoa; a Gestão mostra a cobertura de cada gestor.
        id: "equipe",
        label: "Painel do gestor",
        shortLabel: "Gestor",
        icon: Gauge,
        pages: [
          { href: "/equipe", label: "Minha equipe" },
          { href: "/rh/equipe", label: "Gestão" },
        ],
      },
      {
        // Plano de Desenvolvimento Individual (substitui o PDI do Feedz): todos veem o
        // próprio plano e o da equipe que lideram; a gestão é do RH.
        id: "pdi",
        label: "PDI",
        icon: Sprout,
        pages: [
          { href: "/pdi", label: "Meu PDI" },
          { href: "/rh/pdi", label: "Gestão" },
        ],
      },
      {
        // Reuniões 1:1 (substituem as do Feedz): líder e liderado, marcação com sala e Teams no Outlook.
        id: "1-1",
        label: "Reuniões 1:1",
        shortLabel: "1:1",
        icon: CalendarHeart,
        pages: [
          { href: "/1-1", label: "Minhas 1:1" },
          { href: "/rh/1-1", label: "Gestão" },
        ],
      },
      {
        // Feedback contínuo (substitui o do Feedz): reconhecimento e desenvolvimento, pedidos e Boas práticas.
        id: "feedback",
        label: "Feedback",
        icon: MessageCircleHeart,
        pages: [
          { href: "/feedback", label: "Meu feedback" },
          { href: "/rh/feedback", label: "Gestão" },
        ],
      },
      {
        // Avaliação de competências (substitui a do Feedz): 180°, comitê de calibração e devolutiva pela 1:1.
        id: "avaliacao",
        label: "Avaliação de competências",
        shortLabel: "Avaliação",
        icon: ClipboardCheck,
        pages: [
          { href: "/avaliacao", label: "Minhas avaliações" },
          { href: "/rh/avaliacao", label: "Gestão" },
        ],
      },
      {
        // Comunicados (substituem os do Feedz): mural na tela inicial, leitura obrigatória com ciência e quem leu.
        id: "comunicados",
        label: "Comunicados",
        icon: Megaphone,
        pages: [
          { href: "/comunicados", label: "Comunicados" },
          { href: "/rh/comunicados", label: "Gestão" },
        ],
      },
      {
        // Celebrações (substituem as do Feedz): datas automáticas, conquistas, avisos e reconhecimentos públicos.
        id: "celebracoes",
        label: "Celebrações",
        icon: PartyPopper,
        pages: [
          { href: "/celebracoes", label: "Mural" },
          { href: "/rh/celebracoes", label: "Gestão" },
        ],
      },
      {
        // Gamificação (substitui a do Feedz): modelos de referência que o RH liga e ajusta
        // (pontos entre colegas, por ação, missões, medalhas e áreas), com ranking e prêmio configuráveis.
        id: "gamificacao",
        label: "Gamificação",
        icon: Medal,
        pages: [
          { href: "/gamificacao", label: "Meus pontos" },
          { href: "/rh/gamificacao", label: "Gestão" },
        ],
      },
      {
        id: "ferias",
        label: "Gestão de férias",
        shortLabel: "Férias",
        icon: Palmtree,
        pages: [{ href: "/rh/ferias", label: "Férias" }],
      },
      {
        id: "colaboradores",
        // Fichas de admissão, atualização cadastral e boas-vindas de quem entra.
        label: "Dados cadastrais",
        shortLabel: "Cadastro",
        icon: IdCard,
        pages: [{ href: "/rh/fichas-cadastrais", label: "Fichas cadastrais" }],
      },
      {
        id: "organograma",
        label: "Organograma",
        icon: Network,
        pages: [{ href: "/rh/organograma", label: "Organograma" }],
      },
      {
        // Gestão de pessoas (substitui Turnover e Desengajados do Feedz): desligamentos com tipo, motivo e
        // entrevista, painel de turnover e quem não entra no ORQESTRAI. Só RH e admin.
        id: "gestao-pessoas",
        label: "Gestão de pessoas",
        shortLabel: "Turnover",
        icon: UserMinus,
        pages: [
          { href: "/rh/turnover", label: "Turnover" },
          { href: "/rh/acessos", label: "Quem não acessa" },
        ],
      },
      {
        id: "boas-praticas",
        // Registro dos feedbacks do Manual de Boas Práticas + dashboard (só para o RH).
        label: "Feedbacks de boas práticas",
        shortLabel: "Boas práticas",
        icon: BookCheck,
        pages: [{ href: "/rh/boas-praticas", label: "Boas práticas" }],
      },
      {
        // Premiação CIVIL da festa de 10 anos: todos votam; o comitê (RH) apura e revela.
        id: "bp-awards",
        label: "BP Awards",
        icon: Trophy,
        pages: [
          { href: "/rh/bp-awards", label: "Comitê" },
          { href: "/bp-awards", label: "Votação" },
        ],
      },
      {
        id: "clima",
        label: "Clima organizacional",
        shortLabel: "Clima",
        icon: Heart,
        pages: [{ href: "/clima", label: "Clima organizacional" }],
      },
      {
        id: "cafe-cultura",
        label: "Café com Cultura",
        shortLabel: "Café",
        icon: Coffee,
        pages: [{ href: "/cafe-cultura", label: "Café com Cultura" }],
      },
    ],
  },
  {
    id: "operacoes-legais",
    label: "Operações Legais",
    features: [
      {
        id: "operacoes-legais",
        label: "Visão geral",
        title: "Operações Legais",
        shortLabel: "Operações Legais",
        icon: Scale,
        pages: [{ href: "/operacoes-legais", label: "Operações Legais" }],
      },
      {
        id: "planner-ops",
        label: "Planner Ops",
        title: "Planner de Operações Legais",
        shortLabel: "Planner Ops",
        icon: SquareKanban,
        pages: [
          { href: "/operacoes-legais/planner", label: "Minhas tarefas" },
          { href: "/operacoes-legais/planner/espacos", label: "Espaços" },
          { href: "/operacoes-legais/planner/gestao", label: "Gestão" },
          { href: "/operacoes-legais/planner/rotinas", label: "Rotinas" },
        ],
      },
      {
        id: "vistagem",
        label: "Vistagem de Publicações BP",
        shortLabel: "Vistagem",
        semFrenteNoTopo: true,
        icon: CalendarClock,
        pages: [
          { href: "/operacoes-legais/vistagem", label: "Visão geral" },
          { href: "/operacoes-legais/vistagem/base", label: "Gestão das publicações" },
          { href: "/operacoes-legais/vistagem/controladoria", label: "Triagem Manual" },
          { href: "/operacoes-legais/vistagem/duplicidades", label: "Duplicidades" },
          { href: "/operacoes-legais/vistagem/juridico", label: "Vistagem" },
          { href: "/operacoes-legais/vistagem/conferencia", label: "Conferência" },
          { href: "/operacoes-legais/vistagem/check", label: "Check" },
        ],
        configuracoes: { href: "/operacoes-legais/vistagem/configuracoes", label: "Configurações" },
        // O jurídico vê a Visão geral e a Vistagem, mas entra pela Vistagem (como no firstAllowedPath).
        entrada: entradaDaVistagem,
      },
      {
        // Cadastro de processos do ORQESTRAI (1º módulo do sistema que substitui o VIOS). Admin ou liberação em Usuários.
        id: "processos",
        label: "Processos",
        shortLabel: "Processos",
        icon: Gavel,
        pages: [
          { href: "/operacoes-legais/processos", label: "Processos" },
          { href: "/operacoes-legais/processos/saneamento", label: "Saneamento" },
          { href: "/operacoes-legais/processos/entrada", label: "Entrada de clientes" },
          { href: "/operacoes-legais/processos/carteira", label: "Carteira Rec. Crédito" },
          { href: "/operacoes-legais/processos/match-enderecos", label: "Match de endereços" },
          { href: "/operacoes-legais/processos/trabalhista", label: "Carteira Trabalhista" },
          { href: "/operacoes-legais/processos/relatorios", label: "Relatórios" },
          { href: "/operacoes-legais/processos/robo", label: "Robô de autos" },
          { href: "/operacoes-legais/processos/cadastros", label: "Cadastros" },
        ],
        configuracoes: { href: "/operacoes-legais/processos/importacao", label: "Importação e VIOS" },
      },
      {
        // Pauta de Audiências da trabalhista: lida do PJe, conferida no DJEN e no VIOS, com titular e backup.
        // Liberação própria (advogados, coordenação e controladoria), fora do "só admin" de Operações Legais.
        id: "pauta-audiencias",
        label: "Pauta de Audiências",
        shortLabel: "Pauta",
        icon: CalendarCheck,
        pages: [
          { href: "/operacoes-legais/pauta", label: "Pauta de Compromissos" },
          { href: "/operacoes-legais/pauta/distribuicao", label: "Distribuição das Pautas" },
          { href: "/operacoes-legais/pauta/tribunal", label: "Check Conferências" },
        ],
        configuracoes: { href: "/operacoes-legais/pauta/configuracoes", label: "Equipe, leituras e avisos" },
      },
      {
        // Central de Solicitações (antes "Central de Solicitações"): a esteira "ABERTURA / ENCERRAMENTO PASTA" do Power Apps,
        // na esteira da Vistagem. O jurídico solicita e acompanha (áreas jurídicas); o pedido vai sozinho ao robô; as
        // Pendências (o que o robô não fez) e o Check são da controladoria (chave em Usuários).
        id: "central-solicitacoes",
        label: "Central de Solicitações",
        shortLabel: "Central",
        icon: FolderPlus,
        pages: [
          { href: PASTAS_SOLICITAR_PATH, label: "Solicitar cadastro" },
          { href: PASTAS_SOLICITACOES_PATH, label: "Solicitações" },
          { href: PASTAS_KEY, label: "Pendências" },
          { href: PASTAS_CHECK_PATH, label: "Check" },
        ],
        entrada: entradaDaCentral,
      },
      {
        // Mala Direta: petição igual em muitos processos de um grupo cliente (substabelecimento, renúncia…). O jurídico
        // pede e confere os seus processos; a controladoria (chave em Usuários) valida, cria a pasta no SharePoint e protocola.
        id: "mala-direta",
        label: "Mala Direta",
        shortLabel: "Mala Direta",
        icon: FileStack,
        pages: [
          { href: MALA_DIRETA_KEY, label: "Malas diretas" },
          { href: MALA_DIRETA_NOVA_PATH, label: "Nova mala direta" },
          { href: MALA_DIRETA_CONFERENCIA_PATH, label: "Conferência jurídico" },
        ],
        configuracoes: { href: MALA_DIRETA_MODELOS_PATH, label: "Modelos" },
      },
      {
        // Gestão de Prazos: as planilhas "FATAIS e D-1" e "REDISTRIBUIÇÕES E ORIENTAÇÕES" da Insolvência. Os prazos vêm do
        // VIOS, o jurídico preenche o andamento e quem acompanha vê cada mudança na hora.
        id: "gestao-prazos",
        label: "Gestão de Prazos",
        shortLabel: "Prazos",
        icon: AlarmClock,
        pages: [
          { href: GESTAO_PRAZOS_KEY, label: "Fatais e D-1" },
          { href: `${GESTAO_PRAZOS_KEY}/redistribuicoes`, label: "Redistribuições" },
        ],
      },
      {
        // Cadastro único de pessoas (clientes, partes, sócios, fiadores, advogados), usado por Processos.
        id: "cadastro-pessoas",
        label: "Pessoas",
        shortLabel: "Pessoas",
        icon: BookUser,
        pages: [
          { href: "/operacoes-legais/pessoas", label: "Pessoas" },
          { href: "/operacoes-legais/pessoas/duplicadas", label: "Repetidas" },
        ],
      },
      {
        // Escuta do time (1º uso: PE27); a resposta fica em /pesquisa/<link>, aberta ao público de cada pesquisa.
        id: "pesquisas-equipe",
        label: "Pesquisas com a equipe",
        shortLabel: "Pesquisas",
        icon: ClipboardList,
        pages: [{ href: TEAM_SURVEYS_KEY, label: "Pesquisas" }],
      },
    ],
  },
  {
    id: "facilities",
    label: "Facilities",
    features: [
      {
        id: "eventos",
        label: "Gestão de eventos",
        shortLabel: "Eventos",
        icon: Ticket,
        pages: [{ href: "/eventos", label: "Eventos" }],
      },
      {
        // Módulo do gestor de Facilities (10/11/2026), com os três cadastros na ordem dele:
        // fornecedores (quem presta), ativos e instalações (o que recebe manutenção) e
        // plano de manutenção (o que, por quem, com qual periodicidade e quando). Contratos junto.
        id: "fornecedores",
        label: "Gestão de Fornecedores e Prestadores de Serviços",
        shortLabel: "Fornecedores",
        icon: Truck,
        pages: [
          { href: FACILITIES_SUPPLIERS_PATH, label: "Fornecedores" },
          { href: FACILITIES_ASSETS_PATH, label: "Ativos e instalações" },
          { href: FACILITIES_MAINTENANCE_PATH, label: "Plano de manutenção" },
          { href: FACILITIES_CONTRACTS_PATH, label: "Contratos" },
        ],
      },
      {
        // Cronograma de limpeza (era a planilha "Checklist limpeza V2"): a equipe marca no
        // celular; Facilities confere, assina o dia e acompanha os números.
        id: "limpeza",
        label: "Limpeza",
        icon: SprayCan,
        pages: [
          { href: "/facilities/limpeza", label: "Acompanhamento" },
          { href: "/facilities/limpeza/cronograma", label: "Cronograma" },
          { href: "/limpeza", label: "Limpeza de hoje" },
        ],
      },
    ],
  },
  {
    // Braço de tecnologia do escritório vendendo sistemas a outros escritórios e empresas.
    // Só quem tem a chave /lexnextlab (nem admin sem ela).
    id: "lexnextlab",
    label: "LexNext Lab",
    features: [
      {
        id: "lexnextlab-clientes",
        label: "Clientes do Lab",
        title: "Clientes",
        shortLabel: "Lab",
        icon: Building2,
        pages: [{ href: "/lexnextlab", label: "Clientes" }],
      },
      {
        // Briefing: o cliente responde por link (/briefing/<token>), sem login. Proposta: PDF enviado + valores.
        id: "lexnextlab-documentos",
        label: "Briefings e propostas",
        shortLabel: "Briefings",
        icon: ClipboardPen,
        pages: [
          { href: "/lexnextlab/briefings", label: "Briefings" },
          { href: "/lexnextlab/propostas", label: "Propostas" },
        ],
      },
    ],
  },
  {
    id: "administracao",
    label: "Administração",
    collapsedByDefault: true,
    features: [
      {
        id: "usuarios",
        label: "Usuários",
        icon: Users,
        pages: [{ href: "/usuarios", label: "Usuários" }],
      },
      {
        id: "custos-projetos",
        label: "Custos de projetos",
        shortLabel: "Custos",
        icon: Wallet,
        pages: [{ href: "/custos-projetos", label: "Custos de projetos" }],
      },
      {
        id: "configuracoes",
        label: "Configurações",
        shortLabel: "Ajustes",
        icon: Settings,
        pages: [{ href: "/admin", label: "Configurações" }],
      },
    ],
  },
];

/** Telas com cabeçalho próprio que não aparecem na sidebar. */
const EXTRA_HEADERS: Array<{ href: string; eyebrow: string; title: string; icon: LucideIcon }> = [
  { href: "/perfil", eyebrow: "Conta", title: "Meu perfil", icon: User },
  { href: "/meus-links", eyebrow: "Conta", title: "Meus links", icon: Link2 },
  { href: "/cafe-com-cultura", eyebrow: "Pessoas e Cultura", title: "Café com Cultura", icon: Coffee },
  { href: "/nfc/leituras", eyebrow: "NFC Hub", title: "Leituras que formam trajetórias", icon: Nfc },
  // No menu só para admins e responsáveis por algum convite; para os demais (ex.: quem organiza pela aba
  // Convidados do evento), o cabeçalho vem daqui.
  { href: CONVITES_FESTA_PATH, eyebrow: "Festa de 10 anos", title: "Convites dos clientes", icon: PartyPopper },
];

export type NavProfile = AccessProfile & { department?: string | null };

/** O que o menu sabe além do perfil (vem do navegador; ver NavBadgesProvider). */
export interface NavExtras {
  /** É responsável (remetente) por algum convite da festa de 10 anos. */
  festaConvites?: boolean;
}

const ALWAYS_VISIBLE = new Set([
  MY_DELIVERIES_PATH,
  "/pdi",
  "/minhas-fotos",
  "/fotos-eventos",
  "/meus-clientes",
  "/meus-clientes/nps",
  "/conteudo/cronograma",
  REELS_APPROVAL_HREF,
]);

const RH_RESTRICTED = new Set([
  "/rh/pdi",
  "/rh/fichas-cadastrais",
  "/rh/organograma",
  "/rh/turnover",
  "/rh/acessos",
  "/rh/boas-praticas",
  "/rh/bp-awards",
  // A votação é aberta a todos (canAccessPath), mas no menu só para o RH: o
  // colaborador chega pelo convite no sistema e pelo link do comunicado.
  "/bp-awards",
]);

const COLLABORATOR_PAGES = new Set([
  ...ALWAYS_VISIBLE,
  "/conteudo/inicio",
  "/conteudo/roteiros",
  "/conteudo/boletim",
  "/conteudo/reels",
]);

/**
 * Quais páginas aparecem no menu para este perfil. Três regimes:
 * permissões explícitas, colaborador de conteúdo (sem permissões) e legado/admin.
 */
export function createNavVisibility(profile: NavProfile | null | undefined, extras: NavExtras = {}): (href: string) => boolean {
  const base = createBaseNavVisibility(profile);
  return (href) => {
    // LexNext Lab: só a chave libera, inclusive para admin.
    if (isLexNextLabPath(href)) return hasLexNextLabAccess(profile);
    // Convites da festa: admins e responsáveis por algum convite, até o dia da festa (a tela continua aberta pelo link).
    if (href === CONVITES_FESTA_PATH) {
      return convitesFestaNoMenu() && !isPe27OnlyProfile(profile) && (isAdminRole(profile) || extras.festaConvites === true);
    }
    // PDI em teste: só admin enxerga o módulo inteiro (trava em access-control).
    if (PDI_ADMIN_ONLY && isPdiPath(href)) return isAdminRole(profile);
    // 1:1: Minhas 1:1 segue a trava de lançamento (RH e admin); a Gestão é sempre do RH.
    if (isOneOnOnePath(href)) return href === "/1-1" ? canSeeOneOnOne(profile) : canManageOneOnOne(profile);
    // Feedback: "Meu feedback" segue a trava de lançamento (RH e admin); a Gestão é sempre do RH.
    if (isFeedbackPath(href)) return href === "/feedback" ? canSeeFeedback(profile) : canManageFeedback(profile);
    // Avaliação: "Minhas avaliações" segue a trava de lançamento (RH e admin); a Gestão é sempre do RH.
    if (isReviewPath(href)) return href === "/avaliacao" ? canSeeReview(profile) : canManageReview(profile);
    // Comunicados: a página segue a trava de lançamento; a Gestão no menu é de quem publica para todos.
    if (isCommsPath(href)) return href === "/comunicados" ? canSeeComms(profile) : canPublishCommsToAll(profile);
    // Celebrações: o mural segue a trava de lançamento; a Gestão é sempre do RH.
    if (isCelebrationsPath(href)) return href === "/celebracoes" ? canSeeCelebrations(profile) : canManageCelebrations(profile);
    // Painel do gestor: "Minha equipe" segue a trava de lançamento; a Gestão é sempre do RH.
    if (isTeamPanelPath(href)) return href === "/equipe" ? canSeeTeamPanel(profile) : canManageTeamPanel(profile);
    // Gamificação: "Meus pontos" segue a trava de lançamento; a Gestão é sempre do RH.
    if (isGamificationPath(href)) return href === "/gamificacao" ? canSeeGamification(profile) : canManageGamification(profile);
    // Escolhas da equipe: Marketing, admin e líderes (a API recorta pelas áreas da pessoa).
    if (href === CONTENT_CHOICES_PATH) return !isPe27OnlyProfile(profile) && canSeeContentChoices(profile);
    return base(href);
  };
}

function createBaseNavVisibility(profile: NavProfile | null | undefined): (href: string) => boolean {
  // Consultores externos liberados só no PE27 não veem nem as telas abertas a todos.
  if (isPe27OnlyProfile(profile)) return (href) => isPe27Path(href);
  const feriasView =
    hasHrAccess(profile?.role, profile?.permissions) || profile?.ferias_view_enabled === true;
  const gustavo = canAccessGustavoContent(profile);
  const teamPosts = canSeeTeamPosts(profile);
  const opsPlanner = hasOpsPlannerAccess(profile);
  const allowed = resolveAllowedSections(profile);

  if (allowed) {
    // Admin nunca cai aqui (resolveAllowedSections devolve null), então RH completo é só a chave.
    const rhFull = allowed.includes("/rh");
    const contentAccess = allowed.some((key) => key.startsWith("/conteudo"));
    return (href) => {
      if (href === HOME_PATH) return canSeeHome(profile);
      if (ALWAYS_VISIBLE.has(href)) return true;
      if (href === "/fotos-colaboradores") return isCollaboratorPhotosManager(profile);
      if (isFacilitiesPath(href)) return hasFacilitiesAccess(profile);
      if (isCleaningPath(href)) return hasCleaningAccess(profile);
      if (isVistagemPath(href)) return canSeeVistagemPath(profile, href);
      if (isOpsPlannerPath(href)) return opsPlanner;
      if (isTeamSurveysPath(href)) return hasTeamSurveysAccess(profile);
      if (isPe27Path(href)) return hasPe27Access(profile);
      if (isProcessosPath(href)) return canSeeProcessosPath(profile, href);
      if (isPautaPath(href)) return hasPautaAccess(profile);
      if (isPastasPath(href)) return canSeePastasPath(profile, href);
      if (isMalaDiretaPath(href)) return canSeeMalaDiretaPath(profile, href);
      if (isGestaoPrazosPath(href)) return hasGestaoPrazosAccess(profile);
      if (isDocumentarioPath(href)) return hasDocumentarioAccess(profile);
      if (href.startsWith("/operacoes-legais")) return hasOperacoesLegaisAccess(profile);
      if (href === "/icp") return hasIcpAccess(profile);
      // As abas do e-mail marketing vêm junto com a permissão do módulo.
      if (href.startsWith(`${EMAIL_MARKETING_KEY}/`)) return allowed.includes(EMAIL_MARKETING_KEY);
      if (href === "/conteudo/gustavo") return gustavo;
      if (href === TEAM_POSTS_PATH) return teamPosts;
      if (href === "/rh/ferias") return rhFull || feriasView;
      if (RH_RESTRICTED.has(href)) return rhFull;
      if (href.startsWith("/conteudo") && contentAccess) return true;
      return allowed.includes(href);
    };
  }

  if (isContentCollaborator(profile)) {
    return (href) => {
      if (href === HOME_PATH) return canSeeHome(profile);
      if (COLLABORATOR_PAGES.has(href)) return true;
      if (isCleaningPath(href)) return hasCleaningAccess(profile);
      if (isOpsPlannerPath(href)) return opsPlanner;
      if (isPe27Path(href)) return hasPe27Access(profile);
      if (isDocumentarioPath(href)) return hasDocumentarioAccess(profile);
      // Advogado sem nenhuma chave marcada também pede abertura de pasta (pela área).
      if (isPastasPath(href)) return canSeePastasPath(profile, href);
      if (isMalaDiretaPath(href)) return canSeeMalaDiretaPath(profile, href);
      if (isGestaoPrazosPath(href)) return hasGestaoPrazosAccess(profile);
      if (href === "/rh/ferias") return feriasView;
      if (href === "/conteudo/gustavo") return gustavo;
      if (href === TEAM_POSTS_PATH) return teamPosts;
      return false;
    };
  }

  const isAdmin = isAdminRole(profile);
  return (href) => {
    if (isFacilitiesPath(href)) return hasFacilitiesAccess(profile);
    if (isCleaningPath(href)) return hasCleaningAccess(profile);
    if (isVistagemPath(href)) return canSeeVistagemPath(profile, href);
    if (isOpsPlannerPath(href)) return opsPlanner;
    if (isTeamSurveysPath(href)) return hasTeamSurveysAccess(profile);
    if (isPe27Path(href)) return hasPe27Access(profile);
    if (isProcessosPath(href)) return canSeeProcessosPath(profile, href);
    if (isPautaPath(href)) return hasPautaAccess(profile);
    if (isPastasPath(href)) return canSeePastasPath(profile, href);
    if (isMalaDiretaPath(href)) return canSeeMalaDiretaPath(profile, href);
    if (isGestaoPrazosPath(href)) return hasGestaoPrazosAccess(profile);
    if (isDocumentarioPath(href)) return hasDocumentarioAccess(profile);
    if (href.startsWith("/operacoes-legais/")) return hasOperacoesLegaisAccess(profile);
    switch (href) {
      case HOME_PATH:
        return canSeeHome(profile);
      case "/conteudo/inicio":
        return false;
      case "/nfc":
        return isAdmin;
      case "/cafe-cultura":
        return hasCafeCulturaAccess(profile);
      case "/operacoes-legais":
        return hasOperacoesLegaisAccess(profile);
      case "/icp":
        return hasIcpAccess(profile);
      case "/fotos-colaboradores":
        return isCollaboratorPhotosManager(profile);
      case "/conteudo/gustavo":
        return gustavo;
      case TEAM_POSTS_PATH:
        return teamPosts;
      case "/rh/ferias":
        return isAdmin || feriasView;
      case "/admin":
        return isAdmin;
      default:
        return RH_RESTRICTED.has(href) ? isAdmin : true;
    }
  };
}

/** Frentes e funcionalidades que o perfil enxerga, na ordem do catálogo. */
export function buildNav(profile: NavProfile | null | undefined, extras: NavExtras = {}): VisibleNavFront[] {
  const isVisible = createNavVisibility(profile, extras);
  return NAV_FRONTS.map((front) => ({
    ...front,
    features: front.features.flatMap((feature) => {
      const pages = feature.pages.filter((page) => isVisible(page.href));
      if (pages.length === 0) return [];
      // A entrada do perfil só vale se for uma das abas que ele enxerga; senão, a primeira liberada.
      const entrada = feature.entrada?.(profile);
      const href = entrada && pages.some((page) => page.href === entrada) ? entrada : pages[0].href;
      return [{ ...feature, pages, href }];
    }),
  })).filter((front) => front.features.length > 0);
}

function matchesHref(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Página mais específica que contém a rota (ex.: /meus-clientes/nps vence /meus-clientes). */
export function findActiveHref(pathname: string, hrefs: Iterable<string>): string | null {
  let best: string | null = null;
  for (const href of hrefs) {
    if (matchesHref(pathname, href) && (!best || href.length > best.length)) best = href;
  }
  return best;
}

export type HeaderContext = {
  eyebrow: string;
  title: string;
  icon: LucideIcon;
  /** Abas das páginas irmãs; vazio quando a funcionalidade tem uma página só. */
  tabs: NavPage[];
  activeHref: string | null;
  /** Engrenagem das configurações do módulo (quem vê: canSeeModuleSettings); `ativa` na própria página. */
  configuracoes?: NavPage & { ativa: boolean; visivel?: (profile: NavProfile | null | undefined) => boolean };
};

/** Quem vê a engrenagem do módulo: a regra do módulo, ou só admin quando ele não define. */
export function canSeeModuleSettings(
  configuracoes: HeaderContext["configuracoes"],
  profile: NavProfile | null | undefined,
): boolean {
  if (!configuracoes) return false;
  return configuracoes.visivel ? configuracoes.visivel(profile) : isAdminRole(profile);
}

const allPages = NAV_FRONTS.flatMap((front) =>
  front.features.flatMap((feature) => feature.pages.map((page) => ({ front, feature, page })))
);

const allConfiguracoes = NAV_FRONTS.flatMap((front) =>
  front.features.flatMap((feature) => (feature.configuracoes ? [{ front, feature, configuracoes: feature.configuracoes }] : []))
);

export function resolveHeaderContext(pathname: string, nav: VisibleNavFront[]): HeaderContext {
  // Página de configurações de um módulo: o cabeçalho do módulo, com as abas, nenhuma ativa e a engrenagem marcada.
  const naConfiguracao = allConfiguracoes.find(({ configuracoes }) => matchesHref(pathname, configuracoes.href));
  if (naConfiguracao) {
    const visivel = nav.flatMap((front) => front.features).find((feature) => feature.id === naConfiguracao.feature.id);
    return {
      eyebrow: naConfiguracao.feature.semFrenteNoTopo ? "" : naConfiguracao.front.label,
      title: naConfiguracao.feature.title ?? naConfiguracao.feature.label,
      icon: naConfiguracao.feature.icon,
      tabs: visivel && visivel.pages.length > 1 ? visivel.pages : [],
      activeHref: null,
      configuracoes: { ...naConfiguracao.configuracoes, ativa: true },
    };
  }

  const activeHref = findActiveHref(pathname, allPages.map((entry) => entry.page.href));
  const extraHref = findActiveHref(pathname, EXTRA_HEADERS.map((extra) => extra.href));

  if (extraHref && (!activeHref || extraHref.length > activeHref.length)) {
    const extra = EXTRA_HEADERS.find((item) => item.href === extraHref)!;
    return { eyebrow: extra.eyebrow, title: extra.title, icon: extra.icon, tabs: [], activeHref: null };
  }

  const entry = allPages.find((item) => item.page.href === activeHref);
  if (!entry) {
    return { eyebrow: "ORQESTRAI", title: "Sistema de Marketing", icon: LayoutDashboard, tabs: [], activeHref: null };
  }

  const visibleFeature = nav
    .flatMap((front) => front.features)
    .find((feature) => feature.id === entry.feature.id);
  const tabs =
    visibleFeature && visibleFeature.pages.length > 1 && visibleFeature.pages.some((p) => p.href === activeHref)
      ? visibleFeature.pages
      : [];

  return {
    eyebrow: entry.feature.semFrenteNoTopo ? "" : entry.front.label,
    title: entry.feature.title ?? entry.feature.label,
    icon: entry.feature.icon,
    tabs,
    activeHref,
    ...(entry.feature.configuracoes ? { configuracoes: { ...entry.feature.configuracoes, ativa: false } } : {}),
  };
}
