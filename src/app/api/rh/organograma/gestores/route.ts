import { NextResponse } from "next/server";
import { getManagerTree } from "@/lib/rh/desligamentos/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

/** Organograma por gestor direto ("quem responde a quem"). */
export async function GET() {
  try {
    return NextResponse.json(await getManagerTree());
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
