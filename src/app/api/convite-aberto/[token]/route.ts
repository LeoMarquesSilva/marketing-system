import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { parseOpenLinkAnswer } from "@/lib/festa-convite-links";
import { getOpenLinkView, saveOpenLinkAnswer } from "@/lib/festa-convite-links-server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** Link aberto de convite (sem login): quem convida, prazo e se ainda dá para responder. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    return NextResponse.json(await getOpenLinkView(token), { headers: NO_STORE });
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}

/** Resposta pelo link aberto: nome, WhatsApp (opcional), se vai e restrição alimentar. Sem acompanhante. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const answer = parseOpenLinkAnswer(await request.json().catch(() => null));
    if (!answer) {
      return NextResponse.json(
        { error: "Confira o seu nome completo (nome e sobrenome), o WhatsApp com DDD e se você vem.", code: "INVALID" },
        { status: 400 }
      );
    }
    return NextResponse.json(await saveOpenLinkAnswer(token, answer), { headers: NO_STORE });
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
