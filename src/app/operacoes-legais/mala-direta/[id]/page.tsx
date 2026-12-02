import { Suspense } from "react";
import type { Metadata } from "next";
import { LoteMalaDireta } from "@/components/operacoes-legais/mala-direta/lote";

export const metadata: Metadata = {
  title: "Mala Direta — ORQESTRAI",
  description: "Conferência, validação, SharePoint e protocolo de uma mala direta.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <LoteMalaDireta key={id} id={id} />
    </Suspense>
  );
}
