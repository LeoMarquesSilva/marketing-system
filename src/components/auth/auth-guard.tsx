"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/auth-context";
import { isContentCollaborator } from "@/lib/content-areas";
import {
  ALWAYS_ALLOWED_PATHS,
  resolveAllowedSections,
  canAccessPath,
  isOpsPlannerPath,
  isGestaoPrazosPath,
  isPastasPath,
  isTeamPostsPath,
} from "@/lib/access-control";
import {
  canAccessGustavoContent,
  isGustavoContentPath,
} from "@/lib/gustavo-content/access";
import {
  loginPathWithReturn,
  resolvePostLoginPathFromProfile,
  resolveRequestedNext,
} from "@/lib/post-login-path";
import { isQualificationPending } from "@/lib/qualification-requirement";

const PUBLIC_PATHS = ["/login", "/redefinir-senha", "/primeiro-acesso", "/t", "/nps", "/leituras", "/manuais", "/materiais", "/ficha-cadastral", "/dress-code", "/convite", "/galeria", "/briefing"];

/** Perfil profissional público NFC: /perfil/<slug> e /perfil/<slug>/contato. */
function isPublicProfessionalProfilePath(pathname: string): boolean {
  return /^\/perfil\/[^/]+(?:\/contato)?\/?$/.test(pathname);
}

/** Rotas acessíveis por colaboradores de conteúdo (advogados por área). */
const COLLABORATOR_PATHS = [
  "/conteudo",
  "/perfil",
  "/minhas-fotos",
  "/fotos-eventos",
  "/cafe-com-cultura",
  "/meus-clientes",
  "/entregas",
  "/minha-ficha",
  "/meus-links",
];

/** Rotas que o servidor já protege (redirect se não autenticado/admin). */
const SERVER_PROTECTED_PATHS = ["/admin"];

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, profile, loading } = useAuth();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const search =
    searchParams.toString()
      ? `?${searchParams.toString()}`
      : typeof window !== "undefined"
        ? window.location.search
        : "";
  const nextPath = resolveRequestedNext(searchParams.get("next"));

  const isPublic =
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/")) ||
    isPublicProfessionalProfilePath(pathname);
  const isServerProtected = SERVER_PROTECTED_PATHS.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );
  const isGustavoContentRoute = isGustavoContentPath(pathname);
  // Telas de toda a equipe (confirmação da festa, votação, pesquisas): valem também
  // para o colaborador de conteúdo sem permissões marcadas.
  const isAlwaysAllowed = ALWAYS_ALLOWED_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));
  const isCollaboratorRoute =
    !isGustavoContentRoute &&
    (isAlwaysAllowed || COLLABORATOR_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/")));
  const isFeriasRoute =
    pathname === "/rh" ||
    pathname === "/rh/ferias" ||
    pathname.startsWith("/rh/ferias/") ||
    pathname === "/ferias" ||
    pathname.startsWith("/ferias/");

  // Decide de forma síncrona para onde (se for o caso) o usuário deve ir.
  const redirectTo = (() => {
    if (loading) return null;
    // Redefinição e primeiro acesso pelo link do e-mail: a sessão abre no meio do
    // formulário e a própria tela decide o destino depois de salvar.
    if (pathname === "/redefinir-senha" || pathname === "/primeiro-acesso") return null;
    if (!user && !isPublic) return loginPathWithReturn(pathname, search);
    if (!user) return null;

    // Rotas protegidas pelo servidor (admin): não interferir aqui.
    if (pathname === "/admin" || pathname.startsWith("/admin/")) return null;

    // Troca de senha obrigatória (primeiro acesso) — inclusive saindo de /login.
    if (profile?.must_change_password && pathname !== "/alterar-senha") {
      return "/alterar-senha";
    }

    const qualificationPending =
      !profile?.must_change_password && isQualificationPending(profile);
    if (qualificationPending) {
      return pathname === "/completar-qualificacao"
        ? null
        : "/completar-qualificacao";
    }

    if (pathname === "/completar-qualificacao") {
      return profile ? resolvePostLoginPathFromProfile(profile, nextPath) : null;
    }

    if (pathname === "/login") {
      return profile ? resolvePostLoginPathFromProfile(profile, nextPath) : null;
    }

    // Já trocou a senha: não deixa ficar em /alterar-senha (evita loop / reenvio).
    if (pathname === "/alterar-senha") {
      if (profile && !profile.must_change_password) {
        return resolvePostLoginPathFromProfile(profile);
      }
      return null;
    }

    // Módulo do Gustavo: nunca herda a subárvore /conteudo nem o modo legado.
    if (profile && isGustavoContentRoute && !isPublic) {
      return canAccessGustavoContent(profile)
        ? null
        : resolvePostLoginPathFromProfile(profile);
    }

    // Permissões explícitas definidas pelo admin.
    const allowed = resolveAllowedSections(profile);
    if (profile && allowed && !isPublic) {
      return canAccessPath(profile, pathname) ? null : resolvePostLoginPathFromProfile(profile);
    }

    // Viewers por área podem também ser colaboradores de conteúdo. O acesso
    // específico a Férias, às Postagens da equipe, ao Planner de Operações
    // Legais, à Central de Solicitações e à Gestão de Prazos (pela área) deve prevalecer
    // sobre o redirect legado abaixo.
    if (
      profile &&
      (isFeriasRoute || isTeamPostsPath(pathname) || isOpsPlannerPath(pathname) || isPastasPath(pathname) || isGestaoPrazosPath(pathname)) &&
      canAccessPath(profile, pathname)
    ) {
      return null;
    }

    // Comportamento legado (colaborador de conteúdo): fora das telas dele, volta para a tela inicial.
    const naTelaInicial = pathname === "/" && canAccessPath(profile, pathname);
    if (profile && isContentCollaborator(profile) && !isPublic && !isCollaboratorRoute && !naTelaInicial) {
      return resolvePostLoginPathFromProfile(profile);
    }

    // Tela inicial: por enquanto só para quem a enxerga (mesmo no modo legado).
    if (profile && pathname === "/" && !canAccessPath(profile, pathname)) {
      return resolvePostLoginPathFromProfile(profile);
    }

    // Fotos colaboradores: só usuários autorizados (mesmo no modo legado).
    if (
      profile &&
      !isPublic &&
      (pathname === "/fotos-colaboradores" || pathname.startsWith("/fotos-colaboradores/")) &&
      !canAccessPath(profile, pathname)
    ) {
      return resolvePostLoginPathFromProfile(profile);
    }

    // Operações Legais: só admin; Vistagem e Planner: admin, membro ou liberação manual (mesmo no modo legado).
    if (
      profile &&
      !isPublic &&
      (pathname === "/operacoes-legais" || pathname.startsWith("/operacoes-legais/")) &&
      !canAccessPath(profile, pathname)
    ) {
      return resolvePostLoginPathFromProfile(profile);
    }

    // ICP: admin ou liberação manual (mesmo no modo legado).
    if (
      profile &&
      !isPublic &&
      (pathname === "/icp" || pathname.startsWith("/icp/")) &&
      !canAccessPath(profile, pathname)
    ) {
      return resolvePostLoginPathFromProfile(profile);
    }

    return null;
  })();

  useEffect(() => {
    if (!redirectTo || redirectTo === pathname) return;
    router.replace(redirectTo);
    // Fallback: router.replace pode falhar após login (App Router); reload resolve.
    // Não usa assign se pathname já mudou (evita reload em ping-pong de tours/guards).
    const fallback = window.setTimeout(() => {
      if (window.location.pathname === pathname) {
        window.location.replace(redirectTo);
      }
    }, 1500);
    return () => window.clearTimeout(fallback);
  }, [redirectTo, pathname, router]);

  // Fallback: se o perfil demorar demais, não trava a tela para sempre.
  const [timedOutUserId, setTimedOutUserId] = useState<string | null>(null);
  const profileTimedOut = Boolean(user && timedOutUserId === user.id);

  useEffect(() => {
    if (!(user && !profile && !loading)) return;
    const t = setTimeout(() => setTimedOutUserId(user.id), 4000);
    return () => clearTimeout(t);
  }, [user, profile, loading]);

  if (loading && !isPublic) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  // Aguarda o perfil carregar para decidir permissões (evita exibir conteúdo
  // indevido) — exceto na tela de troca de senha, que deve sempre renderizar.
  const waitingLoginProfile =
    pathname === "/login" && !!user && !profile && !profileTimedOut;

  const waitingProfile =
    !!user &&
    !profile &&
    !isPublic &&
    !isServerProtected &&
    pathname !== "/alterar-senha" &&
    !profileTimedOut;

  if (
    (redirectTo && redirectTo !== pathname) ||
    waitingProfile ||
    waitingLoginProfile ||
    (!user && !isPublic && !isServerProtected)
  ) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground">Redirecionando...</div>
      </div>
    );
  }

  return <>{children}</>;
}
