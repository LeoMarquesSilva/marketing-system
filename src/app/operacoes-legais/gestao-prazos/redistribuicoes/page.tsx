import type { Metadata } from "next";
import { RedistribuicoesClient } from "@/components/operacoes-legais/gestao-prazos/redistribuicoes-client";

export const metadata: Metadata = {
  title: "Redistribuições — ORQESTRAI",
  description: "Redistribuições, tarefas de 24 horas e revisões da Insolvência.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function Page() {
  return <RedistribuicoesClient />;
}
