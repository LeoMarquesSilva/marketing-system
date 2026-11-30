import { NextResponse } from "next/server";
import { getTurnoverOverview, saveTermination } from "@/lib/rh/desligamentos/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    return NextResponse.json(await getTurnoverOverview(new URL(request.url).searchParams.get("periodo")));
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}

/** Registra ou edita um desligamento (com id no corpo). */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await saveTermination(await request.json().catch(() => ({}))));
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
