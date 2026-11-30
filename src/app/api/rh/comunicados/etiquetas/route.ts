import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { createTag } from "@/lib/comunicados/server";

export const dynamic = "force-dynamic";

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

export async function POST(request: Request) {
  try {
    return NextResponse.json({ tags: await createTag(await request.json()) });
  } catch (error) {
    return fail(error);
  }
}
