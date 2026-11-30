import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { deleteTag, updateTag } from "@/lib/comunicados/server";

export const dynamic = "force-dynamic";

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

type Params = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    return NextResponse.json({ tags: await updateTag(id, await request.json()) });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { id } = await params;
    return NextResponse.json({ tags: await deleteTag(id) });
  } catch (error) {
    return fail(error);
  }
}
