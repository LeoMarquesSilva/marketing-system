import { NextResponse } from "next/server";
import { deleteBriefing, getBriefing, toLabApiError, updateBriefing } from "@/lib/lexnextlab/server";
import { briefingUpdateSchema } from "@/lib/lexnextlab/types";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const { id } = await params;
    return NextResponse.json({ briefing: await getBriefing(id) });
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const parsed = briefingUpdateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos.", code: "INVALID_INPUT" }, { status: 400 });
    }
    await updateBriefing(id, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { id } = await params;
    await deleteBriefing(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}
