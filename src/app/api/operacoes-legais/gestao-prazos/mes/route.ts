import { lerMes } from "@/lib/gestao-prazos/prazos-server";
import { comAtor } from "@/lib/gestao-prazos/server";

export const dynamic = "force-dynamic";

/** Os prazos do mês (?mes=AAAA-MM) para o Excel, uma aba por dia. */
export async function GET(request: Request) {
  return comAtor(() => lerMes(new URL(request.url).searchParams.get("mes")));
}
