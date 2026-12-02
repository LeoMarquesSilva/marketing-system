import type { Metadata } from "next";
import { NovaMalaDireta } from "@/components/operacoes-legais/mala-direta/nova";

export const metadata: Metadata = {
  title: "Mala Direta · Nova — ORQESTRAI",
  description: "Pedir uma mala direta: o modelo, o grupo cliente e os anexos da petição.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function Page() {
  return <NovaMalaDireta />;
}
