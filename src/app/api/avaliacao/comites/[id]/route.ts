import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { getCommittee, setCommitteeStatus } from "@/lib/rh/avaliacao/server";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}


export async function GET(_request: Request, { params }: Params) {
  try {
    const { id } = await params;
    return NextResponse.json(await getCommittee(id));
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const body = (await request.json()) as { status?: string };
    await setCommitteeStatus(id, body.status === "aberto" ? "aberto" : "encerrado");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
