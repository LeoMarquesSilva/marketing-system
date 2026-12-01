import { mudarRobo, roboLigado } from "@/lib/pastas/pedido-server";
import { comAtor, lerJson } from "@/lib/pastas/server";

export const dynamic = "force-dynamic";

/** Se os pedidos novos vão sozinhos ao robô. */
export async function GET() {
  return comAtor(async () => ({ ligado: await roboLigado() }));
}

/** Liga ou desliga o envio automático ao robô (admin). Corpo: { ligado: boolean }. */
export async function PATCH(request: Request) {
  return comAtor(async (ator) => ({ ligado: await mudarRobo((await lerJson(request)).ligado === true, ator) }));
}
