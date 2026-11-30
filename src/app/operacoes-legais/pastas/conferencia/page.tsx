import type { Metadata } from "next";
import { PastasClient } from "@/components/operacoes-legais/pastas/pastas-client";

export const metadata: Metadata = {
  title: "Abertura de Pastas · Conferência — ORQESTRAI",
  description: "Pastas abertas no VIOS a conferir.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function Page() {
  return <PastasClient visao="conferencia" />;
}
