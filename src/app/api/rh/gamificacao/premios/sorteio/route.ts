import { NextResponse } from "next/server";
import { drawAward } from "@/lib/rh/gamificacao/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

/** Sorteia um vencedor entre quem pode ser sorteado no ciclo. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await drawAward(await request.json().catch(() => ({}))));
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
