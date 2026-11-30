import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { registerClick } from "@/lib/comunicados/server";

export const dynamic = "force-dynamic";

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

type Params = { params: Promise<{ id: string }> };

/** Clique no botão de ação (o navegador segue para o destino sem esperar a resposta). */
export async function POST(_request: Request, { params }: Params) {
  try {
    const { id } = await params;
    return NextResponse.json(await registerClick(id));
  } catch (error) {
    return fail(error);
  }
}
