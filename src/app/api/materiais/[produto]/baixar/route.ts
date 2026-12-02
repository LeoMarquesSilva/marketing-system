import { NextResponse, type NextRequest } from "next/server";
import { acessoDaEquipe, ebookUrl, registerDownload } from "@/lib/leads/server";
import { materialPorSlug } from "@/lib/leads/produtos";

export const dynamic = "force-dynamic";

/** Botão "Baixar o e-book": conta o download (no lead e no funil) e abre o PDF do material. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ produto: string }> }) {
  const material = materialPorSlug((await params).produto);
  if (!material) return new NextResponse("Material não encontrado.", { status: 404 });

  const query = request.nextUrl.searchParams;
  await registerDownload(material, {
    leadId: query.get("l"),
    visitorId: query.get("v"),
    userAgent: request.headers.get("user-agent"),
    internal: acessoDaEquipe(request),
  }).catch(() => undefined);

  const response = NextResponse.redirect(ebookUrl(material), 302);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
