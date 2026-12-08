import { listarGrupos, previaDoGrupo } from "@/lib/mala-direta/lotes-server";
import { comAtor, lerJson, texto } from "@/lib/mala-direta/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Os grupos cliente com pasta ativa, suspensa, arquivada provisoriamente ou de ex-cliente (contagem diária do SIOE). */
export async function GET() {
  return comAtor(() => listarGrupos());
}

/** As pastas que entrariam na mala direta: { grupo, situacoes, cnjs? } (cnjs: "Só estes processos"). Não grava nada. */
export async function POST(request: Request) {
  return comAtor(async () => {
    const corpo = await lerJson(request);
    return previaDoGrupo(texto(corpo.grupo, 200), corpo.situacoes, corpo.cnjs);
  });
}
