import type { Metadata } from "next";
import { EntradaClient } from "@/components/operacoes-legais/processos/entrada-client";

export const metadata: Metadata = {
  title: "Entrada de cliente — ORQESTRAI",
  description: "Conferência da entrada de cliente: áreas, prazos em curso e envio ao robô de agendamento.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function ProcessosEntradaDetalhePage({ params }: { params: Promise<{ entradaId: string }> }) {
  const { entradaId } = await params;
  return <EntradaClient id={entradaId} />;
}
