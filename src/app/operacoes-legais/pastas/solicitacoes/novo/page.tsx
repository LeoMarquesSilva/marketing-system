import { Suspense } from "react";
import type { Metadata } from "next";
import { NovoPedidoClient } from "@/components/operacoes-legais/pastas/novo-pedido";

export const metadata: Metadata = {
  title: "Central de Solicitações · Solicitar cadastro — ORQESTRAI",
  description: "Pedido de abertura de pasta no VIOS, com as tarefas do processo.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function Page() {
  return (
    <Suspense>
      <NovoPedidoClient />
    </Suspense>
  );
}
