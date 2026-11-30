import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { getManage, saveSettings } from "@/lib/celebracoes/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

/** Gestão do mural: números, quem não foi celebrado e configurações. */
export async function GET() {
  try {
    return NextResponse.json(await getManage(), { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}

/** Salva as configurações das datas automáticas e do resumo semanal. */
export async function PUT(request: Request) {
  try {
    return NextResponse.json(await saveSettings(await request.json()));
  } catch (error) {
    return fail(error);
  }
}
