import { cancelar, consultarJusbrDeNovo, detalheDoLote, incluirProcesso, mudarRota, reabrirConferencia, responder, validar } from "@/lib/mala-direta/lotes-server";
import { enviarAoRobo, registrarProtocoloManual, reenviarComprovante, tirarDaFila } from "@/lib/mala-direta/protocolo-server";
import { MalaDiretaError, comAtor, lerJson } from "@/lib/mala-direta/server";
import { criarPastaDoLote } from "@/lib/mala-direta/sharepoint-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Contexto = { params: Promise<{ id: string }> };

/** A mala direta com todos os processos e quem o usuário é entre os responsáveis. */
export async function GET(_request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor((ator) => detalheDoLote(id, ator));
}

/**
 * Uma ação: { acao: "responder", itens } · { acao: "incluir", busca } · { acao: "reabrir", motivo, itemIds } ·
 * { acao: "validar" } · { acao: "pasta" } (cria ou completa a pasta no SharePoint) · { acao: "cancelar", motivo } ·
 * { acao: "rota", itemId, rota } · { acao: "protocolo", itemId, numero, path } · { acao: "comprovante", itemId } ·
 * { acao: "jusbr", itemIds? } (o robô consulta o Jus.br de novo) · { acao: "robo", modo, itemIds? } (manda ao robô do
 * Jus.br montar o rascunho ou protocolar) · { acao: "tirarDaFila", itemIds? }.
 */
export async function PATCH(request: Request, { params }: Contexto) {
  const { id } = await params;
  return comAtor(async (ator) => {
    const corpo = await lerJson(request);
    switch (corpo.acao) {
      case "responder":
        return responder(id, corpo, ator);
      case "incluir":
        return incluirProcesso(id, corpo, ator);
      case "reabrir":
        return reabrirConferencia(id, corpo, ator);
      case "validar":
        return validar(id, ator);
      case "pasta":
        return criarPastaDoLote(id, ator);
      case "cancelar":
        return cancelar(id, corpo, ator);
      case "rota":
        return mudarRota(id, corpo, ator);
      case "protocolo":
        return registrarProtocoloManual(id, corpo, ator);
      case "comprovante":
        return reenviarComprovante(id, corpo, ator);
      case "jusbr":
        return consultarJusbrDeNovo(id, corpo, ator);
      case "robo":
        return enviarAoRobo(id, corpo, ator);
      case "tirarDaFila":
        return tirarDaFila(id, corpo, ator);
      default:
        throw new MalaDiretaError("Ação desconhecida.", 400);
    }
  });
}
