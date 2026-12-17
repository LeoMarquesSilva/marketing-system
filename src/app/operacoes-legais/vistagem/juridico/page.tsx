import { Suspense } from "react";
import type { Metadata } from "next";
import { JuridicoClient } from "@/components/operacoes-legais/vistagem/juridico-client";

export const metadata: Metadata = {
  title: "Vistagem — Vistagem do jurídico — ORQESTRAI",
  description: "Vistagem das publicações: tarefas do VIOS vinculadas a cada publicação.",
  robots: { index: false, follow: false },
};

export default function VistagemJuridicoPage() {
  // A tela lê a publicação do endereço (useSearchParams), o que pede o Suspense em volta.
  return (
    <Suspense>
      <JuridicoClient />
    </Suspense>
  );
}
