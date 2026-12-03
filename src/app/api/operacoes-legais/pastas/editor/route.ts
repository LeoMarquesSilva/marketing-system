import { dadosDoEditor } from "@/lib/pastas/pedido-server";
import { comAtor } from "@/lib/pastas/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Os dados do editor de tarefas da Vistagem para um pedido: ?escritorio=&processo=&data= (e &pedido= ao editar ou
 * corrigir, com as tarefas que ele já tem). Diz também se o processo já tem pasta no VIOS.
 */
export async function GET(request: Request) {
  const busca = new URL(request.url).searchParams;
  return comAtor((ator) =>
    dadosDoEditor(
      {
        escritorio: busca.get("escritorio")?.trim() ?? "",
        processo: busca.get("processo")?.trim() ?? "",
        dataReferencia: /^\d{4}-\d{2}-\d{2}$/.test(busca.get("data") ?? "") ? busca.get("data") : null,
        pedidoId: busca.get("pedido")?.trim() || null,
      },
      ator
    )
  );
}
