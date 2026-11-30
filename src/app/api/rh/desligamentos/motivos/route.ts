import { NextResponse } from "next/server";
import { saveReason } from "@/lib/rh/desligamentos/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

/** Cria ou edita (com id) um motivo de desligamento. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await saveReason(await request.json().catch(() => ({}))));
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
