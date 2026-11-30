import { NextResponse } from "next/server";
import { saveSettings } from "@/lib/rh/gamificacao/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  try {
    return NextResponse.json(await saveSettings(await request.json().catch(() => ({}))));
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
