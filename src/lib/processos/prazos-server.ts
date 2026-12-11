import "server-only";

import { areaDoCatalogo, chaveNome, contagemPadraoDaArea, tarefasPermitidas, type OpcaoTarefa } from "@/lib/vistagem/agendamento";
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
import { tribunalDoCnj } from "./tribunais";

/** Um prazo gravado, como a tela e o Excel leem. */
export interface PrazoDoProcesso {
  id: string;
  processoId: string;
  entradaItemId: string | null;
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
  "id, processo_id, entrada_item_id, ato, tarefa_id, tarefa_nome, area, data_intimacao, forma_intimacao, dias, contagem, origem_dias, fundamento, tribunal, orgao, data_fatal, data_enviar, data_revisar, data_protocolar, calculo, origem, documento_id, pagina, trecho, motivo, sem_manifestacao, confianca, situacao, responsavel, revisor, observacao, decidido_por_nome, decidido_em, envio, created_at";

function paraPrazo(linha: Linha): PrazoDoProcesso {
  const texto = (chave: string) => (linha[chave] as string | null) ?? null;
  return {
    id: String(linha.id),
    processoId: String(linha.processo_id),
    entradaItemId: texto("entrada_item_id"),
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
  tarefas: OpcaoTarefa[];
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
  return {
    processoId,
    area: areaDoProcesso,
    areaDoCatalogo: nomeNoCatalogo,
    tribunal,
    orgao,
    contagemPadrao: contagemPadraoDaArea(areaDoProcesso ?? nomeNoCatalogo),
    tarefas: daArea ? tarefasPermitidas(daArea.etapas, "PRAZO") : [],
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

/** Acha o tipo de tarefa de Prazo da área pelo id ou pelo nome (como a IA escreve). */
export function tarefaDaArea(contexto: Pick<ContextoDoPrazo, "tarefas">, tarefa: { id?: string | null; nome?: string | null }): OpcaoTarefa | null {
  if (tarefa.id) {
    const porId = contexto.tarefas.find((opcao) => opcao.id === tarefa.id);
    if (porId) return porId;
  }
  if (!tarefa.nome) return null;
  const chave = chaveNome(tarefa.nome);
  return contexto.tarefas.find((opcao) => chaveNome(opcao.nomeVios ?? opcao.nome) === chave || chaveNome(opcao.nome) === chave) ?? null;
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
  return {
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

/** Colunas calculadas: fatal, fluxo e memória. Sem data ou sem dias, ficam vazias (a tela pede). */
function colunasDoCalculo(contexto: ContextoDoPrazo, dados: ReturnType<typeof lerEntrada>): Linha {
  if (!dados.dataIntimacao || !dados.dias) {
    return { data_fatal: null, data_enviar: null, data_revisar: null, data_protocolar: null, calculo: null, contagem: dados.contagem ?? contexto.contagemPadrao };
  }
  const calculo = calcularNoContexto(contexto, { dataIntimacao: dados.dataIntimacao, dias: dados.dias, contagem: dados.contagem, tarefaId: dados.tarefaId, tarefaNome: dados.tarefaNome });
  return {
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

/**
 * Grava um prazo novo. Da IA: fica "sugerido" (nunca é aceito sozinho). À mão: a pessoa já conferiu, fica "aceito".
 * O contexto pode vir pronto (lote da leitura), para não recarregar calendários a cada prazo.
 */
export async function incluirPrazo(
  processoId: string,
  entrada: EntradaDoPrazo,
  ator: Ator,
  opcoes: { origem?: "ia" | "manual"; entradaItemId?: string | null; area?: string | null; contexto?: ContextoDoPrazo } = {}
): Promise<PrazoDoProcesso> {
  const dados = lerEntrada(entrada);
  if (!dados.ato) throw new ProcessosError("Diga qual é o ato ou a providência do prazo.", 400);
  const contexto = opcoes.contexto ?? (await contextoDoPrazo(processoId, opcoes.area));
  const origem = opcoes.origem ?? "manual";
  const agora = new Date().toISOString();
  const linha: Linha = {
    processo_id: processoId,
    entrada_item_id: opcoes.entradaItemId ?? null,
    ato: dados.ato,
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
  const { data, error } = await db().from("proc_prazos").insert(linha).select(COLUNAS).single();
  if (error) falhou("gravar o prazo", error);
  const prazo = paraPrazo(data as Linha);
  if (origem === "manual") await registrarNoHistorico(processoId, "prazo", null, `${prazo.ato} — fatal ${prazo.dataFatal ?? "a calcular"}`, ator);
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

/** Ajusta um prazo (data, dias, contagem, tipo de tarefa, pessoas): a fatal e o fluxo são recalculados. */
export async function alterarPrazo(id: string, entrada: EntradaDoPrazo, ator: Ator): Promise<PrazoDoProcesso> {
  const atual = await lerPrazo(id);
  if (atual.envio && (atual.envio as { situacao?: string }).situacao === "fila") throw new ProcessosError("O prazo já está com o robô: espere a resposta.", 409);
  const mesclado: EntradaDoPrazo = {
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
  if (!dados.ato) throw new ProcessosError("Diga qual é o ato ou a providência do prazo.", 400);
  const contexto = await contextoDoPrazo(atual.processoId, atual.area);
  const { error } = await db()
    .from("proc_prazos")
    .update({
      ato: dados.ato,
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
    })
    .eq("id", id);
  if (error) falhou("ajustar o prazo", error);
  if (atual.situacao !== "sugerido") await registrarNoHistorico(atual.processoId, "prazo", `${atual.ato} — fatal ${atual.dataFatal ?? "—"}`, `${dados.ato} — ajustado`, ator);
  return lerPrazo(id);
}

export type DecisaoDoPrazo = "aceitar" | "recusar" | "cumprido" | "perdido" | "cancelar";

const DESTINO: Record<DecisaoDoPrazo, SituacaoPrazo> = { aceitar: "aceito", recusar: "recusado", cumprido: "cumprido", perdido: "perdido", cancelar: "cancelado" };

/**
 * Aceitar (com ou sem ajuste) exige a fatal calculada e o tipo de tarefa da lista da área: é o que o robô agenda.
 * Recusar, cumprido, perdido e cancelar só mudam a situação.
 */
export async function decidirPrazo(id: string, decisao: DecisaoDoPrazo, ajustes: EntradaDoPrazo | null, ator: Ator): Promise<PrazoDoProcesso> {
  if (!DESTINO[decisao]) throw new ProcessosError("Decisão inválida.", 400);
  let prazo = ajustes && Object.keys(ajustes).length ? await alterarPrazo(id, ajustes, ator) : await lerPrazo(id);
  if (decisao === "aceitar") {
    if (!prazo.dataFatal) throw new ProcessosError("Informe a data da intimação e os dias para calcular a fatal antes de aceitar.", 422);
    if (!prazo.tarefaId) throw new ProcessosError("Escolha o tipo de tarefa da lista da área no VIOS antes de aceitar.", 422);
  }
  const { error } = await db()
    .from("proc_prazos")
    .update({ situacao: DESTINO[decisao], decidido_por: ator.authUserId, decidido_por_nome: ator.nome, decidido_em: new Date().toISOString() })
    .eq("id", id);
  if (error) falhou("decidir o prazo", error);
  await registrarNoHistorico(prazo.processoId, "prazo", prazo.situacao, `${DESTINO[decisao]}: ${prazo.ato}${prazo.dataFatal ? ` — fatal ${prazo.dataFatal}` : ""}`, ator);
  prazo = await lerPrazo(id);
  return prazo;
}

/** Recalcula um prazo sem gravar (a tela mostra a conta enquanto a pessoa ajusta). */
export async function simularPrazo(processoId: string, dados: DadosDoCalculo & { area?: string | null }) {
  if (!dataIso(dados.dataIntimacao) || !(dados.dias >= 1 && dados.dias <= 365)) throw new ProcessosError("Informe a data da intimação e os dias.", 400);
  const contexto = await contextoDoPrazo(processoId, dados.area);
  return calcularNoContexto(contexto, dados);
}

/** Opções para o painel de prazos: tipos de Prazo da área no VIOS, usuários e contagem padrão. */
export async function opcoesDePrazo(processoId: string, area?: string | null) {
  const contexto = await contextoDoPrazo(processoId, area);
  return {
    area: contexto.area,
    areaDoCatalogo: contexto.areaDoCatalogo,
    contagemPadrao: contexto.contagemPadrao,
    tribunal: contexto.tribunal,
    tarefas: contexto.tarefas.map((tarefa) => ({ id: tarefa.id, nome: tarefa.nome, nomeVios: tarefa.nomeVios ?? null })),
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
    const tarefa = tarefaDaArea(contexto, { nome: prazo.tarefaNome });
    const dados = lerEntrada({ ...prazo, tarefaId: tarefa?.id ?? null, tarefaNome: tarefa ? (tarefa.nomeVios ?? tarefa.nome) : prazo.tarefaNome, contagem: prazo.origemDias === "decisao" ? prazo.contagem : null });
    const { error } = await db()
      .from("proc_prazos")
      .update({ area, ...colunasDoCalculo(contexto, dados), ...(tarefa ? {} : { tarefa_id: null }) })
      .eq("id", prazo.id);
    if (error) falhou("passar o prazo para a nova área", error);
  }
  return abertos.length;
}
