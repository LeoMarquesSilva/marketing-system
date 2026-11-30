import { NextResponse } from "next/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";
import { createImageUpload, signImage } from "@/lib/celebracoes/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function fail(error: unknown) {
  const apiError = toRhApiError(error);
  return NextResponse.json(apiError.body, { status: apiError.status });
}

/** Link assinado para o navegador subir a foto direto no bucket privado. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await createImageUpload(await request.json()));
  } catch (error) {
    return fail(error);
  }
}

/** Link de leitura da foto recém-enviada, para a prévia do editor. */
export async function GET(request: Request) {
  try {
    return NextResponse.json(await signImage(new URL(request.url).searchParams.get("path") ?? ""), { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}
