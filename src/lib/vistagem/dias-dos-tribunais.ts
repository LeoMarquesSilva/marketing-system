/**
 * Expediente de cada tribunal nos dias em que um fecha e outro funciona. Exemplo: o Dia da Justiça de 2026. O VIOS só
 * restringe um feriado por estado e por grau, e o SIOE não tem local. Esta lista diz, por tribunal, se o dia tem
 * expediente.
 *
 * Fonte: levantamento do Samuel, de 25/11/2026 (planilha "Dia da Justiça 2026 – expediente 7 e 8/12 por tribunal").
 * A lista em vigor se edita em Vistagem › Configurações › Feriados (regra `diasDosTribunais`, com histórico). A lista
 * deste arquivo é o padrão, enquanto ninguém mudou a regra. Uma linha pode valer para todos os tribunais
 * (`TODOS_OS_TRIBUNAIS`).
 *
 * Regra (decisões do usuário de 27/11 e 03/12/2026): só o prazo muda.
 * - A contagem em dias úteis pula os dias sem expediente do tribunal (`calendarioDoPrazoNoTribunal`). Exemplo:
 *   1011015-19 (TJSP), 15 dias úteis da publicação de 03/12/2026: com 07 e 08/12 contando, a fatal dava 26/01/2027;
 *   pulando, 28/01/2027.
 * - A fatal num dia sem expediente do tribunal passa para o próximo dia com expediente: 07 ou 08/12 no TJSP → 09/12.
 *   No TRT-2, que fecha só em 07/12, vai para 08/12. No TRF-3, que funciona em 07/12, a fatal de 07/12 fica. Isso vale
 *   também para a fatal escolhida no calendário e para os dias corridos.
 * - As outras datas (Enviar, 2. REVISAR, 3. PROTOCOLAR antes da fatal, Providência, Compromisso) podem cair nesses
 *   dias. A trava delas é a de antes: fim de semana, SIOE e os feriados do VIOS.
 * - Tribunal sem linha para o dia (o STM, que não foi confirmado) não muda nada.
 * A regra de 26/11 (travar todas as tarefas nos dias sem expediente) foi substituída por esta.
 */

import { criarCalendarioDePrazo, noRecessoForense, somarDiasUteis, type CalendarioDePrazo } from "./dias-uteis";

export interface DiaDoTribunal {
  /** AAAA-MM-DD */
  dia: string;
  /** Como na publicação: TJSP, TRT2, TRF3, STJ... */
  tribunais: readonly string[];
  expediente: boolean;
  /** O que o calendário mostra no dia sem expediente. */
  motivo: string;
  /**
   * Só nos órgãos (vara, foro) de uma destas cidades, pelo nome do órgão na publicação. A linha do mesmo dia e
   * tribunal sem cidades vale para o resto. Exemplo: o TRT-2 funciona em 8/12, menos em Guarulhos (feriado municipal).
   */
  cidades?: readonly string[];
}

const DIA_DA_JUSTICA = "Dia da Justiça";

export const DIAS_DOS_TRIBUNAIS: readonly DiaDoTribunal[] = [
  {
    dia: "2026-12-07",
    expediente: false,
    motivo: DIA_DA_JUSTICA,
    tribunais: [
      "STF", "STJ", "TST", "TSE", "CNJ",
      "TRF1", "TRF2", "TRF6",
      "TJAL", "TJAM", "TJAP", "TJBA", "TJDFT", "TJES", "TJMG", "TJMS", "TJMT", "TJPA", "TJPB", "TJRN", "TJRO", "TJRR", "TJSP",
      "TRT2", "TRT4", "TRT5", "TRT7", "TRT8", "TRT12", "TRT15", "TRT16", "TRT18", "TRT19", "TRT20", "TRT21", "TRT24",
    ],
  },
  {
    dia: "2026-12-07",
    expediente: true,
    motivo: DIA_DA_JUSTICA,
    // TJGO e TJRJ: "acompanhar" (podem decretar ponto facultativo).
    tribunais: [
      "TRF3", "TRF4", "TRF5",
      "TJAC", "TJCE", "TJGO", "TJMA", "TJPE", "TJPI", "TJPR", "TJRJ", "TJRS", "TJSC", "TJSE", "TJTO",
      "TRT1", "TRT3", "TRT6", "TRT9", "TRT10", "TRT11", "TRT13", "TRT14", "TRT17", "TRT22", "TRT23",
    ],
  },
  {
    dia: "2026-12-08",
    expediente: false,
    motivo: DIA_DA_JUSTICA,
    tribunais: [
      "STF", "STJ", "TST", "TSE", "CNJ",
      "TRF1", "TRF2", "TRF3", "TRF4", "TRF5", "TRF6",
      "TJAC", "TJAL", "TJAM", "TJAP", "TJBA", "TJCE", "TJDFT", "TJES", "TJGO", "TJMA", "TJMG", "TJMS", "TJMT", "TJPA", "TJPB",
      "TJPE", "TJPI", "TJRJ", "TJRR", "TJRS", "TJSC", "TJSE", "TJSP",
      "TRT1", "TRT3", "TRT4", "TRT5", "TRT6", "TRT7", "TRT8", "TRT10", "TRT11", "TRT13", "TRT14", "TRT15", "TRT16", "TRT17",
      "TRT18", "TRT19", "TRT20", "TRT21", "TRT22", "TRT23", "TRT24",
    ],
  },
  {
    dia: "2026-12-08",
    expediente: true,
    motivo: DIA_DA_JUSTICA,
    tribunais: ["TJPR", "TJRN", "TJRO", "TJTO", "TRT2", "TRT9", "TRT12"],
  },
  {
    dia: "2026-12-08",
    expediente: false,
    motivo: `${DIA_DA_JUSTICA} (feriado municipal)`,
    tribunais: ["TRT2"],
    cidades: ["Guarulhos", "Diadema", "Mauá", "Jandira", "Franco da Rocha"],
  },
  {
    dia: "2026-12-08",
    expediente: false,
    motivo: `${DIA_DA_JUSTICA} (feriado municipal)`,
    tribunais: ["TJRO"],
    cidades: ["Guajará-Mirim", "Candeias do Jamari"],
  },
  {
    dia: "2026-12-18",
    expediente: false,
    motivo: `${DIA_DA_JUSTICA} (transferido de 8/12)`,
    tribunais: ["TJPR", "TJTO", "TRT9"],
  },
];

/** Na lista de tribunais de uma linha: vale para todos (um feriado geral, só para o prazo). */
export const TODOS_OS_TRIBUNAIS = "TODOS";

/** Os tribunais da planilha do Samuel, para escolher na tela (em ordem: superiores, federais, estaduais, trabalho). */
export const TRIBUNAIS_CONHECIDOS: readonly string[] = [
  "STF", "STJ", "TST", "TSE", "STM", "CNJ",
  ...Array.from({ length: 6 }, (_, i) => `TRF${i + 1}`),
  "TJAC", "TJAL", "TJAM", "TJAP", "TJBA", "TJCE", "TJDFT", "TJES", "TJGO", "TJMA", "TJMG", "TJMS", "TJMT", "TJPA", "TJPB", "TJPE",
  "TJPI", "TJPR", "TJRJ", "TJRN", "TJRO", "TJRR", "TJRS", "TJSC", "TJSE", "TJSP", "TJTO",
  ...Array.from({ length: 24 }, (_, i) => `TRT${i + 1}`),
];

/**
 * A lista como vai para as Configurações: tribunais no formato da publicação, sem repetir; cidades sem espaço sobrando
 * (sem cidade, o campo sai); em ordem de dia.
 */
export function normalizarDiasDosTribunais(lista: readonly DiaDoTribunal[]): DiaDoTribunal[] {
  return lista
    .map((linha): DiaDoTribunal => {
      const tribunais = [...new Set(linha.tribunais.map(chaveDoTribunal).filter(Boolean))];
      const cidades = [...new Set((linha.cidades ?? []).map((cidade) => cidade.trim()).filter(Boolean))];
      return {
        dia: linha.dia,
        tribunais: tribunais.includes(TODOS_OS_TRIBUNAIS) ? [TODOS_OS_TRIBUNAIS] : tribunais,
        expediente: linha.expediente,
        motivo: linha.motivo.trim(),
        ...(cidades.length ? { cidades } : {}),
      };
    })
    .filter((linha) => linha.tribunais.length > 0)
    .sort((a, b) => a.dia.localeCompare(b.dia) || Number(a.expediente) - Number(b.expediente));
}

/**
 * Uma linha em texto, para o histórico das Configurações. Exemplo: "08/12/2026 · Dia da Justiça · sem expediente ·
 * TRT2 · só em Guarulhos, Diadema".
 */
export function descricaoDoDiaDoTribunal(linha: DiaDoTribunal): string {
  const tribunais = linha.tribunais.includes(TODOS_OS_TRIBUNAIS) ? "todos os tribunais" : linha.tribunais.join(", ");
  return [
    dataBr(linha.dia),
    linha.motivo,
    linha.expediente ? "com expediente" : "sem expediente",
    tribunais,
    ...(linha.cidades?.length ? [`só em ${linha.cidades.join(", ")}`] : []),
  ].join(" · ");
}

/** Sem acento, maiúsculas, só letras e números. "TRT-02" e "TRT2" viram "TRT2"; "TJDF" vira "TJDFT". */
export function chaveDoTribunal(texto: string | null | undefined): string {
  const chave = semAcento(String(texto ?? ""))
    .replace(/[^A-Z0-9]/g, "")
    .replace(/^(TRT|TRF)0+(?=\d)/, "$1");
  return chave === "TJDF" ? "TJDFT" : chave;
}

function semAcento(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase();
}

/** O nome do órgão tem a cidade? Compara sem acento e sem hífen ("Guajará-Mirim" = "GUAJARA MIRIM"). */
function orgaoNaCidade(orgao: string, cidade: string): boolean {
  const limpar = (texto: string) => semAcento(texto).replace(/[^A-Z0-9]+/g, " ").trim();
  return ` ${limpar(orgao)} `.includes(` ${limpar(cidade)} `);
}

/**
 * O que a lista diz deste processo: dias sem expediente (com o nome para o calendário) e dias com expediente. Em cada
 * dia vale a linha mais específica: a da cidade do órgão, depois a do tribunal, depois a de todos os tribunais. Duas
 * linhas do mesmo nível que se contradizem: vale "com expediente" (a fatal fica mais cedo, do lado seguro).
 */
export function expedienteDoTribunal(
  publicacao: { tribunal?: string | null; djen_orgao?: string | null },
  dias: readonly DiaDoTribunal[] = DIAS_DOS_TRIBUNAIS
): { semExpediente: Record<string, string>; comExpediente: string[] } {
  const tribunal = chaveDoTribunal(publicacao.tribunal);
  const orgao = String(publicacao.djen_orgao ?? "");
  const porDia = new Map<string, { linha: DiaDoTribunal; nivel: number }>();
  for (const linha of dias) {
    const chaves = linha.tribunais.map(chaveDoTribunal);
    const doTribunal = Boolean(tribunal) && chaves.includes(tribunal);
    if (!doTribunal && !chaves.includes(TODOS_OS_TRIBUNAIS)) continue;
    let nivel = doTribunal ? 2 : 1;
    if (linha.cidades?.length) {
      if (!orgao || !linha.cidades.some((cidade) => orgaoNaCidade(orgao, cidade))) continue;
      nivel += 2;
    }
    const atual = porDia.get(linha.dia);
    if (!atual || nivel > atual.nivel || (nivel === atual.nivel && linha.expediente && !atual.linha.expediente)) porDia.set(linha.dia, { linha, nivel });
  }
  const semExpediente: Record<string, string> = {};
  const comExpediente: string[] = [];
  for (const [dia, { linha }] of porDia) {
    if (linha.expediente) comExpediente.push(dia);
    else semExpediente[dia] = tribunal ? `${linha.motivo}: sem expediente no ${tribunal}` : `${linha.motivo}: sem expediente`;
  }
  return { semExpediente, comExpediente: comExpediente.sort() };
}

/**
 * O calendário da contagem do prazo no tribunal da publicação: dia útil fora do recesso (`criarCalendarioDePrazo`),
 * menos os dias sem expediente do tribunal. Em dias úteis, a contagem pula esses dias; em dias corridos, a fatal que
 * vence num deles passa para o próximo dia com expediente. Também é o início do prazo (1º dia útil após a publicação).
 */
export function calendarioDoPrazoNoTribunal(feriados: Iterable<string>, semExpediente: Record<string, string>): CalendarioDePrazo {
  return criarCalendarioDePrazo([...feriados, ...Object.keys(semExpediente)]);
}

function diaSeguinte(iso: string): string {
  const data = new Date(`${iso}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + 1);
  return data.toISOString().slice(0, 10);
}

function dataBr(iso: string): string {
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

/**
 * A data fatal que vale para o tribunal. Num dia sem expediente (`semExpediente`, de `expedienteDoTribunal`), passa
 * para o próximo dia que tem expediente e é dia de prazo (`ehDiaDePrazo`: dia útil fora do recesso). Exemplo: 07/12/2026
 * no TJSP → 09/12/2026. Fora desses dias, a fatal fica como está. Data vazia ou inválida volta como veio.
 */
export function fatalComExpediente(fatal: string, semExpediente: Record<string, string>, ehDiaDePrazo: (iso: string) => boolean): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fatal) || !semExpediente[fatal]) return fatal;
  let dia = fatal;
  for (let i = 0; i < 400; i += 1) {
    dia = diaSeguinte(dia);
    if (!semExpediente[dia] && ehDiaDePrazo(dia)) return dia;
  }
  return fatal;
}

/**
 * A data de publicação que vale no tribunal. A Kurier põe o dia útil seguinte à disponibilização sem olhar o
 * tribunal: no Dia da Justiça de 2026, tudo o que foi disponibilizado em 04/12 veio com 07/12. Num dia sem expediente
 * do tribunal (`expedienteDoTribunal`), a publicação passa para o próximo dia útil com expediente: 07/12 no TJSP → 09/12;
 * no TRT-2, que fecha só em 07/12, → 08/12 (em Guarulhos, que fecha também em 08/12, → 09/12). Pedido de 07/12/2026.
 *
 * Recesso (regra da Maria, 18/12/2026): a publicação é sempre em dia útil, e de 20/12 a 20/01 não há. O divulgado em
 * dezembro cuja publicação cairia no recesso é publicado em 21/01: o de 18/12 (a Kurier põe 07/01, como se o recesso
 * acabasse em 06/01) e o de 17/12 no tribunal que fechou em 18/12 (TJPR, TJTO, TRT9). O que o tribunal publica em
 * janeiro fica no dia em que saiu (08/01 → 08/01); só a contagem espera (`inicioDoPrazo`).
 *
 * `ehDiaUtil` é o calendário do expediente (fim de semana e feriados), sem o recesso.
 */
export function publicacaoComExpediente(
  dataPublicacao: string,
  publicacao: { tribunal?: string | null; djen_orgao?: string | null; data_divulgacao?: string | null },
  dias: readonly DiaDoTribunal[],
  ehDiaUtil: (iso: string) => boolean
): string {
  const { semExpediente } = expedienteDoTribunal(publicacao, dias);
  const noTribunal = fatalComExpediente(dataPublicacao, semExpediente, ehDiaUtil);
  const deDezembro = noTribunal.slice(5, 7) === "12" || publicacao.data_divulgacao?.slice(5, 7) === "12";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(noTribunal) || !noRecessoForense(noTribunal) || !deDezembro) return noTribunal;
  return somarDiasUteis(noTribunal, 1, (iso) => ehDiaUtil(iso) && !noRecessoForense(iso) && !semExpediente[iso]);
}

/**
 * O que a tela diz da data fatal perto de um dia sem expediente do tribunal.
 * - Fatal num dia sem expediente: `bloqueia`, com a data que vale. Acontece numa vistagem gravada antes da regra; na
 *   tela, a contagem e o calendário já levam a fatal para o dia certo.
 * - Fatal no dia para onde esses dias vão (09/12 no TJSP): aviso de que ela já é a data certa.
 */
export function avisoDaFatal(
  fatal: string | null | undefined,
  semExpediente: Record<string, string>,
  ehDiaDePrazo: (iso: string) => boolean
): { texto: string; bloqueia: boolean } | null {
  if (!fatal || !/^\d{4}-\d{2}-\d{2}$/.test(fatal)) return null;
  if (semExpediente[fatal]) {
    return {
      bloqueia: true,
      texto: `A data fatal ${dataBr(fatal)} não pode ficar nesse dia (${semExpediente[fatal]}). Use ${dataBr(fatalComExpediente(fatal, semExpediente, ehDiaDePrazo))}.`,
    };
  }
  const levados = Object.keys(semExpediente)
    .filter((dia) => dia < fatal && fatalComExpediente(dia, semExpediente, ehDiaDePrazo) === fatal)
    .sort();
  if (!levados.length) return null;
  const motivos = [...new Set(levados.map((dia) => semExpediente[dia]))].join("; ");
  return {
    bloqueia: false,
    texto: `Em ${levados.map(dataBr).join(" e ")}, ${motivos}. A fatal desses dias passa para ${dataBr(fatal)}.`,
  };
}
