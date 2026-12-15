import { chaveNome, nomesDasPessoas, revisorFicaNaTarefa } from "./agendamento";
import { ehCienciaDosAgendamentos, ehCienciaNf, ehVerificarRenuncia } from "./ciencia-agendamentos";
import type { TarefaNoVios } from "./fila-vios";
import { avisosAMostrar, compararFluxo, type LinhaConferida } from "./fluxo-no-check";
import { papelNoFluxo } from "./fluxo-vios";
import type { AgendamentoResumo, ConferenciaItem } from "./types";

/**
 * Check dos agendamentos: o que o jurídico pediu (e a conferência validou) × o que o robô gravou no VIOS.
 *
 * Só vira divergência o que o robô devolveu e ficou diferente do pedido. O que o robô não devolve (o horário,
 * por exemplo, ainda vem vazio) não é deduzido: fica "conferir no VIOS".
 *
 * As tarefas que o fluxo criou junto entram na conta (`compararFluxo`, pedido de 15/12/2026): "Confere" quer dizer que
 * a tarefa pedida e o fluxo dela estão certos.
 */

/** Como um campo pedido ficou no VIOS. `sem_dado`: o robô não devolveu o valor; a controladoria confere no VIOS. */
export type SituacaoCampo = "confere" | "diverge" | "sem_dado";

/** Situação da tarefa (e da publicação) no check. `conferir`: nada diverge, mas falta algum dado do robô. */
export type SituacaoCheck = "confere" | "diverge" | "conferir";

export interface CampoNoVios {
  /** AAAA-MM-DD ou HH:MM. */
  pedido: string | null;
  noVios: string | null;
  situacao: SituacaoCampo;
}

export interface ResponsavelNoVios {
  pedido: string[];
  noVios: string[];
  /** Pedidos que não estão entre os responsáveis no VIOS. */
  faltando: string[];
  /** No VIOS sem terem sido pedidos (informativo: o tipo pode ter responsável fixo). */
  aMais: string[];
  situacao: SituacaoCampo;
  /** VERIFICAR RENÚNCIA: o VIOS divide entre as estagiárias, e vale quem ele pôs (não é divergência). */
  distribuidoPeloVios?: boolean;
}

/** Data do fluxo escolhida pelo jurídico (o robô grava no VIOS depois de lançar) e as datas gravadas com aquele nome. */
export interface DataDoFluxoNoVios {
  nome: string;
  caminho: string[];
  pedido: string;
  /** Datas das tarefas gravadas com o mesmo nome (pode haver duas "2. REVISAR"). */
  noVios: string[];
  situacao: SituacaoCampo;
}

export type CampoDivergente = "data" | "hora" | "responsavel" | "fluxo";

export interface Divergencia {
  campo: CampoDivergente;
  /** Frase curta: "data pedida 09/11/2026, no VIOS 10/11/2026". */
  texto: string;
}

export interface ComparacaoDaTarefa {
  /** A tarefa pedida como o robô a gravou; null quando o robô não devolveu como ficou no VIOS. */
  gravada: TarefaNoVios | null;
  ci: string | null;
  data: CampoNoVios;
  /** Só quando há horário pedido (Compromisso). */
  hora: CampoNoVios | null;
  responsavel: ResponsavelNoVios;
  /** As datas que o jurídico mudou, quando a lista não traz o fluxo esperado (Agendadas, Central). */
  datasDoFluxo: DataDoFluxoNoVios[];
  /** Cada tarefa do fluxo conferida (só no Check, com `fluxoEsperado`). */
  fluxo: LinhaConferida[];
  /** O fluxo existe, mas não deu para ler o que foi enviado ao robô: ninguém o conferiu. */
  fluxoNaoLido: boolean;
  /** Avisos do robô que a comparação não mostra. */
  avisos: string[];
  divergencias: Divergencia[];
  situacao: SituacaoCheck;
}

/** "2026-11-09" → "09/11/2026". */
export function dataBr(iso: string | null): string {
  if (!iso) return "—";
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return `${dia}/${mes}/${ano}`;
}

/** "9:30", "09:30:00" → "09:30"; outro formato fica como veio. */
function horaCurta(hora: string | null): string | null {
  const texto = hora?.trim();
  if (!texto) return null;
  const m = texto.match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : texto;
}

function comparar(pedido: string | null, noVios: string | null): SituacaoCampo {
  if (!noVios) return "sem_dado";
  return pedido === noVios ? "confere" : "diverge";
}

/** A pedida e as que o fluxo criou junto, como o robô devolveu; a pedida é a marcada como principal. */
function principalDe(agendamento: AgendamentoResumo): TarefaNoVios | null {
  return (agendamento.viosTarefas ?? []).find((tarefa) => tarefa.principal) ?? null;
}

/**
 * Prazo com fatal em que o robô gravou só a tarefa pedida, sem 2. REVISAR nem 3. PROTOCOLAR (o tipo não os cria no
 * VIOS, ex.: INDICAR ROL DE TESTEMUNHAS): o Check avisa que ninguém revisa nem protocola até a fatal (pedido de
 * 02/12/2026, 1000332-10). Só quando o robô devolveu como ficou no VIOS, com a tarefa pedida.
 */
export function soATarefaNoViosPeloRobo(agendamento: AgendamentoResumo): boolean {
  if (agendamento.etiqueta !== "PRAZO" || !agendamento.dataFatal) return false;
  if (agendamento.envioStatus !== "concluido" || agendamento.envioSimulado) return false;
  const tarefas = agendamento.viosTarefas ?? [];
  if (!tarefas.some((tarefa) => tarefa.principal)) return false;
  return tarefas.every((tarefa) => papelNoFluxo(tarefa.tipo ?? "") === "responsavel");
}

/**
 * Usuário do robô no VIOS (sama-rpa, regras-fluxo.js): tarefa que fica sem ninguém cai no nome dele. Na VERIFICAR
 * RENÚNCIA, ficar só com ele quer dizer que o VIOS não dividiu entre as estagiárias.
 */
const USUARIO_DO_ROBO = "Fênix Agendador";

function compararResponsavel(pedidoTexto: string, gravada: TarefaNoVios | null, tarefa: string): ResponsavelNoVios {
  const pedido = nomesDasPessoas(pedidoTexto);
  const noVios = nomesDasPessoas(gravada?.responsaveis);
  // VERIFICAR RENÚNCIA: o próprio VIOS define e divide entre as estagiárias (pedido de 18/11/2026). Na Operações
  // Legais ela vai sem responsável; nas vistadas antes, a escolhida pode não ser a que ficou, e isso não é erro.
  if (ehVerificarRenuncia(tarefa) && noVios.length) {
    const soORobo = noVios.every((nome) => chaveNome(nome) === chaveNome(USUARIO_DO_ROBO));
    return soORobo
      ? { pedido, noVios, faltando: [], aMais: noVios, situacao: "diverge" }
      : { pedido, noVios, faltando: [], aMais: [], situacao: "confere", distribuidoPeloVios: true };
  }
  const chavesNoVios = new Set(noVios.map(chaveNome));
  const chavesPedido = new Set(pedido.map(chaveNome));
  const faltando = pedido.filter((nome) => !chavesNoVios.has(chaveNome(nome)));
  const aMais = noVios.filter((nome) => !chavesPedido.has(chaveNome(nome)));
  return { pedido, noVios, faltando, aMais, situacao: !noVios.length ? "sem_dado" : faltando.length ? "diverge" : "confere" };
}

/**
 * Sessão de Julgamento, audiência e perícia do Trabalhista (`revisorFicaNaTarefa`): o revisor está na tarefa que o robô gravou?
 * Null nas outras tarefas e quando o robô não devolveu os responsáveis. Não vira divergência: o que o robô devolveu é
 * como a tarefa ficou no lançamento, e quem incluir o revisor depois, no VIOS, não apareceria aqui.
 */
export function revisorEstaNaTarefa(agendamento: AgendamentoResumo, area: string | null = null): boolean | null {
  if (!agendamento.revisor || !revisorFicaNaTarefa(agendamento.tarefa, area)) return null;
  const noVios = nomesDasPessoas(principalDe(agendamento)?.responsaveis);
  if (!noVios.length) return null;
  return noVios.some((nome) => chaveNome(nome) === chaveNome(agendamento.revisor));
}

function compararDatasDoFluxo(agendamento: AgendamentoResumo): DataDoFluxoNoVios[] {
  const doFluxo = (agendamento.viosTarefas ?? []).filter((tarefa) => !tarefa.principal);
  // Só as datas: o responsável escolhido no fluxo o robô confere e avisa no resultado.
  return (agendamento.fluxoDatas ?? []).flatMap((pedida) => {
    const pedido = pedida.data;
    if (!pedido) return [];
    const nome = pedida.caminho[pedida.caminho.length - 1] ?? "";
    const noVios = doFluxo
      .filter((tarefa) => chaveNome(tarefa.tipo) === chaveNome(nome))
      .map((tarefa) => tarefa.data)
      .filter((data): data is string => Boolean(data));
    const situacao: SituacaoCampo = !noVios.length ? "sem_dado" : noVios.includes(pedido) ? "confere" : "diverge";
    return [{ nome, caminho: pedida.caminho, pedido, noVios, situacao }];
  });
}

/** "EMBARGOS DE DECLARAÇÃO › 3. PROTOCOLAR (CI 960441): data pedida 22/01/2027, no VIOS 22/12/2026". */
function divergenciasDoFluxo(linhas: LinhaConferida[]): Divergencia[] {
  return linhas.flatMap((linha) => {
    const quem = `${linha.rotulo}${linha.ci ? ` (CI ${linha.ci})` : ""}`;
    const divergencias: Divergencia[] = [];
    if (linha.data?.situacao === "diverge") {
      divergencias.push({ campo: "fluxo", texto: `${quem}: data pedida ${dataBr(linha.data.esperada)}, no VIOS ${dataBr(linha.data.noVios)}` });
    }
    if (linha.responsavel?.situacao === "diverge") {
      divergencias.push({ campo: "responsavel", texto: `${quem}: responsável pedido ${linha.responsavel.esperados.join(", ")}, no VIOS ${linha.responsavel.noVios.join(", ")}` });
    }
    return divergencias;
  });
}

/** O pedido × o que o robô gravou no VIOS, campo a campo, para uma tarefa da vistagem e o fluxo dela. */
export function compararTarefa(agendamento: AgendamentoResumo): ComparacaoDaTarefa {
  const gravada = principalDe(agendamento);
  const data: CampoNoVios = { pedido: agendamento.data || null, noVios: gravada?.data ?? null, situacao: comparar(agendamento.data || null, gravada?.data ?? null) };
  const horaPedida = horaCurta(agendamento.hora);
  const horaNoVios = horaCurta(gravada?.hora ?? null);
  const hora: CampoNoVios | null = horaPedida ? { pedido: horaPedida, noVios: horaNoVios, situacao: comparar(horaPedida, horaNoVios) } : null;
  const responsavel = compararResponsavel(agendamento.responsavel, gravada, agendamento.tarefa);
  const esperado = agendamento.fluxoEsperado;
  const tarefasNoVios = agendamento.viosTarefas ?? [];
  const fluxo = esperado && gravada ? compararFluxo(esperado, tarefasNoVios, agendamento.retornoDoRobo?.falhas) : [];
  const fluxoNaoLido = esperado === null && tarefasNoVios.some((tarefa) => !tarefa.principal);
  const avisos = avisosAMostrar(agendamento.retornoDoRobo?.avisos ?? [], fluxo);
  // Com o fluxo inteiro conferido, as datas que o jurídico mudou já estão nas linhas dele.
  const datasDoFluxo = esperado && gravada ? [] : compararDatasDoFluxo(agendamento);

  const divergencias: Divergencia[] = [];
  if (data.situacao === "diverge") divergencias.push({ campo: "data", texto: `data pedida ${dataBr(data.pedido)}, no VIOS ${dataBr(data.noVios)}` });
  if (hora?.situacao === "diverge") divergencias.push({ campo: "hora", texto: `horário pedido ${hora.pedido}, no VIOS ${hora.noVios}` });
  if (responsavel.situacao === "diverge") {
    divergencias.push({
      campo: "responsavel",
      texto: responsavel.pedido.length
        ? `responsável pedido ${responsavel.pedido.join(", ")}, no VIOS ${responsavel.noVios.join(", ")}`
        : `o VIOS não dividiu entre as estagiárias: ficou com ${responsavel.noVios.join(", ")}`,
    });
  }
  for (const doFluxo of datasDoFluxo) {
    if (doFluxo.situacao === "diverge") {
      divergencias.push({ campo: "fluxo", texto: `${doFluxo.nome}: data pedida ${dataBr(doFluxo.pedido)}, no VIOS ${doFluxo.noVios.map(dataBr).join(" e ")}` });
    }
  }
  divergencias.push(...divergenciasDoFluxo(fluxo));

  const faltaDado =
    !gravada ||
    data.situacao === "sem_dado" ||
    hora?.situacao === "sem_dado" ||
    responsavel.situacao === "sem_dado" ||
    datasDoFluxo.some((doFluxo) => doFluxo.situacao === "sem_dado") ||
    fluxoNaoLido ||
    avisos.length > 0 ||
    fluxo.some((linha) => linha.situacao === "conferir");
  return {
    gravada,
    ci: gravada?.ci ?? agendamento.viosTarefaId,
    data,
    hora,
    responsavel,
    datasDoFluxo,
    fluxo,
    fluxoNaoLido,
    avisos,
    divergencias,
    situacao: divergencias.length ? "diverge" : faltaDado ? "conferir" : "confere",
  };
}

/** A pior situação entre as tarefas: uma divergente basta; sem divergência, falta de dado pede conferir no VIOS. */
export function situacaoDoCheck(item: Pick<ConferenciaItem, "agendamentos">): SituacaoCheck {
  const situacoes = item.agendamentos.map((agendamento) => compararTarefa(agendamento).situacao);
  if (situacoes.includes("diverge")) return "diverge";
  if (!situacoes.length || situacoes.includes("conferir")) return "conferir";
  return "confere";
}

export const temDivergencia = (item: Pick<ConferenciaItem, "agendamentos">) => situacaoDoCheck(item) === "diverge";

/** Subtipo da inconsistência (BKP) que a divergência sugere; null quando não há o que sugerir. */
export function subtipoSugerido(campos: CampoDivergente[]): string | null {
  if (campos.some((campo) => campo === "data" || campo === "hora" || campo === "fluxo")) return "DATA / HORÁRIO - (P/A)";
  if (campos.includes("responsavel")) return "RESPONSÁVEL - (P/A)";
  return null;
}

/**
 * Texto inicial de "O que está errado": uma linha por tarefa divergente, com o número dela na publicação e o CI.
 * `ids`: só estas tarefas (a pessoa apontou a divergência de um cartão). A pessoa revisa antes de salvar.
 */
export function descricaoSugerida(agendamentos: AgendamentoResumo[], ids?: string[]): string {
  const total = agendamentos.length;
  return agendamentos
    .map((agendamento, indice) => {
      if (ids && !ids.includes(agendamento.id)) return null;
      const comparacao = compararTarefa(agendamento);
      if (!comparacao.divergencias.length) return null;
      const quem = `${total > 1 ? `Tarefa ${indice + 1} · ` : ""}${agendamento.tarefa}${comparacao.ci ? ` (CI ${comparacao.ci})` : ""}`;
      return `${quem}: ${comparacao.divergencias.map((divergencia) => divergencia.texto).join("; ")}.`;
    })
    .filter(Boolean)
    .join("\n");
}

/** Quem aparece em "Checada por" no check automático: não há pessoa (checado_por fica vazio). */
export const CHECK_AUTOMATICO = "Check automático";

/**
 * Quem aparece em "Conferida por" quando a publicação foi direto ao robô, sem a Conferência (VERIFICAR RENÚNCIA da
 * Operações Legais, `vaiDiretoAoRobo`): conferido_em fica com a hora do envio e conferido_por vazio.
 */
export const CONFERENCIA_AUTOMATICA = "Fluxo Automático Robô";

/** Foi direto ao robô, sem a Conferência: tem a hora e não tem a pessoa. */
export function foiConferenciaAutomatica(conferidoPor: string | null, conferidoEm: string | null): boolean {
  return !conferidoPor && Boolean(conferidoEm);
}
const PREFIXO_CHECK_AUTOMATICO = "Check automático:";

/** O check foi o automático do Orquestra (sem pessoa), pela nota que ele grava. */
export function foiCheckAutomatico(checadoPor: string | null, nota: string | null): boolean {
  return !checadoPor && Boolean(nota?.startsWith(PREFIXO_CHECK_AUTOMATICO));
}

/** Tipo da tarefa única que pode ter o check automático; null para os outros tipos. */
function tipoDoCheckAutomatico(tarefa: string): string | null {
  if (ehCienciaNf(tarefa)) return "CIÊNCIA NF";
  if (ehVerificarRenuncia(tarefa)) return "VERIFICAR RENÚNCIA";
  return null;
}

/**
 * Check automático: a publicação com uma tarefa só, a CIÊNCIA NF (Nada a Fazer, pedido de 09/11/2026) ou a VERIFICAR
 * RENÚNCIA (pedido de 10/11/2026), gravada de verdade no VIOS (não simulada), com o CI devolvido pelo robô e a data e o
 * responsável iguais ao pedido, vira "Check OK" sem passar pela controladoria. Devolve a nota do check; null quando a
 * publicação segue para o check manual (outra tarefa junto, simulação, robô sem o CI ou sem os dados, ou alguma
 * divergência).
 */
export function notaDoCheckAutomatico(agendamentos: AgendamentoResumo[]): string | null {
  if (agendamentos.length !== 1) return null;
  const [tarefa] = agendamentos;
  const tipo = tipoDoCheckAutomatico(tarefa.tarefa);
  if (!tipo || tarefa.envioStatus !== "concluido" || tarefa.envioSimulado) return null;
  const comparacao = compararTarefa(tarefa);
  if (!comparacao.ci || comparacao.situacao !== "confere") return null;
  const quem = comparacao.responsavel.distribuidoPeloVios ? "a responsável que o VIOS distribuiu" : "o responsável do pedido";
  return `${PREFIXO_CHECK_AUTOMATICO} ${tipo} única agendada no VIOS (CI ${comparacao.ci}), com a data e ${quem}.`;
}

/** Tipo de agendamento para o filtro do Check: a Ciência NF à parte; as outras pela classe (Prazo, Providência, Compromisso). */
export type TipoDeAgendamento = "CIENCIA_NF" | "PRAZO" | "PROVIDENCIA" | "COMPROMISSO";

export const TIPOS_DE_AGENDAMENTO: { valor: TipoDeAgendamento; rotulo: string; descricao: string }[] = [
  { valor: "CIENCIA_NF", rotulo: "Ciência NF", descricao: "Ciência Nada a Fazer" },
  { valor: "PRAZO", rotulo: "Prazo", descricao: "Com data fatal" },
  { valor: "PROVIDENCIA", rotulo: "Providência", descricao: "Sem a Ciência NF e a Ciência dos Agendamentos" },
  { valor: "COMPROMISSO", rotulo: "Compromisso", descricao: "Audiência, sessão de julgamento, perícia…" },
];

/**
 * Tipos de agendamento da publicação. A 1. CIÊNCIA DOS AGENDAMENTOS não conta: o Orquestra cria em quase todas, e
 * ela faria quase toda publicação aparecer em "Providência".
 */
export function tiposDoItem(item: Pick<ConferenciaItem, "agendamentos">): TipoDeAgendamento[] {
  const tipos = new Set<TipoDeAgendamento>();
  for (const agendamento of item.agendamentos) {
    if (ehCienciaDosAgendamentos(agendamento.tarefa)) continue;
    tipos.add(ehCienciaNf(agendamento.tarefa) ? "CIENCIA_NF" : agendamento.etiqueta);
  }
  return TIPOS_DE_AGENDAMENTO.map((tipo) => tipo.valor).filter((tipo) => tipos.has(tipo));
}
