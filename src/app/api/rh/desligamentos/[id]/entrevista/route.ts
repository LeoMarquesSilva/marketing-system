import { NextResponse } from "next/server";
import { saveInterview } from "@/lib/rh/desligamentos/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return NextResponse.json(await saveInterview((await params).id, await request.json().catch(() => ({}))));
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
