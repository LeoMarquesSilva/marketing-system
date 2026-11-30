import { NextResponse } from "next/server";
import { registerAwards } from "@/lib/rh/gamificacao/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

/** Registra os vencedores do ciclo que o RH confirmou. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await registerAwards(await request.json().catch(() => ({}))));
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
