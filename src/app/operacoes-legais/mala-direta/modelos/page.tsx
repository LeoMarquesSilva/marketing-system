import type { Metadata } from "next";
import { ModelosMalaDireta } from "@/components/operacoes-legais/mala-direta/modelos";

export const metadata: Metadata = {
  title: "Mala Direta · Modelos — ORQESTRAI",
  description: "Os modelos .docx da mala direta (substabelecimento, renúncia…).",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function Page() {
  return <ModelosMalaDireta />;
}
