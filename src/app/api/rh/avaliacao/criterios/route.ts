import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { saveCriterion } from "@/lib/rh/avaliacao/server";

export const dynamic = "force-dynamic";


function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}


export async function POST(request: Request) {
  try {
    return NextResponse.json(await saveCriterion(await request.json()));
  } catch (error) {
    return fail(error);
  }
}
