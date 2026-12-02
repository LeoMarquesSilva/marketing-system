import { Suspense } from "react";
import type { Metadata } from "next";
import { CheckCentralClient } from "@/components/operacoes-legais/pastas/check-central";

export const metadata: Metadata = {
  title: "Central de Solicitações · Check — ORQESTRAI",
  description: "Check do que o robô fez: a pasta aberta no VIOS e as tarefas lançadas.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function Page() {
  return (
    <Suspense>
      <CheckCentralClient />
    </Suspense>
  );
}
