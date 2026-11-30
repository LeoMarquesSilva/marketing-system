import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { runAction } from "@/lib/comunicados/server";

export const dynamic = "force-dynamic";

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const body = (await request.json().catch(() => null)) as { acao?: string } | null;
    return NextResponse.json(await runAction(id, body?.acao));
  } catch (error) {
    return fail(error);
  }
}
