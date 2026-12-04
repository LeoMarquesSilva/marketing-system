import type { FichaJusbr } from "./conectores/jusbr-urls.ts";

/**
 * Mala Direta, sondagem do Jus.br (só leitura): o que o Portal de Serviços faria com uma petição neste processo, pelas
 * mesmas regras do código do portal (v1.1.4, lido em 02/12/2026):
 * - o rascunho sai da "fase atual" da ficha (tramitacaoAtual): tribunal, grau, órgão, fonte de dados (idFonteDadosCodex);
 * - sem "permitePeticionar" na fase, o portal não mostra o botão Peticionar;
 * - fonte de dados 2360 ou 2361: "Fonte de dados não permitida";
 * - sem data de distribuição: "Processo não Distribuído";
 * - STJ: a petição termina no sistema do STJ;
 * - TRF2, TRF4 e TRF6, e os tribunais de eproc com fonte de dados de eproc: o portal cria o rascunho e abre o eproc do
 *   tribunal para terminar (ex.: o TJSP com a fonte 2430/2431);
 * - o resto peticiona no próprio portal (PJe, e-SAJ e os outros integrados).
 * Nada aqui grava no portal: o robô só lê a ficha e o que a tela de petição carregaria.
 */

export type SituacaoJusbr = "pode" | "eproc" | "stj" | "nao_permite" | "nao_encontrado" | "erro";

/** Fontes de dados de eproc (idFonteDadosCodex → sistema), do código do portal. */
export const FONTES_EPROC: ReadonlyMap<number, string> = new Map([
  [2285, "TRF2_EPROC_ES"],
  [2284, "TRF2_EPROC_RJ"],
  [2112, "TRF2_EPROC_SG"],
  [2145, "TRF4_RS_EPROC_PG"],
  [2178, "TRF4_PR_EPROC_PG"],
  [2179, "TRF4_SC_EPROC_PG"],
  [2212, "TRF4_EPROC_SG"],
  [2362, "TRF6_EPROC_PG"],
  [2363, "TRF6_EPROC_SG"],
  [2394, "TJRJ_EPROC_PG"],
  [2395, "TJRJ_EPROC_SG"],
  [2278, "TJSC_EPROC_PG"],
  [1789, "TJSC_EPROC_SG"],
  [2298, "STM_EPROC_SG"],
  [2299, "STM_EPROC_PG"],
  [2280, "TJRS_EPROC_PG"],
  [1653, "TJRS_EPROC_SG"],
  [2283, "TNU_EPROC_SG"],
  [2300, "TJTO_EPROC_PG"],
  [1822, "TJTO_EPROC_SG"],
  [2281, "TJMMG_EPROC_PG"],
  [1620, "TJMMG_EPROC_SG"],
  [2430, "TJSP_EPROC_PG"],
  [2431, "TJSP_EPROC_SG"],
  [2309, "TJMRS_EPROC_PG"],
  [1823, "TJMRS_EPROC_SG"],
  [2496, "TJSE_EPROC_PG"],
  [2464, "TJAC_EPROC_PG"],
  [2562, "TJMS_EPROC_PG"],
  [2529, "TJPR_EPROC_PG"],
  [2530, "TJPR_EPROC_SG"],
]);
/** Tribunais em que o portal manda a petição para o eproc (com fonte de dados de eproc). */
export const TRIBUNAIS_EPROC: ReadonlySet<string> = new Set(["STM", "TJRS", "TNU", "CJF", "TJSC", "TJRJ", "TJTO", "TJMMG", "TJSP", "TJMRS", "TJSE", "TJAC", "TJMS", "TJPR"]);
/** TRFs de eproc: a petição termina no eproc, qualquer que seja a fonte. */
export const TRFS_EPROC: ReadonlySet<string> = new Set(["TRF2", "TRF4", "TRF6"]);
/** Fontes de dados em que o portal não deixa peticionar. */
export const FONTES_SEM_PETICAO: ReadonlySet<number> = new Set([2360, 2361]);

interface DistribuicaoJusbr {
  dataHora?: string;
  orgaoJulgador?: { id?: number | string; nome?: string }[];
}

/** O que a sondagem lê de uma tramitação (fase) da ficha. A atual tem "distribuicao"; as outras, "distribuicoes". */
interface FaseJusbr {
  permitePeticionar?: boolean;
  tribunal?: { sigla?: string; jtr?: string; nome?: string; segmento?: string };
  grau?: { sigla?: string; numero?: number | string };
  idFonteDadosCodex?: number;
  idOrigem?: string;
  classe?: { codigo?: number; descricao?: string }[];
  distribuicao?: DistribuicaoJusbr[];
  distribuicoes?: DistribuicaoJusbr[];
  dataHoraAjuizamento?: string;
  valorAcao?: number;
}

export interface ResumoDaFase {
  tribunal: string | null;
  nomeTribunal: string | null;
  segmento: string | null;
  jtr: string | null;
  /** "G1", "G2"… */
  grau: string | null;
  numeroGrau: string | null;
  orgao: string | null;
  idOrgao: string | null;
  codex: number | null;
  idOrigem: string | null;
  classe: string | null;
  codigoClasse: number | null;
  /** Como o portal manda à API de petição: os 14 primeiros dígitos da data e hora da distribuição. */
  dataDistribuicao: number | null;
  ajuizamento: string | null;
  permitePeticionar: boolean;
}

const textoOuNulo = (valor: unknown): string | null => (typeof valor === "string" && valor.trim() ? valor.trim() : typeof valor === "number" ? String(valor) : null);

/** A data de distribuição no formato do portal: Number("20240115103000") a partir de "2024-01-15T10:30:00.000Z". */
export function dataDistribuicaoDoPortal(dataHora: string | undefined | null): number | null {
  const digitos = (dataHora ?? "").replace(/\D/g, "").substring(0, 14);
  return digitos ? Number(digitos) : null;
}

export function resumoDaFase(fase: FaseJusbr, atual: boolean): ResumoDaFase {
  const distribuicao = (atual ? fase.distribuicao : fase.distribuicoes)?.[0];
  const orgao = distribuicao?.orgaoJulgador?.[0];
  return {
    tribunal: textoOuNulo(fase.tribunal?.sigla),
    nomeTribunal: textoOuNulo(fase.tribunal?.nome),
    segmento: textoOuNulo(fase.tribunal?.segmento),
    jtr: textoOuNulo(fase.tribunal?.jtr),
    grau: textoOuNulo(fase.grau?.sigla),
    numeroGrau: textoOuNulo(fase.grau?.numero),
    orgao: textoOuNulo(orgao?.nome),
    idOrgao: textoOuNulo(orgao?.id),
    codex: typeof fase.idFonteDadosCodex === "number" ? fase.idFonteDadosCodex : null,
    idOrigem: textoOuNulo(fase.idOrigem),
    classe: textoOuNulo(fase.classe?.[0]?.descricao),
    codigoClasse: typeof fase.classe?.[0]?.codigo === "number" ? fase.classe[0].codigo : null,
    dataDistribuicao: dataDistribuicaoDoPortal(distribuicao?.dataHora),
    ajuizamento: textoOuNulo(fase.dataHoraAjuizamento),
    permitePeticionar: fase.permitePeticionar === true,
  };
}

export interface ResumoDaFicha {
  atual: ResumoDaFase | null;
  /** As outras fases (outro grau, sistema antigo de um processo migrado). */
  outras: ResumoDaFase[];
  sigilo: number;
  /** Mais de uma ficha para o mesmo número (o portal mostra uma lista). */
  fichas: number;
}

/** A fase atual da primeira ficha com tramitação, que é a que o portal usa para montar o rascunho. */
export function resumoDaFicha(fichas: FichaJusbr[]): ResumoDaFicha {
  const comFase = fichas.find((ficha) => ficha.tramitacaoAtual) ?? fichas[0];
  const atual = comFase?.tramitacaoAtual ? resumoDaFase(comFase.tramitacaoAtual as FaseJusbr, true) : null;
  const outras = (comFase?.tramitacoes ?? []).map((fase) => resumoDaFase(fase as FaseJusbr, false));
  return { atual, outras, sigilo: Math.max(0, ...fichas.map((ficha) => Number(ficha.nivelSigilo ?? 0) || 0)), fichas: fichas.length };
}

export interface Classificacao {
  situacao: Exclude<SituacaoJusbr, "nao_encontrado" | "erro">;
  mensagem: string;
  /** Eproc: o sistema da fonte de dados (ex.: "TJSP_EPROC_PG"). */
  sistema?: string;
}

/** Onde a petição deste processo termina, na ordem em que o portal decide. */
export function classificar(fase: ResumoDaFase): Classificacao {
  const onde = [fase.tribunal, fase.grau, fase.orgao].filter(Boolean).join(" · ");
  if (fase.codex !== null && FONTES_SEM_PETICAO.has(fase.codex)) return { situacao: "nao_permite", mensagem: `O portal recusa esta fonte de dados (${fase.codex}): "Fonte de dados não permitida".` };
  if (!fase.permitePeticionar) return { situacao: "nao_permite", mensagem: `O portal não oferece "Peticionar" neste processo${onde ? ` (${onde})` : ""}.` };
  if (!fase.dataDistribuicao) return { situacao: "nao_permite", mensagem: 'O portal diz "Processo não Distribuído" (a ficha não tem a data de distribuição).' };
  const tribunal = (fase.tribunal ?? "").toUpperCase();
  if (tribunal === "STJ") return { situacao: "stj", mensagem: "A petição termina no sistema do STJ (o portal abre o peticionamento do STJ)." };
  if (TRFS_EPROC.has(tribunal)) return { situacao: "eproc", mensagem: `O portal cria o rascunho e a petição termina no eproc do ${tribunal}.`, sistema: tribunal };
  if (TRIBUNAIS_EPROC.has(tribunal) && fase.codex !== null && FONTES_EPROC.has(fase.codex)) {
    return { situacao: "eproc", mensagem: `O portal cria o rascunho e a petição termina no eproc do ${tribunal}.`, sistema: FONTES_EPROC.get(fase.codex) };
  }
  return { situacao: "pode", mensagem: `O portal peticiona direto${onde ? ` (${onde})` : ""}.` };
}

/**
 * O que a API de petição (GET /v1/peticoes/processo/{n}?dataDistribuicao=) devolveu: só o status e a fase que ela vê,
 * sem as partes (dados pessoais não vão ao Orquestra).
 */
export function resumoDaPeticao(status: number, corpo: unknown): Record<string, unknown> {
  const dados = (corpo as { dadosResposta?: unknown[] } | null)?.dadosResposta;
  const primeiro = Array.isArray(dados) && dados.length ? (dados[0] as FichaJusbr) : null;
  const fase = primeiro?.tramitacaoAtual ? resumoDaFase(primeiro.tramitacaoAtual as FaseJusbr, true) : null;
  return {
    status,
    encontrado: Boolean(primeiro),
    ...(fase ? { tribunal: fase.tribunal, grau: fase.grau, orgao: fase.orgao, codex: fase.codex, permitePeticionar: fase.permitePeticionar, dataDistribuicao: fase.dataDistribuicao } : {}),
  };
}

export interface ResultadoDaSondagem {
  situacao: SituacaoJusbr;
  sondagem: Record<string, unknown>;
}

/** Junta a ficha e a resposta da API de petição no que vai ao Orquestra. */
export function resultadoDaSondagem(fichas: FichaJusbr[], peticao: Record<string, unknown> | null): ResultadoDaSondagem {
  const ficha = resumoDaFicha(fichas);
  if (!ficha.atual) return { situacao: "nao_encontrado", sondagem: { mensagem: "O Jus.br achou o número, mas sem a fase atual do processo.", fichas: ficha.fichas } };
  const { situacao, mensagem, sistema } = classificar(ficha.atual);
  const avisoDaPeticao =
    situacao !== "nao_permite" && peticao && (peticao.status !== 200 || peticao.encontrado === false)
      ? ` A API de petição respondeu ${String(peticao.status)}${peticao.encontrado === false ? " sem o processo" : ""}.`
      : "";
  return {
    situacao,
    sondagem: {
      ...ficha.atual,
      ...(sistema ? { sistema } : {}),
      sigilo: ficha.sigilo,
      fichas: ficha.fichas,
      mensagem: `${mensagem}${ficha.sigilo > 0 ? ` Processo com sigilo (nível ${ficha.sigilo}).` : ""}${avisoDaPeticao}`,
      fases: ficha.outras.map(({ tribunal, grau, orgao, codex, permitePeticionar, dataDistribuicao }) => ({ tribunal, grau, orgao, codex, permitePeticionar, dataDistribuicao })),
      ...(peticao ? { peticao } : {}),
    },
  };
}

/**
 * A lista de tipos de documento do portal (GET /v1/tipo/documento), seja qual for o envelope da resposta. O portal
 * responde { dadosResposta: { content: [...] } } (página dentro do envelope).
 */
export function listaDoCatalogo(corpo: unknown): unknown[] | null {
  if (Array.isArray(corpo)) return corpo;
  const objeto = corpo as Record<string, unknown> | null;
  for (const chave of ["content", "dadosResposta", "itens", "data"]) {
    const valor = objeto?.[chave];
    if (Array.isArray(valor)) return valor as unknown[];
    const dentro = valor && typeof valor === "object" ? (valor as Record<string, unknown>).content : null;
    if (Array.isArray(dentro)) return dentro as unknown[];
  }
  return null;
}
