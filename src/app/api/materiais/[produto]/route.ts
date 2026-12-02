import { NextResponse } from "next/server";
import { acessoDaEquipe, downloadLink, qualifyLead, saveLead, saveQuickLead } from "@/lib/leads/server";
import { normalizarOrigem } from "@/lib/leads/materiais";
import { materialPorSlug } from "@/lib/leads/produtos";

export const dynamic = "force-dynamic";

/**
 * Formulário público de cada material (e-book) do catálogo: /api/materiais/<slug>.
 * - etapa "lead": nome, WhatsApp, e-mail e "Você é:" liberam o PDF na hora (Linktree/Instagram e outros canais).
 * - etapa "qualificacao": as perguntas depois do download, no cadastro que acabou de ser criado.
 * - sem etapa (e-mail da campanha, ?r=): as perguntas + dados de uma vez, como combinado com a área.
 */
export async function POST(request: Request, { params }: { params: Promise<{ produto: string }> }) {
  const material = materialPorSlug((await params).produto);
  if (!material) return NextResponse.json({ error: "Material não encontrado." }, { status: 404 });

  try {
    const body = (await request.json().catch(() => ({}))) as {
      etapa?: "lead" | "qualificacao";
      r?: string;
      origem?: string;
      utm?: string;
      visitante?: string;
      lead?: string;
      nome?: string;
      email?: string;
      empresa?: string;
      telefone?: string;
      perfil?: string;
      respostas?: Record<string, string>;
      /** Campo escondido: robôs preenchem, pessoas não. */
      site?: string;
    };
    const userAgent = request.headers.get("user-agent");
    const source = normalizarOrigem(body.origem, body.utm);
    // Alguém logado no ORQESTRAI testando a página: o cadastro fica marcado e sai da conta.
    const internal = acessoDaEquipe(request);

    if (body.site) return NextResponse.json({ ok: true, downloadUrl: downloadLink(material, null), leadId: null, wantsContact: false });

    if (body.etapa === "lead") {
      const { id, profile } = await saveQuickLead(material, {
        name: body.nome,
        email: body.email,
        phone: body.telefone,
        profile: body.perfil,
        source,
        visitorId: body.visitante,
        utmSource: body.utm,
        userAgent,
        internal,
      });
      return NextResponse.json({ ok: true, leadId: id, profile, downloadUrl: downloadLink(material, id, body.visitante) });
    }

    if (body.etapa === "qualificacao") {
      const { wantsContact } = await qualifyLead(material, {
        leadId: body.lead,
        visitorId: body.visitante,
        answers: body.respostas ?? {},
        internal,
      });
      return NextResponse.json({ ok: true, wantsContact });
    }

    const { id, wantsContact } = await saveLead(material, {
      recipientId: body.r ?? null,
      source,
      name: body.nome,
      email: body.email,
      company: body.empresa,
      phone: body.telefone,
      answers: body.respostas ?? {},
      visitorId: body.visitante,
      utmSource: body.utm,
      userAgent,
      internal,
    });
    // A temperatura fica só para a equipe; quem respondeu recebe o e-book.
    return NextResponse.json({ ok: true, leadId: id, downloadUrl: downloadLink(material, id, body.visitante), wantsContact });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Não foi possível enviar suas respostas.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
