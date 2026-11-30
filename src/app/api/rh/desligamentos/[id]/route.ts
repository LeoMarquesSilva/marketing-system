import { NextResponse } from "next/server";
import { deleteTermination } from "@/lib/rh/desligamentos/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await deleteTermination((await params).id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
