import { setTimeout as dormir } from "node:timers/promises";
import type { Config } from "./config.ts";
import type { ConectorJusbr } from "./conectores/jusbr.ts";
import { EsperaEsgotada, FalhaDoConector, type Ambiente } from "./conectores/tipos.ts";
import { listaDoCatalogo, resultadoDaSondagem, resumoDaFicha, resumoDaPeticao, type ResultadoDaSondagem } from "./peticoes-jusbr.ts";
import { mapaQueCabe, type MapaDosTribunais } from "./tribunais-jusbr.ts";

/**
 * Mala Direta (Operações Legais do Orquestra), pelo lado do robô do Jus.br: com a fila de autos vazia, ele pede os
 * processos das malas diretas em andamento e consulta cada um no Portal de Serviços, SÓ LENDO (ficha do processo e a
 * tela de petição). Diz ao Orquestra se a petição sai direto no portal, termina no eproc ou no STJ, ou se o portal não
 * deixa. Não cria rascunho nem protocola: isso é outra etapa, com autorização própria.
 *
 * Rotas: POST /api/robos/peticoes/proximos e /api/robos/peticoes/sondagem (mesmo token do robô de autos).
 */

export interface ProcessoParaSondar {
  id: string;
  cnj: string;
}

export interface ArquivoDoProtocolo {
  nome: string;
  /** Link assinado do Orquestra (vale 10 min): baixar logo. */
  url: string;
}

/** Um processo que a controladoria mandou ao robô (rota /protocolo/proximo), já reservado para ele. */
export interface ProtocoloPedido {
  id: string;
  loteId: string;
  numeroLote: number;
  cnj: string;
  /** rascunho: monta a petição no Jus.br e para · protocolar: protocola e traz o recibo. */
  modo: "rascunho" | "protocolar";
  /** Rascunho criado numa volta anterior: conferir a situação dele antes de qualquer coisa. */
  peticaoIdJusbr: string | null;
  tipo: string;
  modeloNome: string;
  clientePeca: string | null;
  peca: ArquivoDoProtocolo;
  anexos: ArquivoDoProtocolo[];
  tentativas: number;
}

export type EtapaDoProtocolo = "rascunho_criado" | "rascunho" | "protocolada" | "adiar" | "erro";

export interface PassoDoProtocolo {
  id: string;
  etapa: EtapaDoProtocolo;
  peticaoId?: string;
  numero?: string;
  protocoladoEm?: string;
  /** O recibo em PDF, em base64. */
  recibo?: string;
  mensagem?: string;
  detalhe?: Record<string, unknown>;
}

/** O Orquestra ainda não tem as rotas da Mala Direta (versão antiga no ar): o robô deixa a sondagem de lado. */
export class SemMalaDireta extends Error {}

export class FilaDePeticoes {
  constructor(private readonly config: Config) {}

  private async chamar<T>(caminho: string, corpo: unknown): Promise<T> {
    const resposta = await fetch(`${this.config.orqestraiUrl}/api/robos/peticoes${caminho}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(60_000),
    });
    if (resposta.status === 404) throw new SemMalaDireta("O ORQESTRAI ainda não tem a Mala Direta.");
    const dados = (await resposta.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!resposta.ok || !dados) throw new Error(`ORQESTRAI respondeu ${resposta.status}: ${dados?.error ?? "sem detalhe"}`);
    return dados;
  }

  async proximos(): Promise<ProcessoParaSondar[]> {
    return (await this.chamar<{ itens: ProcessoParaSondar[] }>("/proximos", { robo: this.config.nome })).itens ?? [];
  }

  async gravar(resultados: ({ id: string } & ResultadoDaSondagem)[], catalogo?: unknown[]): Promise<void> {
    await this.chamar("/sondagem", { robo: this.config.nome, resultados, ...(catalogo?.length ? { catalogo } : {}) });
  }

  /** O mapa dos tribunais (tribunais-jusbr.ts): vai junto de uma sondagem vazia, para o bucket do Orquestra. */
  async gravarMapa(mapa: MapaDosTribunais): Promise<void> {
    await this.chamar("/sondagem", { robo: this.config.nome, resultados: [], tribunais: mapaQueCabe(mapa) });
  }

  /** O próximo processo que a controladoria mandou ao robô (null: nada na fila). */
  async proximoProtocolo(): Promise<ProtocoloPedido | null> {
    return (await this.chamar<{ item: ProtocoloPedido | null }>("/protocolo/proximo", { robo: this.config.nome })).item ?? null;
  }

  /** Conta um passo do protocolo ao Orquestra; devolve a situação em que o processo ficou. */
  async contarProtocolo(passo: PassoDoProtocolo): Promise<string> {
    return (await this.chamar<{ status: string }>("/protocolo", { robo: this.config.nome, ...passo })).status;
  }
}

/** Intervalo entre dois processos: o Jus.br é um serviço nacional e o robô não deve martelar. */
const INTERVALO_MS = 3_000;

/** Um processo: a ficha e, se o portal deixaria peticionar, o que a tela de petição carregaria. */
export async function sondarProcesso(ambiente: Ambiente, jusbr: ConectorJusbr, cnj: string): Promise<ResultadoDaSondagem & { digitos?: string }> {
  const { digitos, status, fichas } = await jusbr.fichaComStatus(ambiente, cnj);
  if (status !== 200 || !fichas.length) {
    return {
      situacao: "nao_encontrado",
      sondagem: {
        status,
        mensagem:
          status === 403
            ? "O Jus.br negou o acesso a este processo (sigilo ou limite de consultas)."
            : "O Jus.br não achou o processo (tribunal ou sistema ainda não integrado, ou processo sigiloso).",
      },
    };
  }
  const fase = resumoDaFicha(fichas).atual;
  let peticao: Record<string, unknown> | null = null;
  if (fase?.permitePeticionar && fase.dataDistribuicao) {
    const { status: statusPeticao, corpo } = await jusbr.lerDaApi(ambiente, digitos, `/v1/peticoes/processo/${digitos}?dataDistribuicao=${fase.dataDistribuicao}`);
    peticao = resumoDaPeticao(statusPeticao, corpo);
  }
  return { ...resultadoDaSondagem(fichas, peticao), digitos };
}

/**
 * Consulta os processos e devolve o resultado ao Orquestra. Falha de um processo vira "erro" (o Orquestra tenta de
 * novo depois); login que precisa de pessoa (EsperaEsgotada) interrompe a rodada e sobe para quem chamou.
 * `catalogo`: manda também a lista de tipos de documento do portal (uma vez por dia basta).
 */
export async function sondarPeticoes(
  ambiente: Ambiente,
  jusbr: ConectorJusbr,
  fila: FilaDePeticoes,
  itens: ProcessoParaSondar[],
  catalogo: boolean
): Promise<{ resultados: Record<string, number>; catalogoEnviado: boolean; digitosValidos: string | null }> {
  const resultados: ({ id: string } & ResultadoDaSondagem)[] = [];
  const contagem: Record<string, number> = {};
  let digitosValidos: string | null = null;
  for (const item of itens) {
    await ambiente.sinalDeVida?.();
    let resultado: ResultadoDaSondagem;
    try {
      const { digitos, ...lido } = await sondarProcesso(ambiente, jusbr, item.cnj);
      if (digitos && lido.situacao !== "nao_encontrado") digitosValidos ??= digitos;
      resultado = lido;
    } catch (erro) {
      if (erro instanceof EsperaEsgotada) {
        // Ninguém resolveu o login: o que já foi lido vai ao Orquestra; o resto volta à fila quando a reserva vencer.
        if (resultados.length) await fila.gravar(resultados).catch(() => undefined);
        throw erro;
      }
      const mensagem = erro instanceof FalhaDoConector ? erro.message : `Falha inesperada: ${erro instanceof Error ? erro.message.split("\n")[0].slice(0, 200) : String(erro).slice(0, 200)}`;
      resultado = { situacao: "erro", sondagem: { mensagem } };
    }
    resultados.push({ id: item.id, ...resultado });
    contagem[resultado.situacao] = (contagem[resultado.situacao] ?? 0) + 1;
    await dormir(INTERVALO_MS);
  }
  let lista: unknown[] | null = null;
  if (catalogo && digitosValidos) {
    try {
      const { corpo } = await jusbr.lerDaApi(ambiente, digitosValidos, "/v1/tipo/documento?size=1000");
      lista = listaDoCatalogo(corpo);
    } catch (erro) {
      ambiente.registrar(`Mala Direta: a lista de tipos de documento do Jus.br não veio (${erro instanceof Error ? erro.message.split("\n")[0].slice(0, 120) : "erro"}).`);
    }
  }
  await fila.gravar(resultados, lista ?? undefined);
  return { resultados: contagem, catalogoEnviado: Boolean(lista?.length), digitosValidos };
}
