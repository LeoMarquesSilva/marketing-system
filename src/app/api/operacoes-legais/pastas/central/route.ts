import { after } from "next/server";
import { comAtor, emSegundoPlano, exigirQueTrata, lerJson } from "@/lib/pastas/server";
import { enviarParaCentral, estadoDaCentral, mudarGravacao, sincronizarComCentral } from "@/lib/pastas/solicitacoes-server";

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

/** Liga ou desliga a gravação do andamento na Central (admin). Corpo: { gravar: boolean }. Ao ligar, grava o que esperava. */
export async function PATCH(request: Request) {
  return comAtor(async (ator) => {
    const corpo = await lerJson(request);
    const central = await mudarGravacao(corpo.gravar === true, ator);
    if (central.gravar) after(emSegundoPlano(() => enviarParaCentral()));
    return { central };
  });
}
