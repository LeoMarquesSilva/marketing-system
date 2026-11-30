import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { getHrOverview, createCycle } from "@/lib/rh/avaliacao/server";

export const dynamic = "force-dynamic";


function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}


export async function GET(request: Request) {
  try {
    return NextResponse.json(await getHrOverview(new URL(request.url).searchParams.get("ciclo")));
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  try {
    return NextResponse.json(await createCycle(await request.json()));
  } catch (error) {
    return fail(error);
  }
}
