import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { getForm, saveDraft } from "@/lib/rh/avaliacao/server";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

const tipo = (request: Request) => (new URL(request.url).searchParams.get("tipo") === "gestor" ? "gestor" : "auto");

export async function GET(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    return NextResponse.json(await getForm(id, tipo(request)));
  } catch (error) {
    return fail(error);
  }
}

export async function PUT(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    await saveDraft(id, tipo(request), await request.json());
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
