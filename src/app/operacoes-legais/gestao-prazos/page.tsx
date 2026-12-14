import type { Metadata } from "next";
import { GestaoPrazosClient } from "@/components/operacoes-legais/gestao-prazos/gestao-prazos-client";

export const metadata: Metadata = {
  title: "Gestão de Prazos — ORQESTRAI",
  description: "Fatais e D-1 da Insolvência, com o andamento preenchido pelo jurídico.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function Page() {
  return <GestaoPrazosClient />;
}
