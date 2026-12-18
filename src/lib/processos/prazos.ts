/**
 * Prazo em curso de um processo (entrada de cliente ou incluído à mão): a fatal contada pelo motor da vistagem
 * (`fatalPorContagem`, recesso, feriados e dias sem expediente do tribunal) e as datas do fluxo do tipo de tarefa no
 * VIOS (`datasDoPrazo`: Enviar, Revisar, Protocolar), com a memória do cálculo escrita para quem vai aceitar o prazo.
 * Sem banco: o servidor (`prazos-server.ts`) monta os calendários e grava.
 */

import { MAX_OBSERVACAO } from "@/lib/vistagem/agendamento";
import { datasDoPrazo, fatalPorContagem, inicioDoPrazo, noRecessoForense, somarDiasUteis, ROTULO_CONTAGEM, type CalendarioDePrazo, type ContagemPrazo } from "@/lib/vistagem/dias-uteis";
import type { CadeiaDoPrazo } from "@/lib/vistagem/fluxo-vios";

export type SituacaoPrazo = "sugerido" | "aceito" | "recusado" | "cumprido" | "perdido" | "cancelado";

export const ROTULO_SITUACAO_PRAZO: Record<SituacaoPrazo, string> = {
  sugerido: "Sugerido (a conferir)",
  aceito: "Aceito",
  recusado: "Recusado",
  cumprido: "Cumprido",
  perdido: "Perdido",
  cancelado: "Cancelado",
};

export type OrigemDosDias = "decisao" | "legal" | "manual";

export const ROTULO_ORIGEM_DIAS: Record<OrigemDosDias, string> = {
  decisao: "fixado na decisão",
  legal: "prazo legal (sugerido)",
  manual: "informado pela equipe",
};

function dataBr(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

function deslocar(iso: string, dias: number): string {
  const data = new Date(`${iso}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + dias);
  return data.toISOString().slice(0, 10);
}

function ehFimDeSemana(iso: string): boolean {
  const dia = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return dia === 0 || dia === 6;
}

export interface EntradaDoCalculo {
  /** Data da intimação ou publicação (AAAA-MM-DD). */
  dataIntimacao: string;
  dias: number;
  contagem: ContagemPrazo;
  /** Calendário da contagem no tribunal (`calendarioDoPrazoNoTribunal`): dia útil, fora do recesso e com expediente. */
  ehDiaDePrazo: CalendarioDePrazo;
  /** Calendário do expediente do escritório (`criarCalendario`): as tarefas internas (Enviar, Revisar, Protocolar). */
  ehDiaUtil: (iso: string) => boolean;
  /** Nome dos feriados (AAAA-MM-DD → nome), para a memória do cálculo. */
  nomesDosFeriados?: Record<string, string>;
  /** Dias sem expediente do tribunal (`expedienteDoTribunal`), com o motivo. */
  semExpediente?: Record<string, string>;
  /** Cadeia do fluxo do tipo de tarefa no VIOS (`cadeiaDoFluxo`); null = o tipo não cria Revisar nem Protocolar. */
  cadeia: CadeiaDoPrazo | null;
  /** Nome do tipo de tarefa no VIOS, para a explicação. */
  tarefa?: string | null;
  hoje: string;
}

export type FaixaDoPrazo = "vencido" | "ate_5_dias" | "em_curso";

export interface DiaQueNaoContou {
  data: string;
  motivo: string;
}

export interface PrazoCalculado {
  fatal: string;
  enviar: string;
  revisar: string | null;
  protocolar: string | null;
  /** Prazo curto: Enviar foi para hoje e o Revisar e o Protocolar foram apertados (como na vistagem). */
  ajustada: boolean;
  /** 1º dia da contagem. */
  inicio: string;
  /** Dias úteis que não contaram (feriado, dia sem expediente, recesso); fins de semana ficam só no total. */
  naoContaram: DiaQueNaoContou[];
  finsDeSemana: number;
  /** Na contagem em dias corridos: o vencimento caiu num dia sem prazo e passou para o próximo. */
  vencimentoAdiadoDe: string | null;
  faixa: FaixaDoPrazo;
  /** A memória do cálculo, frase a frase, para a tela de aceite. */
  explicacao: string[];
}

function motivoDoDia(iso: string, entrada: EntradaDoCalculo): string {
  return entrada.semExpediente?.[iso] ?? entrada.nomesDosFeriados?.[iso] ?? (noRecessoForense(iso) ? "Recesso forense (CPC art. 220)" : "Feriado");
}

/** Vencido, em até 5 dias úteis ou em curso, contando de hoje no calendário do escritório. */
export function faixaDoPrazo(fatal: string, hoje: string, ehDiaUtil: (iso: string) => boolean): FaixaDoPrazo {
  if (fatal < hoje) return "vencido";
  return fatal <= somarDiasUteis(hoje, 5, ehDiaUtil) ? "ate_5_dias" : "em_curso";
}

export function calcularPrazo(entrada: EntradaDoCalculo): PrazoCalculado {
  const { dataIntimacao, dias, contagem, ehDiaDePrazo, ehDiaUtil, cadeia, hoje } = entrada;
  const fatal = fatalPorContagem(dataIntimacao, dias, contagem, ehDiaDePrazo);
  const inicio = inicioDoPrazo(dataIntimacao, contagem, ehDiaDePrazo);
  const datas = datasDoPrazo(fatal, ehDiaUtil, cadeia, hoje);

  const naoContaram: DiaQueNaoContou[] = [];
  let finsDeSemana = 0;
  let vencimentoAdiadoDe: string | null = null;
  if (contagem === "uteis") {
    for (let dia = deslocar(dataIntimacao, 1); dia <= fatal; dia = deslocar(dia, 1)) {
      if (ehDiaDePrazo(dia)) continue;
      if (ehFimDeSemana(dia) && !entrada.semExpediente?.[dia]) finsDeSemana += 1;
      else naoContaram.push({ data: dia, motivo: motivoDoDia(dia, entrada) });
    }
  } else {
    for (let dia = deslocar(dataIntimacao, 1); dia < inicio; dia = deslocar(dia, 1)) {
      if (!ehFimDeSemana(dia)) naoContaram.push({ data: dia, motivo: motivoDoDia(dia, entrada) });
    }
    const vencimento = deslocar(inicio, dias - 1);
    if (vencimento !== fatal) vencimentoAdiadoDe = vencimento;
  }

  const explicacao: string[] = [];
  explicacao.push(
    contagem === "uteis"
      ? `Intimação em ${dataBr(dataIntimacao)}; prazo de ${dias} ${ROTULO_CONTAGEM.uteis} (CPC art. 219), contados a partir de ${dataBr(inicio)}, 1º dia útil seguinte (CPC art. 224, § 3º).`
      : `Intimação em ${dataBr(dataIntimacao)}; prazo de ${dias} ${ROTULO_CONTAGEM.corridos}, contados a partir de ${dataBr(inicio)}, 1º dia útil seguinte (CPC art. 224, § 3º).`
  );
  if (naoContaram.length) {
    const lista = naoContaram.slice(0, 12).map((dia) => `${dataBr(dia.data)} (${dia.motivo})`).join("; ");
    const resto = naoContaram.length > 12 ? ` e mais ${naoContaram.length - 12} dia(s)` : "";
    explicacao.push(contagem === "uteis" ? `Não contaram: ${lista}${resto}.` : `O início passou por cima de: ${lista}${resto}.`);
  }
  if (finsDeSemana) explicacao.push(`${finsDeSemana} dia(s) de fim de semana fora da contagem.`);
  if (vencimentoAdiadoDe) {
    explicacao.push(`O ${dias}º dia corrido cai em ${dataBr(vencimentoAdiadoDe)}, sem expediente ou no recesso: vence no próximo dia útil (CPC art. 224, § 1º).`);
  }
  explicacao.push(`Data fatal: ${dataBr(fatal)}.`);
  const tipo = entrada.tarefa ? ` (${entrada.tarefa})` : "";
  if (datas.revisar || datas.protocolar) {
    explicacao.push(
      `Fluxo do VIOS${tipo}: Enviar ${dataBr(datas.enviar)}${datas.revisar ? `, Revisar ${dataBr(datas.revisar)}` : ""}${datas.protocolar ? `, Protocolar ${dataBr(datas.protocolar)}` : ""}.`
    );
  } else {
    explicacao.push(`Tarefa${tipo} sem Revisar e Protocolar no fluxo: vai ao VIOS com ${dataBr(datas.enviar)}, 1 dia útil antes da fatal.`);
  }
  if (datas.ajustada) explicacao.push("Prazo curto para o fluxo a partir de hoje: o Enviar fica hoje e o Revisar e o Protocolar foram apertados até 1 dia útil antes da fatal.");
  const faixa = faixaDoPrazo(fatal, hoje, ehDiaUtil);
  if (faixa === "vencido") explicacao.push(`Atenção: a fatal (${dataBr(fatal)}) já passou. Confira se houve manifestação antes de aceitar.`);
  else if (faixa === "ate_5_dias") explicacao.push("Atenção: vence em até 5 dias úteis.");

  return {
    fatal,
    enviar: datas.enviar,
    revisar: datas.revisar,
    protocolar: datas.protocolar,
    ajustada: Boolean(datas.ajustada),
    inicio,
    naoContaram,
    finsDeSemana,
    vencimentoAdiadoDe,
    faixa,
    explicacao,
  };
}

/** O motivo do prazo (por que ele foi achado), para a tela de aceite e para a observação da tarefa no VIOS. */
export interface MotivoDoPrazo {
  ato: string;
  dataIntimacao: string | null;
  formaIntimacao?: string | null;
  documento?: string | null;
  pagina?: number | null;
  trecho?: string | null;
  semManifestacao?: string | null;
  dias?: number | null;
  origemDias?: OrigemDosDias | null;
  fundamento?: string | null;
}

export function textoDoMotivo(motivo: MotivoDoPrazo): string[] {
  const linhas: string[] = [];
  const onde = [motivo.documento, motivo.pagina ? `p. ${motivo.pagina}` : null].filter(Boolean).join(", ");
  // A Providência e o Compromisso podem vir dos autos sem data de intimação.
  const intimacao = motivo.dataIntimacao ? `${motivo.formaIntimacao ? motivo.formaIntimacao : "Intimação"} em ${dataBr(motivo.dataIntimacao)}` : "Lido nos autos";
  linhas.push(`${intimacao}${onde ? ` (${onde})` : ""}${motivo.dataIntimacao ? " para" : ""}: ${motivo.ato}.`);
  if (motivo.trecho) linhas.push(`Trecho: "${motivo.trecho}"`);
  if (motivo.semManifestacao) linhas.push(`Em curso porque: ${motivo.semManifestacao}`);
  if (motivo.dias) {
    const origem = motivo.origemDias ? ROTULO_ORIGEM_DIAS[motivo.origemDias] : null;
    linhas.push(`Dias: ${motivo.dias}${origem ? `, ${origem}` : ""}${motivo.fundamento ? ` (${motivo.fundamento})` : ""}.`);
  }
  return linhas;
}

/**
 * Observação da tarefa no VIOS: de onde veio o prazo (não há publicação), o motivo e a conta. Vai até o limite da
 * vistagem (`MAX_OBSERVACAO`): com mais, `validarAgendamentos` recusaria a tarefa e a linha inteira parava no envio.
 */
export function observacaoDaTarefa(cabecalho: string | null, motivo: MotivoDoPrazo, calculo: Pick<PrazoCalculado, "explicacao">): string {
  return [...(cabecalho ? [cabecalho] : []), ...textoDoMotivo(motivo), ...calculo.explicacao].join("\n").slice(0, MAX_OBSERVACAO).trimEnd();
}
