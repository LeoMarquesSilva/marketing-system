import { NextResponse } from "next/server";
import { getPublicBriefing, savePublicAnswers, toLabApiError } from "@/lib/lexnextlab/server";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ token: string }> };

const MAX_BODY = 1_500_000;

/** Briefing do LexNext Lab que o cliente responde (sem login; o token é o acesso). ?previa=1 não marca a abertura. */
export async function GET(request: Request, { params }: Params) {
  try {
    const { token } = await params;
    const preview = new URL(request.url).searchParams.get("previa") === "1";
    return NextResponse.json({ briefing: await getPublicBriefing(token, preview) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}

async function readBody(request: Request): Promise<{ answers?: unknown } | null> {
  const text = await request.text();
  if (text.length > MAX_BODY) return null;
  try {
    return JSON.parse(text) as { answers?: unknown };
  } catch {
    return null;
  }
}

/** Salva as respostas que mudaram (por pergunta). */
export async function PATCH(request: Request, { params }: Params) {
  try {
    const { token } = await params;
    const body = await readBody(request);
    if (!body) return NextResponse.json({ error: "Resposta grande demais ou inválida.", code: "INVALID_INPUT" }, { status: 400 });
    return NextResponse.json(await savePublicAnswers(token, body.answers ?? {}, false));
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}

/** Envia o briefing (as respostas continuam editáveis até a equipe encerrar). */
export async function POST(request: Request, { params }: Params) {
  try {
    const { token } = await params;
    const body = await readBody(request);
    if (!body) return NextResponse.json({ error: "Resposta grande demais ou inválida.", code: "INVALID_INPUT" }, { status: 400 });
    return NextResponse.json(await savePublicAnswers(token, body.answers ?? {}, true));
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}
