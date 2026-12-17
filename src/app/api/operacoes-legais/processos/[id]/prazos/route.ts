import { ProcessosError } from "@/lib/processos/errors";
import { comAcesso, lerJson } from "@/lib/processos/http";
import { incluirPrazo, listarPrazos, opcoesDePrazo, simularPrazo, tarefasCriadasJunto } from "@/lib/processos/prazos-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Tarefas do processo e as opções (os tipos de cada classe da área no VIOS, usuários, contagem padrão). `?area=` troca a área. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const area = new URL(request.url).searchParams.get("area");
  return comAcesso(async () => ({ prazos: await listarPrazos(id), opcoes: await opcoesDePrazo(id, area) }), { processo: id });
}

/**
 * POST { simular: true, dataIntimacao, dias, contagem?, tarefaId?, area? } calcula o Prazo sem gravar;
 * { criaJunto: true, tarefaId, area? } diz o que o VIOS cria com a Providência ou o Compromisso; sem eles, inclui a tarefa.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return comAcesso(async (ator) => {
    const corpo = await lerJson(request);
    if (corpo.criaJunto === true) {
      if (typeof corpo.tarefaId !== "string" || !corpo.tarefaId) throw new ProcessosError("Escolha a tarefa.", 400);
      return { tarefas: await tarefasCriadasJunto(id, { tarefaId: corpo.tarefaId, area: typeof corpo.area === "string" ? corpo.area : null }) };
    }
    if (corpo.simular === true) {
      if (typeof corpo.dataIntimacao !== "string" || typeof corpo.dias !== "number") throw new ProcessosError("Informe a data da intimação e os dias.", 400);
      return {
        calculo: await simularPrazo(id, {
          dataIntimacao: corpo.dataIntimacao,
          dias: corpo.dias,
          contagem: corpo.contagem === "corridos" || corpo.contagem === "uteis" ? corpo.contagem : null,
          tarefaId: typeof corpo.tarefaId === "string" ? corpo.tarefaId : null,
          area: typeof corpo.area === "string" ? corpo.area : null,
        }),
      };
    }
    const prazo = await incluirPrazo(id, corpo, ator, { origem: "manual", area: typeof corpo.area === "string" ? corpo.area : null });
    return { prazo, prazos: await listarPrazos(id) };
  }, { processo: id });
}
