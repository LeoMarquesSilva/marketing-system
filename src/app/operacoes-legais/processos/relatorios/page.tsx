import type { Metadata } from "next";
import { RelatoriosClient } from "@/components/operacoes-legais/processos/relatorios-client";

export const metadata: Metadata = {
  title: "Processos — Relatórios — ORQESTRAI",
  description: "Relatórios em Excel montados pela equipe: colunas, ordem, áreas, grupos de cliente e modelos prontos por área.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function ProcessosRelatoriosPage() {
  return <RelatoriosClient />;
}
