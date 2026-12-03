import { comAtor, exigirQueTrata } from "@/lib/pastas/server";
import { estadoDaCentral, sincronizarComCentral } from "@/lib/pastas/solicitacoes-server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** "Atualizar": lê a Central do SharePoint na hora (o cadastro). */
export async function POST() {
  return comAtor(async (ator) => {
    exigirQueTrata(ator);
    const leitura = await sincronizarComCentral({ forcar: true });
    return { leitura, central: await estadoDaCentral() };
  });
}

