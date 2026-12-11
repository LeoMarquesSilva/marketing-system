import { NextResponse } from "next/server";
import { createLabClient, listClients, toLabApiError } from "@/lib/lexnextlab/server";
import { clientInputSchema } from "@/lib/lexnextlab/types";

export const dynamic = "force-dynamic";

/** Clientes do LexNext Lab, com os briefings e as propostas de cada um. */
export async function GET() {
  try {
    return NextResponse.json({ clients: await listClients() });
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}

export async function POST(request: Request) {
  try {
    const parsed = clientInputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos.", code: "INVALID_INPUT" }, { status: 400 });
    }
    return NextResponse.json(await createLabClient(parsed.data), { status: 201 });
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}
