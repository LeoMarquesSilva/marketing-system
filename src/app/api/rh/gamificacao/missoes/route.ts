import { NextResponse } from "next/server";
import { saveMission } from "@/lib/rh/gamificacao/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

/** Cria a missão (ou edita, quando vem com id). */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await saveMission(await request.json().catch(() => ({}))));
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
