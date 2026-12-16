import "server-only";

import { areaDoCatalogo, chaveNome, contagemPadraoDaArea, primeiroDiaNaVistagem, separarNomes } from "./agendamento";
import { dataDaCienciaNoEnvio, pessoaDaCienciaDoFluxo, quemRecebeCienciaPorNome, repetidasNaVistagem } from "./ciencia-agendamentos";
import { lerConfiguracoes } from "./configuracoes-server";
import { calendarioDoPrazoNoTribunal, expedienteDoTribunal, type DiaDoTribunal } from "./dias-dos-tribunais";
import { criarCalendario } from "./dias-uteis";
import { carregarFeriados } from "./feriados";
import { arvoreComResponsavelDaArea, fluxoDoPrazo, fluxoPrevisto, prazoApertado, prazoDosEmbargos, type PrazoDaPublicacao } from "./fluxo-previsto";
import { arvoreDaArea, montarFluxo, prazoSoComATarefa, type TipoNaArvore } from "./fluxo-vios";
import { carregarArvoreVios, carregarCatalogoProcessos, catalogoDaArea, type CatalogoArea } from "./sama";
import { admin } from "./server";
import { tipoAtualNoVios } from "./tipo-atual";
import type { AgendamentoResumo, ConferenciaItem, TarefaPrevista } from "./types";

/**
 * O que decide a lista de tarefas (e a árvore) de uma publicação: a área da pasta ou, sem ela, a do escritório. A data
 * da publicação conta o prazo marcado no calendário (regra da insolvência, `fluxoDoPrazo`), sem os dias sem expediente
 * do tribunal e do órgão (`calendarioDoPrazoNoTribunal`).
 */
export type AreaDaPublicacao = {
  area_processo: string | null;
  escritorio_responsavel: string | null;
  data_publicacao?: string | null;
  tribunal?: string | null;
  djen_orgao?: string | null;
  /** Advogado responsável da pasta: fica com a Ciência quando ninguém das tarefas pode (`pessoaDaCiencia`). */
  advogado_responsavel?: string | null;
  /** Quando foi vistada e vistada de novo: valem as datas do fluxo daquele dia (`primeiroDiaNaVistagem`). */
  vistado_em?: string | null;
  revistado_em?: string | null;
};

/** Área que decide a árvore do fluxo de um item da conferência, e o tribunal e o órgão que decidem o prazo. */
export function areaDoItem(item: ConferenciaItem): AreaDaPublicacao {
  return {
    area_processo: item.areaProcesso,
    escritorio_responsavel: item.publicacao.escritorioResponsavel,
    data_publicacao: item.publicacao.dataPublicacao,
    tribunal: item.publicacao.tribunal,
    djen_orgao: item.publicacao.djenOrgao,
    advogado_responsavel: item.publicacao.advogadoResponsavel,
    vistado_em: item.publicacao.vistadoEm,
    revistado_em: item.publicacao.revistadoEm,
  };
}

export function catalogoDaPublicacao(areas: CatalogoArea[], publicacao: AreaDaPublicacao): CatalogoArea | null {
  return catalogoDaArea(areas, areaDoCatalogo(publicacao.area_processo, publicacao.escritorio_responsavel, areas.map((item) => item.area)));
}

/**
 * Como contar o prazo marcado com a fatal no calendário: o dia da publicação e a contagem padrão da área, como a tela
 * da vistagem (o escritório ou, sem ele, a área do catálogo). Os dias sem expediente do tribunal (`diasDosTribunais`
 * das Configurações) não contam.
 */
export function prazoDaPublicacao(
  publicacao: AreaDaPublicacao,
  areas: CatalogoArea[],
  feriados: string[],
  diasDosTribunais: readonly DiaDoTribunal[]
): PrazoDaPublicacao {
  return {
    dataPublicacao: publicacao.data_publicacao ?? null,
    contagem: contagemPadraoDaArea(publicacao.escritorio_responsavel ?? catalogoDaPublicacao(areas, publicacao)?.area),
    ehDiaDePrazo: calendarioDoPrazoNoTribunal(feriados, expedienteDoTribunal(publicacao, diasDosTribunais).semExpediente),
  };
}

/**
 * A árvore do VIOS como vale para a pasta da publicação: só os tipos da lista de tarefas da área dela e, na
 * Insolvência e na Cível | Insolvência, a antecipação do Enviar e do Revisar (`ANTECIPACAO_INSOLVENCIA`) e o prazo
 * curto (`PRAZO_CURTO_INSOLVENCIA`).
 */
export function arvoreDaPublicacao(arvore: Map<number, TipoNaArvore>, areas: CatalogoArea[], publicacao: AreaDaPublicacao): Map<number, TipoNaArvore> {
  const catalogo = catalogoDaPublicacao(areas, publicacao);
  const daArea = arvoreDaArea(arvore, catalogo?.etapas.map((etapa) => etapa.id) ?? null, catalogo?.area ?? null);
  // Trabalhista: a INSERIR PAUTA do fluxo fica com a Manoela (responsável fixo da área).
  return catalogo ? arvoreComResponsavelDaArea(daArea, catalogo.area) : daArea;
}

/**
 * Uma Ciência dos Agendamentos e um Embargos de Declaração só por vistagem (`repetidasNaVistagem`): diz, para cada
 * tarefa, se a do caminho no fluxo dela fica repetida; essas o robô cancela no VIOS.
 */
function marcarRepetidas<T extends { id: string; ordem: number; tarefa: string; tarefaId: string | null }>(
  agendamentos: T[],
  arvore: Map<number, TipoNaArvore>
): (T & { repetida: (caminho: string[]) => boolean })[] {
  const ordenados = [...agendamentos].sort((a, b) => a.ordem - b.ordem);
  const repetida = repetidasNaVistagem(
    ordenados.map((agendamento) => ({
      chave: agendamento.id,
      nome: agendamento.tarefa,
      fluxo: agendamento.tarefaId ? montarFluxo(agendamento.tarefaId, arvore) : null,
    }))
  );
  return agendamentos.map((agendamento) => ({ ...agendamento, repetida: (caminho: string[]) => repetida(agendamento.id, caminho) }));
}

/**
 * Usuários do VIOS (ids) com cargo de estagiário no RH do Orquestra (hr_employees ativos, vios_ci): não recebem a
 * Ciência dos Agendamentos (`pessoaDaCiencia`). Se o RH não responder, segue sem saber quem é estagiário.
 */
export async function estagiariosNoVios(): Promise<Set<string>> {
  return usuariosDoViosNoRh("position", "estagi%", "estagiários");
}

/**
 * Usuários do VIOS (ids) com cargo de Advogado(a) Júnior no RH do Orquestra: têm a preferência na Ciência dos
 * Agendamentos (`pessoaDaCiencia`, pedido de 07/12/2026). Se o RH não responder, ninguém tem preferência.
 */
export async function advogadosJunioresNoVios(): Promise<Set<string>> {
  return usuariosDoViosNoRh("position", "advogad% j_nior%", "advogados júnior");
}

/**
 * Usuários do VIOS (ids) do setor Operações Legais no RH (a controladoria): não recebem a Ciência das outras áreas
 * (`podeReceberCiencia`, pedido de 07/12/2026). Se o RH não responder, ninguém fica de fora por isso.
 */
export async function operacoesLegaisNoVios(): Promise<Set<string>> {
  return usuariosDoViosNoRh("department", "opera%legais%", "Operações Legais");
}

/** Quem é quem na Ciência: estagiários e Operações Legais (ficam de fora) e Advogados Júnior (preferência). */
export interface CargosDaCiencia {
  estagiarios: Set<string>;
  juniores: Set<string>;
  operacoesLegais: Set<string>;
}

export async function cargosDaCienciaNoVios(): Promise<CargosDaCiencia> {
  const [estagiarios, juniores, operacoesLegais] = await Promise.all([estagiariosNoVios(), advogadosJunioresNoVios(), operacoesLegaisNoVios()]);
  return { estagiarios, juniores, operacoesLegais };
}

/** Sem a lista de tarefas da pasta, a Ciência não é montada: ninguém é de cargo nenhum. */
export function semCargosDaCiencia(): CargosDaCiencia {
  return { estagiarios: new Set(), juniores: new Set(), operacoesLegais: new Set() };
}

async function usuariosDoViosNoRh(coluna: "position" | "department", padrao: string, rotulo: string): Promise<Set<string>> {
  try {
    const { data, error } = await admin()
      .from("hr_employees")
      .select("vios_ci")
      .eq("is_active", true)
      .ilike(coluna, padrao)
      .not("vios_ci", "is", null);
    if (error) throw new Error(error.message);
    return new Set((data ?? []).map((row: { vios_ci: string | number }) => String(row.vios_ci)));
  } catch (erro) {
    console.error(`[vistagem] ${rotulo} no RH`, erro instanceof Error ? erro.message : erro);
    return new Set();
  }
}

/** Nomes (`chaveNome`) dos usuários do VIOS das listas das áreas com estes ids (os estagiários, os júniores). */
export function nomesDosEstagiarios(catalogos: CatalogoArea[], ids: Set<string>): Set<string> {
  return new Set(
    catalogos.flatMap((catalogo) => catalogo.usuarios.filter((usuario) => ids.has(String(usuario.id))).map((usuario) => chaveNome(usuario.nome)))
  );
}

/**
 * O que o fluxo precisa para prever as tarefas: a árvore do VIOS, os feriados, a lista de tarefas de cada área, os
 * dias sem expediente por tribunal (Configurações) e quem é estagiário, Advogado Júnior e de Operações Legais (nomes,
 * `nomesDosEstagiarios`).
 */
export interface BaseDoFluxo {
  arvore: Map<number, TipoNaArvore>;
  feriados: string[];
  catalogos: CatalogoArea[];
  diasDosTribunais: DiaDoTribunal[];
  estagiarios: Set<string>;
  juniores: Set<string>;
  operacoesLegais: Set<string>;
}

/** Carrega a base do fluxo; se algo falhar, as telas mostram só as tarefas pedidas (null), sem derrubar a resposta. */
export async function carregarBaseDoFluxo(onde: string): Promise<BaseDoFluxo | null> {
  try {
    const [arvore, feriados, catalogos, configuracoes, cargos] = await Promise.all([
      carregarArvoreVios(),
      carregarFeriados(),
      carregarCatalogoProcessos(),
      lerConfiguracoes(),
      cargosDaCienciaNoVios(),
    ]);
    return {
      arvore,
      feriados,
      catalogos,
      diasDosTribunais: configuracoes.diasDosTribunais,
      estagiarios: nomesDosEstagiarios(catalogos, cargos.estagiarios),
      juniores: nomesDosEstagiarios(catalogos, cargos.juniores),
      operacoesLegais: nomesDosEstagiarios(catalogos, cargos.operacoesLegais),
    };
  } catch (erro) {
    console.error(`[vistagem] fluxo previsto ${onde}`, erro instanceof Error ? erro.message : erro);
    return null;
  }
}

type TarefaParaPrever = Pick<AgendamentoResumo, "id" | "ordem" | "tarefa" | "tarefaId" | "etiqueta" | "data" | "dataFatal" | "responsavel" | "revisor" | "fluxoDatas"> &
  Partial<Pick<AgendamentoResumo, "diasPrazo" | "envioStatus">>;

/**
 * O que o fluxo do VIOS cria com cada tarefa da vistagem, com a data e quem fica em cada uma (`fluxoPrevisto`), e o
 * Enviar de hoje no prazo apertado. A Ciência dos Agendamentos e o Embargos de Declaração (com o que ele cria) que
 * se repetem entre as tarefas saem marcados como repetidos (o robô cancela; quem agenda à mão cancela no VIOS).
 * A Ciência do fluxo vai para uma pessoa só, sem estagiário (`pessoaDaCienciaDoFluxo`), e o Embargos que o recurso
 * cria conta da publicação (`prazoDosEmbargos`).
 */
export function comFluxoPrevisto<T extends TarefaParaPrever>(
  daVistagem: T[],
  publicacao: AreaDaPublicacao,
  base: BaseDoFluxo,
  hoje: string,
  ehDiaUtil: (iso: string) => boolean = criarCalendario(base.feriados)
): (T & { enviarHoje: string | null; fluxoPrevisto: TarefaPrevista[]; soATarefaNoVios: boolean })[] {
  const arvore = arvoreDaPublicacao(base.arvore, base.catalogos, publicacao);
  const daPublicacao = prazoDaPublicacao(publicacao, base.catalogos, base.feriados, base.diasDosTribunais);
  const catalogo = catalogoDaPublicacao(base.catalogos, publicacao);
  // Número que saiu da lista do VIOS: o fluxo mostrado é o do atual, que vai ao robô (`tipoAtualNoVios`).
  const agendamentos = daVistagem.map((agendamento) => {
    const aEnviar = ["nao_enviado", "erro"].includes(agendamento.envioStatus ?? "nao_enviado");
    const atual = aEnviar ? tipoAtualNoVios(agendamento, catalogo?.etapas ?? []) : null;
    return atual ? { ...agendamento, tarefaId: atual } : agendamento;
  });
  const numeroDaVistagem = new Map(daVistagem.map((agendamento) => [agendamento.id, agendamento.tarefaId]));
  const embargos = prazoDosEmbargos(daPublicacao, catalogo?.area);
  const diaDaVistagem = primeiroDiaNaVistagem({ vistadoEm: publicacao.vistado_em, revistadoEm: publicacao.revistado_em }, ehDiaUtil);
  const ordenados = [...agendamentos].sort((a, b) => a.ordem - b.ordem);
  const cienciaPara = pessoaDaCienciaDoFluxo(
    ordenados.map((agendamento) => ({
      tarefa: agendamento.tarefa,
      tarefaId: agendamento.tarefaId,
      responsaveis: separarNomes(agendamento.responsavel).map((nome) => ({ id: null, nome })),
      revisor: agendamento.revisor?.trim() ? { id: null, nome: agendamento.revisor.trim() } : null,
    })),
    quemRecebeCienciaPorNome({
      area: publicacao.escritorio_responsavel ?? catalogo?.area,
      advogadoDaPasta: publicacao.advogado_responsavel,
      estagiarios: base.estagiarios,
      juniores: base.juniores,
      operacoesLegais: base.operacoesLegais,
    })
  );
  return marcarRepetidas(agendamentos, arvore).map(({ repetida, ...resto }) => {
    const agendamento = resto as unknown as T;
    const fluxoDaTarefa = agendamento.tarefaId ? fluxoDoPrazo(montarFluxo(agendamento.tarefaId, arvore), agendamento, daPublicacao) : null;
    const prazoComFatal = agendamento.etiqueta === "PRAZO" && Boolean(agendamento.dataFatal) && Boolean(agendamento.tarefaId);
    // Prazo curto (ou validado noutro dia): o Enviar vai hoje e o Revisar e o Protocolar ficam antes da fatal.
    const apertada = prazoApertado(agendamento, fluxoDaTarefa, ehDiaUtil, hoje);
    // Ciência dos Agendamentos ainda não enviada, com a data já passada: vai com a do envio (hoje), sem editar.
    const cienciaVai = (agendamento.envioStatus ?? "nao_enviado") === "nao_enviado" ? dataDaCienciaNoEnvio(agendamento.tarefa, agendamento.data, hoje, ehDiaUtil) : agendamento.data;
    return {
      ...agendamento,
      tarefaId: numeroDaVistagem.get(agendamento.id) ?? null,
      enviarHoje: apertada && apertada.enviar !== agendamento.data ? apertada.enviar : cienciaVai !== agendamento.data ? cienciaVai : null,
      fluxoPrevisto: fluxoPrevisto(apertada ? { ...agendamento, data: apertada.enviar } : agendamento, fluxoDaTarefa, ehDiaUtil, {
        hoje,
        diaDaVistagem,
        datas: agendamento.fluxoDatas,
        apertada,
        cienciaPara: cienciaPara(ordenados.findIndex((item) => item.id === agendamento.id)),
        embargos,
      }).map((tarefa) => (tarefa.quando === "criacao" && repetida(tarefa.caminho) ? { ...tarefa, repetida: true } : tarefa)),
      // Prazo que o VIOS cria sem Revisar nem Protocolar: a Conferência avisa (pedido de 02/12/2026).
      soATarefaNoVios: prazoComFatal && prazoSoComATarefa(fluxoDaTarefa, arvore.has(Number(agendamento.tarefaId))),
    };
  });
}
