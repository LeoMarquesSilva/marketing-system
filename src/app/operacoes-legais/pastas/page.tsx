import type { Metadata } from "next";
import { PastasClient } from "@/components/operacoes-legais/pastas/pastas-client";

export const metadata: Metadata = {
  title: "Abertura de Pastas · Fila do cadastro — ORQESTRAI",
  description: "Pedidos de abertura de pasta e de serviço na fila do cadastro.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function Page() {
  return <PastasClient visao="fila" />;
}
