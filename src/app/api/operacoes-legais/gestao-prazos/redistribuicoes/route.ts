import { lerRedistribuicoes, redistribuir } from "@/lib/gestao-prazos/redistribuicoes-server";
import { comAtor, corpoDe } from "@/lib/gestao-prazos/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Redistribuições, tarefas de 24 horas e revisões de um dia (?dia=AAAA-MM-DD; sem ele, hoje). */
export async function GET(request: Request) {
  return comAtor((ator) => lerRedistribuicoes(new URL(request.url).searchParams.get("dia"), ator));
}

/** Redistribui: { itens: [{ ci, responsavel, novoResponsavel, novaData }] }. Só quem acompanha. */
export async function POST(request: Request) {
  return comAtor(async (ator) => redistribuir(await corpoDe(request), ator));
}
