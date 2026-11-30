import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { deletePost, getPost, updatePost } from "@/lib/celebracoes/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

type Params = { params: Promise<{ id: string }> };

/** Detalhe do post: curtidas, elogios e mensagens. */
export async function GET(_request: Request, { params }: Params) {
  try {
    return NextResponse.json(await getPost((await params).id), { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}

export async function PUT(request: Request, { params }: Params) {
  try {
    return NextResponse.json(await updatePost((await params).id, await request.json()));
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    return NextResponse.json(await deletePost((await params).id));
  } catch (error) {
    return fail(error);
  }
}
