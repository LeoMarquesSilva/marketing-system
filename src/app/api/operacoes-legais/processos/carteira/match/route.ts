import { comAcesso } from "@/lib/processos/http";
import { carregarMatch } from "@/lib/processos/rec-credito-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET — os devedores da Rec. Crédito com mais de um processo: onde já foram citados e os endereços de todos eles. */
export async function GET() {
  return comAcesso(async () => ({ devedores: await carregarMatch() }));
}
