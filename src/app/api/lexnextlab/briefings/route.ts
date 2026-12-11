import { NextResponse } from "next/server";
import {
  briefingTemplateOptions,
  createBriefing,
  defaultBriefingIntro,
  listBriefings,
  requireLab,
  toLabApiError,
} from "@/lib/lexnextlab/server";
import { briefingCreateSchema } from "@/lib/lexnextlab/types";

export const dynamic = "force-dynamic";

/** Briefings do Lab. ?intro=<modelo>&contato=<nome> devolve o recado padrão do modelo. */
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const template = params.get("intro");
    if (template) {
      await requireLab();
      return NextResponse.json({ intro: defaultBriefingIntro(template, params.get("contato")) });
    }
    return NextResponse.json({ briefings: await listBriefings(), templates: briefingTemplateOptions() });
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}

export async function POST(request: Request) {
  try {
    const parsed = briefingCreateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos.", code: "INVALID_INPUT" }, { status: 400 });
    }
    return NextResponse.json(await createBriefing(parsed.data), { status: 201 });
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}
