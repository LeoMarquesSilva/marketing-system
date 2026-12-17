import "server-only";

import {
  ETIQUETAS_AGENDAMENTO,
  areaDoCatalogo,
  chaveNome,
  comResponsavelFixoDaArea,
  contagemPadraoDaArea,
  dataLimiteDaTarefa,
  dataValida,
  horaFinalPadrao,
  horaValida,
  responsaveisNaArea,
  tarefasPermitidas,
  type EtiquetaAgendamento,
  type OpcaoTarefa,
} from "@/lib/vistagem/agendamento";
import { lerConfiguracoes } from "@/lib/vistagem/configuracoes-server";
import { calendarioDoPrazoNoTribunal, expedienteDoTribunal } from "@/lib/vistagem/dias-dos-tribunais";
import { criarCalendario, datasDoPrazo, type ContagemPrazo } from "@/lib/vistagem/dias-uteis";
import { carregarFeriados, carregarNomesDosFeriados } from "@/lib/vistagem/feriados";
import { fluxoDoPrazo } from "@/lib/vistagem/fluxo-previsto";
import { arvoreDaPublicacao } from "@/lib/vistagem/fluxo-previsto-server";
import { CADEIA_PADRAO, cadeiaDoFluxo, montarFluxo, type CadeiaDoPrazo, type FluxoDaTarefa } from "@/lib/vistagem/fluxo-vios";
import { carregarArvoreVios, carregarCatalogoProcessos, catalogoDaArea, type CatalogoArea } from "@/lib/vistagem/sama";
import { ProcessosError } from "./errors";
import { calcularPrazo, type OrigemDosDias, type PrazoCalculado, type SituacaoPrazo } from "./prazos";
import { registrarNoHistorico } from "./processos-server";
import { db, falhou, type Ator } from "./server";
import { faltaNaTarefa, quandoDaTarefa } from "./tarefas";
import { tribunalDoCnj } from "./tribunais";

/** Um prazo gravado, como a tela e o Excel leem. */
export interface PrazoDoProcesso {
  id: string;
  processoId: string;
  entradaItemId: string | null;
  /** Classe no VIOS: o Prazo tem fatal contada da intimação; a Providência, só a data; o Compromisso, data e horário. */
  etiqueta: EtiquetaAgendamento;
  ato: string;
  tarefaId: string | null;
  tarefaNome: string | null;
  area: string | null;
  dataIntimacao: string | null;
  formaIntimacao: string | null;
  dias: number | null;
  contagem: ContagemPrazo | null;
  origemDias: OrigemDosDias | null;
  fundamento: string | null;
  tribunal: string | null;
  orgao: string | null;
  dataFatal: string | null;
  dataEnviar: string | null;
  dataRevisar: string | null;
  dataProtocolar: string | null;
  /** Providência e Compromisso: a data da tarefa no VIOS (no Prazo, null: vale o Enviar). */
  data: string | null;
  /** Compromisso: horário e hora final (HH:MM). */
  hora: string | null;
  horaFim: string | null;
  /** SESSÃO DE JULGAMENTO: data limite no VIOS, quando passa da data da sessão. */
  dataLimite: string | null;
  calculo: Pick<PrazoCalculado, "explicacao" | "naoContaram" | "faixa" | "ajustada" | "inicio"> | null;
  origem: "ia" | "manual";
  documentoId: string | null;
  pagina: number | null;
  trecho: string | null;
  motivo: string | null;
  semManifestacao: string | null;
  confianca: "alta" | "media" | "baixa" | null;
  situacao: SituacaoPrazo;
  responsavel: string | null;
  revisor: string | null;
  observacao: string | null;
  decididoPorNome: string | null;
  decididoEm: string | null;
  envio: Record<string, unknown> | null;
  criadoEm: string;
}

type Linha = Record<string, unknown>;

const COLUNAS =
  "id, processo_id, entrada_item_id, etiqueta, data, hora, hora_fim, data_limite, ato, tarefa_id, tarefa_nome, area, data_intimacao, forma_intimacao, dias, contagem, origem_dias, fundamento, tribunal, orgao, data_fatal, data_enviar, data_revisar, data_protocolar, calculo, origem, documento_id, pagina, trecho, motivo, sem_manifestacao, confianca, situacao, responsavel, revisor, observacao, decidido_por_nome, decidido_em, envio, created_at";

/** A classe gravada ou pedida; o que não é Providência nem Compromisso é Prazo (o que a tabela sempre teve). */
function lerEtiqueta(valor: unknown): EtiquetaAgendamento {
  return ETIQUETAS_AGENDAMENTO.find((etiqueta) => etiqueta === valor) ?? "PRAZO";
}

function paraPrazo(linha: Linha): PrazoDoProcesso {
  const texto = (chave: string) => (linha[chave] as string | null) ?? null;
  return {
    id: String(linha.id),
    processoId: String(linha.processo_id),
    entradaItemId: texto("entrada_item_id"),
    etiqueta: lerEtiqueta(linha.etiqueta),
    ato: String(linha.ato ?? ""),
    tarefaId: texto("tarefa_id"),
    tarefaNome: texto("tarefa_nome"),
    area: texto("area"),
    dataIntimacao: texto("data_intimacao"),
    formaIntimacao: texto("forma_intimacao"),
    dias: (linha.dias as number | null) ?? null,
    contagem: (linha.contagem as ContagemPrazo | null) ?? null,
    origemDias: (linha.origem_dias as OrigemDosDias | null) ?? null,
    fundamento: texto("fundamento"),
    tribunal: texto("tribunal"),
    orgao: texto("orgao"),
    dataFatal: texto("data_fatal"),
    dataEnviar: texto("data_enviar"),
    dataRevisar: texto("data_revisar"),
    dataProtocolar: texto("data_protocolar"),
    data: texto("data"),
    hora: texto("hora"),
    horaFim: texto("hora_fim"),
    dataLimite: texto("data_limite"),
    calculo: (linha.calculo as PrazoDoProcesso["calculo"]) ?? null,
    origem: linha.origem === "ia" ? "ia" : "manual",
    documentoId: texto("documento_id"),
    pagina: (linha.pagina as number | null) ?? null,
    trecho: texto("trecho"),
    motivo: texto("motivo"),
    semManifestacao: texto("sem_manifestacao"),
    confianca: (linha.confianca as PrazoDoProcesso["confianca"]) ?? null,
    situacao: linha.situacao as SituacaoPrazo,
    responsavel: texto("responsavel"),
    revisor: texto("revisor"),
    observacao: texto("observacao"),
    decididoPorNome: texto("decidido_por_nome"),
    decididoEm: texto("decidido_em"),
    envio: (linha.envio as Record<string, unknown> | null) ?? null,
    criadoEm: String(linha.created_at),
  };
}

/* ------------------------------------------------------------ contexto do processo */

/** O que o cálculo precisa do processo e da vistagem: área no catálogo do VIOS, calendários do tribunal e a árvore. */
export interface ContextoDoPrazo {
  processoId: string;
  area: string | null;
  areaDoCatalogo: string | null;
  tribunal: string | null;
  orgao: string | null;
  contagemPadrao: ContagemPrazo;
  /** Tipos de Prazo da área (a leitura dos autos pela IA só propõe prazos). */
  tarefas: OpcaoTarefa[];
  /** Os tipos da área no VIOS em cada classe, como a Vistagem lista. */
  listas: Record<EtiquetaAgendamento, OpcaoTarefa[]>;
  usuarios: CatalogoArea["usuarios"];
  feriados: string[];
  nomesDosFeriados: Record<string, string>;
  semExpediente: Record<string, string>;
  ehDiaDePrazo: (iso: string) => boolean;
  ehDiaUtil: (iso: string) => boolean;
  cadeiaDaTarefa: (tarefaId: string | null, dias: number | null, dataIntimacao: string | null, contagem: ContagemPrazo) => CadeiaDoPrazo | null;
  /** O que o tipo de tarefa cria no VIOS (Revisar, Protocolar…), para gravar as datas do prazo apertado. */
  fluxoDaTarefa: (tarefaId: string | null) => FluxoDaTarefa | null;
}

function hojeEmSaoPaulo(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
}

/** Os tipos de tarefa da classe na área, com os responsáveis fixos (os do VIOS e os da área), como na Vistagem. */
function listaDaClasse(area: CatalogoArea, etiqueta: EtiquetaAgendamento): OpcaoTarefa[] {
  return comResponsavelFixoDaArea(area.area, tarefasPermitidas(area.etapas, etiqueta)).map((tarefa) =>
    tarefa.responsaveis?.length ? { ...tarefa, responsaveis: responsaveisNaArea(tarefa.responsaveis, area.usuarios) } : tarefa
  );
}

/**
 * Monta o contexto do prazo de um processo. `area` substitui a área do cadastro (a área confirmada na entrada, antes
 * de a pasta existir). As listas do VIOS vêm do SAMA; fora do ar, o cálculo segue com o fluxo padrão e sem a lista.
 */
export async function contextoDoPrazo(processoId: string, area?: string | null): Promise<ContextoDoPrazo> {
  const { data, error } = await db().from("proc_processos").select("id, cnj, area, orgao_julgador, cidade").eq("id", processoId).maybeSingle();
  if (error) falhou("ler o processo do prazo", error);
  if (!data) throw new ProcessosError("Processo não encontrado.", 404);
  const areaDoProcesso = (area ?? (data.area as string | null)) || null;
  const [feriados, nomesDosFeriados, configuracoes, catalogo, arvore] = await Promise.all([
    carregarFeriados(),
    carregarNomesDosFeriados().catch(() => ({}) as Record<string, string>),
    lerConfiguracoes(),
    carregarCatalogoProcessos().catch((erro: unknown) => {
      console.error("[processos] catálogo do VIOS para o prazo:", erro instanceof Error ? erro.message : erro);
      return [] as CatalogoArea[];
    }),
    carregarArvoreVios().catch(() => new Map()),
  ]);
  const nomeNoCatalogo = areaDoCatalogo(areaDoProcesso, areaDoProcesso, catalogo.map((item) => item.area));
  const daArea = catalogoDaArea(catalogo, nomeNoCatalogo);
  const tribunal = tribunalDoCnj(data.cnj as string | null);
  const orgao = [data.orgao_julgador, data.cidade].filter(Boolean).join(" - ") || null;
  const { semExpediente } = expedienteDoTribunal({ tribunal, djen_orgao: orgao }, configuracoes.diasDosTribunais);
  const ehDiaDePrazo = calendarioDoPrazoNoTribunal(feriados, semExpediente);
  const publicacao = { area_processo: nomeNoCatalogo, escritorio_responsavel: areaDoProcesso };
  const arvoreDaArea = arvore.size ? arvoreDaPublicacao(arvore, catalogo, publicacao) : arvore;
  const listas: ContextoDoPrazo["listas"] = {
    PRAZO: daArea ? listaDaClasse(daArea, "PRAZO") : [],
    PROVIDENCIA: daArea ? listaDaClasse(daArea, "PROVIDENCIA") : [],
    COMPROMISSO: daArea ? listaDaClasse(daArea, "COMPROMISSO") : [],
  };
  return {
    processoId,
    area: areaDoProcesso,
    areaDoCatalogo: nomeNoCatalogo,
    tribunal,
    orgao,
    contagemPadrao: contagemPadraoDaArea(areaDoProcesso ?? nomeNoCatalogo),
    tarefas: listas.PRAZO,
    listas,
    usuarios: daArea?.usuarios ?? [],
    feriados,
    nomesDosFeriados,
    semExpediente,
    ehDiaDePrazo,
    ehDiaUtil: criarCalendario(feriados),
    fluxoDaTarefa: (tarefaId) => (tarefaId && arvoreDaArea.size ? montarFluxo(tarefaId, arvoreDaArea) : null),
    cadeiaDaTarefa: (tarefaId, dias, dataIntimacao, contagem) => {
      if (!tarefaId || !arvoreDaArea.size) return CADEIA_PADRAO;
      const fluxo = montarFluxo(tarefaId, arvoreDaArea);
      const doPrazo = fluxoDoPrazo(fluxo, { dataFatal: null, diasPrazo: dias }, dataIntimacao ? { dataPublicacao: dataIntimacao, contagem, ehDiaDePrazo } : null);
      return cadeiaDoFluxo(doPrazo);
    },
  };
}

/**
 * As datas com que o prazo vai ao robô, contadas no dia do envio (como a vistagem): a tarefa vai com o Enviar, que
 * nunca fica antes de hoje. O VIOS cria o Revisar e o Protocolar contando a partir dele; quando o prazo ficou curto
 * (Enviar de hoje) ou a regra da área mexe na cadeia, as datas do Revisar e do Protocolar vão junto para o robô
 * gravar, e o Protocolar nunca passa de 1 dia útil antes da fatal.
 */
export function datasDoEnvio(
  contexto: Pick<ContextoDoPrazo, "ehDiaUtil" | "cadeiaDaTarefa" | "fluxoDaTarefa" | "contagemPadrao">,
  prazo: Pick<PrazoDoProcesso, "dataFatal" | "dataEnviar" | "tarefaId" | "dias" | "dataIntimacao" | "contagem">,
  hoje: string
): { enviar: string; fluxoDatas: { caminho: string[]; data: string }[] } {
  if (!prazo.dataFatal) return { enviar: prazo.dataEnviar ?? hoje, fluxoDatas: [] };
  const contagem = (prazo.contagem as ContagemPrazo | null) ?? contexto.contagemPadrao;
  const cadeia = contexto.cadeiaDaTarefa(prazo.tarefaId, prazo.dias, prazo.dataIntimacao, contagem);
  const datas = datasDoPrazo(prazo.dataFatal, contexto.ehDiaUtil, cadeia, hoje);
  const mexida = Boolean(datas.ajustada || cadeia?.antecipada || cadeia?.adiada);
  if (!mexida) return { enviar: datas.enviar, fluxoDatas: [] };
  const fluxo = contexto.fluxoDaTarefa(prazo.tarefaId);
  const nome = (papel: "revisor" | "protocolar") => fluxo?.criacao.find((tarefa) => tarefa.papel === papel)?.nome ?? null;
  const fluxoDatas = [
    { nome: nome("revisor"), data: datas.revisar },
    { nome: nome("protocolar"), data: datas.protocolar },
  ].flatMap(({ nome: tarefa, data }) => (tarefa && data ? [{ caminho: [tarefa], data }] : []));
  return { enviar: datas.enviar, fluxoDatas };
}

/** Acha o tipo de tarefa da área (de Prazo, se a classe não vier) pelo id ou pelo nome (como a IA escreve). */
export function tarefaDaArea(
  contexto: Pick<ContextoDoPrazo, "listas">,
  tarefa: { id?: string | null; nome?: string | null },
  etiqueta: EtiquetaAgendamento = "PRAZO"
): OpcaoTarefa | null {
  const lista = contexto.listas[etiqueta];
  if (tarefa.id) {
    const porId = lista.find((opcao) => opcao.id === tarefa.id);
    if (porId) return porId;
  }
  if (!tarefa.nome) return null;
  const chave = chaveNome(tarefa.nome);
  return lista.find((opcao) => chaveNome(opcao.nomeVios ?? opcao.nome) === chave || chaveNome(opcao.nome) === chave) ?? null;
}

export interface DadosDoCalculo {
  dataIntimacao: string;
  dias: number;
  contagem?: ContagemPrazo | null;
  tarefaId?: string | null;
  tarefaNome?: string | null;
}

export function calcularNoContexto(contexto: ContextoDoPrazo, dados: DadosDoCalculo, hoje = hojeEmSaoPaulo()): PrazoCalculado & { tarefa: OpcaoTarefa | null; contagem: ContagemPrazo } {
  const contagem = dados.contagem ?? contexto.contagemPadrao;
  const tarefa = tarefaDaArea(contexto, { id: dados.tarefaId, nome: dados.tarefaNome });
  const cadeia = contexto.cadeiaDaTarefa(tarefa?.id ?? null, dados.dias, dados.dataIntimacao, contagem);
  const calculo = calcularPrazo({
    dataIntimacao: dados.dataIntimacao,
    dias: dados.dias,
    contagem,
    ehDiaDePrazo: contexto.ehDiaDePrazo,
    ehDiaUtil: contexto.ehDiaUtil,
    nomesDosFeriados: contexto.nomesDosFeriados,
    semExpediente: contexto.semExpediente,
    cadeia,
    tarefa: tarefa ? (tarefa.nomeVios ?? tarefa.nome) : null,
    hoje,
  });
  if (cadeia?.antecipada) {
    calculo.explicacao.splice(-1, 0, `Regra da insolvência: prazo de 10 dias ou mais, o Enviar e o Revisar vêm ${cadeia.antecipada} dia(s) útil(eis) antes (Enviar D-5).`);
  }
  if (!tarefa) calculo.explicacao.push("Escolha o tipo de tarefa da lista da área no VIOS antes de aceitar: sem ele o fluxo é o padrão (Enviar D-3).");
  return { ...calculo, tarefa, contagem };
}

/* ------------------------------------------------------------ leitura e gravação */

export async function listarPrazos(processoId: string): Promise<PrazoDoProcesso[]> {
  const { data, error } = await db().from("proc_prazos").select(COLUNAS).eq("processo_id", processoId).order("data_fatal", { ascending: true, nullsFirst: false });
  if (error) falhou("ler os prazos do processo", error);
  return ((data ?? []) as Linha[]).map(paraPrazo);
}

export async function prazosDosProcessos(ids: string[]): Promise<Map<string, PrazoDoProcesso[]>> {
  const mapa = new Map<string, PrazoDoProcesso[]>();
  for (let inicio = 0; inicio < ids.length; inicio += 200) {
    const { data, error } = await db().from("proc_prazos").select(COLUNAS).in("processo_id", ids.slice(inicio, inicio + 200));
    if (error) falhou("ler os prazos", error);
    for (const prazo of ((data ?? []) as Linha[]).map(paraPrazo)) mapa.set(prazo.processoId, [...(mapa.get(prazo.processoId) ?? []), prazo]);
  }
  for (const lista of mapa.values()) lista.sort((a, b) => String(a.dataFatal ?? "9").localeCompare(String(b.dataFatal ?? "9")));
  return mapa;
}

function textoLimpo(valor: unknown, limite: number): string | null {
  if (typeof valor !== "string") return null;
  const limpo = valor.trim();
  return limpo ? limpo.slice(0, limite) : null;
}

function dataIso(valor: unknown): string | null {
  return typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : null;
}

/** Entrada da tela ou da IA para gravar um prazo. */
export interface EntradaDoPrazo {
  /** PRAZO (padrão), PROVIDENCIA ou COMPROMISSO. */
  etiqueta?: unknown;
  data?: unknown;
  hora?: unknown;
  horaFim?: unknown;
  dataLimite?: unknown;
  ato?: unknown;
  tarefaId?: unknown;
  tarefaNome?: unknown;
  dataIntimacao?: unknown;
  formaIntimacao?: unknown;
  dias?: unknown;
  contagem?: unknown;
  origemDias?: unknown;
  fundamento?: unknown;
  documentoId?: unknown;
  pagina?: unknown;
  trecho?: unknown;
  motivo?: unknown;
  semManifestacao?: unknown;
  confianca?: unknown;
  responsavel?: unknown;
  revisor?: unknown;
  observacao?: unknown;
}

function lerEntrada(entrada: EntradaDoPrazo) {
  const dias = typeof entrada.dias === "number" && Number.isInteger(entrada.dias) && entrada.dias >= 1 && entrada.dias <= 365 ? entrada.dias : null;
  const hora = (valor: unknown) => (typeof valor === "string" && horaValida(valor.trim()) ? valor.trim() : null);
  const dia = (valor: unknown) => (typeof valor === "string" && dataValida(valor) ? valor : null);
  return {
    etiqueta: lerEtiqueta(entrada.etiqueta),
    data: dia(entrada.data),
    hora: hora(entrada.hora),
    horaFim: hora(entrada.horaFim),
    dataLimite: dia(entrada.dataLimite),
    ato: textoLimpo(entrada.ato, 300),
    tarefaId: textoLimpo(entrada.tarefaId, 20),
    tarefaNome: textoLimpo(entrada.tarefaNome, 200),
    dataIntimacao: dataIso(entrada.dataIntimacao),
    formaIntimacao: textoLimpo(entrada.formaIntimacao, 120),
    dias,
    contagem: entrada.contagem === "uteis" || entrada.contagem === "corridos" ? (entrada.contagem as ContagemPrazo) : null,
    origemDias: (["decisao", "legal", "manual"] as const).find((valor) => valor === entrada.origemDias) ?? null,
    fundamento: textoLimpo(entrada.fundamento, 300),
    documentoId: textoLimpo(entrada.documentoId, 60),
    pagina: typeof entrada.pagina === "number" && entrada.pagina > 0 ? Math.round(entrada.pagina) : null,
    trecho: textoLimpo(entrada.trecho, 2000),
    motivo: textoLimpo(entrada.motivo, 2000),
    semManifestacao: textoLimpo(entrada.semManifestacao, 1000),
    confianca: (["alta", "media", "baixa"] as const).find((valor) => valor === entrada.confianca) ?? null,
    responsavel: textoLimpo(entrada.responsavel, 200),
    revisor: textoLimpo(entrada.revisor, 200),
    observacao: textoLimpo(entrada.observacao, 4000),
  };
}

/** Colunas que só o Prazo tem, vazias. */
const SEM_FATAL: Linha = { data_fatal: null, data_enviar: null, data_revisar: null, data_protocolar: null, calculo: null };
/** Colunas que só a Providência e o Compromisso têm, vazias. */
const SEM_DATA_PROPRIA: Linha = { data: null, hora: null, hora_fim: null, data_limite: null };

/** Providência e Compromisso: a data escolhida (e o horário), sem fatal nem conta de dias. */
function colunasComDataPropria(contexto: ContextoDoPrazo, dados: ReturnType<typeof lerEntrada>): Linha {
  const tarefa = tarefaDaArea(contexto, { id: dados.tarefaId, nome: dados.tarefaNome }, dados.etiqueta);
  const nome = tarefa ? (tarefa.nomeVios ?? tarefa.nome) : dados.tarefaNome;
  const hora = dados.etiqueta === "COMPROMISSO" ? dados.hora : null;
  return {
    ...SEM_FATAL,
    dias: null,
    contagem: null,
    origem_dias: null,
    tarefa_id: tarefa?.id ?? null,
    tarefa_nome: nome,
    data: dados.data,
    hora,
    hora_fim: hora ? (dados.horaFim ?? horaFinalPadrao(hora)) : null,
    data_limite: dados.data && dados.dataLimite ? dataLimiteDaTarefa(nome, dados.data, dados.dataLimite) : null,
  };
}

/** Colunas da classe: no Prazo, a fatal, o fluxo e a memória. Sem data ou sem dias, ficam vazias (a tela pede). */
function colunasDoCalculo(contexto: ContextoDoPrazo, dados: ReturnType<typeof lerEntrada>): Linha {
  if (dados.etiqueta !== "PRAZO") return colunasComDataPropria(contexto, dados);
  if (!dados.dataIntimacao || !dados.dias) {
    return { ...SEM_FATAL, ...SEM_DATA_PROPRIA, contagem: dados.contagem ?? contexto.contagemPadrao };
  }
  const calculo = calcularNoContexto(contexto, { dataIntimacao: dados.dataIntimacao, dias: dados.dias, contagem: dados.contagem, tarefaId: dados.tarefaId, tarefaNome: dados.tarefaNome });
  return {
    ...SEM_DATA_PROPRIA,
    contagem: calculo.contagem,
    tarefa_id: calculo.tarefa?.id ?? dados.tarefaId,
    tarefa_nome: calculo.tarefa ? (calculo.tarefa.nomeVios ?? calculo.tarefa.nome) : dados.tarefaNome,
    data_fatal: calculo.fatal,
    data_enviar: calculo.enviar,
    data_revisar: calculo.revisar,
    data_protocolar: calculo.protocolar,
    calculo: { explicacao: calculo.explicacao, naoContaram: calculo.naoContaram, faixa: calculo.faixa, ajustada: calculo.ajustada, inicio: calculo.inicio },
  };
}

/** O que fazer, como a pessoa escreveu; sem texto, o nome do tipo de tarefa. */
function atoDaTarefa(contexto: ContextoDoPrazo, dados: ReturnType<typeof lerEntrada>): string {
  const tarefa = dados.ato ? null : tarefaDaArea(contexto, { id: dados.tarefaId, nome: dados.tarefaNome }, dados.etiqueta);
  const ato = dados.ato ?? (tarefa ? (tarefa.nomeVios ?? tarefa.nome) : null);
  if (!ato) throw new ProcessosError("Escolha a tarefa da lista da área no VIOS.", 400);
  return ato;
}

/** Aceita é a tarefa que o robô vai agendar: não fica incompleta (antes o erro só aparecia na hora do envio). */
function garantirCompleta(tarefa: Parameters<typeof faltaNaTarefa>[0]): void {
  const falta = faltaNaTarefa(tarefa, hojeEmSaoPaulo());
  if (falta) throw new ProcessosError(falta, 422);
}

/**
 * Grava uma tarefa nova (Prazo, Providência ou Compromisso). Da IA: fica "sugerido" (nunca é aceito sozinho). À mão: a
 * pessoa já conferiu, fica "aceito", e por isso tem de estar completa. O contexto pode vir pronto (lote da leitura),
 * para não recarregar calendários a cada prazo.
 */
export async function incluirPrazo(
  processoId: string,
  entrada: EntradaDoPrazo,
  ator: Ator,
  opcoes: { origem?: "ia" | "manual"; entradaItemId?: string | null; area?: string | null; contexto?: ContextoDoPrazo } = {}
): Promise<PrazoDoProcesso> {
  const dados = lerEntrada(entrada);
  const contexto = opcoes.contexto ?? (await contextoDoPrazo(processoId, opcoes.area));
  const ato = atoDaTarefa(contexto, dados);
  const origem = opcoes.origem ?? "manual";
  const agora = new Date().toISOString();
  const linha: Linha = {
    processo_id: processoId,
    entrada_item_id: opcoes.entradaItemId ?? null,
    etiqueta: dados.etiqueta,
    ato,
    tarefa_id: dados.tarefaId,
    tarefa_nome: dados.tarefaNome,
    area: contexto.area,
    data_intimacao: dados.dataIntimacao,
    forma_intimacao: dados.formaIntimacao,
    dias: dados.dias,
    origem_dias: dados.origemDias ?? (origem === "manual" ? "manual" : null),
    fundamento: dados.fundamento,
    tribunal: contexto.tribunal,
    orgao: contexto.orgao,
    origem,
    documento_id: dados.documentoId,
    pagina: dados.pagina,
    trecho: dados.trecho,
    motivo: dados.motivo,
    sem_manifestacao: dados.semManifestacao,
    confianca: dados.confianca,
    situacao: origem === "ia" ? "sugerido" : "aceito",
    responsavel: dados.responsavel,
    revisor: dados.revisor,
    observacao: dados.observacao,
    criado_por: ator.authUserId,
    criado_por_nome: ator.nome,
    ...(origem === "manual" ? { decidido_por: ator.authUserId, decidido_por_nome: ator.nome, decidido_em: agora } : {}),
    ...colunasDoCalculo(contexto, dados),
  };
  if (origem === "manual") garantirCompleta(paraPrazo(linha));
  const { data, error } = await db().from("proc_prazos").insert(linha).select(COLUNAS).single();
  if (error) falhou("gravar o prazo", error);
  const prazo = paraPrazo(data as Linha);
  if (origem === "manual") await registrarNoHistorico(processoId, "prazo", null, `${prazo.ato} — ${quandoDaTarefa(prazo)}`, ator);
  return prazo;
}

/** O processo do prazo (a rota confere antes de mexer). */
export async function processoDoPrazo(id: string): Promise<string> {
  return (await lerPrazo(id)).processoId;
}

async function lerPrazo(id: string): Promise<PrazoDoProcesso> {
  const { data, error } = await db().from("proc_prazos").select(COLUNAS).eq("id", id).maybeSingle();
  if (error) falhou("ler o prazo", error);
  if (!data) throw new ProcessosError("Prazo não encontrado.", 404);
  return paraPrazo(data as Linha);
}

/** Ajusta uma tarefa (classe, tipo, datas, dias, contagem, pessoas): no Prazo, a fatal e o fluxo são recalculados. */
export async function alterarPrazo(id: string, entrada: EntradaDoPrazo, ator: Ator): Promise<PrazoDoProcesso> {
  const atual = await lerPrazo(id);
  if (atual.envio && (atual.envio as { situacao?: string }).situacao === "fila") throw new ProcessosError("O prazo já está com o robô: espere a resposta.", 409);
  const mesclado: EntradaDoPrazo = {
    etiqueta: atual.etiqueta,
    data: atual.data,
    hora: atual.hora,
    horaFim: atual.horaFim,
    dataLimite: atual.dataLimite,
    ato: atual.ato,
    tarefaId: atual.tarefaId,
    tarefaNome: atual.tarefaNome,
    dataIntimacao: atual.dataIntimacao,
    formaIntimacao: atual.formaIntimacao,
    dias: atual.dias,
    contagem: atual.contagem,
    origemDias: atual.origemDias,
    fundamento: atual.fundamento,
    documentoId: atual.documentoId,
    pagina: atual.pagina,
    trecho: atual.trecho,
    motivo: atual.motivo,
    semManifestacao: atual.semManifestacao,
    confianca: atual.confianca,
    responsavel: atual.responsavel,
    revisor: atual.revisor,
    observacao: atual.observacao,
    ...Object.fromEntries(Object.entries(entrada).filter(([, valor]) => valor !== undefined)),
  };
  // Trocar o tipo de tarefa pelo id: o nome sai do catálogo.
  if (entrada.tarefaId !== undefined && entrada.tarefaNome === undefined) mesclado.tarefaNome = null;
  const dados = lerEntrada(mesclado);
  const contexto = await contextoDoPrazo(atual.processoId, atual.area);
  const ato = atoDaTarefa(contexto, dados);
  const mudancas: Linha = {
    etiqueta: dados.etiqueta,
    ato,
    tarefa_id: dados.tarefaId,
    tarefa_nome: dados.tarefaNome,
    data_intimacao: dados.dataIntimacao,
    forma_intimacao: dados.formaIntimacao,
    dias: dados.dias,
    origem_dias: dados.origemDias,
    fundamento: dados.fundamento,
    responsavel: dados.responsavel,
    revisor: dados.revisor,
    observacao: dados.observacao,
    ...colunasDoCalculo(contexto, dados),
  };
  if (atual.situacao === "aceito") garantirCompleta(paraPrazo({ ...mudancas, area: atual.area }));
  const { error } = await db().from("proc_prazos").update(mudancas).eq("id", id);
  if (error) falhou("ajustar o prazo", error);
  if (atual.situacao !== "sugerido") await registrarNoHistorico(atual.processoId, "prazo", `${atual.ato} — ${quandoDaTarefa(atual)}`, `${ato} — ajustado`, ator);
  return lerPrazo(id);
}

export type DecisaoDoPrazo = "aceitar" | "recusar" | "cumprido" | "perdido" | "cancelar";

const DESTINO: Record<DecisaoDoPrazo, SituacaoPrazo> = { aceitar: "aceito", recusar: "recusado", cumprido: "cumprido", perdido: "perdido", cancelar: "cancelado" };

/**
 * Aceitar (com ou sem ajuste) exige a tarefa completa (`faltaNaTarefa`): é o que o robô agenda. Recusar, cumprido,
 * perdido e cancelar só mudam a situação.
 */
export async function decidirPrazo(id: string, decisao: DecisaoDoPrazo, ajustes: EntradaDoPrazo | null, ator: Ator): Promise<PrazoDoProcesso> {
  if (!DESTINO[decisao]) throw new ProcessosError("Decisão inválida.", 400);
  let prazo = ajustes && Object.keys(ajustes).length ? await alterarPrazo(id, ajustes, ator) : await lerPrazo(id);
  if (decisao === "aceitar") garantirCompleta(prazo);
  const { error } = await db()
    .from("proc_prazos")
    .update({ situacao: DESTINO[decisao], decidido_por: ator.authUserId, decidido_por_nome: ator.nome, decidido_em: new Date().toISOString() })
    .eq("id", id);
  if (error) falhou("decidir o prazo", error);
  await registrarNoHistorico(prazo.processoId, "prazo", prazo.situacao, `${DESTINO[decisao]}: ${prazo.ato} — ${quandoDaTarefa(prazo)}`, ator);
  prazo = await lerPrazo(id);
  return prazo;
}

/** Recalcula um prazo sem gravar (a tela mostra a conta enquanto a pessoa ajusta). */
export async function simularPrazo(processoId: string, dados: DadosDoCalculo & { area?: string | null }) {
  if (!dataIso(dados.dataIntimacao) || !(dados.dias >= 1 && dados.dias <= 365)) throw new ProcessosError("Informe a data da intimação e os dias.", 400);
  const contexto = await contextoDoPrazo(processoId, dados.area);
  return calcularNoContexto(contexto, dados);
}

/** As tarefas que o VIOS cria junto com a Providência ou o Compromisso (ex.: a AUDIÊNCIA UNA cria a CONTESTAÇÃO). */
export async function tarefasCriadasJunto(processoId: string, dados: { area?: string | null; tarefaId: string }): Promise<string[]> {
  const contexto = await contextoDoPrazo(processoId, dados.area);
  return [...new Set((contexto.fluxoDaTarefa(dados.tarefaId)?.criacao ?? []).map((tarefa) => tarefa.nome))];
}

/** Feriados que interessam aos calendários da tela: do mês passado em diante. */
function feriadosDaTela(contexto: Pick<ContextoDoPrazo, "feriados" | "nomesDosFeriados">) {
  const desde = new Date(Date.now() - 31 * 86_400_000).toISOString().slice(0, 10);
  const feriados = contexto.feriados.filter((dia) => dia >= desde);
  return { feriados, nomesDosFeriados: Object.fromEntries(feriados.flatMap((dia) => (contexto.nomesDosFeriados[dia] ? [[dia, contexto.nomesDosFeriados[dia]]] : []))) };
}

/** Opções para o painel: os tipos de cada classe da área no VIOS, usuários, contagem padrão e feriados. */
export async function opcoesDePrazo(processoId: string, area?: string | null) {
  const contexto = await contextoDoPrazo(processoId, area);
  const daTela = (tarefa: OpcaoTarefa) => ({ id: tarefa.id, nome: tarefa.nome, nomeVios: tarefa.nomeVios ?? null, responsaveis: tarefa.responsaveis ?? [] });
  return {
    area: contexto.area,
    areaDoCatalogo: contexto.areaDoCatalogo,
    contagemPadrao: contexto.contagemPadrao,
    tribunal: contexto.tribunal,
    ...feriadosDaTela(contexto),
    // As abas abertas antes de 17/12/2026 leem só a lista de Prazo, aqui.
    tarefas: contexto.listas.PRAZO.map(daTela),
    listas: {
      PRAZO: contexto.listas.PRAZO.map(daTela),
      PROVIDENCIA: contexto.listas.PROVIDENCIA.map(daTela),
      COMPROMISSO: contexto.listas.COMPROMISSO.map(daTela),
    },
    usuarios: contexto.usuarios.map((usuario) => ({ id: usuario.id, nome: usuario.nome })),
  };
}

/** Registra o envio do prazo ao robô (estado, ids da fila, CI das tarefas, erro). */
export async function gravarEnvioDoPrazo(id: string, envio: Record<string, unknown>): Promise<void> {
  const { error } = await db().from("proc_prazos").update({ envio }).eq("id", id);
  if (error) falhou("registrar o envio do prazo", error);
}

/**
 * A área do processo mudou (confirmada na entrada): os prazos abertos e ainda não enviados passam para a nova área e
 * o tipo de tarefa é casado de novo, pelo nome, na lista da nova área (o fluxo e a contagem padrão mudam com ela).
 */
export async function moverPrazosParaArea(processoId: string, area: string): Promise<number> {
  const abertos = (await listarPrazos(processoId)).filter(
    (prazo) => (prazo.situacao === "sugerido" || prazo.situacao === "aceito") && prazo.area !== area && !(prazo.envio && ["fila", "feito"].includes(String(prazo.envio.situacao)))
  );
  if (!abertos.length) return 0;
  const contexto = await contextoDoPrazo(processoId, area);
  for (const prazo of abertos) {
    const tarefa = tarefaDaArea(contexto, { nome: prazo.tarefaNome }, prazo.etiqueta);
    const dados = lerEntrada({ ...prazo, tarefaId: tarefa?.id ?? null, tarefaNome: tarefa ? (tarefa.nomeVios ?? tarefa.nome) : prazo.tarefaNome, contagem: prazo.origemDias === "decisao" ? prazo.contagem : null });
    const { error } = await db()
      .from("proc_prazos")
      .update({ area, ...colunasDoCalculo(contexto, dados), ...(tarefa ? {} : { tarefa_id: null }) })
      .eq("id", prazo.id);
    if (error) falhou("passar o prazo para a nova área", error);
  }
  return abertos.length;
}
