import type { Metadata } from "next";
import { ClientesClient } from "@/components/lexnextlab/clientes-client";

export const metadata: Metadata = {
  title: "Clientes · LexNext Lab — ORQESTRAI",
  robots: { index: false, follow: false },
};

export default function LexNextLabClientesPage() {
  return <ClientesClient />;
}
