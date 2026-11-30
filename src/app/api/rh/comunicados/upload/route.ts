import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { createImageUpload } from "@/lib/comunicados/server";

export const dynamic = "force-dynamic";

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

/** Link assinado para o navegador subir a arte direto no bucket privado. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await createImageUpload(await request.json()));
  } catch (error) {
    return fail(error);
  }
}
