import type { Metadata } from "next";
import { EntradaClient } from "@/components/operacoes-legais/processos/entrada-client";

export const metadata: Metadata = {
  title: "Entrada de cliente — ORQESTRAI",
  description: "Conferência da entrada de cliente: áreas, prazos em curso e envio ao robô de agendamento.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** `?linha=<id>`: chega na linha (da Conferência › Abertura de pasta), com a conferência dela aberta se o robô recusou. */
export default async function ProcessosEntradaDetalhePage({ params, searchParams }: { params: Promise<{ entradaId: string }>; searchParams: Promise<{ linha?: string | string[] }> }) {
  const [{ entradaId }, { linha }] = await Promise.all([params, searchParams]);
  return <EntradaClient id={entradaId} linha={typeof linha === "string" ? linha : null} />;
}
