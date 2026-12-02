import type { Metadata } from "next";
import { PastasClient } from "@/components/operacoes-legais/pastas/pastas-client";

export const metadata: Metadata = {
  title: "Central de Solicitações · Pendências — ORQESTRAI",
  description: "O que o robô não fez: pedidos de cadastro que esperam a controladoria.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function Page() {
  return <PastasClient visao="pendencias" />;
}
