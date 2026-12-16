import {
  acompanharEnviosDaEntrada,
  alterarItem,
  classificarEntrada,
  partesDoClienteNaEntrada,
  completarCapasDaEntrada,
  conferenciaDaLinha,
  conferirEMandarAoRobo,
  confirmarArea,
  definirGrupoDaEntrada,
  definirResponsaveisDaArea,
  grupoDaEntrada,
  detalharEntrada,
  responsaveisDaEntrada,
  type EscolhasDaLinha,
  enviarItemAoRobo,
  pedirAutosDaEntrada,
} from "@/lib/processos/entrada-server";
import { acoesDaEntrada, lerEntrada, limparPrazosRepetidos } from "@/lib/processos/entrada-leitura-server";
import { ProcessosError } from "@/lib/processos/errors";
import { comAcesso, lerJson } from "@/lib/processos/http";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const UUID = /^[0-9a-f-]{36}$/i;
const textoOuNulo = (valor: unknown, maximo = 300): string | null => (typeof valor === "string" && valor.trim() ? valor.trim().slice(0, maximo) : null);

/** O que a pessoa conferiu na linha: cliente, ação, responsáveis e campos da capa preenchidos à mão. */
function escolhasDoCorpo(corpo: Record<string, unknown>): EscolhasDaLinha {
  const capa = corpo.capa && typeof corpo.capa === "object" && !Array.isArray(corpo.capa) ? (corpo.capa as Record<string, unknown>) : {};
  return {
    cliente: textoOuNulo(corpo.cliente),
    acao: textoOuNulo(corpo.tipoAcao),
    responsavel: textoOuNulo(corpo.responsavel),
    revisor: textoOuNulo(corpo.revisor),
    conferidoNoVios: corpo.conferidoNoVios === true,
    aprovar: Array.isArray(corpo.aprovar) ? corpo.aprovar.filter((id): id is string => typeof id === "string" && UUID.test(id)).slice(0, 300) : [],
    vinculo: (() => {
      const vinculo = corpo.vinculo && typeof corpo.vinculo === "object" && !Array.isArray(corpo.vinculo) ? (corpo.vinculo as Record<string, unknown>) : null;
      if (!vinculo) return null;
      const principal = textoOuNulo(vinculo.principal, 40);
      const tipo = textoOuNulo(vinculo.tipo, 40);
      return principal && tipo ? { principal, tipo, subtipo: textoOuNulo(vinculo.subtipo, 120) } : null;
    })(),
    capa: Object.fromEntries(
      Object.entries(capa)
        .map(([chave, valor]) => [chave, textoOuNulo(valor, 2000)])
        .filter((par): par is [string, string] => Boolean(par[1]))
    ),
  };
}
const ids = (valor: unknown): string[] | null =>
  Array.isArray(valor) ? valor.filter((id): id is string => typeof id === "string" && UUID.test(id)).slice(0, 500) : null;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return comAcesso(async () => {
    // Antes de mostrar, traz o andamento do robô (abertura e agendamentos) direto da fila dele.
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
 * - enviar { itens, acao? }: manda direto ao robô (abertura da pasta + prazos aceitos), linha a linha;
 * - responsaveis-ler: o advogado responsável e o revisor de cada área (o definido e o sugerido) e o grupo do cliente;
 * - grupo { grupo }: o grupo do cliente no VIOS (da entrada e dos processos dela sem pasta);
 * - responsaveis { area, responsavel, revisor }: define os dois de uma vez para os processos da área sem pasta;
 * - conferencia { item, cliente?, tipoAcao?, responsavel?, revisor?, capa?, esperarDataJud? }: a capa que a pasta teria,
 *   sem gravar nada (esperarDataJud: espera o DataJud até ele responder, para a Matéria e o sistema do tribunal);
 * - conferir { item, ... }: grava o pré-cadastro, marca a linha como conferida e manda ao robô.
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
      case "responsaveis-ler": {
        const [areas, grupo] = await Promise.all([responsaveisDaEntrada(id), grupoDaEntrada(id)]);
        return { areas, ...grupo };
      }
      case "grupo": {
        const grupo = textoOuNulo(corpo.grupo, 200);
        if (!grupo) throw new ProcessosError("Escolha o grupo.", 400);
        return { resultado: await definirGrupoDaEntrada(id, grupo, ator) };
      }
      case "responsaveis": {
        const area = textoOuNulo(corpo.area, 100);
        if (!area) throw new ProcessosError("Escolha a área.", 400);
        // Uma pessoa (`responsavel`) ou várias (`responsaveis`, a carteira repartida igualmente entre elas).
        const lista = Array.isArray(corpo.responsaveis) ? corpo.responsaveis : [corpo.responsavel];
        const responsaveis = lista.map((nome) => textoOuNulo(nome)).filter((nome): nome is string => Boolean(nome));
        return { resultado: await definirResponsaveisDaArea(id, area, { responsaveis, revisor: textoOuNulo(corpo.revisor), rodizio: corpo.rodizio === true }, ator) };
      }
      case "conferencia":
      case "conferir": {
        const item = typeof corpo.item === "string" && UUID.test(corpo.item) ? corpo.item : null;
        if (!item) throw new ProcessosError("Linha inválida.", 400);
        return corpo.acao === "conferencia"
          ? { conferencia: await conferenciaDaLinha(item, escolhasDoCorpo(corpo), ator, { esperarDataJud: corpo.esperarDataJud === true }) }
          : { envio: await conferirEMandarAoRobo(item, escolhasDoCorpo(corpo), ator) };
      }
      case "enviar": {
        if (!itens?.length) throw new ProcessosError("Escolha as linhas.", 400);
        const resultados: { item: string; situacao: string; erro: string | null }[] = [];
        const inicio = Date.now();
        for (const item of itens) {
          if (Date.now() - inicio > 240_000) break;
          try {
            const envio = await enviarItemAoRobo(item, ator, { acao: typeof corpo.tipoAcao === "string" ? corpo.tipoAcao : null, emLote: true });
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
