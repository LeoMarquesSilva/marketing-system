import type { Metadata } from "next";
import { MatchEnderecosClient } from "@/components/operacoes-legais/processos/match-enderecos-client";

export const metadata: Metadata = {
  title: "Processos — Match de endereços — ORQESTRAI",
  description: "Rec. Crédito: o devedor já citado em outro processo e os endereços para os processos dele ainda sem citação.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function ProcessosMatchEnderecosPage() {
  return <MatchEnderecosClient />;
}
