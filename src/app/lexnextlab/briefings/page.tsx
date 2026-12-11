import { Suspense } from "react";
import type { Metadata } from "next";
import { BriefingsClient } from "@/components/lexnextlab/briefings-client";

export const metadata: Metadata = {
  title: "Briefings · LexNext Lab — ORQESTRAI",
  robots: { index: false, follow: false },
};

export default function LexNextLabBriefingsPage() {
  return (
    <Suspense>
      <BriefingsClient />
    </Suspense>
  );
}
