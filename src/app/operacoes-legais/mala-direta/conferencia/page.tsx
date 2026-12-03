import type { Metadata } from "next";
import { ListaMalasDiretas } from "@/components/operacoes-legais/mala-direta/lista";

export const metadata: Metadata = {
  title: "Mala Direta · Conferência jurídico — ORQESTRAI",
  description: "Os processos de cada advogado responsável que esperam a resposta da mala direta.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function Page() {
  return <ListaMalasDiretas visao="conferencia" />;
}
