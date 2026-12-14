import { cancelar, consultarJusbrDeNovo, detalheDoLote, incluirProcesso, mudarRota, reabrirConferencia, responder } from "@/lib/mala-direta/lotes-server";
import { enviarAoRobo, registrarProtocoloManual, reenviarComprovante, tirarDaFila, validarEMandarAoRobo } from "@/lib/mala-direta/protocolo-server";
import { buscarReferenciaDeNovo, escolherReferencia } from "@/lib/mala-direta/referencia-server";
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
 * { acao: "validar" } (valida e manda ao robô do Jus.br protocolar) · { acao: "pasta" } (cria ou completa a pasta no SharePoint) · { acao: "cancelar", motivo } ·
 * { acao: "rota", itemId, rota } · { acao: "protocolo", itemId, numero, path } · { acao: "comprovante", itemId } ·
 * { acao: "jusbr", itemIds? } (o robô consulta o Jus.br de novo) · { acao: "robo", itemIds? } (manda de novo ao robô
 * do Jus.br protocolar) · { acao: "tirarDaFila", itemIds? } · { acao: "referencia", itemId, saida } (escolhe a renúncia
 * que a peça cita) · { acao: "buscarReferencia", itemIds? } (o robô procura a última renúncia de novo).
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
        return validarEMandarAoRobo(id, ator);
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
      case "referencia":
        return escolherReferencia(id, corpo, ator);
      case "buscarReferencia":
        return buscarReferenciaDeNovo(id, corpo, ator);
      case "robo":
        return enviarAoRobo(id, corpo, ator);
      case "tirarDaFila":
        return tirarDaFila(id, corpo, ator);
      default:
        throw new MalaDiretaError("Ação desconhecida.", 400);
    }
  });
}
