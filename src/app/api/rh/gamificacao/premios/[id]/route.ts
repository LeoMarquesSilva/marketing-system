import { NextResponse } from "next/server";
import { deleteAward, updateAward } from "@/lib/rh/gamificacao/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Marca o prêmio como entregue (ou desfaz). */
export async function PATCH(request: Request, { params }: Params) {
  try {
    await updateAward((await params).id, await request.json().catch(() => ({})));
    return NextResponse.json({ ok: true });
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    await deleteAward((await params).id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
