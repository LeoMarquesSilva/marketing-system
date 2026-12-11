import type { Metadata } from "next";
import { BriefingDetailClient } from "@/components/lexnextlab/briefing-detail-client";

export const metadata: Metadata = {
  title: "Briefing · LexNext Lab — ORQESTRAI",
  robots: { index: false, follow: false },
};

export default async function LexNextLabBriefingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BriefingDetailClient id={id} />;
}
