import type { Metadata } from "next";
import { BriefingForm } from "@/components/lexnextlab/briefing-public/briefing-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Briefing | LexNext Lab",
  description: "Briefing do LexNext Lab: conte como sua empresa funciona hoje.",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  icons: { icon: "/lexnextlab/simbolo.png" },
};

/** Briefing que o cliente do LexNext Lab responde, sem login. ?previa=1: a equipe vê sem gravar. */
export default async function BriefingPublicPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ previa?: string }>;
}) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  return <BriefingForm token={token} preview={query.previa === "1"} />;
}
