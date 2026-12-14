import { lerCandidatas } from "@/lib/gestao-prazos/redistribuicoes-server";
import { comAtor } from "@/lib/gestao-prazos/server";

export const dynamic = "force-dynamic";

/** Enviar e Revisar abertos, para escolher o que redistribuir. Só quem acompanha. */
export async function GET() {
  return comAtor(lerCandidatas);
}
