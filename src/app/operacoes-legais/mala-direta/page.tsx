import type { Metadata } from "next";
import { ListaMalasDiretas } from "@/components/operacoes-legais/mala-direta/lista";

export const metadata: Metadata = {
  title: "Mala Direta — ORQESTRAI",
  description: "Petição igual em muitos processos de um grupo cliente: substabelecimento, renúncia…",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function Page() {
  return <ListaMalasDiretas visao="todas" />;
}
