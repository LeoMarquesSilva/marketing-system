import { chaveDoCaminho, chaveNome, mesmasPessoas, responsavelFixoDaArea, separarNomes, temResponsavelFixoNaArea } from "./agendamento";
import { ehCienciaDosAgendamentos, ehEmbargosDeDeclaracao } from "./ciencia-agendamentos";
import { calendarioDasTarefas, datasDoPrazo, depoisDoRecesso, fatalPorContagem, noRecessoDeFimDeAno, somarDiasCorridos, somarDiasUteis, type ContagemPrazo, type DatasDoPrazo } from "./dias-uteis";
import { fatalDosEmbargos, prazoLegalDaTarefa } from "./prazo-legal";
import {
  ANTECIPACAO_INSOLVENCIA,
  PESSOA_FIXA_PROTOCOLAR,
  PRAZO_CURTO_INSOLVENCIA,
  cadeiaDoFluxo,
  cadeiaDoVios,
  type FluxoDaTarefa,
  type PapelNoFluxo,
  type ResponsabilidadeDoTipo,
  type TarefaDoFluxo,
  type TipoNaArvore,
} from "./fluxo-vios";
import type { AgendamentoResumo, DataDoFluxo, TarefaPrevista } from "./types";

/** O prazo marcado na tarefa: os dias do atalho (botões, prazo legal, "Usar N dias", IA) ou, sem eles, só a fatal. */
export interface PrazoMarcado {
  dataFatal: string | null;
  diasPrazo?: number | null;
}

/** Como contar o prazo da publicação quando a fatal foi escolhida no calendário. */
export interface PrazoDaPublicacao {
  dataPublicacao: string | null;
  /** Contagem padrão da área (`contagemPadraoDaArea`): corridos na Insolvência, úteis nas outras. */
  contagem: ContagemPrazo;
  /** Calendário do prazo (`criarCalendarioDePrazo`: dia útil e fora do recesso). */
  ehDiaDePrazo: (iso: string) => boolean;
}

/**
 * Prazo marcado de 10 dias ou mais (`ANTECIPACAO_INSOLVENCIA.prazoMarcadoMinimo`): pelos dias do atalho ou, com a
 * fatal no calendário, se ela vai até onde iria um prazo de 10 dias contado da publicação, na contagem da área.
 * Sem os dias nem a data da publicação, não dá para saber: fica como o VIOS cria.
 */
export function prazoMarcadoLongo(prazo: PrazoMarcado, publicacao: PrazoDaPublicacao | null): boolean {
  const minimo = ANTECIPACAO_INSOLVENCIA.prazoMarcadoMinimo;
  if (prazo.diasPrazo) return prazo.diasPrazo >= minimo;
  if (!prazo.dataFatal || !publicacao?.dataPublicacao) return false;
  return prazo.dataFatal >= fatalPorContagem(publicacao.dataPublicacao, minimo, publicacao.contagem, publicacao.ehDiaDePrazo);
}

/**
 * Prazo marcado de menos de 10 dias, sabido: pelos dias do atalho ou pela fatal no calendário antes de onde iria um
 * prazo de 10 dias. Sem os dias nem a data da publicação, não dá para saber (false: fica como o VIOS cria).
 */
export function prazoMarcadoCurto(prazo: PrazoMarcado, publicacao: PrazoDaPublicacao | null): boolean {
  if (prazo.diasPrazo) return prazo.diasPrazo < PRAZO_CURTO_INSOLVENCIA.prazoMarcadoLimite;
  if (!prazo.dataFatal || !publicacao?.dataPublicacao) return false;
  return !prazoMarcadoLongo(prazo, publicacao);
}

/**
 * O fluxo da tarefa para o prazo marcado (regras da insolvência, postas pela árvore da área):
 * - a antecipação (`antecipaEnviar`) só fica com prazo de 10 dias ou mais; com menos (ex.: 5 dias), fica o VIOS;
 * - o prazo curto (`adiaEnviar`) só fica com prazo de menos de 10 dias, sabido; com 10 ou mais, fica o VIOS.
 */
export function fluxoDoPrazo(fluxo: FluxoDaTarefa | null, prazo: PrazoMarcado, publicacao: PrazoDaPublicacao | null): FluxoDaTarefa | null {
  if (!fluxo || (!fluxo.antecipaEnviar && !fluxo.adiaEnviar)) return fluxo;
  const antecipa = fluxo.antecipaEnviar && prazoMarcadoLongo(prazo, publicacao) ? fluxo.antecipaEnviar : 0;
  const adia = fluxo.adiaEnviar && prazoMarcadoCurto(prazo, publicacao) ? fluxo.adiaEnviar : 0;
  if (antecipa === (fluxo.antecipaEnviar ?? 0) && adia === (fluxo.adiaEnviar ?? 0)) return fluxo;
  return {
    criacao: fluxo.criacao,
    conclusao: fluxo.conclusao,
    ...(antecipa ? { antecipaEnviar: antecipa } : {}),
    ...(adia ? { adiaEnviar: adia } : {}),
  };
}

/**
 * O Embargos de Declaração que o fluxo de um recurso cria (Agravo, Apelação - Com Embargos, Recurso Inominado…) é
 * contra a mesma decisão: a fatal dele é a publicação mais 5 dias, no calendário do tribunal (`fatalDosEmbargos`),
 * e não a data que o VIOS dá a partir da tarefa (pedido de 07/12/2026: "Embargos contou errado com um dia a menos";
 * o jurídico acertava à mão, com o Enviar 3 dias úteis antes da fatal).
 */
export interface PrazoDosEmbargos {
  fatal: string;
  /** Prazo curto na insolvência (`PRAZO_CURTO_INSOLVENCIA.dias`): pasta da Insolvência ou da Cível | Insolvência. */
  adiaEnviar?: number | null;
  /**
   * Fatal de outro recurso que o fluxo cria (o RECURSO ORDINÁRIO que a SENTENÇA cria): o prazo legal dele
   * (`prazoLegalDaTarefa`) contado da publicação, no calendário do prazo (fora do recesso). Null sem prazo legal.
   */
  fatalDoRecurso?: (nomeDaTarefa: string) => string | null;
}

/**
 * O prazo do Embargos que o fluxo cria, para `fluxoPrevisto`: a fatal pela publicação (`fatalDosEmbargos`) e, na
 * Insolvência e na Cível | Insolvência, o prazo curto (`PRAZO_CURTO_INSOLVENCIA`). Leva também a conta dos outros
 * recursos que o fluxo cria (`fatalDoRecurso`). Null sem a data da publicação.
 */
export function prazoDosEmbargos(publicacao: PrazoDaPublicacao | null, areaDoCatalogo: string | null | undefined): PrazoDosEmbargos | null {
  const fatal = publicacao ? fatalDosEmbargos(publicacao.dataPublicacao, publicacao.contagem, publicacao.ehDiaDePrazo) : null;
  if (!fatal || !publicacao?.dataPublicacao) return null;
  const dataPublicacao = publicacao.dataPublicacao;
  const fatalDoRecurso = (nomeDaTarefa: string) => {
    const dias = prazoLegalDaTarefa(nomeDaTarefa, areaDoCatalogo);
    return dias ? fatalPorContagem(dataPublicacao, dias, publicacao.contagem, publicacao.ehDiaDePrazo) : null;
  };
  const insolvencia = (PRAZO_CURTO_INSOLVENCIA.areas as readonly string[]).includes(chaveNome(areaDoCatalogo));
  return insolvencia ? { fatal, adiaEnviar: PRAZO_CURTO_INSOLVENCIA.dias, fatalDoRecurso } : { fatal, fatalDoRecurso };
}

/**
 * Enviar, Revisar e Protocolar do Embargos de Declaração pela fatal dele (`datasDoPrazo` com a cadeia do próprio
 * Embargos no VIOS: Enviar D-3, Revisar D-2, Protocolar D-1). Null para as outras tarefas e para o Embargos sem 3.
 * PROTOCOLAR. Na insolvência, o Embargos com o Protocolar 4 dias depois do Enviar vai como o prazo curto (D-3).
 */
export function datasDoEmbargos(
  tarefa: Pick<TarefaDoFluxo, "nome" | "filhas">,
  prazo: PrazoDosEmbargos,
  ehDiaUtil: (iso: string) => boolean,
  hoje: string | null
): DatasDoPrazo | null {
  if (!ehEmbargosDeDeclaracao(tarefa.nome)) return null;
  const doVios = cadeiaDoVios({ criacao: tarefa.filhas });
  if (!doVios) return null;
  const curto = Boolean(prazo.adiaEnviar) && doVios.protocolar === PRAZO_CURTO_INSOLVENCIA.protocolarDoVios;
  const cadeia = curto ? cadeiaDoFluxo({ criacao: tarefa.filhas, conclusao: [], adiaEnviar: prazo.adiaEnviar ?? 0 }) : doVios;
  return datasDoPrazo(prazo.fatal, ehDiaUtil, cadeia, hoje);
}

/**
 * O recurso que o fluxo cria, pela fatal contada da publicação: o Embargos de Declaração (`datasDoEmbargos`) e os
 * outros com prazo legal (o RECURSO ORDINÁRIO da SENTENÇA: 8 dias), com o Enviar, o Revisar e o Protocolar pela
 * cadeia do próprio recurso no VIOS (D-3, D-2, D-1). O VIOS contaria da data da tarefa e sem o recesso forense: a
 * SENTENÇA publicada em 11/12/2026 (1002754-60) dava o Revisar e o Protocolar em 21 e 22/12, com a fatal em 25/01/2027
 * (pedido de 11/12/2026: "o recesso precisa ser respeitado"; o jurídico acertava à mão quase toda sentença de dezembro).
 */
export function datasDoRecursoDoFluxo(
  tarefa: Pick<TarefaDoFluxo, "nome" | "filhas">,
  prazo: PrazoDosEmbargos,
  ehDiaUtil: (iso: string) => boolean,
  hoje: string | null
): { datas: DatasDoPrazo; motivo: "embargos" | "recurso" } | null {
  if (ehEmbargosDeDeclaracao(tarefa.nome)) {
    const datas = datasDoEmbargos(tarefa, prazo, ehDiaUtil, hoje);
    return datas ? { datas, motivo: "embargos" } : null;
  }
  const fatal = prazo.fatalDoRecurso?.(tarefa.nome) ?? null;
  const cadeia = fatal ? cadeiaDoVios({ criacao: tarefa.filhas }) : null;
  return fatal && cadeia ? { datas: datasDoPrazo(fatal, ehDiaUtil, cadeia, hoje), motivo: "recurso" } : null;
}

/**
 * Revisar e Protocolar de uma tarefa que o VIOS dá a pessoas fixas, sem a regra do advogado (a HABILITAÇÃO
 * PROCESSUAL da AUDIÊNCIA UNA/INICIAL, com a Manoela): ficam como o VIOS cria, o Revisar com o responsável da
 * vistagem e o Protocolar com quem faz a tarefa de cima e o Samuel. A regra do robô (Revisar com o revisor;
 * Protocolar com o responsável e o Samuel) é a do Revisar e do Protocolar dos prazos; aqui ela tirava a Manoela, e o
 * jurídico ou a Conferência trocava à mão (34 de 35 audiências desde 11/11/2026; pedido de 11/12/2026, 0011988-62).
 * Null nas outras: fica a regra de sempre (`quemFicaNoFluxo`).
 */
export function pessoasDoFluxoDaTarefaDeCima(
  papel: PapelNoFluxo,
  pai: Pick<TarefaDoFluxo, "responsabilidade"> | null | undefined,
  responsavel: string | null
): string[] | null {
  if (papel !== "revisor" && papel !== "protocolar") return null;
  const daCima = pai?.responsabilidade;
  if (!daCima?.fixos.length || daCima.regras?.advogado || daCima.regras?.auxiliar) return null;
  if (papel === "protocolar") return [...daCima.fixos, PESSOA_FIXA_PROTOCOLAR];
  const doResponsavel = separarNomes(responsavel ?? "");
  return doResponsavel.length ? doResponsavel : null;
}

/** O Orquestra não sabe o nome do estagiário da pasta: o VIOS põe quem está na pasta. */
export const ESTAGIARIO_DA_PASTA = "Estagiário da pasta";

/**
 * Quem fica numa tarefa que o fluxo do VIOS cria junto: a mesma regra do robô no lançamento (sama-rpa
 * regras-fluxo.js), com o que o VIOS põe pelo cadastro do tipo.
 * - 2. REVISAR: o revisor da vistagem; 3. PROTOCOLAR: o responsável e o Samuel.
 * - Tipo que o VIOS dá a pessoas fixas ou ao estagiário da pasta, sem a regra do advogado: fica como o VIOS cria
 *   (Larissa no Verificar Ata, o estagiário no Inserir Pauta e na Habilitação). Pasta sem estagiário: o VIOS cria sem
 *   ninguém e o robô põe o responsável da vistagem (senão a tarefa caía no usuário do robô, o Fênix; 12/11/2026).
 *   Na Trabalhista, a INSERIR PAUTA vem como fixa da Manoela (`arvoreComResponsavelDaArea`, 25/11/2026).
 * - Regra do advogado com outra: o responsável da vistagem e quem o VIOS põe.
 * - Só a regra do auxiliar: o revisor da vistagem. Só a do advogado, nenhuma, ou cadastro não lido: o responsável.
 * Com só os fixos lidos (catálogo antigo), ficam os fixos: é o que o VIOS cria quando o tipo não tem a regra do advogado.
 */
export function quemFicaNoFluxo(
  papel: PapelNoFluxo,
  responsabilidade: ResponsabilidadeDoTipo | null,
  pessoas: { responsavel: string | null; revisor: string | null }
): string {
  const responsavel = pessoas.responsavel || "responsável";
  if (papel === "revisor") return pessoas.revisor || "padrão do VIOS (sem revisor)";
  if (papel === "protocolar") return `${responsavel} + ${PESSOA_FIXA_PROTOCOLAR}`;
  if (!responsabilidade) return responsavel;
  const { fixos, regras } = responsabilidade;
  if (!regras) return fixos.length ? fixos.join(", ") : responsavel;
  // O coordenador e o grupo o Orquestra não sabe quem são: aparecem como "padrão do VIOS" quando são só eles.
  const doVios = [...fixos, ...(regras.estagiario ? [ESTAGIARIO_DA_PASTA] : [])];
  const outraRegra = regras.estagiario || regras.coordenador || regras.grupo || fixos.length > 0;
  if (outraRegra && !regras.advogado && !regras.auxiliar) {
    if (!fixos.length && regras.estagiario) return `${ESTAGIARIO_DA_PASTA} (sem estagiário, ${responsavel})`;
    return doVios.length ? doVios.join(", ") : "padrão do VIOS";
  }
  if (outraRegra && regras.advogado) return separarNomes([responsavel, ...doVios].join(",")).join(", ");
  if (regras.auxiliar && !regras.advogado) return pessoas.revisor || "auxiliar da pasta";
  return responsavel;
}

/** Data pela regra do VIOS: N dias (úteis ou corridos; negativo = antes) do dia da criação ou da data da tarefa pai. */
function dataPelaRegra(regra: NonNullable<TarefaDoFluxo["regra"]>, dataDoPai: string | null, hoje: string, ehDiaUtil: (iso: string) => boolean): string | null {
  const inicio = regra.base === "atual" ? hoje : dataDoPai;
  if (!inicio) return null;
  const dias = regra.negativo ? -regra.dias : regra.dias;
  return regra.corridos ? somarDiasCorridos(inicio, dias) : somarDiasUteis(inicio, dias, ehDiaUtil);
}

/**
 * O que o fluxo automático do VIOS vai criar com a tarefa agendada, para conferir antes de mandar ao robô: as
 * tarefas criadas junto (e as que estas criam), com a data de cada uma e quem fica nela (`quemFicaNoFluxo`), e as
 * criadas ao concluir.
 *
 * A data segue as regras do VIOS lidas pelo robô (aba Prazos do tipo e Fluxo Automático - Criação do pai): N dias
 * úteis ou corridos, para a frente ou para trás, a partir do dia do lançamento (`hoje`) ou da data da tarefa pai.
 * Sem a regra lida, só o Revisar e o Protocolar têm data (conta antiga, pela cadeia do fluxo).
 *
 * `datas`: o que o jurídico mudou (data e/ou responsáveis). A filha de uma tarefa mudada é sugerida a partir da nova
 * data, mas o VIOS a cria pela data dele (`dataVios`); todas as datas vão ao robô, que grava a que ficou diferente, com
 * os responsáveis escolhidos (`fluxoParaOVios`).
 *
 * Regras do Orquestra por cima do VIOS (pedidos de 07/12/2026), quando o jurídico não escolheu:
 * - a 1. CIÊNCIA DOS AGENDAMENTOS fica com uma pessoa só, sem estagiário (`cienciaPara`, de `pessoaDaCienciaDoFluxo`)
 *   e, lançada num dia sem expediente (Conferência no domingo), vai no dia útil seguinte;
 * - o EMBARGOS DE DECLARAÇÃO que a tarefa cria (Agravo, Apelação, Recurso Inominado…) conta da publicação, não da data
 *   da tarefa (`embargos`): o VIOS o criaria junto do Enviar do recurso, semanas depois do prazo de 5 dias.
 * E pedidos de 11/12/2026:
 * - o RECURSO ORDINÁRIO que a SENTENÇA cria também conta da publicação, fora do recesso (`datasDoRecursoDoFluxo`);
 * - o Revisar e o Protocolar da HABILITAÇÃO PROCESSUAL ficam como o VIOS cria (`pessoasDoFluxoDaTarefaDeCima`).
 * E a regra geral do recesso (pedido de 16/12/2026): de 20/12 a 04/01 conta como feriado em toda tarefa do fluxo
 * (`calendarioDasTarefas`). O VIOS aceita tarefa nesses dias: o robô grava a data nova (`ajustada: "recesso"`).
 *
 * Vale a data vista na vistagem (pedido de 16/12/2026): com `diaDaVistagem`, a tarefa que o VIOS conta do dia do
 * lançamento (INFORMAR CLIENTE: 1 dia útil) conta do dia em que a pessoa vistou, e não do dia em que a Conferência
 * mandou (`ajustada: "vistagem"`). A que já passou vai hoje. A Ciência dos Agendamentos é sempre do dia do lançamento.
 */
export function fluxoPrevisto(
  agendamento: Pick<AgendamentoResumo, "data" | "responsavel" | "revisor">,
  fluxo: FluxoDaTarefa | null,
  ehDiaUtil: (iso: string) => boolean,
  opcoes: {
    hoje: string;
    /** O dia que a vistagem usou como primeiro dia (`primeiroDiaNaVistagem`); null na própria vistagem: hoje. */
    diaDaVistagem?: string | null;
    datas?: DataDoFluxo[] | null;
    /**
     * Prazo curto (`datasDoPrazo` com `ajustada`): o Revisar e o Protocolar da agendada vão nestas datas, não na
     * conta do VIOS a partir do Enviar (que passaria da fatal). A data escolhida pelo jurídico continua valendo.
     * Com `motivo: "antecipada"` (regra da insolvência), só o Protocolar vem aqui: 1 dia útil antes da fatal.
     */
    apertada?: DatasFixasDoFluxo | null;
    /** Quem fica na Ciência dos Agendamentos que este fluxo cria (`pessoaDaCienciaDoFluxo`); sem ele, a regra do robô. */
    cienciaPara?: string | null;
    /** Fatal do Embargos de Declaração que o fluxo cria, contada da publicação (`fatalDosEmbargos`); sem ela, a do VIOS. */
    embargos?: PrazoDosEmbargos | null;
  }
): TarefaPrevista[] {
  if (!fluxo) return [];
  // A conta antiga segue o VIOS (o que ele cria a partir do Enviar); a regra da insolvência vem em `apertada`.
  const cadeia = cadeiaDoVios(fluxo);
  const escolhas = new Map((opcoes.datas ?? []).map((item) => [chaveDoCaminho(item.caminho), item]));
  const quem = (tarefa: TarefaDoFluxo) => quemFicaNoFluxo(tarefa.papel, tarefa.responsabilidade ?? null, agendamento);
  // Conta antiga (sem a regra lida): só o Revisar e o Protocolar da agendada, pela cadeia do fluxo.
  const legado = (tarefa: TarefaDoFluxo, dataDoPai: string | null, nivel: number, util: (iso: string) => boolean) => {
    if (nivel > 1 || !dataDoPai || !cadeia) return null;
    if (tarefa.papel === "revisor") return cadeia.revisar === null ? null : somarDiasUteis(dataDoPai, cadeia.revisar, util);
    if (tarefa.papel === "protocolar") return somarDiasUteis(dataDoPai, cadeia.protocolar, util);
    return null;
  };
  const dataDe = (tarefa: TarefaDoFluxo, dataDoPai: string | null, nivel: number, util = ehDiaUtil, hoje = opcoes.hoje) =>
    tarefa.regra ? dataPelaRegra(tarefa.regra, dataDoPai, hoje, util) : legado(tarefa, dataDoPai, nivel, util);
  // De que dia conta a tarefa que o VIOS conta do lançamento: do dia da vistagem, menos a Ciência dos Agendamentos.
  const inicioDe = (tarefa: TarefaDoFluxo) => (opcoes.diaDaVistagem && !ehCienciaDosAgendamentos(tarefa.nome) ? opcoes.diaDaVistagem : opcoes.hoje);
  const ehDiaDeTarefa = calendarioDasTarefas(ehDiaUtil);
  // O recesso como feriado. A conta que ainda assim cai nele (dias corridos, 0 dia) sai para o lado em que conta.
  const foraDoRecesso = (tarefa: TarefaDoFluxo, dataDoPai: string | null, nivel: number) => {
    const iso = dataDe(tarefa, dataDoPai, nivel, ehDiaDeTarefa, inicioDe(tarefa));
    return iso && noRecessoDeFimDeAno(iso) ? somarDiasUteis(iso, tarefa.regra?.negativo ? -1 : 1, ehDiaDeTarefa) : iso;
  };

  const previstas: TarefaPrevista[] = [];
  const visitar = (
    tarefas: TarefaDoFluxo[],
    caminhoDoPai: string[],
    viosDoPai: string | null,
    finalDoPai: string | null,
    nivel: number,
    /** Revisar e Protocolar fora da conta do VIOS: os da agendada (`apertada`) ou os do recurso pela publicação. */
    fixas: DatasFixasDoFluxo | null,
    /** A tarefa do fluxo que cria estas (null no 1º nível: é a agendada). */
    pai: TarefaDoFluxo | null,
    /** `finalDoPai` sem a regra do recesso, para saber o que ela mudou. */
    semRecessoDoPai: string | null
  ) => {
    for (const tarefa of tarefas) {
      const caminho = [...caminhoDoPai, tarefa.nome];
      const dataVios = dataDe(tarefa, viosDoPai, nivel);
      const escolha = escolhas.get(chaveDoCaminho(caminho));
      const pedida = escolha?.data || null;
      const escolhidos = escolha?.responsaveis?.length ? escolha.responsaveis : null;
      const fixa =
        !pedida && fixas ? (tarefa.papel === "revisor" ? fixas.revisar : tarefa.papel === "protocolar" ? fixas.protocolar : null) : null;
      // O recurso que a tarefa cria (Embargos; Recurso Ordinário da Sentença): Enviar, Revisar e Protocolar pela fatal
      // dele, contada da publicação.
      const legalDoRecurso =
        !pedida && nivel === 1 && opcoes.embargos ? datasDoRecursoDoFluxo(tarefa, opcoes.embargos, ehDiaUtil, opcoes.hoje) : null;
      const daVistagem = pedida ?? fixa ?? legalDoRecurso?.datas.enviar ?? null;
      const calculada = daVistagem ?? foraDoRecesso(tarefa, finalDoPai, nivel);
      // Nada antes de hoje: a regra do VIOS pode dar uma data passada (ex.: Enviar Custas 5 dias corridos antes de um
      // Enviar que já é hoje); vai para hoje, e o robô grava no VIOS. A escolhida pelo jurídico vale como está.
      const passada = !pedida && calculada !== null && calculada < opcoes.hoje;
      const naoAntesDeHoje = passada ? (daVistagem ? opcoes.hoje : depoisDoRecesso(opcoes.hoje, ehDiaUtil)) : calculada;
      // A Ciência dos Agendamentos é do dia do lançamento: num dia sem expediente, vai no dia útil seguinte.
      const cienciaSemExpediente =
        !pedida && naoAntesDeHoje !== null && ehCienciaDosAgendamentos(tarefa.nome) && !ehDiaUtil(naoAntesDeHoje);
      const data = cienciaSemExpediente && naoAntesDeHoje ? somarDiasUteis(naoAntesDeHoje, 1, ehDiaDeTarefa) : naoAntesDeHoje;
      // A mesma conta sem a regra do recesso: se deu outra data, foi ele.
      const antes = daVistagem ?? dataDe(tarefa, semRecessoDoPai, nivel, ehDiaUtil, inicioDe(tarefa));
      const antesDeHoje = antes !== null && antes < opcoes.hoje && !pedida ? opcoes.hoje : antes;
      const semRecesso =
        antesDeHoje && !pedida && ehCienciaDosAgendamentos(tarefa.nome) && !ehDiaUtil(antesDeHoje) ? somarDiasUteis(antesDeHoje, 1, ehDiaUtil) : antesDeHoje;
      const peloRecesso = !daVistagem && data !== semRecesso;
      const ajustada = peloRecesso
        ? ("recesso" as const)
        : cienciaSemExpediente
          ? ("dia_util" as const)
          : passada
            ? ("hoje" as const)
            : fixa && fixa !== dataVios
              ? (fixas?.motivo ?? "fatal")
              : legalDoRecurso && legalDoRecurso.datas.enviar !== dataVios
                ? legalDoRecurso.motivo
                : !daVistagem && tarefa.regra?.base === "atual" && inicioDe(tarefa) !== opcoes.hoje
                  ? ("vistagem" as const)
                  : null;
      // Ciência dos Agendamentos: uma pessoa só, sem estagiário; o robô recebe a pessoa quando a regra dele daria outra.
      const daRegraDaCiencia =
        !escolhidos && opcoes.cienciaPara && ehCienciaDosAgendamentos(tarefa.nome) && !mesmasPessoas(separarNomes(quem(tarefa)), [opcoes.cienciaPara])
          ? [opcoes.cienciaPara]
          : null;
      // Revisar e Protocolar da Habilitação: como o VIOS cria; vão ao robô, que senão poria a regra dele.
      const daTarefaDeCima = pessoasDoFluxoDaTarefaDeCima(tarefa.papel, pai, agendamento.responsavel);
      const daRegra = escolhidos ? null : (daRegraDaCiencia ?? daTarefaDeCima);
      const padrao = daTarefaDeCima ? daTarefaDeCima.join(", ") : quem(tarefa);
      previstas.push({
        nome: tarefa.nome,
        caminho,
        nivel,
        data,
        dataVios,
        editada: Boolean(pedida),
        ...(ajustada && data !== dataVios ? { ajustada } : {}),
        responsaveis: escolhidos ? escolhidos.join(", ") : daRegra ? daRegra.join(", ") : quem(tarefa),
        ...(escolhidos ? { responsaveisEscolhidos: escolhidos, responsaveisPadrao: padrao } : {}),
        ...(daRegra ? { responsaveisDaRegra: daRegra } : {}),
        quando: "criacao",
        classe: tarefa.classe ?? null,
      });
      const fixasDasFilhas = legalDoRecurso
        ? { revisar: legalDoRecurso.datas.revisar, protocolar: legalDoRecurso.datas.protocolar, motivo: legalDoRecurso.motivo }
        : null;
      // Pelo recesso, a conta para trás pode passar de hoje (Contestação da audiência de 21/01): as filhas seguem a conta,
      // não o dia de hoje, senão o Protocolar cairia no dia da audiência.
      const baseDasFilhas = peloRecesso && passada ? calculada : data;
      visitar(tarefa.filhas, caminho, dataVios, baseDasFilhas, nivel + 1, fixasDasFilhas, tarefa, semRecesso);
    }
  };
  visitar(fluxo.criacao, [], agendamento.data || null, agendamento.data || null, 1, opcoes.apertada ?? null, null, agendamento.data || null);
  for (const tarefa of fluxo.conclusao) {
    previstas.push({
      nome: tarefa.nome,
      caminho: [tarefa.nome],
      nivel: 1,
      data: null,
      dataVios: null,
      editada: false,
      responsaveis: "padrão do VIOS",
      quando: "conclusao",
    });
  }
  return previstas;
}

/**
 * As tarefas do fluxo em árvore, como o VIOS cria: embaixo de cada uma, as que ela cria (Embargos › Revisar ›
 * Protocolar; Apelação › Revisar › Protocolar), mesmo que as datas fiquem fora da ordem do calendário. Entre irmãs,
 * pela data (sem data por último) e, no empate, na ordem do fluxo.
 */
export function emOrdemDeArvore(previstas: TarefaPrevista[]): TarefaPrevista[] {
  const filhas = new Map<string, TarefaPrevista[]>();
  for (const tarefa of previstas) {
    const pai = chaveDoCaminho(tarefa.caminho.slice(0, -1));
    filhas.set(pai, [...(filhas.get(pai) ?? []), tarefa]);
  }
  const ordem = new Map(previstas.map((tarefa, indice) => [tarefa, indice]));
  const porData = (a: TarefaPrevista, b: TarefaPrevista) =>
    (a.data && b.data ? a.data.localeCompare(b.data) : a.data ? -1 : b.data ? 1 : 0) || (ordem.get(a) ?? 0) - (ordem.get(b) ?? 0);
  const saida: TarefaPrevista[] = [];
  const vistas = new Set<TarefaPrevista>();
  const visitar = (chave: string) => {
    for (const tarefa of [...(filhas.get(chave) ?? [])].sort(porData)) {
      if (vistas.has(tarefa)) continue;
      vistas.add(tarefa);
      saida.push(tarefa);
      visitar(chaveDoCaminho(tarefa.caminho));
    }
  };
  visitar(chaveDoCaminho([]));
  // Garantia: nenhuma fica de fora (caminho sem o pai na lista).
  return saida.length === previstas.length ? saida : [...saida, ...previstas.filter((tarefa) => !vistas.has(tarefa))];
}

type MotivoDoAjuste = NonNullable<TarefaPrevista["ajustada"]>;

/** Por que a data saiu da conta do VIOS (`TarefaPrevista.ajustada`), no selo da Conferência. */
export const ROTULO_AJUSTE_CURTO: Record<MotivoDoAjuste, string> = {
  fatal: "apertada antes da fatal",
  hoje: "VIOS daria antes de hoje",
  antecipada: "regra da insolvência",
  adiada: "regra da insolvência (prazo curto)",
  dia_util: "dia útil seguinte",
  embargos: "pela publicação",
  recurso: "pela publicação",
  recesso: "fora do recesso",
  vistagem: "data da vistagem",
};

/** O mesmo, por extenso, na lista do fluxo da vistagem. */
export const ROTULO_AJUSTE: Record<MotivoDoAjuste, string> = {
  fatal: "apertada para caber antes da fatal",
  hoje: "o VIOS daria antes de hoje: vai hoje",
  antecipada: "regra da insolvência: fica 1 dia útil antes da fatal",
  adiada: "regra da insolvência, prazo curto: fica 1 dia útil antes da fatal",
  dia_util: "o VIOS daria num dia sem expediente: vai no dia útil seguinte",
  embargos: "conta da publicação (5 dias no calendário do tribunal), não da data do recurso",
  recurso: "conta da publicação (prazo legal no calendário do tribunal, fora do recesso), não da data da tarefa",
  recesso: "fora do recesso (20/12 a 04/01 conta como feriado)",
  vistagem: "data vista na vistagem: não conta do dia do envio",
};

/**
 * Revisar e Protocolar da agendada fora da conta do VIOS a partir do Enviar (`fluxoPrevisto` › `apertada`; null =
 * fica a do VIOS). Sem `motivo`, o prazo curto a partir de hoje; `"antecipada"` e `"adiada"`, as regras da insolvência
 * (`ANTECIPACAO_INSOLVENCIA` e `PRAZO_CURTO_INSOLVENCIA`).
 */
export interface DatasFixasDoFluxo {
  revisar: string | null;
  protocolar: string | null;
  motivo?: "antecipada" | "adiada" | "embargos" | "recurso";
}

/**
 * Prazo curto a partir de hoje (`datasDoPrazo` com `ajustada`): o Enviar que vai para o VIOS (hoje) e as datas
 * apertadas do Revisar e do Protocolar, até 1 dia útil antes da fatal. Null quando a cadeia do fluxo cabe.
 *
 * Com `data` depois de hoje, o Enviar é o da tarefa (não o de hoje), e o Revisar e o Protocolar apertam a partir dele.
 * É a vistada às 18h ou depois, que vai para o dia útil seguinte (`primeiroDiaDaTarefa`), conferida antes desse dia; e
 * o Enviar escolhido à mão na Conferência. Sem isso, os dois voltavam para a conta do VIOS e passavam da fatal
 * (1000256-57, vistada na sexta às 22h e conferida no domingo: fatal 15/12 com o Protocolar em 16/12; 14/12/2026).
 *
 * Regra da insolvência (`cadeia.antecipada`), quando não aperta: o Enviar é o da tarefa e o VIOS cria o Revisar 1 dia
 * útil depois dele, como deve; o Protocolar ele criaria 2 dias depois, então vai 1 dia útil antes da fatal
 * (`motivo: "antecipada"`), onde estaria sem a regra. O robô grava no VIOS só se ficar diferente. No prazo curto da
 * insolvência (`cadeia.adiada`), o mesmo: o VIOS criaria o Protocolar 4 dias depois do Enviar, depois da fatal; vai 1
 * dia útil antes dela (`motivo: "adiada"`).
 */
export function prazoApertado(
  agendamento: { etiqueta: string; dataFatal: string | null; data?: string | null },
  fluxo: FluxoDaTarefa | null,
  ehDiaUtil: (iso: string) => boolean,
  hoje: string
): ({ enviar: string } & DatasFixasDoFluxo) | null {
  if (agendamento.etiqueta !== "PRAZO" || !agendamento.dataFatal) return null;
  const cadeia = cadeiaDoFluxo(fluxo);
  const datas = datasDoPrazo(agendamento.dataFatal, ehDiaUtil, cadeia, hoje);
  const futuro = Boolean(agendamento.data && agendamento.data > hoje);
  const doEnviar = datas.ajustada && futuro ? datasDoPrazo(agendamento.dataFatal, ehDiaUtil, cadeia, agendamento.data) : datas;
  if (doEnviar.ajustada) return { enviar: doEnviar.enviar, revisar: doEnviar.revisar, protocolar: doEnviar.protocolar };
  const motivo = cadeia?.antecipada ? "antecipada" : cadeia?.adiada ? "adiada" : null;
  if (!motivo) return null;
  const enviar = agendamento.data || datas.enviar;
  const protocolar = vesperaDaFatal(agendamento.dataFatal, enviar, ehDiaUtil);
  return protocolar ? { enviar, revisar: null, protocolar, motivo } : null;
}

/** O dia útil antes da fatal: fora do recesso ou, se esse já ficou antes do Enviar, o do recesso. Null sem nenhum. */
function vesperaDaFatal(dataFatal: string, enviar: string, ehDiaUtil: (iso: string) => boolean): string | null {
  const vesperas = [calendarioDasTarefas(ehDiaUtil), ehDiaUtil].map((util) => somarDiasUteis(dataFatal, -1, util));
  return vesperas.find((vespera) => vespera >= enviar) ?? null;
}

/**
 * Trava da fatal no robô: para onde vão o 2. REVISAR e o 3. PROTOCOLAR que o VIOS criar depois da data fatal, seja
 * qual for o motivo (2166876-03, 14/12/2026). É o dia útil antes da fatal; com o Enviar depois dele, a própria fatal.
 */
export function dataSePassarDaFatal(dataFatal: string | null, enviar: string, ehDiaUtil: (iso: string) => boolean): string | null {
  if (!dataFatal) return null;
  return vesperaDaFatal(dataFatal, enviar, ehDiaUtil) ?? dataFatal;
}

/**
 * O que vai ao robô das tarefas do fluxo: TODAS as datas, como a pessoa vistou e a Conferência revisou (pedido de
 * 16/12/2026), e os responsáveis escolhidos pelo jurídico ou postos pela regra do Orquestra (a Ciência com uma pessoa
 * só). O robô compara cada data com a que o VIOS criou e só mexe na que estiver diferente. Até então iam só as que o
 * Orquestra achava diferentes da conta do VIOS e, sem nada mudado pelo jurídico, só as de uma lista de regras: a
 * ATUALIZAÇÃO DA SÍNTESE, que acompanha o Embargos, ficava de fora e o VIOS a punha na data do recurso (1170657-12:
 * 19/01/2027 na vistagem, 02/02/2027 no VIOS).
 *
 * Não vão: a Ciência e o Embargos repetidos (o robô cancela) e a data da Ciência dos Agendamentos que já é a do dia do
 * lançamento (se o robô só rodar no dia seguinte, ela é a do dia em que ele rodar).
 */
export function fluxoParaOVios(previstas: TarefaPrevista[]): DataDoFluxo[] {
  return previstas.flatMap((tarefa) => {
    if (tarefa.quando !== "criacao" || tarefa.repetida) return [];
    const doLancamento = ehCienciaDosAgendamentos(tarefa.nome) && tarefa.data === tarefa.dataVios;
    const data = doLancamento ? null : tarefa.data;
    const responsaveis = tarefa.responsaveisEscolhidos?.length
      ? tarefa.responsaveisEscolhidos
      : tarefa.responsaveisDaRegra?.length
        ? tarefa.responsaveisDaRegra
        : null;
    if (!data && !responsaveis) return [];
    return [{ caminho: tarefa.caminho, ...(data ? { data } : {}), ...(responsaveis ? { responsaveis } : {}) }];
  });
}

/**
 * A árvore da área com o responsável fixo da área (`responsavelFixoDaArea`) nos tipos em que o VIOS não fixa ninguém,
 * marcado `daArea`. Na Trabalhista, a INSERIR PAUTA que o fluxo cria junto com audiências, sessões e perícias aparece
 * com a Manoela, e não com o advogado do processo (pedido de 25/11/2026: o jurídico trocava à mão em quase toda
 * audiência). Vale para a vistagem, a Conferência, o Check e o envio ao robô (`arvoreDaPublicacao`).
 */
export function arvoreComResponsavelDaArea(arvore: Map<number, TipoNaArvore>, area: string | null): Map<number, TipoNaArvore> {
  if (!temResponsavelFixoNaArea(area)) return arvore;
  let mudou = false;
  const comFixo = new Map(
    [...arvore].map(([id, tipo]): [number, TipoNaArvore] => {
      const fixo = tipo.responsabilidade?.fixos.length ? null : responsavelFixoDaArea(area, tipo.nome);
      if (!fixo) return [id, tipo];
      mudou = true;
      return [id, { ...tipo, responsabilidade: { fixos: [fixo], regras: null, daArea: true } }];
    })
  );
  return mudou ? comFixo : arvore;
}

/**
 * As tarefas do fluxo com o responsável fixo da área (`daArea`), como se o jurídico as tivesse escolhido: o VIOS não
 * conhece a regra (põe o estagiário da pasta ou ninguém), então o robô recebe a pessoa. As escolhidas pelo jurídico
 * valem mais (`comResponsaveisFixosNoFluxo`).
 */
export function responsaveisFixosDoFluxo(fluxo: Pick<FluxoDaTarefa, "criacao"> | null): DataDoFluxo[] {
  const fixos: DataDoFluxo[] = [];
  const visitar = (tarefas: TarefaDoFluxo[], acima: string[]) => {
    for (const tarefa of tarefas) {
      const caminho = [...acima, tarefa.nome];
      if (tarefa.responsabilidade?.daArea && tarefa.responsabilidade.fixos.length) fixos.push({ caminho, responsaveis: tarefa.responsabilidade.fixos });
      visitar(tarefa.filhas, caminho);
    }
  };
  visitar(fluxo?.criacao ?? [], []);
  return fixos;
}

/** As datas e os responsáveis do fluxo para o robô, com os fixos da área onde o jurídico não escolheu ninguém. */
export function comResponsaveisFixosNoFluxo(datas: DataDoFluxo[], fixos: DataDoFluxo[]): DataDoFluxo[] {
  if (!fixos.length) return datas;
  const resultado = datas.map((item) => ({ ...item }));
  for (const fixo of fixos) {
    const existente = resultado.find((item) => chaveDoCaminho(item.caminho) === chaveDoCaminho(fixo.caminho));
    if (!existente) resultado.push(fixo);
    else if (!existente.responsaveis?.length) existente.responsaveis = fixo.responsaveis;
  }
  return resultado;
}

/** Caminhos das tarefas que o fluxo cria junto (para aceitar só datas de tarefas que existem). */
export function caminhosDoFluxo(fluxo: FluxoDaTarefa | null): Set<string> {
  const caminhos = new Set<string>();
  const visitar = (tarefas: TarefaDoFluxo[], acima: string[]) => {
    for (const tarefa of tarefas) {
      const caminho = [...acima, tarefa.nome];
      caminhos.add(chaveDoCaminho(caminho));
      visitar(tarefa.filhas, caminho);
    }
  };
  visitar(fluxo?.criacao ?? [], []);
  return caminhos;
}
