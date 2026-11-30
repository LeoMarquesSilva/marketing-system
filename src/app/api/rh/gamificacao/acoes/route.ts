import { NextResponse } from "next/server";
import { saveRules } from "@/lib/rh/gamificacao/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

/** Pontos, limite por ciclo e liga/desliga de cada ação. */
export async function PUT(request: Request) {
  try {
    return NextResponse.json(await saveRules(await request.json().catch(() => [])));
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
