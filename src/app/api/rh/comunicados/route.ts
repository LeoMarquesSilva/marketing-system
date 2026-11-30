import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { getManageOverview, saveAnnouncement } from "@/lib/comunicados/server";

export const dynamic = "force-dynamic";

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

export async function GET() {
  try {
    return NextResponse.json(await getManageOverview());
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  try {
    return NextResponse.json(await saveAnnouncement(await request.json()));
  } catch (error) {
    return fail(error);
  }
}
