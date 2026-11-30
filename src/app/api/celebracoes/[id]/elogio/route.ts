import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { praisePost } from "@/lib/celebracoes/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

type Params = { params: Promise<{ id: string }> };

/** Dá ou tira um elogio (valor CIVIL). */
export async function POST(request: Request, { params }: Params) {
  try {
    return NextResponse.json(await praisePost((await params).id, await request.json()), { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}
