import {
  acompanharEnviosDaEntrada,
  alterarItem,
  classificarEntrada,
  partesDoClienteNaEntrada,
  completarCapasDaEntrada,
  confirmarArea,
  detalharEntrada,
  enviarItemAoRobo,
  pedirAutosDaEntrada,
} from "@/lib/processos/entrada-server";
import { acoesDaEntrada, lerEntrada, limparPrazosRepetidos } from "@/lib/processos/entrada-leitura-server";
import { ProcessosError } from "@/lib/processos/errors";
import { comAcesso, lerJson } from "@/lib/processos/http";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const UUID = /^[0-9a-f-]{36}$/i;
const ids = (valor: unknown): string[] | null =>
  Array.isArray(valor) ? valor.filter((id): id is string => typeof id === "string" && UUID.test(id)).slice(0, 500) : null;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return comAcesso(async () => {
    // Antes de mostrar, traz o andamento do robô (abertura e agendamentos) da Central de Solicitações.
    await acompanharEnviosDaEntrada(id).catch((erro: unknown) => console.error("[processos] envios da entrada:", erro instanceof Error ? erro.message : erro));
    return { entrada: await detalharEntrada(id) };
  });
}

/**
 * POST { acao, ... }:
 * - capas: completa a capa pelo DataJud e reaplica a regra da área (uma rodada; repetir enquanto houver restantes);
 * - classificar: reaplica as regras de área;
 * - autos { itens? }: pede os autos ao robô;
 * - ler { itens? }: leitura de entrada pela IA (campos e prazos em curso);
 * - area { itens, area? }: confirma a área (a sugerida ou a escolhida);
 * - item { item, situacao?, pendencia?, polo? };
 * - enviar { itens, acao? }: manda ao robô de agendamento (abertura da pasta + prazos aceitos), linha a linha.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return comAcesso(async (ator) => {
    const corpo = await lerJson(request);
    const itens = ids(corpo.itens);
    switch (corpo.acao) {
      case "capas":
        return { resultado: await completarCapasDaEntrada(id) };
      case "classificar":
        return { resultado: await classificarEntrada(id) };
      case "prazos-repetidos":
        return { resultado: await limparPrazosRepetidos(id) };
      case "acoes":
        return { resultado: await acoesDaEntrada(id) };
      case "partes":
        return { resultado: await partesDoClienteNaEntrada(id, ator) };
      case "autos":
        return { resultado: await pedirAutosDaEntrada(id, itens, ator) };
      case "ler":
        return { resultado: await lerEntrada(id, itens) };
      case "area":
        if (!itens?.length) throw new ProcessosError("Escolha as linhas.", 400);
        return { resultado: await confirmarArea(itens, typeof corpo.area === "string" && corpo.area ? corpo.area : null, ator) };
      case "item": {
        const item = typeof corpo.item === "string" && UUID.test(corpo.item) ? corpo.item : null;
        if (!item) throw new ProcessosError("Linha inválida.", 400);
        await alterarItem(item, { situacao: corpo.situacao, pendencia: corpo.pendencia, polo: corpo.polo });
        return { ok: true };
      }
      case "enviar": {
        if (!itens?.length) throw new ProcessosError("Escolha as linhas.", 400);
        const resultados: { item: string; situacao: string; erro: string | null }[] = [];
        const inicio = Date.now();
        for (const item of itens) {
          if (Date.now() - inicio > 240_000) break;
          try {
            const envio = await enviarItemAoRobo(item, ator, { acao: typeof corpo.tipoAcao === "string" ? corpo.tipoAcao : null });
            resultados.push({ item, situacao: envio.situacao, erro: envio.erro ?? null });
          } catch (erro) {
            resultados.push({ item, situacao: "erro", erro: erro instanceof Error ? erro.message : String(erro) });
          }
        }
        return { resultado: resultados };
      }
      default:
        throw new ProcessosError("Ação desconhecida.", 400);
    }
  });
}
