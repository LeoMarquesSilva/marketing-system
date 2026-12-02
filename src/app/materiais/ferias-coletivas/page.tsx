import { prefillFromRecipient } from "@/lib/leads/server";
import { normalizarOrigem } from "@/lib/leads/materiais";
import { EbookMaterialPage } from "@/components/materiais/ebook-material-page";

export const dynamic = "force-dynamic";

/**
 * Página pública do e-book "Férias coletivas".
 * - ?r=<destinatário> vem do e-mail da campanha (já sabemos quem é): as 5 perguntas liberam o PDF.
 * - Os outros canais (?origem=instagram no Linktree, whatsapp, linkedin…) preenchem nome, WhatsApp, e-mail
 *   e "Você é:", baixam na hora e podem responder as 5 perguntas depois.
 */
export default async function MaterialFerias({
  searchParams,
}: {
  searchParams: Promise<{ r?: string; origem?: string; utm_source?: string }>;
}) {
  const { r, origem, utm_source } = await searchParams;
  const prefill = await prefillFromRecipient(r).catch(() => null);
  const utm = utm_source?.trim().slice(0, 80) || null;
  return <EbookMaterialPage slug="ferias-coletivas" prefill={prefill} origem={normalizarOrigem(origem, utm)} utm={utm} />;
}
