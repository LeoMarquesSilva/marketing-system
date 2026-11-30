import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { likeComment, removeComment } from "@/lib/celebracoes/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

type Params = { params: Promise<{ id: string }> };

/** Curte ou descurte uma mensagem. */
export async function PUT(_request: Request, { params }: Params) {
  try {
    return NextResponse.json(await likeComment((await params).id), { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}

/** Apaga a mensagem (quem escreveu ou admin). */
export async function DELETE(_request: Request, { params }: Params) {
  try {
    return NextResponse.json(await removeComment((await params).id), { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}
