import { NextResponse } from "next/server";
import { z } from "zod";
import { publicFileUrl, publicUploadUrl, toLabApiError } from "@/lib/lexnextlab/server";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ token: string }> };

const uploadSchema = z.object({ name: z.string().min(1).max(240), size: z.number().int().positive() });

/** Prepara o envio de um anexo do briefing direto para o Storage. */
export async function POST(request: Request, { params }: Params) {
  try {
    const { token } = await params;
    const parsed = uploadSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Arquivo inválido.", code: "INVALID_INPUT" }, { status: 400 });
    return NextResponse.json(await publicUploadUrl(token, parsed.data.name, parsed.data.size));
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}

/** Abre um anexo já enviado: ?path=... */
export async function GET(request: Request, { params }: Params) {
  try {
    const { token } = await params;
    const path = new URL(request.url).searchParams.get("path") ?? "";
    return NextResponse.redirect(await publicFileUrl(token, path), { status: 302 });
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}
