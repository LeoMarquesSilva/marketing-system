import { notFound } from "next/navigation";
import { normalizarOrigem, type Origem } from "@/lib/leads/materiais";
import { EbookMaterialPage } from "@/components/materiais/ebook-material-page";

export const dynamic = "force-dynamic";

/** Canais com link próprio e limpo (sem ?origem=): /materiais/ferias-coletivas/instagram, /whatsapp… */
const CANAIS: Origem[] = ["instagram", "whatsapp", "linkedin", "site"];

export default async function MaterialFeriasPorCanal({
  params,
  searchParams,
}: {
  params: Promise<{ canal: string }>;
  searchParams: Promise<{ utm_source?: string }>;
}) {
  const { canal } = await params;
  if (!CANAIS.includes(canal as Origem)) notFound();
  const { utm_source } = await searchParams;
  const utm = utm_source?.trim().slice(0, 80) || null;
  return <EbookMaterialPage slug="ferias-coletivas" prefill={null} origem={normalizarOrigem(canal, utm)} utm={utm} />;
}
