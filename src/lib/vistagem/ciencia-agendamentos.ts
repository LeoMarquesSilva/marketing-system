import { HORA_LIMITE_DO_DIA, RESPONSAVEL_FIXO_DA_AREA, chaveDoCaminho, chaveNome, escritorioDaArea, renunciaComDataFixa } from "./agendamento";
import { calendarioDasTarefas, somarDiasUteis } from "./dias-uteis";
import type { FluxoDaTarefa, TarefaDoFluxo } from "./fluxo-vios";

/**
 * "1. CIÊNCIA DOS AGENDAMENTOS" em todo agendamento: quando nenhuma tarefa agendada para a publicação é a Ciência
 * e o fluxo automático do VIOS de nenhuma delas a cria, o Orquestra acrescenta uma (o robô lança junto).
 * Vai para uma pessoa só, nunca estagiário (cargo no RH do Orquestra), salvo a estagiária fixa da área (Manoela, na
 * Trabalhista): `pessoaDaCiencia`, pedido de 07/12/2026. CIÊNCIA NF, VERIFICAR RENÚNCIA e SESSÃO DE JULGAMENTO ficam
 * de fora: vistagem só com elas não leva a Ciência dos Agendamentos (nem contam como primeira tarefa para escolher o
 * responsável).
 */

export interface PessoaDaTarefa {
  /** Id do usuário no VIOS; null na tela do jurídico, que trabalha com o nome. */
  id: string | null;
  nome: string;
}

export interface TarefaParaCiencia {
  tarefa: string;
  tarefaId: string | null;
  responsaveis: PessoaDaTarefa[];
  revisor: PessoaDaTarefa | null;
}

/** "1. CIÊNCIA DOS AGENDAMENTOS" (Trabalhista, Cível… é o tipo 321; Insolvência, o 619). */
export function ehCienciaDosAgendamentos(nome: string | null | undefined): boolean {
  return chaveNome(nome).replace(/^\d+\s*\.\s*/, "") === "CIENCIA DOS AGENDAMENTOS";
}

/**
 * Data da Ciência dos Agendamentos que o Orquestra cria, na hora da vistagem: o próprio dia; às 18h ou depois (ou num
 * dia sem expediente), o dia útil seguinte, porque a Conferência só manda ao robô no próximo dia de trabalho
 * (pedido de 13/11/2026). Sem isso, a Conferência via a data da vistagem, já passada, e ajustava à mão pelo lápis.
 */
export function dataDaCienciaNaVistagem(hoje: string, hora: number, ehDiaUtil: (iso: string) => boolean): string {
  const ehDiaDeTarefa = calendarioDasTarefas(ehDiaUtil);
  return hora >= HORA_LIMITE_DO_DIA || !ehDiaDeTarefa(hoje) ? somarDiasUteis(hoje, 1, ehDiaDeTarefa) : hoje;
}

/**
 * Data com que a tarefa vai ao VIOS no envio ao robô: a Ciência dos Agendamentos é para o dia do lançamento, então,
 * se a data gravada já passou (vistada num dia, conferida noutro), vai com a do envio. Num dia sem expediente (a
 * Conferência validou no domingo), vai no dia útil seguinte (pedido de 07/12/2026: 1001226-48 e 5001724-94 iam para
 * domingo, 06/12). As outras tarefas não mudam.
 */
export function dataDaCienciaNoEnvio(tarefa: string, data: string, hoje: string, ehDiaUtil: (iso: string) => boolean): string {
  if (!ehCienciaDosAgendamentos(tarefa)) return data;
  const dia = data < hoje ? hoje : data;
  const ehDiaDeTarefa = calendarioDasTarefas(ehDiaUtil);
  return ehDiaDeTarefa(dia) ? dia : somarDiasUteis(dia, 1, ehDiaDeTarefa);
}

/** CIÊNCIA NF não pede Ciência dos Agendamentos (nem conta como primeira tarefa para escolher o responsável). */
export function ehCienciaNf(nome: string | null | undefined): boolean {
  return chaveNome(nome) === "CIENCIA NF";
}

/** VERIFICAR RENÚNCIA (Providência): segue a CIÊNCIA NF, sem a Ciência dos Agendamentos e com o check automático (pedido de 10/11/2026). */
export function ehVerificarRenuncia(nome: string | null | undefined): boolean {
  return chaveNome(nome) === "VERIFICAR RENUNCIA";
}

/**
 * Publicação de Operações Legais só com a VERIFICAR RENÚNCIA (pedido de 18/11/2026): vai direto ao robô, sem a
 * Conferência da controladoria, e o check é o automático (`notaDoCheckAutomatico`). Com outra tarefa junto, ou em
 * outra área, segue a esteira de sempre.
 */
export function vaiDiretoAoRobo(area: string | null | undefined, tarefas: { tarefa: string }[]): boolean {
  return tarefas.length === 1 && renunciaComDataFixa(tarefas[0].tarefa, area);
}

/**
 * Tarefas que não pedem a Ciência dos Agendamentos: CIÊNCIA NF e SESSÃO DE JULGAMENTO (pedido de 06/11/2026) e
 * VERIFICAR RENÚNCIA (pedido de 10/11/2026).
 */
export function naoPedeCiencia(nome: string | null | undefined): boolean {
  return ehCienciaNf(nome) || ehVerificarRenuncia(nome) || chaveNome(nome) === "SESSAO DE JULGAMENTO";
}

/** O fluxo automático do VIOS (em qualquer nível do que cria junto) já cria a Ciência dos Agendamentos? */
export function fluxoCriaCiencia(fluxo: FluxoDaTarefa | null | undefined): boolean {
  const cria = (tarefas: TarefaDoFluxo[]): boolean => tarefas.some((tarefa) => ehCienciaDosAgendamentos(tarefa.nome) || cria(tarefa.filhas));
  return Boolean(fluxo && cria(fluxo.criacao));
}

/** "EMBARGOS DE DECLARAÇÃO" (19, 450 e 462 no VIOS), e não a RESPOSTA AOS EMBARGOS DE DECLARAÇÃO. */
export function ehEmbargosDeDeclaracao(nome: string | null | undefined): boolean {
  return chaveNome(nome).replace(/^\d+\s*\.\s*/, "") === "EMBARGOS DE DECLARACAO";
}

/** Uma tarefa da vistagem com o fluxo do VIOS dela, na ordem em que foi incluída. */
export interface TarefaComFluxo<T> {
  chave: T;
  nome: string;
  fluxo: FluxoDaTarefa | null | undefined;
}

/** Qual fica: a própria tarefa (caminho null) ou o caminho no fluxo dela; null quando nenhuma tem. */
export type QualFica<T> = { chave: T; caminho: string[] | null } | null;

/**
 * A primeira na ordem das tarefas: a própria tarefa ou, no fluxo dela, a mais perto (menor nível; no empate, a
 * primeira do fluxo). `fora` tira um ramo do fluxo (o Embargos repetido, com o que ele cria).
 */
function primeiraNaOrdem<T>(
  tarefas: TarefaComFluxo<T>[],
  procurada: (nome: string) => boolean,
  fora: (chave: T, caminho: string[]) => boolean = () => false
): QualFica<T> {
  for (const tarefa of tarefas) {
    if (procurada(tarefa.nome)) return { chave: tarefa.chave, caminho: null };
    const dentro = (itens: { tarefa: TarefaDoFluxo; caminho: string[] }[]) => itens.filter((item) => !fora(tarefa.chave, item.caminho));
    let nivel = dentro((tarefa.fluxo?.criacao ?? []).map((filha) => ({ tarefa: filha, caminho: [filha.nome] })));
    for (let profundidade = 0; nivel.length && profundidade < 10; profundidade++) {
      const achada = nivel.find((item) => procurada(item.tarefa.nome));
      if (achada) return { chave: tarefa.chave, caminho: achada.caminho };
      nivel = dentro(nivel.flatMap((item) => item.tarefa.filhas.map((filha) => ({ tarefa: filha, caminho: [...item.caminho, filha.nome] }))));
    }
  }
  return null;
}

function mesmaTarefa<T>(fica: QualFica<T>, chave: T, caminho: string[] | null): boolean {
  if (!fica || fica.chave !== chave) return false;
  return caminho === null ? fica.caminho === null : fica.caminho !== null && chaveDoCaminho(fica.caminho) === chaveDoCaminho(caminho);
}

/**
 * Um Embargos de Declaração só por vistagem (pedido de 17/11/2026): o AIRR e o AGRAVO INTERNO (e o Recurso de
 * Revista, o Agravo de Petição…) criam cada um o seu no fluxo do VIOS. Fica o da primeira tarefa incluída (o mais
 * perto dela no fluxo) e o robô cancela os outros no VIOS (tipo Duplicidade), com o 2. REVISAR e o 3. PROTOCOLAR
 * que cada um cria. Quando o jurídico pede o Embargos como tarefa, fica o pedido (com a data que ele escolheu) e os
 * do fluxo são cancelados; o pedido nunca é cancelado. O robô segue a mesma regra no lançamento (sama-rpa).
 */
export function embargosQueFica<T>(tarefas: TarefaComFluxo<T>[]): QualFica<T> {
  const pedido = tarefas.find((tarefa) => ehEmbargosDeDeclaracao(tarefa.nome));
  return pedido ? { chave: pedido.chave, caminho: null } : primeiraNaOrdem(tarefas, ehEmbargosDeDeclaracao);
}

/** O caminho passa por um Embargos de Declaração do fluxo que não é o que fica (o robô cancela o ramo inteiro)? */
function noEmbargosRepetido<T>(embargos: QualFica<T>, chave: T, caminho: string[]): boolean {
  return caminho.some((nome, indice) => ehEmbargosDeDeclaracao(nome) && !mesmaTarefa(embargos, chave, caminho.slice(0, indice + 1)));
}

/**
 * Uma Ciência dos Agendamentos só por vistagem: quando o fluxo do VIOS cria mais de uma (a Apelação cria a dela e
 * um Embargos de Declaração que cria outra; ou duas tarefas pedidas, cada uma com a sua), fica a da primeira tarefa
 * incluída e o robô cancela as outras no VIOS (tipo Duplicidade). Dentro do fluxo de uma tarefa, fica a mais perto
 * dela (menor nível; no empate, a primeira do fluxo). A que está num Embargos repetido não conta: sai com ele.
 * Devolve qual fica: a própria tarefa (caminho null, quando ela é a Ciência) ou o caminho no fluxo dela; null
 * quando nenhuma cria Ciência. O robô segue a mesma regra no lançamento (sama-rpa).
 */
export function cienciaQueFica<T>(tarefas: TarefaComFluxo<T>[]): QualFica<T> {
  const embargos = embargosQueFica(tarefas);
  return primeiraNaOrdem(tarefas, ehCienciaDosAgendamentos, (chave, caminho) => noEmbargosRepetido(embargos, chave, caminho));
}

/**
 * O que o robô cancela no VIOS depois de lançar (tipo Duplicidade): a Ciência dos Agendamentos e o Embargos de
 * Declaração repetidos (`cienciaQueFica`, `embargosQueFica`), este com tudo o que ele cria. Diz, para a tarefa
 * pedida (caminho null) ou para uma do fluxo dela, se fica repetida.
 */
export function repetidasNaVistagem<T>(tarefas: TarefaComFluxo<T>[]): (chave: T, caminho: string[] | null) => boolean {
  const embargos = embargosQueFica(tarefas);
  const ciencia = cienciaQueFica(tarefas);
  return (chave, caminho) => {
    if (caminho === null) {
      const pedida = tarefas.find((tarefa) => tarefa.chave === chave);
      return Boolean(pedida && ehCienciaDosAgendamentos(pedida.nome) && !mesmaTarefa(ciencia, chave, null));
    }
    if (noEmbargosRepetido(embargos, chave, caminho)) return true;
    return ehCienciaDosAgendamentos(caminho[caminho.length - 1]) && !mesmaTarefa(ciencia, chave, caminho);
  };
}

/** Por que a tarefa do fluxo sai: é a Ciência repetida, o Embargos repetido ou uma que o Embargos repetido cria. */
export type Repetida = "ciencia" | "embargos" | "do_embargos";

/** Qual repetida é a tarefa do fluxo neste caminho (já marcada como repetida). */
export function repetidaDoCaminho(caminho: string[]): Repetida {
  if (ehEmbargosDeDeclaracao(caminho[caminho.length - 1])) return "embargos";
  return caminho.some(ehEmbargosDeDeclaracao) ? "do_embargos" : "ciencia";
}

/** O que a tela diz da tarefa repetida (o robô cancela no VIOS depois de lançar). */
export const TEXTO_DA_REPETIDA: Record<Repetida, string> = {
  ciencia: "repetida: o robô cancela no VIOS (Duplicidade); fica a da primeira tarefa",
  embargos: "repetido: o robô cancela no VIOS (Duplicidade), com o que ele cria; fica o da primeira tarefa",
  do_embargos: "do Embargos repetido: o robô cancela no VIOS (Duplicidade)",
};

export function textoDaRepetida(caminho: string[]): string {
  return TEXTO_DA_REPETIDA[repetidaDoCaminho(caminho)];
}

/** O fluxo automático do VIOS cria junto (em qualquer nível) o tipo deste id ou uma tarefa com este nome? */
function fluxoCriaTarefa(fluxo: FluxoDaTarefa | null | undefined, tarefaId: string | null, nome: string): boolean {
  const chave = chaveNome(nome);
  const cria = (tarefas: TarefaDoFluxo[]): boolean =>
    tarefas.some((tarefa) => (tarefaId !== null && tarefa.id === tarefaId) || chaveNome(tarefa.nome) === chave || cria(tarefa.filhas));
  return Boolean(fluxo && chave && cria(fluxo.criacao));
}

/**
 * Tarefa pedida que o fluxo automático do VIOS de outra tarefa da mesma vistagem já cria junto (pedido de 26/11/2026:
 * a AUDIÊNCIA UNA/INICIAL cria a CONTESTAÇÃO; a IA sugeria as duas e, com as duas, a CONTESTAÇÃO ficava duplicada no
 * VIOS). Vale para qualquer par da árvore do VIOS (as audiências também criam a INFORMAR CLIENTE). Casa pelo id do tipo
 * ou pelo nome: o fluxo da audiência cria a CONTESTAÇÃO 418, e a lista da área pode ter outra de mesmo nome. Devolve o
 * nome da tarefa cujo fluxo já cria esta, ou null. Quando duas se criam uma à outra, fica a primeira. A Ciência dos
 * Agendamentos e o Embargos de Declaração têm regra própria (`repetidasNaVistagem`: o robô cancela as do fluxo).
 */
export function criadaPeloFluxoDeOutra<T>(
  tarefas: (TarefaComFluxo<T> & { tarefaId: string | null })[]
): (chave: T) => string | null {
  const criadaPor = new Map<T, string>();
  tarefas.forEach((tarefa, indice) => {
    if (ehCienciaDosAgendamentos(tarefa.nome) || ehEmbargosDeDeclaracao(tarefa.nome)) return;
    const criadora = tarefas.find(
      (outra, outroIndice) =>
        outroIndice !== indice &&
        fluxoCriaTarefa(outra.fluxo, tarefa.tarefaId, tarefa.nome) &&
        // uma cria a outra e a outra cria esta: fica a primeira
        !(outroIndice > indice && fluxoCriaTarefa(tarefa.fluxo, outra.tarefaId, outra.nome))
    );
    if (criadora) criadaPor.set(tarefa.chave, criadora.nome);
  });
  return (chave) => criadaPor.get(chave) ?? null;
}

export function ehReestruturacao(area: string | null | undefined): boolean {
  return escritorioDaArea(area) === "Reestruturação";
}

/** Quem é estagiário e em que área está a publicação: o que decide quem pode ficar com a Ciência. */
export interface QuemRecebeCiencia {
  /** Escritório/área da publicação. */
  area: string | null | undefined;
  /** Cargo de estagiário no RH do Orquestra (pelo id do VIOS ou, na tela do jurídico, pelo nome). */
  ehEstagiario: (pessoa: PessoaDaTarefa) => boolean;
  /** Cargo de Advogado Júnior no RH do Orquestra: tem a preferência na Ciência (`pessoaDaCiencia`). */
  ehJunior?: (pessoa: PessoaDaTarefa) => boolean;
  /** Setor Operações Legais no RH (a controladoria): fica fora da Ciência das outras áreas (`podeReceberCiencia`). */
  ehOperacoesLegais?: (pessoa: PessoaDaTarefa) => boolean;
  /** Advogado responsável da pasta no VIOS: fica com a Ciência quando ninguém das tarefas pode receber. */
  advogadoDaPasta?: PessoaDaTarefa | null;
}

/** A publicação é da própria Operações Legais (VERIFICAR RENÚNCIA, mala direta): aí a controladoria recebe a Ciência. */
function ehDaOperacoesLegais(area: string | null | undefined): boolean {
  return chaveNome(escritorioDaArea(area) ?? area) === chaveNome("Operações Legais");
}

/** A estagiária fixa da área (Manoela, na Trabalhista: `RESPONSAVEL_FIXO_DA_AREA`). */
function ehFixaDaArea(pessoa: PessoaDaTarefa, quem: QuemRecebeCiencia): boolean {
  const area = chaveNome(quem.area);
  return RESPONSAVEL_FIXO_DA_AREA.some((regra) => chaveNome(regra.area) === area && chaveNome(regra.responsavel) === chaveNome(pessoa.nome));
}

/**
 * Pode receber a Ciência dos Agendamentos: quem não é estagiário e, na área com responsável fixo, a estagiária fixa
 * dela (Manoela, na Trabalhista: `RESPONSAVEL_FIXO_DA_AREA`). Pedido de 07/12/2026: "estagiário não pode ter ciência
 * dos agendamentos, salvo a Manu do Trabalhista". Quem é de Operações Legais também fica de fora nas outras áreas:
 * a tarefa é da controladoria (ATUALIZAÇÃO DE CADASTRO), e a Ciência é do jurídico da pasta (0006445-86, 07/12/2026).
 */
export function podeReceberCiencia(pessoa: PessoaDaTarefa, quem: QuemRecebeCiencia): boolean {
  if (!pessoa.nome.trim()) return false;
  if (ehFixaDaArea(pessoa, quem)) return true;
  if (quem.ehEstagiario(pessoa)) return false;
  return !(quem.ehOperacoesLegais?.(pessoa) && !ehDaOperacoesLegais(quem.area));
}

/**
 * Tem a preferência na Ciência, entre os responsáveis da tarefa de origem: o Advogado Júnior e, na área com
 * responsável fixo, a estagiária fixa dela.
 */
function preferidaNaCiencia(pessoa: PessoaDaTarefa, quem: QuemRecebeCiencia): boolean {
  return podeReceberCiencia(pessoa, quem) && (Boolean(quem.ehJunior?.(pessoa)) || ehFixaDaArea(pessoa, quem));
}

/**
 * A pessoa da Ciência dos Agendamentos, uma só (pedido de 07/12/2026: ia para todos os responsáveis da primeira
 * tarefa, e o estagiário junto; 1001226-48 foi para a Laura, estagiária, e o Lucas). Procura, nesta ordem, os
 * responsáveis da tarefa de onde ela sai (`origem`: a primeira que pede a Ciência, ou a que a cria no fluxo), o revisor
 * dela e depois os responsáveis e os revisores das outras tarefas, e fica o primeiro que pode receber
 * (`podeReceberCiencia`): normalmente quem faz o Enviar. Entre vários responsáveis da tarefa de origem, o Advogado
 * Júnior (ou a estagiária fixa da área) tem a preferência. Pedido de 07/12/2026, 4002131-65: INFORMAR CLIENTE com
 * Vinícius Canto (estagiário), Gabriela Bossi (Pleno) e Daniela (Júnior) → Daniela. A preferência vale só dentro dos
 * responsáveis da tarefa (pedido de 10/12/2026, 4002051-43: Lucca, Pleno, no Enviar e Ana, Júnior, de revisora → Lucca;
 * a Conferência: "essa regra é só quando tem mais de um adv e estag na tarefa"). Sem ninguém das tarefas que possa receber,
 * fica o advogado responsável da pasta (pedido de 07/12/2026, 0006445-86: ATUALIZAÇÃO DE CADASTRO só com Operações
 * Legais → Lucca; das Ciências que saíram só com Operações Legais e foram trocadas à mão, 18 de 20 foram para ele);
 * se nem ele pode, o primeiro responsável da tarefa de origem. `deFora`: os estagiários da tarefa de origem que
 * ficaram sem a Ciência, para a tela explicar.
 */
export function pessoaDaCiencia(
  tarefas: TarefaParaCiencia[],
  quem: QuemRecebeCiencia,
  origem: number | null = null
): { pessoa: PessoaDaTarefa; deFora: string[] } | null {
  const pedem = tarefas.filter((tarefa) => tarefa.tarefa.trim() && !naoPedeCiencia(tarefa.tarefa) && !ehCienciaDosAgendamentos(tarefa.tarefa));
  const primeira = origem !== null ? tarefas[origem] : pedem[0];
  // Sem o responsável da tarefa de origem ainda escolhido, não há o que decidir.
  if (!primeira?.responsaveis.some((pessoa) => pessoa.nome.trim())) return null;
  const outras = pedem.filter((tarefa) => tarefa !== primeira);
  const candidatas = [
    ...primeira.responsaveis,
    ...(primeira.revisor ? [primeira.revisor] : []),
    ...outras.flatMap((tarefa) => tarefa.responsaveis),
    ...outras.flatMap((tarefa) => (tarefa.revisor ? [tarefa.revisor] : [])),
  ];
  const daPasta = quem.advogadoDaPasta && podeReceberCiencia(quem.advogadoDaPasta, quem) ? quem.advogadoDaPasta : undefined;
  const escolhida =
    primeira.responsaveis.find((pessoa) => preferidaNaCiencia(pessoa, quem)) ??
    candidatas.find((pessoa) => podeReceberCiencia(pessoa, quem)) ??
    daPasta;
  const daOrigem = primeira.responsaveis.filter((pessoa) => pessoa.nome.trim());
  const pessoa = escolhida ?? daOrigem[0];
  if (!pessoa) return null;
  const deFora = daOrigem
    .filter((outra) => chaveNome(outra.nome) !== chaveNome(pessoa.nome) && quem.ehEstagiario(outra) && !ehFixaDaArea(outra, quem))
    .map((outra) => outra.nome);
  return { pessoa, deFora };
}

/**
 * Quem recebe a Ciência que o Orquestra cria, ou null quando não precisa criar (alguma tarefa já é a Ciência,
 * o fluxo do VIOS de alguma a cria, ou ainda não há tarefa com responsável). Uma pessoa só, sem estagiário
 * (`pessoaDaCiencia`).
 */
export function cienciaDosAgendamentos(
  tarefas: TarefaParaCiencia[],
  opcoes: QuemRecebeCiencia & {
    fluxoDe: (tarefaId: string) => FluxoDaTarefa | null | undefined;
  }
): { responsaveis: PessoaDaTarefa[]; deFora: string[] } | null {
  const escolhidas = tarefas.filter((tarefa) => tarefa.tarefa.trim());
  if (!escolhidas.length) return null;
  const jaTem = escolhidas.some(
    (tarefa) => ehCienciaDosAgendamentos(tarefa.tarefa) || (tarefa.tarefaId !== null && fluxoCriaCiencia(opcoes.fluxoDe(tarefa.tarefaId)))
  );
  if (jaTem) return null;
  // Vistagem só com CIÊNCIA NF ou SESSÃO DE JULGAMENTO não leva Ciência dos Agendamentos; com outras tarefas,
  // vale a primeira delas.
  if (!escolhidas.some((tarefa) => !naoPedeCiencia(tarefa.tarefa))) return null;
  const escolhida = pessoaDaCiencia(escolhidas, opcoes);
  return escolhida ? { responsaveis: [escolhida.pessoa], deFora: escolhida.deFora } : null;
}

/**
 * Quem fica na Ciência dos Agendamentos que o fluxo do VIOS de cada tarefa cria (a que não é repetida): o VIOS e o
 * robô põem os responsáveis da tarefa que a cria, e o Orquestra manda uma pessoa só, sem estagiário
 * (`pessoaDaCiencia`, a partir dessa tarefa). Devolve, para o índice da tarefa, o nome; null sem pessoa.
 */
export function pessoaDaCienciaDoFluxo(tarefas: TarefaParaCiencia[], quem: QuemRecebeCiencia): (indice: number) => string | null {
  return (indice) => (tarefas[indice] ? pessoaDaCiencia(tarefas, quem, indice)?.pessoa.nome ?? null : null);
}

/**
 * `QuemRecebeCiencia` pelos nomes (as telas e o fluxo previsto trabalham com o nome): os nomes de cada cargo/setor do
 * RH, comparados por `chaveNome`, e o advogado responsável da pasta.
 */
export function quemRecebeCienciaPorNome(opcoes: {
  area: string | null | undefined;
  advogadoDaPasta?: string | null;
  estagiarios: Iterable<string>;
  juniores?: Iterable<string>;
  operacoesLegais?: Iterable<string>;
}): QuemRecebeCiencia {
  const chaves = (nomes: Iterable<string> | undefined) => new Set(Array.from(nomes ?? [], (nome) => chaveNome(nome)));
  const estagiarios = chaves(opcoes.estagiarios);
  const juniores = chaves(opcoes.juniores);
  const operacoesLegais = chaves(opcoes.operacoesLegais);
  const advogado = opcoes.advogadoDaPasta?.trim();
  return {
    area: opcoes.area,
    ehEstagiario: (pessoa) => estagiarios.has(chaveNome(pessoa.nome)),
    ehJunior: (pessoa) => juniores.has(chaveNome(pessoa.nome)),
    ehOperacoesLegais: (pessoa) => operacoesLegais.has(chaveNome(pessoa.nome)),
    advogadoDaPasta: advogado ? { id: null, nome: advogado } : null,
  };
}
