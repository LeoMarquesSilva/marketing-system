import { lerDia } from "@/lib/gestao-prazos/prazos-server";
import { comAtor } from "@/lib/gestao-prazos/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** FATAIS e D-1 de um dia (?dia=AAAA-MM-DD; sem ele, hoje). */
export async function GET(request: Request) {
  return comAtor((ator) => lerDia(new URL(request.url).searchParams.get("dia"), ator));
}
