import type { Metadata } from "next";
import { PastasClient } from "@/components/operacoes-legais/pastas/pastas-client";

export const metadata: Metadata = {
  title: "Central de Solicitações · Solicitações — ORQESTRAI",
  description: "Os pedidos de cadastro e o andamento de cada um.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function Page() {
  return <PastasClient visao="solicitacoes" />;
}
