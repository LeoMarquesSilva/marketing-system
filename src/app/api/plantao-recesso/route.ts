import { NextResponse } from "next/server";
import { saveTeamDuty } from "@/lib/plantao-recesso/server";
import { RhHttpError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

/** O gestor informa (ou corrige) quem da equipe responde pelo plantão do recesso. */
export async function PUT(request: Request) {
  try {
    const duty = await saveTeamDuty(await request.json().catch(() => null));
    return NextResponse.json(duty, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof RhHttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[plantao-recesso]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Não foi possível salvar o plantão." }, { status: 500 });
  }
}
