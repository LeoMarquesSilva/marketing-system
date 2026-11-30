import { NextResponse } from "next/server";
import { saveSettings } from "@/lib/rh/equipe/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  try {
    await saveSettings(await request.json().catch(() => ({})));
    return NextResponse.json({ ok: true });
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
