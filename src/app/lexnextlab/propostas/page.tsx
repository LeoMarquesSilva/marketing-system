import { Suspense } from "react";
import type { Metadata } from "next";
import { PropostasClient } from "@/components/lexnextlab/propostas-client";

export const metadata: Metadata = {
  title: "Propostas · LexNext Lab — ORQESTRAI",
  robots: { index: false, follow: false },
};

export default function LexNextLabPropostasPage() {
  return (
    <Suspense>
      <PropostasClient />
    </Suspense>
  );
}
