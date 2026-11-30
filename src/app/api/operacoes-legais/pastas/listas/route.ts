import { comAtor } from "@/lib/pastas/server";
import { listasDoFormulario } from "@/lib/pastas/solicitacoes-server";

export const dynamic = "force-dynamic";

/** As listas do formulário: as opções da própria Central (tipo de ação, cliente, área) e os usuários do VIOS. */
export async function GET() {
  return comAtor(() => listasDoFormulario());
}
