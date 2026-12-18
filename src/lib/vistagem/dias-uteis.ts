import { CADEIA_PADRAO, type CadeiaDoPrazo } from "./fluxo-vios";

/** Atalhos de prazo (dias contados a partir do 1º dia útil após a publicação). */
export const DIAS_PRAZO = [5, 10, 15, 30, 60, 90, 180] as const;

export const DIAS_PRAZO_TRABALHISTA = [5, 8, 10, 15, 16, 30, 60, 90, 180] as const;

/** Como o prazo é contado: dias úteis (CPC art. 219) ou corridos (ex.: Lei 11.101, art. 189). */
export type ContagemPrazo = "uteis" | "corridos";

export const CONTAGENS_PRAZO: readonly ContagemPrazo[] = ["uteis", "corridos"];

export const ROTULO_CONTAGEM: Record<ContagemPrazo, string> = { uteis: "dias úteis", corridos: "dias corridos" };

/** Dia útil: não é sábado, domingo nem feriado (lista AAAA-MM-DD). */
export function criarCalendario(feriados: Iterable<string>): (iso: string) => boolean {
  const conjunto = new Set(feriados);
  return (iso) => {
    const dia = new Date(`${iso}T12:00:00Z`).getUTCDay();
    return dia !== 0 && dia !== 6 && !conjunto.has(iso);
  };
}

/** Recesso forense: de 20/12 a 20/01 os prazos ficam suspensos (CPC art. 220; CLT art. 775-A). */
export function noRecessoForense(iso: string): boolean {
  const mesDia = iso.slice(5, 10);
  return mesDia >= "12-20" || mesDia <= "01-20";
}

/**
 * Recesso de fim de ano do escritório: de 20/12 a 04/01, com a volta em 05/01 (Férias › Recesso: 21/12/2026 a
 * 04/01/2027). Até 18/12/2026 ia a 06/01, o "Recesso Forense" do VIOS, e a equipe trocava à mão a CIÊNCIA NF de 07/01
 * para 05/01.
 */
export function noRecessoDeFimDeAno(iso: string): boolean {
  const mesDia = iso.slice(5, 10);
  return mesDia >= "12-20" || mesDia <= "01-04";
}

/**
 * Regra geral do recesso (pedido de 16/12/2026): em toda data de tarefa que o Orquestra calcula sozinho, de 20/12 a
 * 04/01 conta como feriado. Vale para o Enviar, o Revisar e o Protocolar, para as tarefas que o fluxo cria e para as
 * datas que o tipo já traz (Ciência NF, Verificar Renúncia, cadastro da pasta nova). Antes só a data fatal pulava o
 * recesso: a audiência lançada em 16/12 (0014458-18) dava o Protocolar da Habilitação em 21/12; agora, 05/01. A data
 * que alguém escolhe à mão vale como está. A fatal tem o calendário dela (criarCalendarioDePrazo, até 20/01).
 */
export function calendarioDasTarefas(ehDiaUtil: (iso: string) => boolean): (iso: string) => boolean {
  return (iso) => ehDiaUtil(iso) && !noRecessoDeFimDeAno(iso);
}

/** O próprio dia ou, no recesso de fim de ano, o 1º dia útil depois dele (05/01). */
export function depoisDoRecesso(iso: string, ehDiaUtil: (iso: string) => boolean): string {
  return noRecessoDeFimDeAno(iso) ? somarDiasUteis(iso, 1, calendarioDasTarefas(ehDiaUtil)) : iso;
}

/**
 * Calendário do prazo. `semRecesso` é o mesmo calendário sem tirar o recesso: só o início dos dias corridos usa
 * (`inicioDoPrazo`).
 */
export type CalendarioDePrazo = ((iso: string) => boolean) & { semRecesso?: (iso: string) => boolean };

/**
 * Calendário para contar a data fatal: dia útil e fora do recesso forense.
 * As tarefas internas (Enviar, Revisar, Protocolar) seguem calendarioDasTarefas.
 */
export function criarCalendarioDePrazo(feriados: Iterable<string>): CalendarioDePrazo {
  const util = criarCalendario(feriados);
  return Object.assign((iso: string) => util(iso) && !noRecessoForense(iso), { semRecesso: util });
}

function deslocar(iso: string, dias: number): string {
  const data = new Date(`${iso}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + dias);
  return data.toISOString().slice(0, 10);
}

/** N dias corridos depois (negativo: antes). */
export function somarDiasCorridos(iso: string, n: number): string {
  return deslocar(iso, n);
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), AAAA-MM-DD. */
export function pascoa(ano: number): string {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/**
 * Feriados em que o Judiciário fecha no país todo, no mesmo padrão da base do SIOE
 * (nacionais + Carnaval, Sexta-feira Santa e Corpus Christi). Usado para os anos que
 * a base ainda não tem.
 */
export function feriadosNacionais(ano: number): string[] {
  return Object.keys(nomesDosFeriadosNacionais(ano)).sort();
}

/** Os feriados de `feriadosNacionais` com o nome (para o informativo do calendário). */
export function nomesDosFeriadosNacionais(ano: number): Record<string, string> {
  const p = pascoa(ano);
  return {
    [`${ano}-01-01`]: "Confraternização Universal",
    [deslocar(p, -48)]: "Carnaval",
    [deslocar(p, -47)]: "Carnaval",
    [deslocar(p, -2)]: "Sexta-feira Santa",
    [`${ano}-04-21`]: "Tiradentes",
    [`${ano}-05-01`]: "Dia do Trabalho",
    [deslocar(p, 60)]: "Corpus Christi",
    [`${ano}-09-07`]: "Independência",
    [`${ano}-10-12`]: "Nossa Senhora Aparecida",
    [`${ano}-11-02`]: "Finados",
    [`${ano}-11-15`]: "Proclamação da República",
    [`${ano}-11-20`]: "Consciência Negra",
    [`${ano}-12-25`]: "Natal",
  };
}

/**
 * O que o dia é, para o informativo ao passar o mouse no calendário: o nome do feriado, "Sábado"/"Domingo" e, no
 * calendário da data fatal (`recesso`), o recesso forense. Dia útil comum: null.
 */
export function criarNomeDoDia(nomes: Record<string, string> | null | undefined, opcoes: { recesso?: boolean } = {}): (iso: string) => string | null {
  return (iso) => {
    if (nomes?.[iso]) return nomes[iso];
    const semana = new Date(`${iso}T12:00:00Z`).getUTCDay();
    if (semana === 0) return "Domingo";
    if (semana === 6) return "Sábado";
    if (opcoes.recesso && noRecessoForense(iso)) return "Recesso forense (prazos suspensos)";
    return null;
  };
}

/** Anda n dias úteis para frente (n > 0) ou para trás (n < 0), sem contar o dia de partida. */
export function somarDiasUteis(iso: string, n: number, ehDiaUtil: (iso: string) => boolean): string {
  const passo = n >= 0 ? 1 : -1;
  let atual = iso;
  let restantes = Math.abs(n);
  while (restantes > 0) {
    atual = deslocar(atual, passo);
    if (ehDiaUtil(atual)) restantes -= 1;
  }
  return atual;
}

/** Data fatal: N dias úteis contados a partir do 1º dia útil após a publicação (use criarCalendarioDePrazo). */
export function fatalPorDias(dataPublicacao: string, dias: number, ehDiaUtil: (iso: string) => boolean): string {
  return somarDiasUteis(dataPublicacao, dias, ehDiaUtil);
}

/**
 * O 1º dia do prazo: o dia útil seguinte à publicação, fora do recesso (CPC art. 224 §3º).
 *
 * Exceção (regra da Maria, 18/12/2026): em dias corridos, a publicação que sai em janeiro dentro do recesso (até 20/01)
 * começa a contar já no dia útil seguinte, e a contagem segue pelo recesso. Publicada na sexta 08/01/2027 → segunda
 * 11/01. Em dias úteis, a mesma publicação só começa em 21/01. A publicada em 18/12/2026, último dia útil antes do
 * recesso, começa em 21/01 nas duas contagens.
 */
export function inicioDoPrazo(dataPublicacao: string, contagem: ContagemPrazo, ehDiaDePrazo: CalendarioDePrazo): string {
  const corridosEmJaneiro = contagem === "corridos" && dataPublicacao.slice(5, 10) <= "01-20";
  return somarDiasUteis(dataPublicacao, 1, corridosEmJaneiro ? ehDiaDePrazo.semRecesso ?? criarCalendario([]) : ehDiaDePrazo);
}

/**
 * Data fatal em dias corridos: a contagem começa no 1º dia do prazo (`inicioDoPrazo`) e conta todos
 * os dias seguintes, inclusive os do recesso forense. Um vencimento em dia sem expediente passa para o próximo dia útil
 * (CPC art. 224 §1º); no recesso, para o 1º dia útil depois dele (21/01). Exemplo do pedido de 07/12/2026: 1001518-33
 * (TJSP), 15 dias corridos da publicação de 04/12 vencem em 23/12, no recesso → 21/01/2027 (antes o recesso suspendia a
 * contagem, e dava 25/01). Publicada em 08/01/2027: 5 dias vencem no recesso → 21/01; 30 dias → 10/02.
 * Use criarCalendarioDePrazo.
 */
export function fatalPorDiasCorridos(dataPublicacao: string, dias: number, ehDiaDePrazo: CalendarioDePrazo): string {
  const vencimento = deslocar(inicioDoPrazo(dataPublicacao, "corridos", ehDiaDePrazo), dias - 1);
  return ehDiaDePrazo(vencimento) ? vencimento : somarDiasUteis(vencimento, 1, ehDiaDePrazo);
}

/** Data fatal pelo atalho de dias, na contagem escolhida. */
export function fatalPorContagem(
  dataPublicacao: string,
  dias: number,
  contagem: ContagemPrazo,
  ehDiaDePrazo: CalendarioDePrazo
): string {
  return contagem === "corridos" ? fatalPorDiasCorridos(dataPublicacao, dias, ehDiaDePrazo) : fatalPorDias(dataPublicacao, dias, ehDiaDePrazo);
}

/**
 * Data de uma tarefa sem prazo próprio (a SENTENÇA): o dia da publicação, nunca antes de hoje. Dali o fluxo do VIOS
 * data os Embargos e o Recurso Ordinário, com o Protocolar 1 dia útil antes de cada prazo legal. Fora do recesso.
 */
export function dataDaTarefaSemPrazo(dataPublicacao: string | null | undefined, hoje: string, ehDiaUtil: (iso: string) => boolean): string {
  const dia = dataPublicacao && dataPublicacao > hoje ? dataPublicacao : hoje;
  const ehDiaDeTarefa = calendarioDasTarefas(ehDiaUtil);
  return ehDiaDeTarefa(dia) ? dia : somarDiasUteis(dia, 1, ehDiaDeTarefa);
}

export interface DatasDoPrazo {
  fatal: string;
  /** Data da tarefa que vai para o VIOS. */
  enviar: string;
  /** Null quando o fluxo do VIOS não cria a tarefa. */
  revisar: string | null;
  protocolar: string | null;
  /**
   * O prazo é curto demais para a cadeia do fluxo a partir de hoje: o Enviar foi para hoje e o Revisar e o
   * Protocolar foram apertados até 1 dia útil antes da fatal (o robô grava essas datas no VIOS depois de lançar).
   */
  ajustada?: true;
}

/**
 * Datas do prazo antes da fatal. O VIOS recebe a data da tarefa (Enviar) e o fluxo
 * automático cria o Revisar e o Protocolar a N dias úteis dela; o Protocolar tem de
 * cair 1 dia útil antes da fatal, então Enviar = fatal − 1 − N do Protocolar
 * (fluxo padrão: Enviar D-3, Revisar D-2, Protocolar D-1; fluxo D-5: Enviar D-5).
 * Sem Protocolar no fluxo, a tarefa vai com a data do protocolo (fatal − 1).
 *
 * Com `hoje`, nada fica antes de hoje: se a conta acima der um Enviar no passado (prazo curto, ex.: Embargos de
 * Declaração de 5 dias com um fluxo de Protocolar 4 dias depois do Enviar), o Enviar vai para hoje, o Protocolar
 * fica 1 dia útil antes da fatal (ou hoje, se não houver tempo) e o Revisar, na conta do fluxo, sem passar do
 * Protocolar (`ajustada`).
 *
 * O recesso de fim de ano conta como feriado (`calendarioDasTarefas`): a fatal em 05/01 dá o Enviar em 16/12. Só fica
 * tarefa no recesso quando o prazo curto vence dentro dele ou logo depois e não há dia antes.
 */
export function datasDoPrazo(
  fatal: string,
  ehDiaDeExpediente: (iso: string) => boolean,
  cadeia: CadeiaDoPrazo | null = CADEIA_PADRAO,
  hoje: string | null = null
): DatasDoPrazo {
  const ehDiaUtil = calendarioDasTarefas(ehDiaDeExpediente);
  // Vistada no recesso: o Enviar vai para a volta (05/01), se ainda couber antes da fatal.
  const volta = hoje ? depoisDoRecesso(hoje, ehDiaDeExpediente) : null;
  const primeiroDia = volta && volta < fatal ? volta : hoje;
  const naoAntesDeHoje = (iso: string) => (primeiroDia && iso < primeiroDia ? primeiroDia : iso);
  // Fatal já passada: não há o que apertar (a tela avisa da data).
  const ajustar = (enviar: string) => Boolean(hoje && enviar < hoje && fatal >= hoje);
  if (!cadeia) {
    const enviar = somarDiasUteis(fatal, -1, ehDiaUtil);
    return ajustar(enviar)
      ? { fatal, enviar: primeiroDia as string, revisar: null, protocolar: null, ajustada: true }
      : { fatal, enviar, revisar: null, protocolar: null };
  }
  const enviar = somarDiasUteis(fatal, -(1 + cadeia.protocolar), ehDiaUtil);
  if (!ajustar(enviar)) {
    return {
      fatal,
      enviar,
      revisar: cadeia.revisar === null ? null : somarDiasUteis(enviar, cadeia.revisar, ehDiaUtil),
      protocolar: somarDiasUteis(enviar, cadeia.protocolar, ehDiaUtil),
    };
  }
  const enviarHoje = primeiroDia as string;
  const protocolar = naoAntesDeHoje(somarDiasUteis(fatal, -1, ehDiaUtil));
  const revisarPeloFluxo = cadeia.revisar === null ? null : somarDiasUteis(enviarHoje, cadeia.revisar, ehDiaUtil);
  return {
    fatal,
    enviar: enviarHoje,
    revisar: revisarPeloFluxo === null ? null : revisarPeloFluxo > protocolar ? protocolar : revisarPeloFluxo,
    protocolar,
    ajustada: true,
  };
}
