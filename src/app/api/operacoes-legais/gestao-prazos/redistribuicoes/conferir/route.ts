import { hojeEmBrasilia } from "@/lib/audiencias/agenda";
import { conferirComVios } from "@/lib/gestao-prazos/prazos-server";
import { conferirOrientacoes } from "@/lib/gestao-prazos/redistribuicoes-server";
import { comAtor, exigirQueAcompanha } from "@/lib/gestao-prazos/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Confere hoje com a última cópia do VIOS, sem esperar a rotina. Só quem acompanha. */
export async function POST() {
  return comAtor(async (ator) => {
    exigirQueAcompanha(ator);
    const hoje = hojeEmBrasilia();
    await conferirComVios(hoje);
    return conferirOrientacoes(hoje);
  });
}
