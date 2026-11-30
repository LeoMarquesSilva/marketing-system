import { NextResponse } from "next/server";
import { getPersonDetail } from "@/lib/rh/equipe/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

/** Ficha da pessoa: sinais, linha do tempo e as anotações de quem está vendo. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const gestor = new URL(request.url).searchParams.get("gestor");
    return NextResponse.json(await getPersonDetail(id, gestor));
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
