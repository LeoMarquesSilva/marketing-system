import { chaveDoCaminho, chaveNome, nomesDasPessoas } from "./agendamento";
import type { TarefaNoVios } from "./fila-vios";
import { papelNoFluxo } from "./fluxo-vios";
import type { DataDoFluxo, TarefaPrevista } from "./types";

/**
 * Fluxo das tarefas no Check (pedido de 15/12/2026): cada tarefa que o VIOS criou junto com a pedida × o que se esperava
 * dela. Antes, o Check só comparava a tarefa pedida e as datas que o jurídico mudou; a SENTENÇA do 1000820-93 saía
 * "Confere" com 4 datas do fluxo que o robô não teve tempo de gravar.
 *
 * Dois pesos: o que foi PEDIDO ao robô e saiu diferente diverge; o que o Orquestra só previa (a conta de datas do
 * próprio VIOS, a pessoa fixa do tipo) e saiu diferente fica "conferir no VIOS", porque a previsão pode estar velha.
 */

/** O que se esperava de uma tarefa do fluxo. */
export interface TarefaEsperada {
  nome: string;
  caminho: string[];
  /** AAAA-MM-DD; null quando não se sabe. */
  data: string | null;
  /** A data foi ao robô (do jurídico ou de uma regra do Orquestra); false: é a previsão da conta do VIOS. */
  dataPedida: boolean;
  /** Null quando o Orquestra não sabe quem o VIOS põe (estagiário da pasta, coordenador, grupo). */
  responsaveis: string[] | null;
  /** Escolhidos ou de uma regra enviada ao robô, e o Revisar e o Protocolar (revisor e responsável da vistagem). */
  responsaveisPedidos: boolean;
}

/** O que o robô avisou sobre as tarefas do fluxo que ele não conseguiu trocar ou reler. */
export interface FalhaNoFluxo {
  ci: string;
  motivo: string;
}

/** O retorno do robô que interessa ao Check de uma tarefa pedida. */
export interface RetornoNoCheck {
  avisos: string[];
  falhas: FalhaNoFluxo[];
}

export type SituacaoNoFluxo = "confere" | "diverge" | "conferir";

/** Uma tarefa do fluxo conferida: como ficou no VIOS e o que se esperava. */
export interface LinhaConferida {
  /** Null: era esperada e não está entre as que o robô devolveu. */
  ci: string | null;
  nome: string;
  /** "EMBARGOS DE DECLARAÇÃO › 2. REVISAR": distingue as de mesmo nome. */
  rotulo: string;
  /** Null: sem o que comparar (não havia previsão para ela). */
  situacao: SituacaoNoFluxo | null;
  data: { esperada: string; noVios: string | null; pedida: boolean; situacao: SituacaoNoFluxo } | null;
  responsavel: { esperados: string[]; noVios: string[]; faltando: string[]; pedidos: boolean; situacao: SituacaoNoFluxo } | null;
  /** Por que o robô não garante esta linha (sem tempo, erro na tela do VIOS). */
  falha: string | null;
}

/** Textos de `quemFicaNoFluxo` no lugar de um nome: o Orquestra não sabe quem é, e não há o que comparar. */
const SEM_NOME = /estagi[aá]rio da pasta|padr[aã]o do VIOS|auxiliar da pasta|^respons[aá]vel$/i;

function pessoasEsperadas(texto: string): string[] | null {
  const nomes = nomesDasPessoas(texto);
  return nomes.length && !nomes.some((nome) => SEM_NOME.test(nome)) ? nomes : null;
}

/**
 * O que se esperava de cada tarefa do fluxo: a previsão da Conferência (`comFluxoPrevisto`), com o que foi enviado ao
 * robô (`lancamento.tarefas[].fluxo_datas`) por cima. As repetidas ficam de fora (o robô cancela). Sem a previsão,
 * sobra só o que foi enviado.
 */
export function esperadasDoFluxo(previstas: TarefaPrevista[], enviadas: DataDoFluxo[]): TarefaEsperada[] {
  const porCaminho = new Map(enviadas.map((enviada) => [chaveDoCaminho(enviada.caminho), enviada]));
  const doFluxo = previstas.filter((tarefa) => tarefa.quando === "criacao");
  const esperadas = doFluxo
    .filter((tarefa) => !tarefa.repetida)
    .map((tarefa): TarefaEsperada => {
      const enviada = porCaminho.get(chaveDoCaminho(tarefa.caminho));
      const papel = papelNoFluxo(tarefa.nome);
      return {
        nome: tarefa.nome,
        caminho: tarefa.caminho,
        // Lançada antes da regra do recesso (16/12/2026): a data dela não foi ao robô, e o esperado é a conta do VIOS.
        data: enviada?.data ?? (tarefa.ajustada === "recesso" ? tarefa.dataVios : tarefa.data),
        dataPedida: Boolean(enviada?.data) || tarefa.editada,
        responsaveis: enviada?.responsaveis?.length ? enviada.responsaveis : pessoasEsperadas(tarefa.responsaveis),
        responsaveisPedidos: Boolean(enviada?.responsaveis?.length || tarefa.responsaveisEscolhidos?.length) || papel !== "responsavel",
      };
    });
  const naPrevisao = new Set(doFluxo.map((tarefa) => chaveDoCaminho(tarefa.caminho)));
  const soEnviadas = enviadas
    .filter((enviada) => enviada.caminho.length && !naPrevisao.has(chaveDoCaminho(enviada.caminho)))
    .map((enviada): TarefaEsperada => ({
      nome: enviada.caminho[enviada.caminho.length - 1],
      caminho: enviada.caminho,
      data: enviada.data ?? null,
      dataPedida: Boolean(enviada.data),
      responsaveis: enviada.responsaveis?.length ? enviada.responsaveis : null,
      responsaveisPedidos: Boolean(enviada.responsaveis?.length),
    }));
  return [...esperadas, ...soEnviadas];
}

/**
 * Liga cada tarefa esperada à que está no VIOS. O robô não devolve de qual tarefa cada uma nasceu, e os nomes se
 * repetem (a SENTENÇA cria dois 2. REVISAR): primeiro as de mesmo nome e mesma data; as que sobram, na ordem em que o
 * VIOS cria (a mesma da árvore: cada tarefa e logo as que ela cria, com o CI crescente).
 */
function ligarAoVios(esperadas: TarefaEsperada[], gravadas: TarefaNoVios[]): { pares: Map<string, TarefaEsperada>; faltando: TarefaEsperada[] } {
  const livres = [...gravadas].sort((a, b) => Number(a.ci) - Number(b.ci));
  const pares = new Map<string, TarefaEsperada>();
  const tirar = (esperada: TarefaEsperada, serve: (tarefa: TarefaNoVios) => boolean) => {
    const indice = livres.findIndex((tarefa) => chaveNome(tarefa.tipo) === chaveNome(esperada.nome) && serve(tarefa));
    if (indice < 0) return false;
    pares.set(livres.splice(indice, 1)[0].ci, esperada);
    return true;
  };
  const semData = esperadas.filter((esperada) => !esperada.data || !tirar(esperada, (tarefa) => tarefa.data === esperada.data));
  const faltando = semData.filter((esperada) => !tirar(esperada, () => true));
  return { pares, faltando };
}

const pior = (situacoes: (SituacaoNoFluxo | null | undefined)[]): SituacaoNoFluxo | null =>
  situacoes.includes("diverge") ? "diverge" : situacoes.includes("conferir") ? "conferir" : situacoes.includes("confere") ? "confere" : null;

function compararLinha(gravada: TarefaNoVios, esperada: TarefaEsperada | undefined, falha: string | null): LinhaConferida {
  const nome = gravada.tipo ?? esperada?.nome ?? "Tarefa do fluxo";
  let data: LinhaConferida["data"] = null;
  if (esperada?.data) {
    const situacao = !gravada.data ? "conferir" : gravada.data === esperada.data ? "confere" : esperada.dataPedida ? "diverge" : "conferir";
    data = { esperada: esperada.data, noVios: gravada.data, pedida: esperada.dataPedida, situacao };
  }
  let responsavel: LinhaConferida["responsavel"] = null;
  if (esperada?.responsaveis) {
    const noVios = nomesDasPessoas(gravada.responsaveis);
    const chaves = new Set(noVios.map(chaveNome));
    const faltando = esperada.responsaveis.filter((pessoa) => !chaves.has(chaveNome(pessoa)));
    const situacao = !noVios.length ? "conferir" : !faltando.length ? "confere" : esperada.responsaveisPedidos ? "diverge" : "conferir";
    responsavel = { esperados: esperada.responsaveis, noVios, faltando, pedidos: esperada.responsaveisPedidos, situacao };
  }
  return {
    ci: gravada.ci,
    nome,
    rotulo: esperada ? esperada.caminho.join(" › ") : nome,
    situacao: pior([data?.situacao, responsavel?.situacao, falha ? "conferir" : null]),
    data,
    responsavel,
    falha,
  };
}

/** Cada tarefa do fluxo no VIOS × o que se esperava dela; por último, as esperadas que o robô não devolveu. */
export function compararFluxo(esperadas: TarefaEsperada[], gravadas: TarefaNoVios[], falhas: FalhaNoFluxo[] = []): LinhaConferida[] {
  const doFluxo = gravadas.filter((tarefa) => !tarefa.principal);
  const { pares, faltando } = ligarAoVios(esperadas, doFluxo);
  const motivo = new Map(falhas.map((falha) => [falha.ci, falha.motivo]));
  return [
    ...doFluxo.map((gravada) => compararLinha(gravada, pares.get(gravada.ci), motivo.get(gravada.ci) ?? null)),
    ...faltando.map(
      (esperada): LinhaConferida => ({
        ci: null,
        nome: esperada.nome,
        rotulo: esperada.caminho.join(" › "),
        situacao: "conferir",
        data: esperada.data ? { esperada: esperada.data, noVios: null, pedida: esperada.dataPedida, situacao: "conferir" } : null,
        responsavel: null,
        falha: null,
      })
    ),
  ];
}

/**
 * Nas já checadas, a previsão de hoje não serve de prova: as regras do Orquestra e o catálogo do VIOS mudam (em 11/12 a
 * INSERIR PAUTA e a Habilitação passaram a ficar com a Manoela). Fica o que foi enviado ao robô e o que a previsão
 * confirma; o que só ela contradiz sai, e a linha aparece sem marca.
 */
export function semPrevisaoVelha(esperadas: TarefaEsperada[], gravadas: TarefaNoVios[]): TarefaEsperada[] {
  const { pares } = ligarAoVios(
    esperadas,
    gravadas.filter((tarefa) => !tarefa.principal)
  );
  const porEsperada = new Map([...pares].map(([ci, esperada]) => [esperada, gravadas.find((tarefa) => tarefa.ci === ci)]));
  return esperadas.flatMap((esperada) => {
    const gravada = porEsperada.get(esperada);
    if (!gravada) return esperada.dataPedida ? [esperada] : [];
    const noVios = new Set(nomesDasPessoas(gravada.responsaveis).map(chaveNome));
    const mesmasPessoas = esperada.responsaveis?.every((pessoa) => noVios.has(chaveNome(pessoa))) ?? false;
    return [
      {
        ...esperada,
        data: esperada.dataPedida || gravada.data === esperada.data ? esperada.data : null,
        responsaveis: mesmasPessoas ? esperada.responsaveis : null,
      },
    ];
  });
}

// ---------------------------------------------------------------------------
// Avisos do robô
// ---------------------------------------------------------------------------

/** Avisos que pedem a mão de alguém. Os outros só contam o que o robô fez (repetida cancelada, agendada na pasta). */
const PEDE_ATENCAO = /\bConfira\b|\bCancele no VIOS\b|Não identifiquei no VIOS|\bdeduzido\b|descarte no VIOS|o Orquestra indicou o CI/i;

const FALHAS_DO_FLUXO = /Nem toda tarefa do fluxo ficou com o responsável certo\. Confira no VIOS: ([\s\S]*)$/i;
const APLICADOS_NO_FLUXO = /Responsáveis aplicados no fluxo: ([\s\S]*)$/i;
/** "CI 960441 (3. PROTOCOLAR): não deu tempo de pôr a data…", "CI 948486 (…) está com…, e o jurídico pediu…". */
const SOBRE_A_DATA = /^CI (\d+) \([\s\S]*?(não deu tempo de pôr a data|não consegui pôr a data|jurídico pediu)/i;

const cisDoTexto = (texto: string): string[] => [...texto.matchAll(/\bCI (\d+)/g)].map((achado) => achado[1]);

/** O motivo da falha em palavras de tela: o robô devolve o erro do navegador inteiro ("page.goto: Page crashed…"). */
function motivoDaFalha(texto: string): string {
  if (/sem tempo para alterar/i.test(texto)) return "O robô não teve tempo de trocar o responsável.";
  if (/sem tempo para conferir/i.test(texto)) return "O robô não teve tempo de reler esta tarefa.";
  if (/deveria ser/i.test(texto)) return "O robô não conseguiu deixar o responsável certo.";
  return "O robô teve um erro ao conferir esta tarefa.";
}

/** Sem o registro técnico do navegador, que não diz nada a quem confere. */
const semRegistroTecnico = (aviso: string): string =>
  aviso
    .replace(/\s*Call log:[\s\S]*?(?=\);|\)\.|$)/i, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Separa os avisos do robô de um lançamento: as falhas no fluxo, por CI (menos as que ele mesmo confirmou depois, em
 * "Responsáveis aplicados no fluxo"), e os avisos que pedem atenção.
 */
export function lerAvisosDoRobo(avisos: string[]): RetornoNoCheck {
  const confirmadas = new Set(avisos.flatMap((aviso) => cisDoTexto(APLICADOS_NO_FLUXO.exec(aviso)?.[1] ?? "")));
  const falhas = new Map<string, string>();
  const atencao: string[] = [];
  for (const aviso of avisos) {
    const doFluxo = FALHAS_DO_FLUXO.exec(aviso);
    if (doFluxo) {
      for (const parte of doFluxo[1].split(/ \| (?=CI \d)/)) {
        const ci = /^CI (\d+)/.exec(parte)?.[1];
        if (ci && !confirmadas.has(ci)) falhas.set(ci, motivoDaFalha(parte));
      }
    } else if (!APLICADOS_NO_FLUXO.test(aviso) && PEDE_ATENCAO.test(aviso)) {
      atencao.push(semRegistroTecnico(aviso));
    }
  }
  return { avisos: atencao, falhas: [...falhas].map(([ci, motivo]) => ({ ci, motivo })) };
}

/**
 * O retorno de um lançamento, dividido entre as tarefas pedidas nele: cada aviso vai para a tarefa do CI que ele cita;
 * o que não cita CI de nenhuma fica na primeira. `cis`: os CIs de cada tarefa (a pedida e as do fluxo), na ordem delas.
 */
export function dividirRetorno(retorno: RetornoNoCheck, tarefas: { id: string; cis: string[] }[]): Map<string, RetornoNoCheck> {
  const mapa = new Map(tarefas.map((tarefa): [string, RetornoNoCheck] => [tarefa.id, { avisos: [], falhas: [] }]));
  const donaDe = (cis: string[]) => tarefas.find((tarefa) => tarefa.cis.some((ci) => cis.includes(ci))) ?? tarefas[0];
  for (const aviso of retorno.avisos) mapa.get(donaDe(cisDoTexto(aviso))?.id ?? "")?.avisos.push(aviso);
  for (const falha of retorno.falhas) {
    const dona = tarefas.find((tarefa) => tarefa.cis.includes(falha.ci));
    if (dona) mapa.get(dona.id)?.falhas.push(falha);
  }
  return mapa;
}

/** Os avisos que a comparação ainda não mostra: o de uma data que já aparece divergente na linha dela não se repete. */
export function avisosAMostrar(avisos: string[], linhas: LinhaConferida[]): string[] {
  const divergentes = new Set(linhas.filter((linha) => linha.data?.situacao === "diverge").map((linha) => linha.ci));
  return avisos.filter((aviso) => {
    const ci = SOBRE_A_DATA.exec(aviso)?.[1];
    return !ci || !divergentes.has(ci);
  });
}
