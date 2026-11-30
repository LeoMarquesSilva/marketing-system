import { NextResponse } from "next/server";
import { giveKudos } from "@/lib/rh/gamificacao/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

/** Dar pontos a um colega (cota do ciclo, valor CIVIL e mensagem). */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await giveKudos(await request.json().catch(() => ({}))));
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
