import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { createPost, getMural } from "@/lib/celebracoes/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

/** Mural de celebrações. */
export async function GET() {
  try {
    return NextResponse.json(await getMural(), { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}

/** Publica uma conquista, aviso ou celebração. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await createPost(await request.json()));
  } catch (error) {
    return fail(error);
  }
}
