import { NextResponse } from "next/server";
import { getHomeSummary } from "@/lib/rh/equipe/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

/** Cartão "Sua equipe" da tela inicial (só para quem lidera). */
export async function GET() {
  try {
    return NextResponse.json(await getHomeSummary());
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
