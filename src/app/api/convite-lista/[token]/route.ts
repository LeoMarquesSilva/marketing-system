import { NextResponse } from "next/server";
import { getListaConfirmados } from "@/lib/festa-lista-server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

/** Confirmados da festa para a organizadora (sem login: o segredo é o link). Só leitura. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    return NextResponse.json(await getListaConfirmados(token), { headers: HEADERS });
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status, headers: HEADERS });
  }
}
