import { Suspense } from "react";
import type { Metadata } from "next";
import { ConferenciaClient } from "@/components/operacoes-legais/vistagem/conferencia-client";

export const metadata: Metadata = {
  title: "Vistagem — Conferência — ORQESTRAI",
  description: "Conferência da vistagem pela controladoria e envio ao robô de agendamento.",
  robots: { index: false, follow: false },
};

export default function VistagemConferenciaPage() {
  // A tela lê a aba do endereço (useSearchParams), o que pede o Suspense em volta.
  return (
    <Suspense>
      <ConferenciaClient />
    </Suspense>
  );
}
