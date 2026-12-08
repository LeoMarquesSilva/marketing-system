import type { Metadata } from "next";
import { EntradasClient } from "@/components/operacoes-legais/processos/entrada-client";

export const metadata: Metadata = {
  title: "Processos — Entrada de clientes — ORQESTRAI",
  description: "Saneamento de entrada de cliente novo: lista de processos, área, autos, prazos em curso e abertura de pasta.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function ProcessosEntradaPage() {
  return <EntradasClient />;
}
