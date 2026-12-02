import { criarLote, listarLotes } from "@/lib/mala-direta/lotes-server";
import { comAtor, lerJson } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** As malas diretas que o usuário vê (a controladoria, todas; o jurídico, as que pediu e as que têm processos seus). */
export async function GET() {
  return comAtor((ator) => listarLotes(ator));
}

/** Nova mala direta: { modeloId, grupoCliente, situacoes, observacao, anexos }. Tira a foto das pastas do grupo no SIOE. */
export async function POST(request: Request) {
  return comAtor(async (ator) => criarLote(await lerJson(request), ator));
}
