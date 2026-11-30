import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { signImage } from "@/lib/comunicados/server";

export const dynamic = "force-dynamic";

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

/** Link de leitura da arte recém-enviada (prévia do editor). */
export async function GET(request: Request) {
  try {
    return NextResponse.json(await signImage(new URL(request.url).searchParams.get("path") ?? ""));
  } catch (error) {
    return fail(error);
  }
}
