import { NextResponse } from "next/server";
import { getTeamPanel } from "@/lib/rh/equipe/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

/** Painel da equipe: o de quem está logado ou, para o RH, o de ?gestor=<id>. */
export async function GET(request: Request) {
  try {
    const gestor = new URL(request.url).searchParams.get("gestor");
    return NextResponse.json(await getTeamPanel(gestor));
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
