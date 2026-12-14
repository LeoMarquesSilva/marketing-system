import { lerMesDeRedistribuicoes } from "@/lib/gestao-prazos/redistribuicoes-server";
import { comAtor } from "@/lib/gestao-prazos/server";

export const dynamic = "force-dynamic";

/** O mês inteiro, para o Excel (?mes=AAAA-MM). */
export async function GET(request: Request) {
  return comAtor(() => lerMesDeRedistribuicoes(new URL(request.url).searchParams.get("mes")));
}
