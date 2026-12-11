import { NextResponse } from "next/server";
import { z } from "zod";
import { teamFileUrl, teamUploadUrl, toLabApiError } from "@/lib/lexnextlab/server";

export const dynamic = "force-dynamic";

const uploadSchema = z.object({
  kind: z.enum(["logo", "proposta"]),
  name: z.string().min(1).max(240),
  type: z.string().max(120),
  size: z.number().int().positive(),
});

/** Abre um arquivo do Lab: ?path=...&baixar=<nome> (link de 10 min). */
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const path = params.get("path") ?? "";
    const url = await teamFileUrl(path, params.get("baixar"));
    return NextResponse.redirect(url, { status: 302 });
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}

/** Prepara o envio de logo ou PDF de proposta direto para o Storage. */
export async function POST(request: Request) {
  try {
    const parsed = uploadSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Arquivo inválido.", code: "INVALID_INPUT" }, { status: 400 });
    const { kind, name, type, size } = parsed.data;
    return NextResponse.json(await teamUploadUrl(kind, name, type, size));
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}
