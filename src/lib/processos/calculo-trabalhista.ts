/**
 * Atualização monetária do crédito trabalhista, sem banco: os índices entram como parâmetro.
 *
 * Regra (ADC 58 e 59 do STF; desde a Lei 14.905/2024, o precedente da SBDI-1 do TST no E-ED-RR-713-03.2010.5.04.0029,
 * julgado em 17/10/2024):
 * 1. Fase pré-judicial (da época própria até a véspera do ajuizamento): correção pelo IPCA-E e juros de mora pela TR
 *    acumulada (TRD do art. 39, caput, da Lei 8.177/91).
 * 2. Do ajuizamento até 29/08/2024: só a SELIC, que já tem correção e juros (soma simples das taxas mensais, como a
 *    "SELIC Receita Federal" do PJe-Calc: sem juros sobre juros).
 * 3. A partir de 30/08/2024 (Lei 14.905/2024): correção pelo IPCA (CC, art. 389) e juros pela taxa legal (CC,
 *    art. 406; Res. CMN 5.171/2024), simples e nunca negativa. Vale para qualquer período desde essa data, antes ou
 *    depois do ajuizamento.
 * 4. Época própria (Súmula 381 do TST): a parcela de um mês se corrige a partir do dia 1º do mês seguinte.
 *
 * Os índices são mensais (% ao mês); em mês quebrado, entram proporcionais aos dias corridos. A conta vai até a
 * data-base inclusive. Juros simples sobre o valor corrigido até a data-base (Súmula 200 do TST).
 *
 * Datas no formato AAAA-MM-DD. Mês sem índice publicado é erro: a conta não inventa índice.
 */

export interface IndiceTrabalhista {
  /** Primeiro dia do mês, AAAA-MM-01. */
  mes: string;
  /** Variações e taxas do mês, em %; nulas quando ainda não publicadas. */
  ipcaE: number | null;
  ipca: number | null;
  selic: number | null;
  tr: number | null;
  taxaLegal: number | null;
}

type Campo = "ipcaE" | "ipca" | "selic" | "tr" | "taxaLegal";

const NOME_DO_INDICE: Record<Campo, string> = { ipcaE: "IPCA-E", ipca: "IPCA", selic: "SELIC", tr: "TR", taxaLegal: "taxa legal" };

/** Primeiro dia da regra da Lei 14.905/2024 (IPCA + taxa legal). */
export const INICIO_LEI_14905 = "2024-08-30";
/** Último dia da SELIC na fase judicial. */
export const FIM_DA_SELIC = "2024-08-29";

export const CRITERIO_TRABALHISTA = [
  "ADC 58 e 59 do STF e, desde a Lei 14.905/2024, o precedente da SBDI-1 do TST (E-ED-RR-713-03.2010.5.04.0029, julgado em 17/10/2024).",
  "Fase pré-judicial, da época própria até a véspera do ajuizamento: correção pelo IPCA-E e juros pela TR acumulada (art. 39, caput, da Lei 8.177/91).",
  "Do ajuizamento até 29/08/2024: só a SELIC (já inclui correção e juros), somadas as taxas mensais.",
  "A partir de 30/08/2024 (Lei 14.905/2024): correção pelo IPCA e juros pela taxa legal (SELIC deduzido o IPCA, Res. CMN 5.171/2024, nunca negativa), em qualquer fase.",
  "Época própria (Súmula 381 do TST): a parcela mensal se corrige a partir do dia 1º do mês seguinte ao trabalhado. O valor da causa, a partir do ajuizamento.",
  "Índices mensais do Banco Central; em mês quebrado, proporcionais aos dias. Juros simples sobre o valor corrigido até a data-base (Súmula 200 do TST).",
  "Reflexos: o mesmo percentual do cálculo nominal, sobre o adicional atualizado.",
];

export class IndiceTrabalhistaAusente extends Error {
  constructor(
    readonly mes: string,
    readonly indice: string
  ) {
    super(`O ${indice} de ${mes.slice(5, 7)}/${mes.slice(0, 4)} ainda não está na tabela de índices trabalhistas.`);
  }
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const DIA = 86_400_000;

const paraDia = (data: string) => Date.UTC(Number(data.slice(0, 4)), Number(data.slice(5, 7)) - 1, Number(data.slice(8, 10)));
const texto = (dia: number) => new Date(dia).toISOString().slice(0, 10);
const somarDias = (data: string, dias: number) => texto(paraDia(data) + dias * DIA);
const menor = (a: string, b: string) => (a < b ? a : b);
const maior = (a: string, b: string) => (a > b ? a : b);
const arredondar = (valor: number, casas = 2) => Math.round((valor + Number.EPSILON) * 10 ** casas) / 10 ** casas;

function proximoMes(mes: string): string {
  const ano = Number(mes.slice(0, 4));
  const numero = Number(mes.slice(5, 7));
  return numero === 12 ? `${ano + 1}-01-01` : `${ano}-${String(numero + 1).padStart(2, "0")}-01`;
}

function diasNoMes(mes: string): number {
  return new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
}

/** Último dia do mês (AAAA-MM-01) com índice: a conta "hoje" para nele quando o mês corrente ainda não saiu. */
export function limitarAosIndicesTrabalhistas(data: string, indicesAte: string | null): string {
  if (!indicesAte) return data;
  const fimDoMes = texto(Date.UTC(Number(indicesAte.slice(0, 4)), Number(indicesAte.slice(5, 7)), 0));
  return data > fimDoMes ? fimDoMes : data;
}

export class TabelaTrabalhista {
  private readonly porMes: Map<string, IndiceTrabalhista>;

  constructor(indices: IndiceTrabalhista[]) {
    this.porMes = new Map(indices.map((indice) => [indice.mes, indice]));
  }

  get vazia(): boolean {
    return this.porMes.size === 0;
  }

  get meses(): number {
    return this.porMes.size;
  }

  /** Último mês com IPCA e taxa legal publicados (os índices de hoje): a conta vai até o fim dele. */
  get indicesAte(): string | null {
    return (
      [...this.porMes.values()]
        .filter((indice) => indice.ipca !== null && indice.taxaLegal !== null)
        .map((indice) => indice.mes)
        .sort()
        .at(-1) ?? null
    );
  }

  private valor(mes: string, campo: Campo): number {
    const achado = this.porMes.get(mes)?.[campo];
    if (achado === null || achado === undefined) throw new IndiceTrabalhistaAusente(mes, NOME_DO_INDICE[campo]);
    return achado;
  }

  /** Cada mês do intervalo [inicio, fim) com a fração dele que cai no intervalo (dias corridos ÷ dias do mês). */
  private *trechos(inicio: string, fim: string): Generator<{ mes: string; fracao: number }> {
    for (let cursor = inicio; cursor < fim; ) {
      const mes = `${cursor.slice(0, 7)}-01`;
      const ate = menor(fim, proximoMes(mes));
      yield { mes, fracao: Math.round((paraDia(ate) - paraDia(cursor)) / DIA) / diasNoMes(mes) };
      cursor = ate;
    }
  }

  /** Fator de correção composto no intervalo [inicio, fim): produto de (1 + variação × fração). */
  fatorComposto(campo: Campo, inicio: string, fim: string): number {
    let fator = 1;
    for (const { mes, fracao } of this.trechos(inicio, fim)) fator *= 1 + (this.valor(mes, campo) * fracao) / 100;
    return fator;
  }

  /** Soma simples das taxas no intervalo [inicio, fim), em %, sem taxa negativa. */
  somaSimples(campo: Campo, inicio: string, fim: string): number {
    let total = 0;
    for (const { mes, fracao } of this.trechos(inicio, fim)) total += Math.max(0, this.valor(mes, campo)) * fracao;
    return total;
  }
}

export interface ParcelaTrabalhista {
  descricao: string;
  /** Mês trabalhado (AAAA-MM), quando a parcela é mensal. */
  competencia: string | null;
  /** Desde quando a parcela se atualiza. */
  epocaPropria: string;
  valor: number;
}

export interface ParcelaAtualizada extends ParcelaTrabalhista {
  /** Fase pré-judicial: fator do IPCA-E e juros da TR acumulada (%). */
  fatorIpcaE: number;
  jurosTr: number;
  /** Do ajuizamento a 29/08/2024: SELIC somada (%). */
  selic: number;
  /** Desde 30/08/2024: fator do IPCA e taxa legal somada (%). */
  fatorIpca: number;
  taxaLegal: number;
  /** IPCA-E × (1 + SELIC) × IPCA. */
  fator: number;
  corrigido: number;
  /** TR + taxa legal (%), sobre o corrigido. */
  jurosPercentual: number;
  juros: number;
  total: number;
}

/**
 * Atualiza uma parcela até a data-base (inclusive), pelas três fases. A fase depende da data: antes do ajuizamento e
 * antes de 30/08/2024, IPCA-E + TR; do ajuizamento a 29/08/2024, SELIC; de 30/08/2024 em diante, IPCA + taxa legal.
 */
export function atualizarParcela(tabela: TabelaTrabalhista, parcela: ParcelaTrabalhista, ajuizamento: string, dataBase: string): ParcelaAtualizada {
  const fim = somarDias(dataBase, 1);
  const inicio = parcela.epocaPropria;
  const preJudicial: [string, string] = [inicio, menor(menor(ajuizamento, INICIO_LEI_14905), fim)];
  const comSelic: [string, string] = [maior(inicio, ajuizamento), menor(INICIO_LEI_14905, fim)];
  const lei14905: [string, string] = [maior(inicio, INICIO_LEI_14905), fim];
  const fatorIpcaE = tabela.fatorComposto("ipcaE", ...preJudicial);
  const jurosTr = (tabela.fatorComposto("tr", ...preJudicial) - 1) * 100;
  const selic = tabela.somaSimples("selic", ...comSelic);
  const fatorIpca = tabela.fatorComposto("ipca", ...lei14905);
  const taxaLegal = tabela.somaSimples("taxaLegal", ...lei14905);
  const fator = fatorIpcaE * (1 + selic / 100) * fatorIpca;
  const corrigido = parcela.valor * fator;
  const jurosPercentual = jurosTr + taxaLegal;
  const juros = (corrigido * jurosPercentual) / 100;
  return {
    ...parcela,
    fatorIpcaE,
    jurosTr: arredondar(jurosTr, 4),
    selic: arredondar(selic, 4),
    fatorIpca,
    taxaLegal: arredondar(taxaLegal, 4),
    fator,
    corrigido: arredondar(corrigido),
    jurosPercentual: arredondar(jurosPercentual, 4),
    juros: arredondar(juros),
    total: arredondar(corrigido + juros),
  };
}

export interface ContaTrabalhista {
  parcelas: ParcelaAtualizada[];
  /** Soma nominal, corrigida, dos juros e total das parcelas. */
  valor: number;
  corrigido: number;
  juros: number;
  total: number;
  /** Reflexos (13º, férias + 1/3, FGTS…) sobre o total atualizado, com o mesmo percentual do cálculo nominal. */
  reflexos: { percentual: number; nominal: number; valor: number } | null;
  /** Total com os reflexos. */
  totalGeral: number;
}

/** Atualiza as parcelas; a que esbarra em índice ausente fica fora, com aviso. */
export function atualizarConta(
  tabela: TabelaTrabalhista,
  parcelas: ParcelaTrabalhista[],
  ajuizamento: string,
  dataBase: string,
  reflexosPercentual: number | null,
  avisos: string[]
): ContaTrabalhista | null {
  const atualizadas: ParcelaAtualizada[] = [];
  for (const parcela of parcelas) {
    try {
      atualizadas.push(atualizarParcela(tabela, parcela, ajuizamento, dataBase));
    } catch (erro) {
      if (!(erro instanceof IndiceTrabalhistaAusente)) throw erro;
      avisos.push(`${parcela.descricao} ficou fora: ${erro.message}`);
    }
  }
  if (!atualizadas.length) return null;
  const somar = (campo: "valor" | "corrigido" | "juros" | "total") => arredondar(atualizadas.reduce((soma, parcela) => soma + parcela[campo], 0));
  const total = somar("total");
  const valor = somar("valor");
  const reflexos = reflexosPercentual !== null && reflexosPercentual > 0 ? { percentual: reflexosPercentual, nominal: arredondar((valor * reflexosPercentual) / 100), valor: arredondar((total * reflexosPercentual) / 100) } : null;
  return { parcelas: atualizadas, valor, corrigido: somar("corrigido"), juros: somar("juros"), total, reflexos, totalGeral: arredondar(total + (reflexos?.valor ?? 0)) };
}

/** Uma fase da conta, com os índices acumulados no período inteiro dela. */
export interface FaseTrabalhista {
  chave: "pre_judicial" | "selic" | "lei_14905";
  rotulo: string;
  de: string;
  ate: string;
  indices: { nome: string; tipo: "fator" | "percentual"; valor: number }[];
}

export interface MemoriaTrabalhista {
  /** Data-base: hoje, ou o último dia do mês com índice publicado. */
  ate: string;
  ajuizamento: string;
  valorDaCausa: ContaTrabalhista | null;
  /** Adicional (insalubridade ou periculosidade) mês a mês, com os reflexos. */
  risco: ContaTrabalhista | null;
  /** Grau, base e período do adicional, para o título da seção. */
  riscoDescricao: string | null;
  fases: FaseTrabalhista[];
  avisos: string[];
}

export interface MesDoRisco {
  /** AAAA-MM. */
  mes: string;
  valor: number;
}

/** As parcelas mensais do adicional com a época própria no dia 1º do mês seguinte (Súmula 381 do TST). */
export function parcelasDoAdicional(meses: MesDoRisco[], rotulo = "Adicional"): ParcelaTrabalhista[] {
  return meses
    .filter((mes) => mes.valor > 0)
    .map((mes) => ({ descricao: `${rotulo} ${mes.mes.slice(5, 7)}/${mes.mes.slice(0, 4)}`, competencia: mes.mes, epocaPropria: proximoMes(`${mes.mes}-01`), valor: mes.valor }));
}

const brData = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** As fases que a conta atravessa, com os índices acumulados em cada uma (do início mais antigo à data-base). */
function fasesDaConta(tabela: TabelaTrabalhista, inicio: string, ajuizamento: string, dataBase: string, avisos: string[]): FaseTrabalhista[] {
  const fim = somarDias(dataBase, 1);
  const fases: FaseTrabalhista[] = [];
  const fase = (chave: FaseTrabalhista["chave"], rotulo: string, de: string, ateExclusivo: string, indices: [string, "fator" | "percentual", () => number][]) => {
    if (de >= ateExclusivo) return;
    const calculados: FaseTrabalhista["indices"] = [];
    for (const [nome, tipo, conta] of indices) {
      try {
        calculados.push({ nome, tipo, valor: tipo === "fator" ? conta() : arredondar(conta(), 4) });
      } catch (erro) {
        if (!(erro instanceof IndiceTrabalhistaAusente)) throw erro;
        avisos.push(`Fase "${rotulo}": ${erro.message}`);
      }
    }
    fases.push({ chave, rotulo, de, ate: somarDias(ateExclusivo, -1), indices: calculados });
  };
  const fimPre = menor(menor(ajuizamento, INICIO_LEI_14905), fim);
  fase("pre_judicial", "Pré-judicial: IPCA-E + juros da TR", inicio, fimPre, [
    ["IPCA-E acumulado", "fator", () => tabela.fatorComposto("ipcaE", inicio, fimPre)],
    ["TR acumulada (juros)", "percentual", () => (tabela.fatorComposto("tr", inicio, fimPre) - 1) * 100],
  ]);
  const deSelic = maior(inicio, ajuizamento);
  const fimSelic = menor(INICIO_LEI_14905, fim);
  fase("selic", "Judicial: SELIC", deSelic, fimSelic, [["SELIC somada", "percentual", () => tabela.somaSimples("selic", deSelic, fimSelic)]]);
  const deLei = maior(inicio, INICIO_LEI_14905);
  fase("lei_14905", "Lei 14.905/2024: IPCA + taxa legal", deLei, fim, [
    ["IPCA acumulado", "fator", () => tabela.fatorComposto("ipca", deLei, fim)],
    ["Taxa legal somada (juros)", "percentual", () => tabela.somaSimples("taxaLegal", deLei, fim)],
  ]);
  return fases;
}

export interface EntradaDaMemoriaTrabalhista {
  valorDaCausa: unknown;
  ajuizamento: unknown;
  /** Meses do adicional já calculados (valores nominais) e o percentual dos reflexos. */
  risco: { meses: MesDoRisco[]; reflexosPercentual: number; descricao: string } | null;
  hoje: string;
  indicesAte: string | null;
  /** Avisos de quem montou a entrada (por exemplo, o motivo de o risco não ter sido calculado). */
  avisos?: string[];
}

/**
 * Valor da causa e risco do adicional atualizados pela regra trabalhista até hoje (ou o último mês com índice).
 * Nulo sem tabela, sem a data do ajuizamento ou sem nada a atualizar.
 */
export function memoriaTrabalhista(tabela: TabelaTrabalhista | null, entrada: EntradaDaMemoriaTrabalhista): MemoriaTrabalhista | null {
  const ajuizamento = typeof entrada.ajuizamento === "string" ? entrada.ajuizamento.slice(0, 10) : "";
  if (!tabela || tabela.vazia || !DATA.test(ajuizamento)) return null;
  const ate = limitarAosIndicesTrabalhistas(entrada.hoje, entrada.indicesAte);
  const avisos = [...(entrada.avisos ?? [])];
  const base = Number(entrada.valorDaCausa);
  // Ajuizada depois do último índice publicado: o valor da causa ainda não tem o que atualizar e fica nominal.
  const valorDaCausa = base > 0 ? atualizarConta(tabela, [{ descricao: "Valor da causa", competencia: null, epocaPropria: ajuizamento, valor: base }], ajuizamento, ate, null, avisos) : null;
  if (valorDaCausa && ajuizamento > ate) avisos.push(`Ação ajuizada depois do último índice publicado (${brData(ate)}): o valor da causa ainda não tem atualização.`);
  const todas = entrada.risco ? parcelasDoAdicional(entrada.risco.meses) : [];
  const parcelas = todas.filter((parcela) => parcela.epocaPropria <= ate);
  const risco = parcelas.length ? atualizarConta(tabela, parcelas, ajuizamento, ate, entrada.risco?.reflexosPercentual ?? null, avisos) : null;
  if (todas.length > parcelas.length) avisos.push(`Parcelas do adicional com época própria depois de ${brData(ate)} ficaram fora (ainda não vencidas na data-base).`);
  if (!valorDaCausa && !risco) return null;
  const inicios = [...(risco?.parcelas ?? []), ...(valorDaCausa?.parcelas ?? [])].map((parcela) => parcela.epocaPropria).sort();
  return { ate, ajuizamento, valorDaCausa, risco, riscoDescricao: risco ? (entrada.risco?.descricao ?? null) : null, fases: fasesDaConta(tabela, inicios[0], ajuizamento, ate, avisos), avisos };
}
