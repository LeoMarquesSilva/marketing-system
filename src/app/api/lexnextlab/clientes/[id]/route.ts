import { NextResponse } from "next/server";
import { deleteLabClient, toLabApiError, updateLabClient } from "@/lib/lexnextlab/server";
import { clientInputSchema } from "@/lib/lexnextlab/types";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const parsed = clientInputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos.", code: "INVALID_INPUT" }, { status: 400 });
    }
    await updateLabClient(id, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { id } = await params;
    await deleteLabClient(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}
