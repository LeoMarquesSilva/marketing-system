import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { saveCommittee } from "@/lib/rh/avaliacao/server";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}


export async function POST(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    return NextResponse.json(await saveCommittee(id, null, await request.json()));
  } catch (error) {
    return fail(error);
  }
}
