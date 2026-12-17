"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { MotionConfig } from "framer-motion";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { NavBadgesProvider } from "@/components/layout/nav-badges";
import { AuthGuard } from "@/components/auth/auth-guard";
import { ContentCollaboratorTour } from "@/components/conteudo/content-collaborator-tour";
import { HrPendingNotificationsModal } from "@/components/rh/hr-pending-notifications-modal";
import { BpAwardsInvite } from "@/components/rh/bp-awards/bp-awards-invite";
import { TeamSurveyInvite } from "@/components/pesquisas/team-survey-invite";
import { FestaRsvpInvite } from "@/components/festa-10-anos/festa-rsvp-invite";
import { ComunicadoObrigatorioInvite } from "@/components/comunicados/comunicado-obrigatorio-invite";
import { WhatsappLeadNotifications } from "@/components/layout/whatsapp-lead-notifications";
import { DevolucoesDaVistagemAvisos } from "@/components/operacoes-legais/vistagem/devolucoes-avisos";
import { ServiceWorkerDoApp } from "@/components/layout/instalar-app";
import { TimerProvider } from "@/contexts/timer-context";
import { FloatingTimer } from "@/components/timer/floating-timer";

/** Telas sem chrome (sidebar/header) nem tour. */
const BARE_LAYOUT_PATHS = [
  "/login",
  "/alterar-senha",
  "/redefinir-senha",
  "/primeiro-acesso",
  "/completar-qualificacao",
  "/t",
  "/nps",
  "/leituras",
  "/manuais",
  "/materiais",
  "/briefings",
  // Briefing do LexNext Lab que o cliente responde por link.
  "/briefing",
  "/ficha-cadastral",
  "/dress-code",
  "/entregas",
  "/minha-ficha",
  "/bp-awards",
  "/rh/bp-awards/revelacao",
  "/pesquisa",
  "/festa-10-anos",
  "/degustacao",
  "/convite",
  "/galeria",
];

function isBareLayoutPath(pathname: string): boolean {
  if (BARE_LAYOUT_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return true;
  }
  // Perfil profissional público NFC — sem shell do ORQESTRAI.
  return /^\/perfil\/[^/]+(?:\/contato)?\/?$/.test(pathname);
}

export function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const isBareLayout = isBareLayoutPath(pathname);

  const handleSidebarExpandedChange = (expanded: boolean) => {
    setSidebarExpanded(expanded);
  };

  return (
    <Suspense fallback={null}>
      <AuthGuard>
      <MotionConfig reducedMotion="user">
        {/* Tour só no app autenticado com senha já definida — nunca em /alterar-senha. */}
        {!isBareLayout && (
          <Suspense fallback={null}>
            <ContentCollaboratorTour />
          </Suspense>
        )}
        {!isBareLayout && <HrPendingNotificationsModal />}
        {/* Service worker do app instalável (offline + push); só nas telas do sistema. */}
        {!isBareLayout && <ServiceWorkerDoApp />}
        {!isBareLayout && <WhatsappLeadNotifications />}
        {!isBareLayout && <DevolucoesDaVistagemAvisos />}
        {!isBareLayout && <BpAwardsInvite />}
        {!isBareLayout && <TeamSurveyInvite />}
        {!isBareLayout && <FestaRsvpInvite />}
        {!isBareLayout && <ComunicadoObrigatorioInvite />}
        {isBareLayout ? (
          children
        ) : (
          <TimerProvider>
            <NavBadgesProvider>
              <Sidebar
                expanded={sidebarExpanded}
                onExpandedChange={handleSidebarExpandedChange}
              />
              <div
                className="relative min-h-screen pl-0 md:pl-[var(--app-sidebar-width)]"
                style={
                  {
                    "--app-sidebar-width": "72px",
                  } as React.CSSProperties
                }
              >
                <Header />
                <main className="relative isolate min-h-[calc(100vh-3.5rem)] overflow-x-hidden p-4 pb-20 md:p-6">
                  <div
                    className="pointer-events-none fixed bottom-5 right-5 z-0 hidden select-none opacity-[0.055] lg:block"
                    aria-hidden="true"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/ORQESTRAI/identidade-visual/logos/orquestrai-symbol-dark.svg"
                      alt=""
                      className="h-28 w-28 object-contain"
                    />
                  </div>
                  <div className="relative z-10">{children}</div>
                </main>
              </div>
            </NavBadgesProvider>
            <FloatingTimer />
          </TimerProvider>
        )}
      </MotionConfig>
      </AuthGuard>
    </Suspense>
  );
}
