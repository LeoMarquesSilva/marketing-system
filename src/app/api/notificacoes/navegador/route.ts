import { NextResponse } from "next/server";
import { inscreverNavegador, lerInscricao } from "@/lib/notifications/navegador-server";
import { currentUser } from "@/lib/notifications/server";
import { toRhApiError } from "@/lib/rh/qualifications/server";

export const dynamic = "force-dynamic";

/** Guarda a inscrição deste navegador para os avisos no canto da tela: sempre no nome de quem está logado. */
export async function POST(request: Request) {
  try {
    const { userId } = await currentUser();
    const inscricao = lerInscricao(await request.json().catch(() => null));
    if (!inscricao) return NextResponse.json({ error: "Inscrição do navegador inválida." }, { status: 400 });
    await inscreverNavegador(userId, inscricao, request.headers.get("user-agent"));
    return NextResponse.json({ ok: true });
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
