import type { Metadata } from "next";
import { PastasClient } from "@/components/operacoes-legais/pastas/pastas-client";

export const metadata: Metadata = {
  title: "Abertura de Pastas · Solicitações — ORQESTRAI",
  description: "Pedidos de abertura de pasta e de serviço.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function Page() {
  return <PastasClient visao="solicitacoes" />;
}
