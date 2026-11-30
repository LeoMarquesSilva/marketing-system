import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { changeStage } from "@/lib/rh/avaliacao/server";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}


const STAGES = ["rascunho", "avaliacao", "calibracao", "resultados", "encerrado"] as const;

export async function POST(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const body = (await request.json()) as { to?: string };
    const to = STAGES.find((stage) => stage === body.to);
    if (!to) return NextResponse.json({ error: "Etapa inválida.", code: "INVALID_INPUT" }, { status: 400 });
    await changeStage(id, to);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
