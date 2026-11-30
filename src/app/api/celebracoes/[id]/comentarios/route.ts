import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { commentPost } from "@/lib/celebracoes/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

type Params = { params: Promise<{ id: string }> };

/** Publica uma mensagem (com as pessoas marcadas). */
export async function POST(request: Request, { params }: Params) {
  try {
    return NextResponse.json(await commentPost((await params).id, await request.json()), { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}
