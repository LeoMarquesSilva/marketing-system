import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { likePost } from "@/lib/celebracoes/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

type Params = { params: Promise<{ id: string }> };

/** Curte ou descurte. */
export async function POST(_request: Request, { params }: Params) {
  try {
    return NextResponse.json(await likePost((await params).id), { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}
