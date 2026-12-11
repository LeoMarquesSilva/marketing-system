import { NextResponse } from "next/server";
import { createProposal, listProposals, toLabApiError } from "@/lib/lexnextlab/server";
import { proposalInputSchema } from "@/lib/lexnextlab/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ proposals: await listProposals() });
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}

export async function POST(request: Request) {
  try {
    const parsed = proposalInputSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos.", code: "INVALID_INPUT" }, { status: 400 });
    }
    return NextResponse.json(await createProposal(parsed.data), { status: 201 });
  } catch (error) {
    const { status, body } = toLabApiError(error);
    return NextResponse.json(body, { status });
  }
}
