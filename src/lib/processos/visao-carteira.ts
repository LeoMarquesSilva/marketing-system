import type { ProcessoResumo } from "./types";

/**
 * Visão da carteira de processos do escritório: filtros por área, fase, situação, grupo, responsável e UF, e as contagens
 * de cada um. As contagens de uma dimensão usam todos os filtros menos o dela (filtro cruzado): na barra de fases aparecem
 * as fases dos processos da área escolhida, e clicar numa fase não faz as outras sumirem. Sem tela, para testar.
 */

export const DIMENSOES = ["area", "fase", "situacao", "grupo", "responsavel", "uf"] as const;
export type Dimensao = (typeof DIMENSOES)[number];

export interface FiltrosDaCarteira {
  busca: string;
  /** Valores escolhidos em cada dimensão, pela chave normalizada (vazio = todos). */
  area: string[];
  fase: string[];
  situacao: string[];
  grupo: string[];
  responsavel: string[];
  uf: string[];
}

export const FILTROS_VAZIOS: FiltrosDaCarteira = { busca: "", area: [], fase: [], situacao: [], grupo: [], responsavel: [], uf: [] };

export const ROTULO_VAZIO: Record<Dimensao, string> = {
  area: "Sem área",
  fase: "Fase não informada",
  situacao: "Situação não informada",
  grupo: "Sem grupo",
  responsavel: "Sem responsável",
  uf: "UF não informada",
};

const VAZIO = "-";

/** Chave para juntar o que só muda em caixa, acento ou espaço ("Arquivado Definitivamente" = "Arquivado definitivamente"). */
export function chaveDoTexto(texto: string | null | undefined): string {
  const limpo = (texto ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  return limpo || VAZIO;
}

function valorDe(processo: ProcessoResumo, dimensao: Dimensao): string | null {
  switch (dimensao) {
    case "area":
      return processo.area;
    case "fase":
      return processo.fase;
    case "situacao":
      return processo.situacao;
    case "grupo":
      return processo.grupoCliente;
    case "responsavel":
      return processo.advogadoResponsavel;
    case "uf":
      return processo.uf;
  }
}

export const chaveDe = (processo: ProcessoResumo, dimensao: Dimensao) => chaveDoTexto(valorDe(processo, dimensao));

/** Processo ativo (ou suspenso, que continua na carteira); arquivado e encerrado não. */
export function ehAtivo(processo: Pick<ProcessoResumo, "situacao">): boolean {
  return /^(ativo|suspens)/i.test((processo.situacao ?? "").trim());
}

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function passaNaBusca(processo: ProcessoResumo, busca: string): boolean {
  const termo = semAcento(busca.trim());
  if (!termo) return true;
  const digitos = busca.replace(/\D/g, "");
  if (digitos.length >= 4 && ((processo.cnj ?? "").replace(/\D/g, "").includes(digitos) || (processo.ci ?? "").includes(digitos))) return true;
  return [processo.parteAtiva, processo.partePassiva, processo.cliente, processo.grupoCliente, processo.acao, processo.comarca].some((campo) => campo && semAcento(campo).includes(termo));
}

/**
 * O número digitado na busca, com ou sem máscara: o CNJ (20 dígitos, com pontos, traços, espaços ou "nº") ou a
 * CI do VIOS (só dígitos, até 8). Texto com letras ou número pela metade não é número: a busca segue como filtro.
 */
export function numeroDaBusca(texto: string): { cnj: string } | { ci: string } | null {
  const limpo = texto.trim().replace(/^(n[º°o.]*|cnj|ci)\s*:?\s*/i, "");
  if (!limpo || /[a-z]/i.test(limpo)) return null;
  const digitos = limpo.replace(/\D/g, "");
  if (digitos.length === 20) return { cnj: digitos };
  if (/^\d{1,8}$/.test(limpo)) return { ci: limpo };
  return null;
}

/** O processo do número digitado (CNJ completo ou CI), para abrir a ficha direto; nulo sem um único processo. */
export function processoDoNumero<T extends { cnj: string | null; ci: string | null }>(processos: T[], texto: string): T | null {
  const numero = numeroDaBusca(texto);
  if (!numero) return null;
  const achados =
    "cnj" in numero
      ? processos.filter((processo) => (processo.cnj ?? "").replace(/\D/g, "") === numero.cnj)
      : processos.filter((processo) => (processo.ci ?? "").trim() === numero.ci);
  return achados.length === 1 ? achados[0] : null;
}

/** Os processos que passam nos filtros; `menos` ignora o filtro de uma dimensão (para as contagens dela). */
export function filtrarCarteira(processos: ProcessoResumo[], filtros: FiltrosDaCarteira, menos?: Dimensao): ProcessoResumo[] {
  return processos.filter((processo) => {
    for (const dimensao of DIMENSOES) {
      if (dimensao === menos) continue;
      const escolhidos = filtros[dimensao];
      if (escolhidos.length && !escolhidos.includes(chaveDe(processo, dimensao))) return false;
    }
    return passaNaBusca(processo, filtros.busca);
  });
}

export interface FatiaDaCarteira {
  chave: string;
  rotulo: string;
  total: number;
  ativos: number;
}

/**
 * Quantos processos há em cada valor de uma dimensão, com os demais filtros aplicados, do maior para o menor. O rótulo é
 * a grafia mais frequente. Os valores escolhidos aparecem mesmo que zerem com os outros filtros.
 */
export function distribuicao(processos: ProcessoResumo[], filtros: FiltrosDaCarteira, dimensao: Dimensao): FatiaDaCarteira[] {
  const base = filtrarCarteira(processos, filtros, dimensao);
  const fatias = new Map<string, { total: number; ativos: number; grafias: Map<string, number> }>();
  const somar = (chave: string, grafia: string | null, processo?: ProcessoResumo) => {
    const fatia = fatias.get(chave) ?? { total: 0, ativos: 0, grafias: new Map<string, number>() };
    if (processo) {
      fatia.total += 1;
      if (ehAtivo(processo)) fatia.ativos += 1;
    }
    if (grafia) fatia.grafias.set(grafia, (fatia.grafias.get(grafia) ?? 0) + 1);
    fatias.set(chave, fatia);
  };
  for (const processo of base) somar(chaveDe(processo, dimensao), valorDe(processo, dimensao)?.trim() || null, processo);
  // Escolhido que zerou: continua na lista (com 0), para dar para desmarcar.
  for (const chave of filtros[dimensao]) if (!fatias.has(chave)) somar(chave, rotuloDaChave(processos, dimensao, chave));
  return [...fatias.entries()]
    .map(([chave, fatia]) => ({
      chave,
      rotulo: chave === VAZIO ? ROTULO_VAZIO[dimensao] : ([...fatia.grafias.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? chave),
      total: fatia.total,
      ativos: fatia.ativos,
    }))
    .sort((a, b) => b.total - a.total || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}

/** A grafia de uma chave na carteira inteira (para o chip do filtro). */
export function rotuloDaChave(processos: ProcessoResumo[], dimensao: Dimensao, chave: string): string {
  if (chave === VAZIO) return ROTULO_VAZIO[dimensao];
  const grafias = new Map<string, number>();
  for (const processo of processos) {
    if (chaveDe(processo, dimensao) !== chave) continue;
    const grafia = valorDe(processo, dimensao)?.trim();
    if (grafia) grafias.set(grafia, (grafias.get(grafia) ?? 0) + 1);
  }
  return [...grafias.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? chave;
}

export interface ResumoDaCarteira {
  total: number;
  ativos: number;
  encerrados: number;
  valorDaCausaAtivos: number;
  saneamentoMedio: number;
  completos: number;
  pendentesVios: number;
}

export function resumoDosProcessos(processos: ProcessoResumo[]): ResumoDaCarteira {
  const ativos = processos.filter(ehAtivo);
  return {
    total: processos.length,
    ativos: ativos.length,
    encerrados: processos.length - ativos.length,
    valorDaCausaAtivos: Math.round(ativos.reduce((soma, processo) => soma + (Number(processo.valorAcao) || 0), 0) * 100) / 100,
    saneamentoMedio: processos.length ? Math.round(processos.reduce((soma, processo) => soma + processo.percentual, 0) / processos.length) : 0,
    completos: processos.filter((processo) => processo.percentual >= 100).length,
    pendentesVios: processos.reduce((soma, processo) => soma + processo.pendentesVios, 0),
  };
}

/* ------------------------------------------------------------ endereço */

const PARAMETRO: Record<Dimensao, string> = { area: "area", fase: "fase", situacao: "situacao", grupo: "grupo", responsavel: "responsavel", uf: "uf" };

/** Os filtros no endereço da página (?area=civel&fase=execucao,recursal&q=...), para voltar, recarregar e compartilhar. */
export function filtrosDoEndereco(parametros: URLSearchParams): FiltrosDaCarteira {
  const lista = (nome: string) => (parametros.get(nome) ?? "").split(",").map((item) => item.trim()).filter(Boolean);
  return {
    busca: parametros.get("q") ?? "",
    area: lista(PARAMETRO.area),
    fase: lista(PARAMETRO.fase),
    situacao: lista(PARAMETRO.situacao),
    grupo: lista(PARAMETRO.grupo),
    responsavel: lista(PARAMETRO.responsavel),
    uf: lista(PARAMETRO.uf),
  };
}

export function enderecoDosFiltros(filtros: FiltrosDaCarteira): string {
  const parametros = new URLSearchParams();
  if (filtros.busca.trim()) parametros.set("q", filtros.busca.trim());
  for (const dimensao of DIMENSOES) if (filtros[dimensao].length) parametros.set(PARAMETRO[dimensao], filtros[dimensao].join(","));
  return parametros.toString();
}

export function filtrando(filtros: FiltrosDaCarteira): boolean {
  return Boolean(filtros.busca.trim()) || DIMENSOES.some((dimensao) => filtros[dimensao].length > 0);
}
