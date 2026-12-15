import "server-only";

import {
  ETIQUETAS_AGENDAMENTO,
  comResponsavelFixoDaArea,
  horaEmSaoPaulo,
  nomesDasPessoas,
  pessoasDaArea,
  primeiroDiaDaTarefa,
  problemaDataRetroativa,
  problemasDasDatasDoFluxo,
  dataPadraoDaTarefa,
  renunciaComDataFixa,
  responsavelSugerido,
  responsaveisNaArea,
  tarefasPermitidas,
  usuarioPorSigla,
  validarAgendamentos,
  type AgendamentoEntrada,
  type AgendamentoValidado,
  type EtiquetaAgendamento,
  type OpcaoTarefa,
  type OpcaoVios,
  type OrigemPrazo,
  separarNomes,
} from "./agendamento";
import { openAIKey } from "@/lib/openai-keys";
import { enviarDoPrazo, mudancaDosDias, mudancasNaTarefa, podeEditarNaConferencia, type CamposDaTarefa } from "./ajuste-conferencia";
import { MINIMO_BUSCA_NO_BANCO, camposDoCheck, combinaCampos, digitosDoTermo, normalizarBusca, padraoDoTermo, termosDaBusca } from "./busca";
import { CHECK_AUTOMATICO, CONFERENCIA_AUTOMATICA, foiCheckAutomatico, foiConferenciaAutomatica, notaDoCheckAutomatico } from "./check";
import { registrarNoBkpSemFalhar } from "./bkp-sioe-server";
import { diaEmSaoPaulo } from "./resumo-sla";
import { vaiParaCentral } from "./central";
import { pastaAbertaDepoisDeLiberar } from "./capa-abertura-server";
import { enviarParaCentral } from "./central-server";
import {
  cienciaDosAgendamentos,
  dataDaCienciaNaVistagem,
  dataDaCienciaNoEnvio,
  ehCienciaDosAgendamentos,
  pessoaDaCienciaDoFluxo,
  quemRecebeCienciaPorNome,
  vaiDiretoAoRobo,
} from "./ciencia-agendamentos";
import { alteracaoDaVistagem, inicioDaConferenciaSegura, reabertaParaAlterar } from "./alterar-vistagem";
import { criarCalendario, type ContagemPrazo } from "./dias-uteis";
import { RESPONSAVEL_ESOCIAL, pedeEsocial, tarefaEsocialDaLista, validarEsocial, type ClassificacaoEsocial } from "./esocial";
import { registrarDecisaoDaIa } from "./ia-registro-server";
import {
  areaComSugestaoIa,
  fatalSugerida,
  resultadoDaSugestao,
  sugestaoNaListaAtual,
  sugestaoSemOQueOFluxoCria,
  type ResultadoSugestao,
  type SugestaoIa,
} from "./sugestao-ia";
import { carregarFeriados, carregarNomesDosFeriados } from "./feriados";
import { nomesDosDiasSemTarefaNoVios, ondeEstaOProcesso } from "./feriados-vios";
import { carregarFeriadosVios } from "./feriados-vios-server";
import { avisoDaFatal, calendarioDoPrazoNoTribunal, expedienteDoTribunal, type DiaDoTribunal } from "./dias-dos-tribunais";
import { lerConfiguracoes } from "./configuracoes-server";
import { cadeiaDoFluxo, montarFluxo, semPrazoProprio, type FluxoDaTarefa, type TipoNaArvore } from "./fluxo-vios";
import {
  caminhosDoFluxo,
  comResponsaveisFixosNoFluxo,
  fluxoDoPrazo,
  fluxoParaOVios,
  fluxoPrevisto,
  mudadaPelaRegraDoOrquestra,
  dataSePassarDaFatal,
  prazoApertado,
  prazoDosEmbargos,
  responsaveisFixosDoFluxo,
} from "./fluxo-previsto";
import {
  arvoreDaPublicacao,
  carregarBaseDoFluxo,
  catalogoDaPublicacao,
  comFluxoPrevisto,
  cargosDaCienciaNoVios,
  semCargosDaCiencia,
  nomesDosEstagiarios,
  prazoDaPublicacao,
  areaDoItem,
} from "./fluxo-previsto-server";
import { fluxoDoCheck } from "./fluxo-no-check-server";
import { buscarPastasVios } from "./pastas-vios";
import { pessoasPorNome, type PessoasPorNome } from "./pessoas-server";
import { VistagemError } from "./errors";
import { validarInconsistencia, type InconsistenciaEntrada } from "./inconsistencias";
import { ehCienciaNf, linhasParaFila, modoDaPublicacao, podeTerGravadoNoVios, responsavelQueOViosPos, type TarefaNoVios } from "./fila-vios";
import { avisarDivergencias } from "./aviso-divergencia-server";
import { avisarErrosDoRobo } from "./aviso-erro-robo-server";
import { LIMITE_TRECHO_SINTESE, materiasDaLista, precisaDeMateria, precisaDeSistema, sistemaDaLista } from "./dados-processo";
import { mascararCnj } from "./processo";
import { ajusteDoTipo, tipoAtualNoVios } from "./tipo-atual";
import { FORA_DA_CONTAGEM, digitosDoProcesso, publicacoesNoProcesso, type LinhaDoProcesso, type PublicacoesNoProcesso } from "./mesmo-processo";
import { buscarPastaPorCi, cadastroDaPasta, semMateria, semSistema, sinteseECadastroDaPasta, type CadastroDaPasta } from "./sioe";
import { ESCRITORIOS, ehPastaDeAtendimento, tipoDaPastaDaPublicacao, type PastaSioe, type Pendencia } from "./triagem";
import { montarHistorico, type HistoricoPublicacao } from "./historico";
import {
  carregarArvoreVios,
  carregarCatalogoAtendimentos,
  carregarCatalogoProcessos,
  carregarMateriasVios,
  carregarSistemasVios,
  consultarFilaSama,
  enfileirarNoSama,
  enfileirarSintese,
  envioSimulado,
  modoAgendamento,
  sinteseSimulada,
  sama,
  sintesesDaPasta,
  type CatalogoArea,
} from "./sama";
import {
  ORIGEM_DEVOLUCAO_VISTAGEM,
  devolucaoPendente,
  motivoDaDevolucao,
  planoDaDevolucao,
  situacaoDoCancelamento,
  textoDaSituacao,
  type LinhaDoCancelamento,
  type AgendamentoParaDevolver,
  type DevolucaoRegistrada,
  type PedidoDeCancelamento,
} from "./devolucao-check";
import type { DevolucaoNaVistagem } from "./types";
import {
  COLUNAS_PUBLICACAO,
  admin,
  buscarPastaInformada,
  falhou,
  hojeEmSaoPaulo,
  publicacaoResumo,
  resolverPendencia,
  type ArquivoDaPublicacao,
  type PublicacaoRow,
} from "./server";
import type {
  AgendadasJuridicoResposta,
  AgendamentoResumo,
  AjusteNaTarefa,
  CatalogoVistagem,
  ConferenciaItem,
  ConferenciaResposta,
  CheckBuscaResposta,
  CheckResposta,
  DataDoFluxo,
  DjenParte,
  DuplicidadeResultado,
  EnvioStatus,
  InconsistenciaItem,
  InconsistenciaResumo,
  MateriaVios,
  PublicacaoResumo,
  PublicacaoStatus,
  ResolucaoPendencia,
  ResultadoCentral,
  SintesePedida,
  SugestaoNaVistagem,
  VistagemDetalhe,
} from "./types";

const COLUNAS_AGENDAMENTO =
  "id, publicacao_id, ordem, etiqueta, tarefa, tarefa_id, data, data_fatal, dias_prazo, contagem_prazo, origem_prazo, hora, hora_fim, data_limite, responsavel, revisor, observacao, fluxo_datas, ajustes, envio_status, envio_simulado, sama_agendamento_id, vios_tarefa_id, vios_tarefas, envio_erro, enviado_em";

type AgendamentoRow = {
  id: string; publicacao_id: string; ordem: number; etiqueta: EtiquetaAgendamento; tarefa: string; tarefa_id: string | null;
  data: string; data_fatal: string | null; dias_prazo: number | null; contagem_prazo: ContagemPrazo | null; origem_prazo: OrigemPrazo | null; hora: string | null;
  hora_fim: string | null; data_limite: string | null; responsavel: string; revisor: string | null;
  observacao: string | null; fluxo_datas: DataDoFluxo[] | null; ajustes: AjusteNaTarefa[] | null; envio_status: EnvioStatus;
  envio_simulado: boolean | null; sama_agendamento_id: string | null; vios_tarefa_id: string | null;
  vios_tarefas: TarefaNoVios[] | null; envio_erro: string | null; enviado_em: string | null;
};

function agendamentoResumo(row: AgendamentoRow): AgendamentoResumo {
  return {
    id: row.id,
    ordem: row.ordem,
    etiqueta: row.etiqueta,
    tarefa: row.tarefa,
    tarefaId: row.tarefa_id,
    data: row.data,
    dataFatal: row.data_fatal,
    diasPrazo: row.dias_prazo,
    contagemPrazo: row.contagem_prazo,
    origemPrazo: row.origem_prazo ?? null,
    hora: row.hora,
    horaFim: row.hora_fim ?? null,
    dataLimite: row.data_limite ?? null,
    responsavel: row.responsavel,
    revisor: row.revisor,
    observacao: row.observacao,
    fluxoDatas: row.fluxo_datas ?? [],
    samaAgendamentoId: row.sama_agendamento_id,
    ajustes: row.ajustes ?? [],
    viosTarefas: row.vios_tarefas,
    envioStatus: row.envio_status,
    envioSimulado: row.envio_simulado,
    viosTarefaId: row.vios_tarefa_id,
    envioErro: row.envio_erro,
    enviadoEm: row.enviado_em,
  };
}

export type PublicacaoComArea = PublicacaoRow & {
  area_processo: string | null;
  /** UF do tribunal ("SP", "AC/RO", "BR" nos superiores): onde valem os feriados do VIOS. */
  estado?: string | null;
  devolucoes: number;
  sugestao_ia: SugestaoIa | null;
  djen_partes: DjenParte[] | null;
};

export const COLUNAS_PUBLICACAO_COM_AREA = `${COLUNAS_PUBLICACAO}, area_processo, devolucoes, sugestao_ia, djen_partes, estado`;

type OndeEAPublicacao = { estado?: string | null; tribunal?: string | null; djen_orgao?: string | null };

/**
 * Dias em que o VIOS não deixa uma tarefa deste processo (feriados do VIOS que valem para ele, pela UF e pelo tribunal
 * da publicação), além dos do SIOE. É o calendário da trava das datas: o VIOS passaria esses dias para o dia útil
 * seguinte (0056354-65, 25/11/2026). O expediente do tribunal não entra aqui: ele só muda a data fatal
 * (`diasSemExpedienteDaPublicacao`, regra de 27/11/2026).
 */
async function diasSemTarefaDaPublicacao(publicacao: OndeEAPublicacao): Promise<string[]> {
  return Object.keys(await feriadosViosDaPublicacao(publicacao)).sort();
}

/** Os mesmos dias de `diasSemTarefaDaPublicacao`, com o nome do feriado no VIOS. */
async function feriadosViosDaPublicacao(publicacao: OndeEAPublicacao): Promise<Record<string, string>> {
  return nomesDosDiasSemTarefaNoVios(await carregarFeriadosVios(), ondeEstaOProcesso(publicacao));
}

/** Os dias por tribunal em vigor: os de Vistagem › Configurações › Feriados (o padrão é a planilha do Samuel). */
async function diasDosTribunaisEmVigor(): Promise<DiaDoTribunal[]> {
  return (await lerConfiguracoes()).diasDosTribunais;
}

/**
 * Dias sem expediente no tribunal da publicação (`dias-dos-tribunais.ts`), com o motivo. Não contam no prazo em dias
 * úteis, e a data fatal não fica num deles: passa para o próximo dia com expediente (07 ou 08/12/2026 no TJSP → 09/12).
 */
async function diasSemExpedienteDaPublicacao(publicacao: OndeEAPublicacao): Promise<Record<string, string>> {
  return expedienteDoTribunal(publicacao, await diasDosTribunaisEmVigor()).semExpediente;
}

/** Calendário da contagem do prazo desta publicação: dia útil fora do recesso e com expediente no tribunal. */
async function calendarioDoPrazo(publicacao: OndeEAPublicacao, feriados: string[]): Promise<(iso: string) => boolean> {
  return calendarioDoPrazoNoTribunal(feriados, await diasSemExpedienteDaPublicacao(publicacao));
}

/** A trava da data fatal no servidor: a fatal num dia sem expediente do tribunal não grava, e o erro diz a data certa. */
async function problemaDaFatalNoTribunal(publicacao: OndeEAPublicacao, feriados: string[]): Promise<(fatal: string) => string | null> {
  const semExpediente = await diasSemExpedienteDaPublicacao(publicacao);
  const ehDiaDePrazo = calendarioDoPrazoNoTribunal(feriados, semExpediente);
  return (fatal) => {
    const aviso = avisoDaFatal(fatal, semExpediente, ehDiaDePrazo);
    return aviso?.bloqueia ? aviso.texto : null;
  };
}

/** Dia (São Paulo) em que a publicação foi vistada; ainda sem vistagem, hoje. */
function diaDaVistagem(publicacao: Pick<PublicacaoComArea, "vistado_em">): string {
  return publicacao.vistado_em ? diaEmSaoPaulo(new Date(publicacao.vistado_em)) : hojeEmSaoPaulo();
}

/**
 * A trava da data retroativa no servidor (pedido de 14/12/2026): nenhuma data fica para antes da publicação. No que já
 * está vistado conta o dia da vistagem: a tarefa do próprio dia, com a publicação datada do dia seguinte, continua valendo.
 */
function retroativaNaPublicacao(publicacao: Pick<PublicacaoComArea, "data_publicacao">, dia: string): (data: string) => string | null {
  return (data) => problemaDataRetroativa(data, publicacao.data_publicacao, dia);
}

export async function carregarPublicacao(id: string): Promise<PublicacaoComArea> {
  const { data, error } = await admin()
    .from("vistagem_publicacoes")
    .select(COLUNAS_PUBLICACAO_COM_AREA)
    .eq("id", id)
    .maybeSingle();
  if (error) falhou("carregar a publicação", error);
  if (!data) throw new VistagemError("Publicação não encontrada.", 404);
  return data as PublicacaoComArea;
}

async function agendamentosPorPublicacao(ids: string[]): Promise<Map<string, AgendamentoResumo[]>> {
  const mapa = new Map<string, AgendamentoResumo[]>();
  if (!ids.length) return mapa;
  const { data, error } = await admin()
    .from("vistagem_agendamentos")
    .select(COLUNAS_AGENDAMENTO)
    .in("publicacao_id", ids)
    .order("ordem", { ascending: true });
  if (error) falhou("carregar as tarefas vinculadas", error);
  for (const row of (data ?? []) as AgendamentoRow[]) {
    const lista = mapa.get(row.publicacao_id) ?? [];
    lista.push(agendamentoResumo(row));
    mapa.set(row.publicacao_id, lista);
  }
  return mapa;
}

/** Fluxo do VIOS de cada tarefa da lista (só as que criam algo junto ou depois). */
function fluxosDoCatalogo(catalogo: CatalogoVistagem, arvore: Map<number, TipoNaArvore>): Record<string, FluxoDaTarefa> {
  const fluxos: Record<string, FluxoDaTarefa> = {};
  for (const tarefa of ETIQUETAS_AGENDAMENTO.flatMap((etiqueta) => catalogo.tarefas[etiqueta])) {
    const fluxo = montarFluxo(tarefa.id, arvore);
    if (fluxo) fluxos[tarefa.id] = fluxo;
  }
  return fluxos;
}

/** Responsáveis fixos do tipo com o nome igual ao da lista de usuários do VIOS da área (os que não estão nela saem). */
function comResponsaveisDaArea(tarefas: OpcaoTarefa[], usuarios: OpcaoVios[]): OpcaoTarefa[] {
  return tarefas.map((tarefa) => {
    if (!tarefa.responsaveis?.length) return tarefa;
    const responsaveis = responsaveisNaArea(tarefa.responsaveis, usuarios);
    return responsaveis.length ? { ...tarefa, responsaveis } : { id: tarefa.id, nome: tarefa.nome, ...(tarefa.nomeVios ? { nomeVios: tarefa.nomeVios } : {}) };
  });
}

/**
 * Tarefas da classe na área: os responsáveis fixos do tipo no VIOS e, onde ele não fixa ninguém, os da área
 * (Trabalhista: Manoela na INSERIR PAUTA), só os que estão na lista de usuários do VIOS da área.
 */
function tarefasDaLista(catalogo: CatalogoArea, etiqueta: EtiquetaAgendamento): OpcaoTarefa[] {
  return comResponsaveisDaArea(comResponsavelFixoDaArea(catalogo.area, tarefasPermitidas(catalogo.etapas, etiqueta)), catalogo.usuarios);
}

/**
 * Lista de tarefas já montada de cada área. Montar custa de 4 a 9 ms de CPU por área (normaliza o nome de todos os
 * usuários para cada tarefa); listas e o cron pediam isso para cada publicação. A chave é o objeto da área, que o
 * cache do catálogo (sama.ts, 10 min) reaproveita: quando o catálogo é relido, a área é outra e a lista é montada de novo.
 * Quem recebe a lista só lê; não altere o objeto devolvido.
 */
const catalogoMontado = new WeakMap<CatalogoArea, CatalogoVistagem>();

export function catalogoParaPublicacao(
  areas: CatalogoArea[],
  publicacao: Pick<PublicacaoComArea, "area_processo" | "escritorio_responsavel">
): CatalogoVistagem | null {
  const catalogo = catalogoDaPublicacao(areas, publicacao);
  if (!catalogo) return null;
  const pronto = catalogoMontado.get(catalogo);
  if (pronto) return pronto;
  const montado: CatalogoVistagem = {
    area: catalogo.area,
    atualizadoEm: catalogo.atualizadoEm,
    tarefas: {
      PRAZO: tarefasDaLista(catalogo, "PRAZO"),
      PROVIDENCIA: tarefasDaLista(catalogo, "PROVIDENCIA"),
      COMPROMISSO: tarefasDaLista(catalogo, "COMPROMISSO"),
    },
    usuarios: catalogo.usuarios,
  };
  catalogoMontado.set(catalogo, montado);
  return montado;
}

// ---------------------------------------------------------------------------
// Jurídico
// ---------------------------------------------------------------------------

/** Áreas (escritórios) do usuário do jurídico; null é a controladoria, que vê todas. */
export type AreasVistagem = string[] | null;

/**
 * O jurídico só abre e grava publicações das suas áreas e, se não vista demanda de risco (Configurações › Quem acessa),
 * só as sem risco.
 */
export function garantirArea(
  publicacao: { escritorio_responsavel: string | null; demanda_risco: boolean | null },
  areas: AreasVistagem,
  veRisco = true
): void {
  if (areas && !areas.includes(publicacao.escritorio_responsavel ?? "")) {
    throw new VistagemError("Esta publicação não é de uma área sua.", 403);
  }
  if (!veRisco && publicacao.demanda_risco) {
    throw new VistagemError("Esta publicação é de demanda de risco: fica com quem vista as de risco.", 403);
  }
}

/**
 * Publicações a vistar, por escritório (ou todas as do usuário), com a contagem de cada escritório.
 * Quem não vista demanda de risco não as vê (nem na contagem).
 */
export async function listarFilaJuridico(
  escritorio: string | null,
  areas: AreasVistagem = null,
  veRisco = true
): Promise<{ publicacoes: PublicacaoResumo[]; porEscritorio: Record<string, number> }> {
  if (areas && (!areas.length || (escritorio && !areas.includes(escritorio)))) return { publicacoes: [], porEscritorio: {} };
  const db = admin();
  let consulta = db
    .from("vistagem_publicacoes")
    .select(COLUNAS_PUBLICACAO)
    .eq("status", "juridico_vistar")
    .order("data_publicacao", { ascending: true })
    .order("linha_arquivo", { ascending: true })
    .limit(500);
  let contagemConsulta = db.from("vistagem_publicacoes").select("escritorio_responsavel").eq("status", "juridico_vistar").limit(5000);
  if (escritorio) consulta = consulta.eq("escritorio_responsavel", escritorio);
  else if (areas) consulta = consulta.in("escritorio_responsavel", areas);
  if (areas) contagemConsulta = contagemConsulta.in("escritorio_responsavel", areas);
  if (!veRisco) {
    consulta = consulta.not("demanda_risco", "is", true);
    contagemConsulta = contagemConsulta.not("demanda_risco", "is", true);
  }
  const [{ data, error }, contagem] = await Promise.all([consulta, contagemConsulta]);
  if (error) falhou("carregar a fila do jurídico", error);
  if (contagem.error) falhou("contar a fila do jurídico", contagem.error);
  const porEscritorio: Record<string, number> = {};
  for (const row of contagem.data ?? []) {
    const chave = (row.escritorio_responsavel as string | null) ?? "Sem área";
    porEscritorio[chave] = (porEscritorio[chave] ?? 0) + 1;
  }
  const linhas = (data ?? []) as PublicacaoRow[];
  const devolvidas = linhas.filter((row) => row.devolvido_em);
  const [devolucoes, nomes, noProcesso] = await Promise.all([
    devolucoesDasPublicacoes(devolvidas.map((row) => row.id)),
    nomesDosUsuarios(devolvidas.map((row) => row.vistado_por)).catch(() => new Map<string, string>()),
    publicacoesDoMesmoProcesso(linhas),
  ]);
  const publicacoes = linhas.map((row) => {
    const resumo = { ...publicacaoResumo(row, 600), noProcesso: noProcesso.get(row.id) ?? null };
    if (!row.devolvido_em) return resumo;
    return {
      ...resumo,
      devolucaoOrigem: devolucoes.get(row.id)?.origem ?? null,
      vistadoPorNome: row.vistado_por ? nomes.get(row.vistado_por) || null : null,
    };
  });
  return { publicacoes, porEscritorio };
}

/**
 * Etiqueta "2 publicações neste processo": as do mesmo processo na mesma data, por id da publicação. É só um aviso: se
 * a consulta falhar, a Vistagem abre sem ele.
 */
async function publicacoesDoMesmoProcesso(
  linhas: Pick<PublicacaoRow, "numero_processo" | "data_publicacao">[]
): Promise<Map<string, PublicacoesNoProcesso>> {
  const processos = [...new Set(linhas.flatMap((row) => digitosDoProcesso(row.numero_processo) ?? []))];
  const datas = [...new Set(linhas.flatMap((row) => row.data_publicacao ?? []))];
  if (!processos.length || !datas.length) return new Map();
  try {
    const lotes = Array.from({ length: Math.ceil(processos.length / 200) }, (_, i) => processos.slice(i * 200, (i + 1) * 200));
    const respostas = await Promise.all(
      lotes.map((lote) =>
        admin()
          .from("vistagem_publicacoes")
          .select("id, processo_digitos, data_publicacao, status, vistado_por")
          .in("processo_digitos", lote)
          .in("data_publicacao", datas)
          .not("status", "in", `(${FORA_DA_CONTAGEM.join(",")})`)
          .limit(1000)
      )
    );
    const achadas = respostas.flatMap(({ data, error }) => {
      if (error) throw new Error(error.message);
      return (data ?? []) as LinhaDoProcesso[];
    });
    const repetidas = publicacoesNoProcesso(achadas, new Map());
    // Cada processo com uma só (o caso comum): nem busca os nomes de quem vistou.
    if (!repetidas.size) return repetidas;
    const nomes = await nomesDosUsuarios(achadas.filter((row) => repetidas.has(row.id)).map((row) => row.vistado_por)).catch(
      () => new Map<string, string>()
    );
    return publicacoesNoProcesso(achadas, nomes);
  } catch (erro) {
    console.error("[vistagem] publicações do mesmo processo", erro instanceof Error ? erro.message : erro);
    return new Map();
  }
}

interface DevolucaoDaPublicacao {
  origem: "conferencia" | "check" | null;
  registradas: DevolucaoRegistrada[];
}

/**
 * Colunas da devolução (migração 20261125180000): de onde veio e o que o Check cancelou. Sem a migração, volta vazio e
 * a tela segue como antes (a devolução da Conferência continua; a do Check pede a migração).
 */
async function devolucoesDasPublicacoes(ids: string[]): Promise<Map<string, DevolucaoDaPublicacao>> {
  const mapa = new Map<string, DevolucaoDaPublicacao>();
  if (!ids.length) return mapa;
  const { data, error } = await admin().from("vistagem_publicacoes").select("id, devolucao_origem, agendamentos_cancelados").in("id", ids);
  if (error) {
    console.error("[vistagem] devolução (rodou a migração 20261125180000?)", error.message);
    return mapa;
  }
  for (const row of (data ?? []) as { id: string; devolucao_origem: DevolucaoDaPublicacao["origem"]; agendamentos_cancelados: unknown }[]) {
    mapa.set(row.id, {
      origem: row.devolucao_origem ?? null,
      registradas: Array.isArray(row.agendamentos_cancelados) ? (row.agendamentos_cancelados as DevolucaoRegistrada[]) : [],
    });
  }
  return mapa;
}

/** Como está, na fila do SAMA, cada pedido de cancelamento de uma devolução do Check. */
async function cancelamentosNaFila(registro: DevolucaoRegistrada): Promise<NonNullable<DevolucaoNaVistagem["cancelamentos"]>> {
  const ids = registro.cancelamentos.map((pedido) => pedido.samaId).filter((id): id is string => Boolean(id));
  let linhas = new Map<string, LinhaDoCancelamento>();
  if (ids.length) {
    const { data, error } = await sama().from("vios_agendamentos").select("id, status, erro, resultado").in("id", ids);
    if (error) console.error("[vistagem] cancelamentos da devolução na fila do SAMA", error.message);
    linhas = new Map(((data ?? []) as (LinhaDoCancelamento & { id: string })[]).map((linha) => [linha.id, linha]));
  }
  return registro.cancelamentos.map((pedido) => {
    const situacao = situacaoDoCancelamento(pedido, pedido.samaId ? linhas.get(pedido.samaId) : null);
    return {
      cis: pedido.cis,
      texto: textoDaSituacao(situacao, pedido.cis),
      atencao: situacao.estado === "erro" || situacao.estado === "nao_pedido" || (situacao.estado === "feito" && (situacao.falhas.length > 0 || situacao.jaConcluidas.length > 0)),
      pronto: situacao.estado === "feito",
    };
  });
}

/** A devolução que o jurídico vê ao abrir a publicação (só enquanto não vistou de novo). */
async function devolucaoNaVistagem(publicacao: PublicacaoComArea): Promise<DevolucaoNaVistagem | null> {
  const pendente = devolucaoPendente({
    status: publicacao.status,
    devolvidoEm: publicacao.devolvido_em,
    revistadoEm: publicacao.revistado_em,
    reabertaEm: publicacao.reaberta_em ?? null,
  });
  if (!pendente) return null;
  const [devolucoes, nomes] = await Promise.all([
    devolucoesDasPublicacoes([publicacao.id]),
    nomesDosUsuarios([publicacao.devolvido_por, publicacao.vistado_por]).catch(() => new Map<string, string>()),
  ]);
  const dados = devolucoes.get(publicacao.id);
  const origem = dados?.origem === "check" ? "check" : "conferencia";
  const base: DevolucaoNaVistagem = {
    origem,
    em: publicacao.devolvido_em,
    por: publicacao.devolvido_por ? nomes.get(publicacao.devolvido_por) || null : null,
    motivo: publicacao.devolucao_motivo,
    vistouNome: publicacao.vistado_por ? nomes.get(publicacao.vistado_por) || null : null,
  };
  const ultima = origem === "check" ? dados?.registradas.at(-1) : undefined;
  if (!ultima) return base;
  return {
    ...base,
    tarefasCanceladas: ultima.tarefas.map((tarefa) => ({ tarefa: tarefa.tarefa, data: tarefa.data, responsavel: tarefa.responsavel, cis: tarefa.cis })),
    cancelamentos: await cancelamentosNaFila(ultima).catch((erro: unknown) => {
      console.error("[vistagem] situação do cancelamento", erro instanceof Error ? erro.message : erro);
      return [];
    }),
  };
}

/**
 * "Agendar Direto" da controladoria: a pendência ainda está na triagem e a vistagem usa o escritório (e a pasta,
 * se houver) escolhidos ali, sem gravar nada até o envio.
 */
export interface PreviaPendencia {
  escritorio: string;
  ci?: string | null;
}

async function comPrevia(publicacao: PublicacaoComArea, previa: PreviaPendencia, areasDoUsuario: AreasVistagem): Promise<PublicacaoComArea> {
  if (areasDoUsuario !== null) throw new VistagemError("Só a controladoria agenda direto da triagem.", 403);
  if (publicacao.status !== "triagem_pendente") throw new VistagemError("Esta publicação não está mais pendente na controladoria. Atualize a lista.", 409);
  if (!(ESCRITORIOS as readonly string[]).includes(previa.escritorio)) throw new VistagemError("Escolha o escritório responsável.");
  const ci = previa.ci?.replace(/\D/g, "") || publicacao.pasta_ci || "";
  const candidatas = publicacao.pastas_candidatas ?? [];
  const pasta = ci ? candidatas.find((candidata) => candidata.ci === ci) ?? (await buscarPastaInformada(ci)) : null;
  return {
    ...publicacao,
    escritorio_responsavel: previa.escritorio,
    ...(pasta ? dadosDaPasta(pasta) : {}),
    // A pasta informada fora do SIOE (atendimento) fica entre as candidatas com o tipo: é por ele que a vistagem usa as
    // tarefas de atendimento e o robô agenda direto na pasta.
    ...(pasta?.tipoPasta ? { pastas_candidatas: [...candidatas.filter((candidata) => candidata.ci !== pasta.ci), pasta] } : {}),
  };
}

/**
 * A lista de tarefas do VIOS que vale para a pasta da publicação: a das pastas de atendimento quando a controladoria
 * informou um atendimento na Triagem Manual (18/11/2026); senão, a dos processos.
 */
function catalogosDaPasta(publicacao: Pick<PublicacaoComArea, "pasta_ci" | "pastas_candidatas">): Promise<CatalogoArea[]> {
  return ehPastaDeAtendimento(tipoDaPastaDaPublicacao(publicacao)) ? carregarCatalogoAtendimentos() : carregarCatalogoProcessos();
}

/**
 * A área da pasta muda no VIOS depois da triagem (pedido de 07/12/2026, 4235479-85: "Cível" na importação, "Cível |
 * Insolvência" na pasta). A lista de tarefas, a árvore do fluxo e a Ciência dos Agendamentos seguem a área atual do
 * SIOE: com ela diferente da gravada, grava a nova na publicação. Sem pasta, com pasta de atendimento ou sem resposta
 * do SIOE, fica a gravada.
 */
async function comAreaAtualDaPasta(publicacao: PublicacaoComArea): Promise<PublicacaoComArea> {
  if (!publicacao.pasta_ci || ehPastaDeAtendimento(tipoDaPastaDaPublicacao(publicacao))) return publicacao;
  let area: string | null;
  try {
    area = (await buscarPastaPorCi(publicacao.pasta_ci))?.area?.trim() || null;
  } catch (erro) {
    console.error("[vistagem] área atual da pasta", erro instanceof Error ? erro.message : erro);
    return publicacao;
  }
  if (!area || area === publicacao.area_processo) return publicacao;
  const { error } = await admin().from("vistagem_publicacoes").update({ area_processo: area }).eq("id", publicacao.id);
  if (error) console.error("[vistagem] gravar a área atual da pasta", error.message);
  return { ...publicacao, area_processo: area };
}

/** Campos da pasta escolhida, para a vistagem sugerir responsável, revisor e a lista de tarefas da área do processo. */
function dadosDaPasta(pasta: PastaSioe): Partial<PublicacaoComArea> {
  return {
    pasta_ci: pasta.ci,
    pasta_vinculo: pasta.vinculo,
    area_processo: pasta.area,
    advogado_responsavel: pasta.advogadoResponsavel,
    cliente: pasta.cliente,
    grupo_cliente: pasta.grupoCliente,
    situacao_processo: pasta.situacao,
  };
}

/** Sem pasta no VIOS: validada assim, vai à Central. */
function semPasta(publicacao: Pick<PublicacaoComArea, "pasta_ci" | "pendencia">): boolean {
  return vaiParaCentral({ pastaCi: publicacao.pasta_ci, pendencia: publicacao.pendencia });
}

/** Publicação com o teor completo, as tarefas já vinculadas e a lista travada da área. */
export async function obterVistagem(
  id: string,
  areasDoUsuario: AreasVistagem = null,
  previa: PreviaPendencia | null = null,
  veRisco = true
): Promise<VistagemDetalhe> {
  const [carregada, agendamentos] = await Promise.all([carregarPublicacao(id), agendamentosPorPublicacao([id])]);
  const publicacao = previa ? await comPrevia(carregada, previa, areasDoUsuario) : carregada;
  if (!previa) garantirArea(publicacao, areasDoUsuario, veRisco);
  // Liberada sem pasta enquanto o robô a abria: com a abertura terminada, a vistagem já sai com a CI.
  if (!previa && publicacao.status === "juridico_vistar" && semPasta(publicacao)) {
    const aberta = await pastaAbertaDepoisDeLiberar(publicacao).catch((erro: unknown) => {
      console.error("[vistagem] pasta aberta depois da liberação", erro instanceof Error ? erro.message : erro);
      return null;
    });
    if (aberta && aberta !== "abrindo") Object.assign(publicacao, aberta);
  }
  // A área da pasta pode ter mudado no VIOS depois da triagem: a lista de tarefas e o fluxo seguem a atual.
  if (!previa && publicacao.status === "juridico_vistar") Object.assign(publicacao, await comAreaAtualDaPasta(publicacao));
  let catalogoErro: string | null = null;
  const areas = await catalogosDaPasta(publicacao).catch((erro: unknown) => {
    catalogoErro = erro instanceof Error ? erro.message : String(erro);
    return [] as CatalogoArea[];
  });
  const catalogo = areas.length ? catalogoParaPublicacao(areas, publicacao) : null;
  if (!catalogo && !catalogoErro) {
    catalogoErro = `Não há lista de tarefas do VIOS para a área "${publicacao.area_processo ?? publicacao.escritorio_responsavel ?? "sem área"}" desta pasta.`;
  }
  let fluxosErro: string | null = null;
  let sinteseErro: string | null = null;
  const [inconsistencias, feriados, pastaVios, arvore, daPasta, sintesesPedidas, cargos, materiasVios, sistemasVios, noProcesso] = await Promise.all([
    inconsistenciasPorPublicacao([id]),
    carregarFeriados().catch(() => [] as string[]),
    publicacao.pasta_ci ? buscarPastasVios([publicacao.pasta_ci]) : Promise.resolve(new Map<string, { vinculo: string | null; auxiliarSigla: string | null }>()),
    carregarArvoreVios().catch((erro: unknown) => {
      fluxosErro = erro instanceof Error ? erro.message : String(erro);
      return null;
    }),
    // Síntese e, fora da prévia, a Matéria e o Sistema do Tribunal atuais (para mostrar e decidir o que "Atualizar
    // cadastro no VIOS" exige), numa leitura só do SIOE. Sem resposta, segue sem exigir, e quem recusa é o VIOS.
    publicacao.pasta_ci
      ? sinteseECadastroDaPasta(publicacao.pasta_ci).catch((erro: unknown) => {
          sinteseErro = erro instanceof Error ? erro.message : String(erro);
          console.error("[vistagem] síntese e cadastro da pasta", sinteseErro);
          return null;
        })
      : Promise.resolve(null),
    // Só a lista do que já foi pedido ao robô: se a fila do SAMA não responder, o modal abre sem ela.
    publicacao.pasta_ci && !previa
      ? sintesesDaPasta(publicacao.pasta_ci).catch((erro: unknown): SintesePedida[] => {
          console.error("[vistagem] sínteses pedidas", erro instanceof Error ? erro.message : erro);
          return [];
        })
      : Promise.resolve([] as SintesePedida[]),
    catalogo ? cargosDaCienciaNoVios() : Promise.resolve(semCargosDaCiencia()),
    // As listas do VIOS para escolher: sem elas, o campo some e o resto do pedido segue.
    publicacao.pasta_ci && !previa
      ? carregarMateriasVios().catch((erro: unknown) => {
          console.error("[vistagem] matérias do VIOS", erro instanceof Error ? erro.message : erro);
          return [] as MateriaVios[];
        })
      : Promise.resolve([] as MateriaVios[]),
    publicacao.pasta_ci && !previa
      ? carregarSistemasVios().catch((erro: unknown) => {
          console.error("[vistagem] sistemas do tribunal do VIOS", erro instanceof Error ? erro.message : erro);
          return [] as MateriaVios[];
        })
      : Promise.resolve([] as MateriaVios[]),
    previa ? Promise.resolve(new Map<string, PublicacoesNoProcesso>()) : publicacoesDoMesmoProcesso([publicacao]),
  ]);
  const sintese = daPasta?.sintese ?? null;
  // Feriados do VIOS do processo e o nome de cada feriado, para o calendário barrar o dia e mostrar qual é.
  const [nomesVios, nomesSioe] = await Promise.all([
    feriadosViosDaPublicacao(publicacao),
    carregarNomesDosFeriados().catch(() => ({}) as Record<string, string>),
  ]);
  const feriadosVios = Object.keys(nomesVios).sort();
  const cadastro: CadastroDaPasta | null = previa ? null : daPasta?.cadastro ?? null;
  const auxiliar = publicacao.pasta_ci ? pastaVios.get(publicacao.pasta_ci)?.auxiliarSigla ?? null : null;
  const responsavel = catalogo ? responsavelSugerido(publicacao.advogado_responsavel, catalogo.usuarios)?.nome ?? null : null;
  const revisor = catalogo ? usuarioPorSigla(auxiliar, catalogo.usuarios)?.nome ?? null : null;
  // Foto e área são enfeite e atalho: se a consulta falhar, a tela mostra as iniciais e a lista inteira do VIOS.
  const pessoas = await pessoasPorNome([publicacao.advogado_responsavel, ...(catalogo?.usuarios.map((usuario) => usuario.nome) ?? [])]).catch(
    (erro: unknown): PessoasPorNome => {
      console.error("[vistagem] fotos e áreas das pessoas", erro instanceof Error ? erro.message : erro);
      return { fotos: {}, areas: {}, rotulos: {} };
    }
  );
  const fluxos = catalogo && arvore ? fluxosDoCatalogo(catalogo, arvoreDaPublicacao(arvore, areas, publicacao)) : {};
  return {
    publicacao: { ...publicacaoResumo(publicacao, null), noProcesso: noProcesso.get(id) ?? null },
    agendamentos: agendamentos.get(id) ?? [],
    inconsistencias: inconsistencias.get(id) ?? [],
    sintese,
    sinteseErro,
    sintesesPedidas,
    materiaVazia: cadastro ? semMateria(cadastro) : false,
    materiaAtual: cadastro?.materia ?? null,
    materiasVios,
    sistemaVazio: cadastro ? semSistema(cadastro) : false,
    sistemaAtual: cadastro?.sistemaTribunal ?? null,
    sistemasVios,
    catalogo,
    catalogoErro,
    responsavelSugerido: responsavel,
    revisorSugerido: revisor,
    fotos: pessoas.fotos,
    // Responsável e Revisor mostram as pessoas da área da fila e do processo; o servidor aceita qualquer usuário do VIOS.
    pessoasDaArea: catalogo
      ? pessoasDaArea(catalogo.usuarios, pessoas.areas, [publicacao.escritorio_responsavel, catalogo.area], [responsavel, revisor])
      : null,
    areaDasPessoas: pessoas.rotulos,
    feriados,
    feriadosVios,
    nomesDosFeriados: { ...nomesSioe, ...nomesVios },
    diasSemExpediente: await diasSemExpedienteDaPublicacao(publicacao),
    devolucao: previa ? null : await devolucaoNaVistagem(publicacao).catch((erro: unknown) => {
      console.error("[vistagem] devolução da publicação", erro instanceof Error ? erro.message : erro);
      return null;
    }),
    fluxos,
    fluxosErro,
    estagiarios: catalogo ? catalogo.usuarios.filter((usuario) => cargos.estagiarios.has(String(usuario.id))).map((usuario) => usuario.nome) : [],
    juniores: catalogo ? catalogo.usuarios.filter((usuario) => cargos.juniores.has(String(usuario.id))).map((usuario) => usuario.nome) : [],
    operacoesLegais: catalogo ? catalogo.usuarios.filter((usuario) => cargos.operacoesLegais.has(String(usuario.id))).map((usuario) => usuario.nome) : [],
    esocial:
      catalogo && pedeEsocial(catalogo.area)
        ? {
            tarefa: tarefaEsocialDaLista(catalogo.tarefas.PROVIDENCIA),
            responsavelSugerido: responsavelSugerido(RESPONSAVEL_ESOCIAL, catalogo.usuarios)?.nome ?? null,
          }
        : null,
    // Tipo recriado no VIOS depois da sugestão (CIÊNCIA NF 316 → 796): vale o de mesmo nome da lista atual. Sem o que o
    // fluxo de outra sugerida já cria (a CONTESTAÇÃO da AUDIÊNCIA UNA/INICIAL), também nas gravadas antes da regra.
    sugestaoIa:
      publicacao.sugestao_ia && catalogo
        ? sugestaoSemOQueOFluxoCria(sugestaoNaListaAtual(publicacao.sugestao_ia, catalogo.tarefas), (tarefaId) => fluxos[tarefaId])
        : publicacao.sugestao_ia,
    // Na prévia da controladoria a publicação ainda não está na fila do jurídico: a IA gera depois, se for o caso.
    sugestaoIaDisponivel:
      !previa &&
      Boolean(catalogo && areaComSugestaoIa(catalogo.area) && openAIKey("analisePublicacao")) &&
      (await lerConfiguracoes()).iaSugestaoTarefa,
    hoje: hojeEmSaoPaulo(),
  };
}

/**
 * A "1. CIÊNCIA DOS AGENDAMENTOS" que o Orquestra acrescenta quando nenhuma tarefa é ela e o fluxo do VIOS de nenhuma
 * a cria: Providência no dia (vistada às 18h ou depois, no dia útil seguinte), para uma pessoa só, que não seja
 * estagiário nem de Operações Legais (`pessoaDaCiencia`: quem faz o Enviar da primeira tarefa; estagiário → revisor ou
 * outra pessoa; ninguém das tarefas → o advogado responsável da pasta, achado na lista de usuários da área).
 */
async function cienciaParaGravar(
  itens: Pick<AgendamentoValidado, "tarefa" | "tarefaId" | "responsavel" | "responsavelId" | "revisor" | "revisorId">[],
  contexto: {
    arvore: Map<number, TipoNaArvore>;
    catalogo: CatalogoVistagem;
    area: string | null;
    advogadoDaPasta: string | null;
    ehDiaUtil: (iso: string) => boolean;
  }
): Promise<AgendamentoValidado | null> {
  const { estagiarios, juniores, operacoesLegais } = await cargosDaCienciaNoVios();
  const advogado = responsavelSugerido(contexto.advogadoDaPasta, contexto.catalogo.usuarios);
  const ciencia = cienciaDosAgendamentos(
    itens.map((item) => {
      const ids = item.responsavelId.split(",");
      return {
        tarefa: item.tarefa,
        tarefaId: item.tarefaId,
        responsaveis: item.responsavel.split(", ").map((nome, indice) => ({ id: ids[indice] ?? null, nome })),
        revisor: item.revisor ? { id: item.revisorId, nome: item.revisor } : null,
      };
    }),
    {
      fluxoDe: (tarefaId) => montarFluxo(tarefaId, contexto.arvore),
      area: contexto.area,
      ehEstagiario: (pessoa) => Boolean(pessoa.id && estagiarios.has(pessoa.id)),
      ehJunior: (pessoa) => Boolean(pessoa.id && juniores.has(pessoa.id)),
      ehOperacoesLegais: (pessoa) => Boolean(pessoa.id && operacoesLegais.has(pessoa.id)),
      advogadoDaPasta: advogado ? { id: String(advogado.id), nome: advogado.nome } : null,
    }
  );
  if (!ciencia) return null;
  const tipo = contexto.catalogo.tarefas.PROVIDENCIA.find((opcao) => ehCienciaDosAgendamentos(opcao.nomeVios ?? opcao.nome));
  if (!tipo) {
    console.error("[vistagem] a área não tem 1. CIÊNCIA DOS AGENDAMENTOS nas Providências:", contexto.catalogo.area);
    return null;
  }
  return {
    etiqueta: "PROVIDENCIA",
    tarefa: tipo.nomeVios ?? tipo.nome,
    tarefaId: tipo.id,
    data: dataDaCienciaNaVistagem(hojeEmSaoPaulo(), horaEmSaoPaulo(), contexto.ehDiaUtil),
    dataFatal: null,
    diasPrazo: null,
    contagemPrazo: null,
    origemPrazo: null,
    hora: null,
    horaFim: null,
    dataLimite: null,
    responsavel: ciencia.responsaveis.map((pessoa) => pessoa.nome).join(", "),
    responsavelId: ciencia.responsaveis.map((pessoa) => pessoa.id ?? "").join(","),
    revisor: null,
    revisorId: null,
    observacao: null,
    fluxoDatas: [],
  };
}

/** O jurídico grava as tarefas da publicação e manda para a conferência da controladoria. */
export async function salvarVistagem(
  id: string,
  entrada: {
    agendamentos: AgendamentoEntrada[];
    observacao: string | null;
    publicacaoEsocial?: string | null;
    sugestaoUsada?: boolean;
    /** "Agendar Direto" da controladoria: resolve a pendência (escritório, grupo, risco, CI) junto com a vistagem. */
    resolucao?: ResolucaoPendencia | null;
  },
  authUserId: string,
  areas: AreasVistagem = null,
  veRisco = true
): Promise<{ central: ResultadoCentral | null; direto?: boolean }> {
  const carregada = await carregarPublicacao(id);
  const resolucao = entrada.resolucao ?? null;
  // Direto da triagem: valida tudo com o escritório e a pasta escolhidos e só então tira a pendência da controladoria.
  // Da fila do jurídico: com a área atual da pasta (`comAreaAtualDaPasta`), que decide a lista, o fluxo e a Ciência.
  const publicacao = resolucao
    ? await comPrevia(carregada, { escritorio: resolucao.escritorio ?? "", ci: resolucao.ci }, areas)
    : carregada.status === "juridico_vistar"
      ? await comAreaAtualDaPasta(carregada)
      : carregada;
  if (!resolucao) {
    garantirArea(publicacao, areas, veRisco);
    if (publicacao.status !== "juridico_vistar") throw new VistagemError("Esta publicação não está aguardando vistagem.", 409);
  }
  const { catalogo, arvore, feriados, areaDaPasta, itensVistados, itensParaGravar, esocial } = await validarTarefasDaPublicacao(publicacao, entrada);
  // Mede o acerto da IA: o jurídico usou a sugestão como veio, alterou ou não usou. Vale a sugestão como a tela mostrou,
  // sem o que o fluxo de outra sugerida já cria.
  const sugestaoDaTela = publicacao.sugestao_ia
    ? sugestaoSemOQueOFluxoCria(sugestaoNaListaAtual(publicacao.sugestao_ia, catalogo.tarefas), (tarefaId) => montarFluxo(tarefaId, arvore))
    : null;
  const resultadoIa = sugestaoDaTela
    ? resultadoDaSugestao({
        usou: entrada.sugestaoUsada === true,
        sugestao: sugestaoDaTela,
        itens: itensVistados,
        esocial,
        tarefaEsocialId: tarefaEsocialDaLista(catalogo.tarefas.PROVIDENCIA)?.id ?? null,
        dataPublicacao: publicacao.data_publicacao,
        ehDiaDePrazo: await calendarioDoPrazo(publicacao, feriados),
      })
    : null;

  // Tarefas válidas: a pendência sai da triagem (vai para "juridico_vistar") e a vistagem segue como a do jurídico.
  if (resolucao) await resolverPendencia(id, resolucao, authUserId);

  const db = admin();
  const { error: erroApagar } = await db.from("vistagem_agendamentos").delete().eq("publicacao_id", id).eq("envio_status", "nao_enviado");
  if (erroApagar) falhou("substituir as tarefas da publicação", erroApagar);
  const { error: erroInserir } = await db.from("vistagem_agendamentos").insert(
    itensParaGravar.map((item, indice) => ({
      publicacao_id: id,
      ordem: indice + 1,
      etiqueta: item.etiqueta,
      tarefa: item.tarefa,
      tarefa_id: item.tarefaId,
      data: item.data,
      data_fatal: item.dataFatal,
      dias_prazo: item.diasPrazo,
      contagem_prazo: item.contagemPrazo,
      origem_prazo: item.origemPrazo,
      hora: item.hora,
      hora_fim: item.horaFim,
      data_limite: item.dataLimite,
      responsavel: item.responsavel,
      responsavel_id: item.responsavelId,
      revisor: item.revisor,
      revisor_id: item.revisorId,
      observacao: item.observacao,
      fluxo_datas: item.fluxoDatas.length ? item.fluxoDatas : null,
      criado_por: authUserId,
    }))
  );
  if (erroInserir) falhou("gravar as tarefas da publicação", erroInserir);

  // Depois de uma devolução, "vistado por" continua com quem analisou primeiro (é quem errou); a nova vistagem
  // fica em revistado_por/em. Na primeira vistagem, grava quem vistou.
  const agora = new Date().toISOString();
  const reabertaPorOutro =
    Boolean(publicacao.vistado_por && publicacao.vistado_por !== authUserId) &&
    reabertaParaAlterar({ reabertaEm: publicacao.reaberta_em ?? null, devolvidoEm: publicacao.devolvido_em });
  const revistagem = Boolean(publicacao.vistado_por && ((publicacao.devolucoes ?? 0) > 0 || reabertaPorOutro));
  const quemVistou = revistagem
    ? { revistado_por: authUserId, revistado_em: agora }
    : { vistado_por: authUserId, vistado_em: agora, revistado_por: null, revistado_em: null };
  // A vistagem passa pela conferência da controladoria, com ou sem pasta. Sem pasta no VIOS, é ao validar que ela
  // vira pedido de abertura de pasta na Central do SharePoint (validarVistagem), com quem conferiu registrado. A
  // VERIFICAR RENÚNCIA sozinha da Operações Legais é validada logo abaixo, sem pessoa (vaiDiretoAoRobo).
  const { data: atualizada, error } = await db
    .from("vistagem_publicacoes")
    .update({
      status: "controladoria_vistar",
      observacao_vistagem: entrada.observacao?.trim() || null,
      publicacao_esocial: esocial,
      sugestao_ia_resultado: resultadoIa,
      ...quemVistou,
    })
    .eq("id", id)
    .eq("status", "juridico_vistar")
    .select("id")
    .maybeSingle();
  if (error) falhou("enviar a vistagem para a controladoria", error);
  if (!atualizada) throw new VistagemError("A publicação foi alterada por outra pessoa. Recarregue a página.", 409);
  // Registro da IA: o que o advogado agendou × o que a IA sugeriu (base para a IA aprender).
  if (sugestaoDaTela && resultadoIa) {
    await registrarDecisaoDaIa({
      publicacao,
      area: catalogo.area,
      sugestao: sugestaoDaTela,
      resultado: resultadoIa,
      itens: itensVistados,
      autor: authUserId,
    });
  }
  // Operações Legais só com a VERIFICAR RENÚNCIA: vai direto ao robô, sem a Conferência (pedido de 18/11/2026); o check
  // é o automático. Se a fila do robô falhar, a publicação fica na Conferência, como as outras.
  if (vaiDiretoAoRobo(areaDaPasta, itensParaGravar)) {
    try {
      const enviada = await validarVistagem(id, null);
      return { central: enviada.central ?? null, direto: true };
    } catch (erro) {
      console.error("[vistagem] VERIFICAR RENÚNCIA direto ao robô (ficou na Conferência):", erro instanceof Error ? erro.message : erro);
    }
  }
  return { central: null };
}

/**
 * As tarefas que valem para a publicação, como o servidor grava: a lista do VIOS da área, o fluxo (Enviar recalculado),
 * os feriados e o expediente do tribunal, a regra das 18h, a VERIFICAR RENÚNCIA, o eSocial (Trabalhista) e a 1. CIÊNCIA
 * DOS AGENDAMENTOS. Também serve ao pedido de abertura de pasta (`publicacaoDoPedido`), que não tem eSocial.
 */
export async function validarTarefasDaPublicacao(
  publicacao: PublicacaoComArea,
  entrada: { agendamentos: AgendamentoEntrada[]; publicacaoEsocial?: string | null },
  opcoes: { esocial?: boolean } = {}
): Promise<{
  catalogo: CatalogoVistagem;
  arvore: Map<number, TipoNaArvore>;
  feriados: string[];
  areaDaPasta: string;
  itensVistados: AgendamentoValidado[];
  itensParaGravar: AgendamentoValidado[];
  esocial: ClassificacaoEsocial | null;
}> {
  const catalogos = await catalogosDaPasta(publicacao);
  const catalogo = catalogoParaPublicacao(catalogos, publicacao);
  if (!catalogo) throw new VistagemError("Não há lista de tarefas do VIOS para a área desta pasta. Avise a controladoria.", 422);

  // A data do Prazo depende do fluxo do VIOS (dias do 3. PROTOCOLAR): sem ele, não grava.
  const [feriados, arvoreInteira, diasVios] = await Promise.all([carregarFeriados(), carregarArvoreVios(), diasSemTarefaDaPublicacao(publicacao)]);
  const arvore = arvoreDaPublicacao(arvoreInteira, catalogos, publicacao);
  const daPublicacao = prazoDaPublicacao(publicacao, catalogos, feriados, await diasDosTribunaisEmVigor());
  // Depois das 18h nada fica para hoje: as datas vão a partir do dia útil seguinte (pedido de 13/11/2026).
  const hoje = hojeEmSaoPaulo();
  const primeiroDia = primeiroDiaDaTarefa(hoje, horaEmSaoPaulo(), criarCalendario(feriados));
  // Operações Legais: a VERIFICAR RENÚNCIA vai sem responsável (o VIOS divide entre as estagiárias).
  const areaDaPasta = publicacao.escritorio_responsavel ?? catalogo.area;
  const validacao = validarAgendamentos(entrada.agendamentos, {
    area: areaDaPasta,
    tarefas: catalogo.tarefas,
    usuarios: catalogo.usuarios,
    ehDiaUtil: criarCalendario(feriados),
    ehDiaDoVios: criarCalendario([...feriados, ...diasVios]),
    problemaDaFatal: await problemaDaFatalNoTribunal(publicacao, feriados),
    retroativa: retroativaNaPublicacao(publicacao, hoje),
    cadeiaDaTarefa: (tarefaId, prazo) => cadeiaDoFluxo(fluxoDoPrazo(montarFluxo(tarefaId, arvore), prazo, daPublicacao)),
    caminhosDaTarefa: (tarefaId) => caminhosDoFluxo(montarFluxo(tarefaId, arvore)),
    semPrazoProprio: (tarefaId) => semPrazoProprio(montarFluxo(tarefaId, arvore)),
    hoje: primeiroDia,
    depoisDoHorario: primeiroDia > hoje ? primeiroDia : null,
  });
  if (!validacao.ok) throw new VistagemError(validacao.erros.join(" "));
  // Operações Legais: a VERIFICAR RENÚNCIA vai sempre para 2 dias úteis depois do dia em que vistou, mesmo que a tela
  // tenha sido aberta noutro dia (pedido de 18/11/2026). Às 18h ou depois, o dia da vistagem é o próximo dia de trabalho
  // (`primeiroDia`), como na CIÊNCIA NF (03/12/2026).
  const itensVistados = validacao.itens.map((item) =>
    renunciaComDataFixa(item.tarefa, areaDaPasta)
      ? { ...item, data: dataPadraoDaTarefa(item.tarefa, primeiroDia, criarCalendario(feriados), areaDaPasta) ?? item.data }
      : item
  );
  // Trabalhista: classificação eSocial (só na publicação, não vai para o VIOS) e, se pedir, a tarefa Inserir E-social.
  // O pedido de abertura de pasta não tem publicação: sem eSocial.
  const esocial =
    opcoes.esocial === false
      ? { ok: true as const, valor: null }
      : validarEsocial({
          areaDoCatalogo: catalogo.area,
          classificacao: entrada.publicacaoEsocial,
          providencias: catalogo.tarefas.PROVIDENCIA,
          itens: itensVistados,
        });
  if (!esocial.ok) throw new VistagemError(esocial.erro);
  // Ciência dos Agendamentos em todo agendamento: se o fluxo do VIOS das tarefas não cria, o Orquestra cria.
  const ciencia = await cienciaParaGravar(itensVistados, {
    arvore,
    catalogo,
    area: areaDaPasta,
    advogadoDaPasta: publicacao.advogado_responsavel,
    ehDiaUtil: criarCalendario(feriados),
  });
  const itensParaGravar = ciencia ? [...itensVistados, ciencia] : itensVistados;
  return { catalogo, arvore, feriados, areaDaPasta, itensVistados, itensParaGravar, esocial: esocial.valor };
}

/**
 * Quem vistou reabre a vistagem para alterar (pedido de 11/11/2026): a publicação volta para "A vistar" com as tarefas
 * como estão, enquanto a controladoria não agiu na Conferência. Se ela estiver com a publicação aberta, ou já ajustou,
 * vale a decisão dela: a reabertura é recusada, inclusive se ela abrir no meio do caminho (a marca entra no filtro).
 */
export async function reabrirVistagem(
  id: string,
  authUserId: string,
  areas: AreasVistagem = null,
  veRisco = true,
  ehAdmin = false
): Promise<void> {
  const publicacao = await carregarPublicacao(id);
  garantirArea(publicacao, areas, veRisco);
  const db = admin();
  const [marcas, tarefas] = await Promise.all([
    db.from("vistagem_publicacoes").select("vistado_por, revistado_por, conferencia_aberta_em").eq("id", id).maybeSingle(),
    db.from("vistagem_agendamentos").select("ajustes").eq("publicacao_id", id),
  ]);
  if (marcas.error) falhou("conferir quem vistou", marcas.error);
  if (tarefas.error) falhou("conferir os ajustes da Conferência", tarefas.error);
  const linha = marcas.data as { vistado_por: string | null; revistado_por: string | null; conferencia_aberta_em: string | null } | null;
  const ajustada = ((tarefas.data ?? []) as { ajustes: AjusteNaTarefa[] | null }[]).some((tarefa) => (tarefa.ajustes ?? []).length > 0);
  const agora = Date.now();
  const alteracao = alteracaoDaVistagem(
    {
      status: publicacao.status,
      quemVistou: linha?.revistado_por ?? linha?.vistado_por ?? null,
      ajustada,
      conferenciaAbertaEm: linha?.conferencia_aberta_em ?? null,
    },
    authUserId,
    agora,
    ehAdmin
  );
  if (!alteracao.pode) throw new VistagemError(alteracao.texto, 409);
  const { data: reaberta, error } = await db
    .from("vistagem_publicacoes")
    .update({ status: "juridico_vistar", reaberta_por: authUserId, reaberta_em: new Date(agora).toISOString() })
    .eq("id", id)
    .eq("status", "controladoria_vistar")
    .or(`conferencia_aberta_em.is.null,conferencia_aberta_em.lt.${inicioDaConferenciaSegura(agora)}`)
    .select("id")
    .maybeSingle();
  if (error) falhou("reabrir a vistagem", error);
  if (!reaberta) throw new VistagemError("A controladoria acabou de abrir ou conferir esta publicação, e a decisão dela vale. Recarregue a página.", 409);
}

/** Marca a publicação como aberta na Conferência (só enquanto aguarda a conferência). Devolve se marcou. */
async function segurarNaConferencia(id: string, authUserId: string): Promise<boolean> {
  const { data, error } = await admin()
    .from("vistagem_publicacoes")
    .update({ conferencia_aberta_por: authUserId, conferencia_aberta_em: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "controladoria_vistar")
    .select("id")
    .maybeSingle();
  if (error) falhou("marcar a publicação na Conferência", error);
  return Boolean(data);
}

/**
 * A controladoria abriu a publicação na Conferência (a tela renova enquanto ela estiver aberta): por alguns minutos o
 * jurídico não reabre a vistagem. Devolve como a publicação está agora, para a tela recarregar se o jurídico mexeu antes.
 */
export async function marcarConferenciaAberta(
  id: string,
  authUserId: string
): Promise<{ status: PublicacaoStatus; vistadoEm: string | null; revistadoEm: string | null }> {
  await segurarNaConferencia(id, authUserId);
  const { data, error } = await admin().from("vistagem_publicacoes").select("status, vistado_em, revistado_em").eq("id", id).maybeSingle();
  if (error) falhou("ler a publicação na Conferência", error);
  if (!data) throw new VistagemError("Publicação não encontrada.", 404);
  const linha = data as { status: PublicacaoStatus; vistado_em: string | null; revistado_em: string | null };
  return { status: linha.status, vistadoEm: linha.vistado_em, revistadoEm: linha.revistado_em };
}

// ---------------------------------------------------------------------------
// Conferência da controladoria
// ---------------------------------------------------------------------------

async function nomesDosUsuarios(ids: (string | null)[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter(Boolean) as string[])];
  if (!unicos.length) return new Map();
  const { data, error } = await admin().from("users").select("auth_id, name").in("auth_id", unicos);
  if (error) falhou("carregar os nomes de quem vistou", error);
  return new Map((data ?? []).map((row: { auth_id: string; name: string | null }) => [row.auth_id, row.name ?? ""]));
}

// ---------------------------------------------------------------------------
// Histórico da publicação (botão "Histórico" da Conferência, do Check e, nas transferidas, da Vistagem)
// ---------------------------------------------------------------------------

const COLUNAS_HISTORICO =
  "status, created_at, linha_arquivo, data_publicacao, triada_em, pasta_ci, pasta_vinculo, escritorio_responsavel, demanda_risco, pendencia, triagem_resolvida_por, triagem_resolvida_em, duplicidade_resultado, duplicidade_revisada_por, duplicidade_revisada_em, transferido_de, transferido_por, transferido_em, transferencia_motivo, vistado_por, vistado_em, observacao_vistagem, devolvido_por, devolvido_em, devolucao_motivo, devolucoes, revistado_por, revistado_em, reaberta_por, reaberta_em, conferido_por, conferido_em, central_item_id, central_enviada_em, central_erro, central_tentativa_em, checado_por, checado_em, check_nota, arquivo:vistagem_kurier_arquivos(origem)";

type HistoricoRow = {
  status: PublicacaoStatus; created_at: string; linha_arquivo: number | null; data_publicacao: string | null;
  triada_em: string | null; pasta_ci: string | null; pasta_vinculo: string | null; escritorio_responsavel: string | null;
  demanda_risco: boolean | null; pendencia: Pendencia | null; triagem_resolvida_por: string | null; triagem_resolvida_em: string | null;
  duplicidade_resultado: DuplicidadeResultado | null; duplicidade_revisada_por: string | null; duplicidade_revisada_em: string | null;
  transferido_de: string | null; transferido_por: string | null; transferido_em: string | null; transferencia_motivo: string | null;
  vistado_por: string | null; vistado_em: string | null; observacao_vistagem: string | null;
  devolvido_por: string | null; devolvido_em: string | null; devolucao_motivo: string | null; devolucoes: number | null;
  revistado_por: string | null; revistado_em: string | null; reaberta_por?: string | null; reaberta_em?: string | null;
  conferido_por: string | null; conferido_em: string | null;
  central_item_id: string | null; central_enviada_em: string | null; central_erro: string | null; central_tentativa_em: string | null;
  checado_por: string | null; checado_em: string | null; check_nota: string | null;
  arquivo?: ArquivoDaPublicacao | ArquivoDaPublicacao[] | null;
};

type TarefaDoHistoricoRow = {
  tarefa: string; etiqueta: EtiquetaAgendamento; data: string | null; data_fatal: string | null; dias_prazo: number | null;
  contagem_prazo: ContagemPrazo | null; origem_prazo: OrigemPrazo | null;
  responsavel: string | null; ajustes: AjusteNaTarefa[] | null; envio_status: EnvioStatus;
  envio_simulado: boolean | null; envio_erro: string | null; enviado_em: string | null; envio_atualizado_em: string | null;
};

/**
 * O que aconteceu com a publicação, em ordem: das colunas de quem fez e quando, das tarefas e das inconsistências.
 * O jurídico vê o das publicações da sua área, normais e de risco (ver não depende de vistar risco); a controladoria
 * vê todas.
 */
export async function historicoDaPublicacao(id: string, areas: AreasVistagem = null): Promise<HistoricoPublicacao> {
  const db = admin();
  const [publicacao, tarefas, inconsistencias] = await Promise.all([
    db.from("vistagem_publicacoes").select(COLUNAS_HISTORICO).eq("id", id).maybeSingle(),
    db
      .from("vistagem_agendamentos")
      .select(
        "tarefa, etiqueta, data, data_fatal, dias_prazo, contagem_prazo, origem_prazo, responsavel, ajustes, envio_status, envio_simulado, envio_erro, enviado_em, envio_atualizado_em"
      )
      .eq("publicacao_id", id)
      .order("ordem", { ascending: true }),
    inconsistenciasPorPublicacao([id]),
  ]);
  if (publicacao.error) falhou("carregar o histórico da publicação", publicacao.error);
  if (tarefas.error) falhou("carregar as tarefas do histórico", tarefas.error);
  const row = publicacao.data as unknown as HistoricoRow | null;
  if (!row) throw new VistagemError("Publicação não encontrada.", 404);
  garantirArea(row, areas);
  const nomes = await nomesDosUsuarios([
    row.triagem_resolvida_por, row.duplicidade_revisada_por, row.transferido_por, row.vistado_por,
    row.devolvido_por, row.revistado_por, row.reaberta_por ?? null, row.conferido_por, row.checado_por,
  ]);
  const nome = (authId: string | null) => (authId ? nomes.get(authId) || null : null);
  const marca = (por: string | null, em: string | null) => (em ? { por: nome(por), em } : null);
  const arquivo = Array.isArray(row.arquivo) ? row.arquivo[0] : row.arquivo;
  const vistagem = marca(row.vistado_por, row.vistado_em);
  const devolucao = marca(row.devolvido_por, row.devolvido_em);
  const duplicidade = marca(row.duplicidade_revisada_por, row.duplicidade_revisada_em);
  const check = marca(row.checado_por, row.checado_em);
  const temCentral = Boolean(row.central_item_id || row.central_enviada_em || row.central_erro);
  const doCheck = (await devolucoesDasPublicacoes([id])).get(id);
  const nomesDoCheck = doCheck?.registradas.length ? await nomesDosUsuarios(doCheck.registradas.map((registro) => registro.por)).catch(() => new Map<string, string>()) : new Map<string, string>();
  const devolucoesDoCheck = await Promise.all(
    (doCheck?.registradas ?? []).map(async (registro) => ({
      em: registro.em,
      por: registro.por ? nomesDoCheck.get(registro.por) || null : null,
      motivo: registro.motivo,
      tarefas: registro.tarefas,
      cancelamentos: await cancelamentosNaFila(registro).catch(() => []),
    }))
  );
  const eventos = montarHistorico({
    status: row.status,
    capturadaEm: row.created_at,
    colada: arquivo?.origem === "colado",
    linhaArquivo: row.linha_arquivo,
    dataPublicacao: row.data_publicacao,
    triadaEm: row.triada_em,
    pastaCi: row.pasta_ci,
    pastaVinculo: row.pasta_vinculo,
    escritorio: row.escritorio_responsavel,
    pendencia: row.pendencia,
    triagemResolvida: marca(row.triagem_resolvida_por, row.triagem_resolvida_em),
    duplicidadeRevisada: duplicidade ? { ...duplicidade, resultado: row.duplicidade_resultado } : null,
    transferencia:
      row.transferido_de && row.transferido_em
        ? { de: row.transferido_de, por: nome(row.transferido_por), em: row.transferido_em, motivo: row.transferencia_motivo }
        : null,
    vistagem: vistagem ? { ...vistagem, observacao: row.observacao_vistagem } : null,
    devolucao: devolucao ? { ...devolucao, motivo: row.devolucao_motivo, total: row.devolucoes ?? 1, origem: doCheck?.origem ?? null } : null,
    devolucoesDoCheck,
    revistagem: marca(row.revistado_por, row.revistado_em),
    reabertura: marca(row.reaberta_por ?? null, row.reaberta_em ?? null),
    conferencia: row.conferido_em
      ? { por: foiConferenciaAutomatica(row.conferido_por, row.conferido_em) ? CONFERENCIA_AUTOMATICA : nome(row.conferido_por), em: row.conferido_em }
      : null,
    central: temCentral
      ? { itemId: row.central_item_id, enviadaEm: row.central_enviada_em, erro: row.central_erro, tentativaEm: row.central_tentativa_em }
      : null,
    check: check ? { ...check, por: check.por ?? (foiCheckAutomatico(row.checado_por, row.check_nota) ? CHECK_AUTOMATICO : null), nota: row.check_nota } : null,
    tarefas: ((tarefas.data ?? []) as unknown as TarefaDoHistoricoRow[]).map((tarefa) => ({
      tarefa: tarefa.tarefa,
      etiqueta: tarefa.etiqueta,
      data: tarefa.data,
      dataFatal: tarefa.data_fatal,
      diasPrazo: tarefa.dias_prazo,
      contagemPrazo: tarefa.contagem_prazo,
      origemPrazo: tarefa.origem_prazo ?? null,
      responsavel: tarefa.responsavel,
      ajustes: tarefa.ajustes ?? [],
      envioStatus: tarefa.envio_status,
      envioSimulado: tarefa.envio_simulado,
      envioErro: tarefa.envio_erro,
      enviadoEm: tarefa.enviado_em,
      envioAtualizadoEm: tarefa.envio_atualizado_em,
    })),
    inconsistencias: inconsistencias.get(id) ?? [],
  });
  return { status: row.status, eventos };
}

async function itensDeConferencia(
  status: string[],
  limite: number,
  ordemAscendente: boolean,
  ordem: "vistado_em" | "conferido_em" | "checado_em" = ordemAscendente ? "vistado_em" : "conferido_em",
  filtro: {
    escritorios?: string[] | null;
    vistadoDesde?: string;
    limiteTeor?: number;
    comAuxiliar?: boolean;
    /** Põe no item a sugestão da IA da vistagem (a fatal pelos dias só sai depois, com o calendário). */
    comSugestaoIa?: boolean;
    /** Só as publicações destes lotes (Kurier ou colagem): a importação de um dia. */
    arquivos?: string[];
    /** Só estas publicações (resultado da busca). */
    ids?: string[];
  } = {}
): Promise<ConferenciaItem[]> {
  if ((filtro.arquivos && !filtro.arquivos.length) || (filtro.ids && !filtro.ids.length)) return [];
  let consulta = admin()
    .from("vistagem_publicacoes")
    .select(`${COLUNAS_PUBLICACAO}, area_processo, checado_por, sugestao_ia, sugestao_ia_resultado`)
    .in("status", status)
    .order(ordem, { ascending: ordemAscendente, nullsFirst: false })
    .limit(limite);
  if (filtro.escritorios) consulta = consulta.in("escritorio_responsavel", filtro.escritorios);
  if (filtro.vistadoDesde) consulta = consulta.gte("vistado_em", filtro.vistadoDesde);
  if (filtro.arquivos) consulta = consulta.in("kurier_arquivo_id", filtro.arquivos);
  if (filtro.ids) consulta = consulta.in("id", filtro.ids);
  const { data, error } = await consulta;
  if (error) falhou("carregar a conferência", error);
  const linhas = (data ?? []) as (PublicacaoRow & {
    area_processo: string | null;
    checado_por: string | null;
    sugestao_ia: SugestaoIa | null;
    sugestao_ia_resultado: ResultadoSugestao | null;
  })[];
  const [agendamentos, nomes, inconsistencias, auxiliares] = await Promise.all([
    agendamentosPorPublicacao(linhas.map((row) => row.id)),
    nomesDosUsuarios(linhas.flatMap((row) => [row.vistado_por, row.devolvido_por, row.revistado_por, row.conferido_por, row.checado_por])),
    inconsistenciasPorPublicacao(linhas.map((row) => row.id)),
    filtro.comAuxiliar ? auxiliaresDasPastas(linhas) : Promise.resolve(new Map<string, string>()),
  ]);
  return linhas.map((row) => ({
    publicacao: publicacaoResumo(row, filtro.limiteTeor ?? 1500),
    areaProcesso: row.area_processo,
    agendamentos: agendamentos.get(row.id) ?? [],
    inconsistencias: inconsistencias.get(row.id) ?? [],
    vistadoPor: row.vistado_por ? nomes.get(row.vistado_por) ?? null : null,
    devolvidoPor: row.devolvido_por ? nomes.get(row.devolvido_por) ?? null : null,
    revistadoPor: row.revistado_por ? nomes.get(row.revistado_por) ?? null : null,
    // Direto ao robô (VERIFICAR RENÚNCIA da Operações Legais): sem pessoa; aparece como "Fluxo Automático Robô".
    conferidoPor: row.conferido_por
      ? nomes.get(row.conferido_por) ?? null
      : foiConferenciaAutomatica(null, row.conferido_em)
        ? CONFERENCIA_AUTOMATICA
        : null,
    // Check automático da CIÊNCIA NF: sem pessoa; aparece como "Check automático".
    ...(row.checado_por
      ? { checadoPor: nomes.get(row.checado_por) ?? null }
      : foiCheckAutomatico(null, row.check_nota)
        ? { checadoPor: CHECK_AUTOMATICO }
        : {}),
    ...(filtro.comAuxiliar ? { auxiliar: auxiliares.get(row.id) ?? null } : {}),
    ...(filtro.comSugestaoIa ? { sugestaoIa: sugestaoNaVistagem(row.sugestao_ia, row.sugestao_ia_resultado) } : {}),
  }));
}

/** A sugestão como o jurídico viu na vistagem; sem calendário, a fatal só sai quando a IA fixou a data. */
function sugestaoNaVistagem(
  sugestao: SugestaoIa | null,
  resultado: ResultadoSugestao | null,
  dataPublicacao: string | null = null,
  ehDiaDePrazo: ((iso: string) => boolean) | null = null
): SugestaoNaVistagem | null {
  if (!sugestao) return null;
  const fatais = sugestao.tarefas.map((tarefa) =>
    ehDiaDePrazo ? fatalSugerida(tarefa, dataPublicacao, ehDiaDePrazo) : tarefa.classe === "PRAZO" && !tarefa.dias ? tarefa.data : null
  );
  return { sugestao, resultado, fatais };
}

/**
 * Auxiliar da pasta no VIOS de cada publicação (a sigla da pasta vira o usuário da área, como na ficha da vistagem).
 * É enfeite da ficha: se a pasta ou o catálogo não responderem, a ficha mostra o auxiliar vazio.
 */
async function auxiliaresDasPastas(linhas: (PublicacaoRow & { area_processo: string | null })[]): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  const comPasta = linhas.filter((row) => row.pasta_ci);
  if (!comPasta.length) return mapa;
  try {
    const [pastas, areas] = await Promise.all([buscarPastasVios(comPasta.map((row) => row.pasta_ci as string)), carregarCatalogoProcessos()]);
    // Basta a lista de usuários da área (não a lista de tarefas montada), e cada sigla é procurada uma vez por área.
    const nomePorSigla = new Map<string, string | null>();
    for (const row of comPasta) {
      const sigla = pastas.get(row.pasta_ci as string)?.auxiliarSigla ?? null;
      const area = sigla ? catalogoDaPublicacao(areas, row) : null;
      if (!sigla || !area) continue;
      const chave = `${area.area}\u0000${sigla}`;
      if (!nomePorSigla.has(chave)) nomePorSigla.set(chave, usuarioPorSigla(sigla, area.usuarios)?.nome ?? null);
      const nome = nomePorSigla.get(chave);
      if (nome) mapa.set(row.id, nome);
    }
  } catch (erro) {
    console.error("[vistagem] auxiliares da conferência", erro instanceof Error ? erro.message : erro);
  }
  return mapa;
}

/**
 * "Atualizar cadastro no VIOS": põe na fila do robô o que a pessoa pediu para o cadastro da pasta — o parágrafo a
 * acrescentar no fim da síntese ("dd/mm/aaaa (Nome): texto"), a Matéria e/ou o Sistema do Tribunal. Cada parte é
 * opcional, mas o pedido precisa de ao menos uma; a Matéria e o Sistema são exigidos quando estão vazios, porque o
 * VIOS não grava o cadastro sem eles. Devolve a lista atualizada do que foi pedido.
 */
export async function pedirAtualizacaoSintese(
  id: string,
  pedido: { texto: string; materias: unknown; sistema: unknown },
  authUserId: string,
  areas: AreasVistagem,
  veRisco = true
): Promise<SintesePedida[]> {
  const publicacao = await carregarPublicacao(id);
  garantirArea(publicacao, areas, veRisco);
  if (!publicacao.pasta_ci) throw new VistagemError("Esta publicação está sem pasta no VIOS.");
  const trecho = pedido.texto.trim();
  if (trecho && trecho.length < 3) throw new VistagemError("O trecho da síntese precisa de ao menos 3 caracteres.");
  if (trecho.length > LIMITE_TRECHO_SINTESE) throw new VistagemError(`O trecho passa de ${LIMITE_TRECHO_SINTESE} caracteres.`);
  const autor = (await nomesDosUsuarios([authUserId])).get(authUserId)?.trim();
  if (!autor) throw new VistagemError("Seu nome não está no cadastro de usuários do ORQESTRAI.", 403);
  // Sem a base ou sem as listas, não trava o pedido: quem recusa é o VIOS, como antes.
  const [pedidas, cadastro, listaDeMaterias, listaDeSistemas] = await Promise.all([
    sintesesDaPasta(publicacao.pasta_ci),
    cadastroDaPasta(publicacao.pasta_ci).catch((): CadastroDaPasta | null => null),
    carregarMateriasVios().catch(() => [] as MateriaVios[]),
    carregarSistemasVios().catch(() => [] as MateriaVios[]),
  ]);
  const { materias, fora } = materiasDaLista(pedido.materias, listaDeMaterias);
  if (fora.length) throw new VistagemError("A Matéria escolhida não está na lista do VIOS. Recarregue a página e escolha de novo.", 422);
  const { sistema, fora: sistemaFora } = sistemaDaLista(pedido.sistema, listaDeSistemas);
  if (sistemaFora) throw new VistagemError("O Sistema do Tribunal escolhido não está na lista do VIOS. Recarregue a página e escolha de novo.", 422);
  if (!trecho && !materias.length && !sistema) {
    throw new VistagemError("Escreva o trecho da síntese ou escolha a Matéria ou o Sistema do Tribunal.");
  }
  // Repetido é o trecho que está na fila ou já foi gravado; o que deu erro ou só foi simulado pode ir de novo.
  const repetido = (pedida: SintesePedida) => pedida.status !== "erro" && !(pedida.simulado && pedida.status === "concluido");
  if (trecho && pedidas.some((pedida) => pedida.texto.trim() === trecho && repetido(pedida))) {
    throw new VistagemError("Este trecho já foi pedido para esta pasta.", 409);
  }
  if (listaDeMaterias.length && !materias.length && cadastro && precisaDeMateria(semMateria(cadastro), pedidas)) {
    throw new VistagemError("Este processo está sem Matéria no VIOS. Escolha a Matéria para o robô conseguir gravar o cadastro.", 422);
  }
  if (listaDeSistemas.length && !sistema && cadastro && precisaDeSistema(semSistema(cadastro), pedidas)) {
    throw new VistagemError("Este processo está sem Sistema do Tribunal no VIOS. Escolha o sistema para o robô conseguir gravar o cadastro.", 422);
  }
  const [ano, mes, dia] = hojeEmSaoPaulo().split("-");
  await enfileirarSintese({
    ci: publicacao.pasta_ci,
    cnj: publicacao.numero_processo,
    texto: trecho,
    autor,
    data: `${dia}/${mes}/${ano}`,
    simular: sinteseSimulada(),
    materias,
    sistemaTribunal: sistema,
  });
  return sintesesDaPasta(publicacao.pasta_ci);
}

/**
 * Manda a publicação para a fila de outra área (ex.: Cível ↔ Cível | Insolvência), com o motivo.
 * Só muda o escritório no Orquestra; a pasta no VIOS fica como está.
 */
export async function transferirPublicacao(
  id: string,
  entrada: { destino: string; motivo: string },
  authUserId: string,
  areas: AreasVistagem = null,
  veRisco = true
): Promise<void> {
  const publicacao = await carregarPublicacao(id);
  garantirArea(publicacao, areas, veRisco);
  if (publicacao.status !== "juridico_vistar") throw new VistagemError("Só dá para transferir publicação aguardando vistagem.", 409);
  const destino = ESCRITORIOS.find((escritorio) => escritorio === entrada.destino);
  if (!destino) throw new VistagemError("Escolha a área de destino.");
  if (destino === publicacao.escritorio_responsavel) throw new VistagemError("A publicação já está nessa área.");
  const motivo = entrada.motivo.trim();
  if (!motivo) throw new VistagemError("Explique por que a publicação é de outra área.");
  const { data, error } = await admin()
    .from("vistagem_publicacoes")
    .update({
      escritorio_responsavel: destino,
      transferido_de: publicacao.escritorio_responsavel,
      transferido_por: authUserId,
      transferido_em: new Date().toISOString(),
      transferencia_motivo: motivo.slice(0, 2000),
    })
    .eq("id", id)
    .eq("status", "juridico_vistar")
    .select("id");
  if (error) falhou("transferir a publicação", error);
  if (!data?.length) throw new VistagemError("A publicação mudou de situação. Atualize a lista.", 409);
}

/** Dias que a visão "Agendadas" do jurídico mostra. */
export const DIAS_AGENDADAS = 30;

/**
 * O que as áreas do usuário vistaram nos últimos dias, por qualquer pessoa: na conferência, com o robô, agendado,
 * checado ou em revisão, com as tarefas e a situação de cada uma no VIOS, e as fotos de quem aparece.
 * Inclui as demandas de risco: "não vista risco" tira as de risco só da fila (A vistar); quem é da área acompanha tudo.
 */
export async function listarAgendadasJuridico(
  escritorio: string | null,
  areas: AreasVistagem = null,
  authUserId: string | null = null,
  ehAdmin = false
): Promise<AgendadasJuridicoResposta> {
  const resposta = (itens: ConferenciaItem[], fotos: Record<string, string>) => ({ itens, fotos, hoje: hojeEmSaoPaulo(), dias: DIAS_AGENDADAS });
  if (areas && (!areas.length || (escritorio && !areas.includes(escritorio)))) return resposta([], {});
  const vistadoDesde = new Date(Date.now() - DIAS_AGENDADAS * 86_400_000).toISOString();
  const lidos = await itensDeConferencia(["controladoria_vistar", "pronto_para_agendar", "agendado", "checado", "revisar", "abertura_pasta"], 300, false, "vistado_em", {
    escritorios: escritorio ? [escritorio] : areas,
    vistadoDesde,
  });
  // A abertura de pasta não passa pelo robô: o detalhe mostra a árvore prevista (datas e quem fica), que a Central agenda.
  const base = lidos.some((item) => item.publicacao.status === "abertura_pasta") ? await carregarBaseDoFluxo("das Agendadas") : null;
  const hoje = hojeEmSaoPaulo();
  const itens = base
    ? lidos.map((item) =>
        item.publicacao.status === "abertura_pasta" ? { ...item, agendamentos: comFluxoPrevisto(item.agendamentos, areaDoItem(item), base, hoje) } : item
      )
    : lidos;
  return resposta(authUserId ? await comAlteracao(itens, authUserId, ehAdmin) : itens, await fotosDosItens(itens, "visão Agendadas"));
}

/** Nas que ainda aguardam a Conferência: se quem vê pode reabrir a vistagem para alterar e, se não, por quê. */
async function comAlteracao(itens: ConferenciaItem[], authUserId: string, ehAdmin: boolean): Promise<ConferenciaItem[]> {
  const ids = itens.filter((item) => item.publicacao.status === "controladoria_vistar").map((item) => item.publicacao.id);
  if (!ids.length) return itens;
  const { data, error } = await admin()
    .from("vistagem_publicacoes")
    .select("id, vistado_por, revistado_por, conferencia_aberta_em")
    .in("id", ids);
  if (error) falhou("conferir quem vistou", error);
  type Marca = { id: string; vistado_por: string | null; revistado_por: string | null; conferencia_aberta_em: string | null };
  const marcas = new Map(((data ?? []) as Marca[]).map((linha) => [linha.id, linha]));
  const agora = Date.now();
  return itens.map((item) => {
    const marca = marcas.get(item.publicacao.id);
    if (!marca) return item;
    const alteracao = alteracaoDaVistagem(
      {
        status: item.publicacao.status,
        quemVistou: marca.revistado_por ?? marca.vistado_por,
        ajustada: item.agendamentos.some((agendamento) => (agendamento.ajustes ?? []).length > 0),
        conferenciaAbertaEm: marca.conferencia_aberta_em,
      },
      authUserId,
      agora,
      ehAdmin
    );
    return { ...item, alteracao };
  });
}

/** Texto da publicação na Conferência: 9 em cada 10 cabem inteiras; as maiores têm o "Ver texto completo". */
const LIMITE_TEOR_CONFERENCIA = 12_000;

export async function listarConferencia(): Promise<ConferenciaResposta> {
  const ficha = { limiteTeor: LIMITE_TEOR_CONFERENCIA, comAuxiliar: true, comSugestaoIa: true };
  const [aConferirSemFluxo, enviadasSemFluxo, aberturasSemFluxo, base] = await Promise.all([
    itensDeConferencia(["controladoria_vistar"], 300, true, "vistado_em", ficha),
    itensDeConferencia(["pronto_para_agendar", "agendado"], 100, false, "conferido_em", ficha),
    itensDeConferencia(["abertura_pasta"], 100, false, "vistado_em", { limiteTeor: 300 }),
    // Sem a árvore do VIOS, a conferência mostra só as tarefas pedidas.
    carregarBaseDoFluxo("da conferência"),
  ]);
  // O que o fluxo do VIOS cria com cada tarefa, para a controladoria validar tudo (não só o Enviar).
  const comFluxo = (itens: ConferenciaItem[]): ConferenciaItem[] => {
    if (!base) return itens;
    const ehDiaUtil = criarCalendario(base.feriados);
    const hoje = hojeEmSaoPaulo();
    return itens.map((item) => ({
      ...item,
      // Com o calendário do tribunal, a fatal da sugestão sai como o jurídico viu na tela.
      sugestaoIa: item.sugestaoIa
        ? sugestaoNaVistagem(
            item.sugestaoIa.sugestao,
            item.sugestaoIa.resultado,
            item.publicacao.dataPublicacao,
            calendarioDoPrazoNoTribunal(base.feriados, expedienteDoTribunal(areaDoItem(item), base.diasDosTribunais).semExpediente)
          )
        : item.sugestaoIa,
      agendamentos: comFluxoPrevisto(item.agendamentos, areaDoItem(item), base, hoje, ehDiaUtil),
    }));
  };
  const aConferir = comFluxo(aConferirSemFluxo);
  const enviadas = comFluxo(enviadasSemFluxo);
  // Abertura de pasta: a árvore com as datas e quem fica em cada tarefa, que a controladoria agenda à mão pela Central.
  const aberturas = comFluxo(aberturasSemFluxo);
  const fotos = await fotosDosItens([...aConferir, ...enviadas, ...aberturas], "conferência");
  return { aConferir, enviadas, aberturas, envioSimulado: envioSimulado(), fotos, hoje: hojeEmSaoPaulo() };
}

/**
 * Fotos de quem aparece na conferência e no check: advogado e auxiliar da pasta, quem vistou, conferiu e checou, e as
 * pessoas das tarefas (pedidas, previstas no fluxo e gravadas no VIOS). Foto é enfeite: se a consulta falhar, as
 * telas mostram as iniciais.
 */
async function fotosDosItens(itens: ConferenciaItem[], tela: string): Promise<Record<string, string>> {
  const nomes = itens.flatMap((item) => [
    item.publicacao.advogadoResponsavel,
    item.auxiliar,
    item.vistadoPor,
    item.devolvidoPor,
    item.revistadoPor,
    item.conferidoPor,
    item.checadoPor,
    ...item.agendamentos.flatMap((agendamento) => [
      ...nomesDasPessoas(agendamento.responsavel),
      agendamento.revisor,
      ...(agendamento.fluxoPrevisto ?? []).flatMap((tarefa) => nomesDasPessoas(tarefa.responsaveis)),
      ...(agendamento.viosTarefas ?? []).flatMap((tarefa) => nomesDasPessoas(tarefa.responsaveis)),
    ]),
  ]);
  const pessoas = await pessoasPorNome(nomes).catch(
    (erro: unknown): PessoasPorNome => {
      console.error(`[vistagem] fotos da ${tela}`, erro instanceof Error ? erro.message : erro);
      return { fotos: {}, areas: {}, rotulos: {} };
    }
  );
  return pessoas.fotos;
}

/**
 * Validação da controladoria: as tarefas vão para a fila do robô do SAMA (na intimação, todas juntas), ou à Central,
 * sem pasta. `authUserId` null: foi direto, sem a Conferência (`vaiDiretoAoRobo`), e conferido_por fica vazio.
 */
/**
 * Trava do Validar e do Rodar novamente: data do fluxo que o VIOS não guardaria assim (dia não útil), 2. REVISAR /
 * 3. PROTOCOLAR depois da fatal, data fatal num dia sem expediente do tribunal (regra de 27/11/2026) ou qualquer data de
 * antes da publicação (14/12/2026). A tela já barra
 * ao gravar; esta pega as vistagens gravadas antes das travas, que se ajustam no lápis. Sem os feriados do SIOE,
 * confere ao menos o fim de semana.
 */
async function conferirDatasDoFluxo(publicacao: PublicacaoComArea, agendamentos: AgendamentoRow[]): Promise<void> {
  const comFatal = agendamentos.filter((item) => item.etiqueta === "PRAZO" && item.data_fatal);
  const semExpediente = await diasSemExpedienteDaPublicacao(publicacao);
  const fatalSemExpediente = comFatal.some((item) => semExpediente[String(item.data_fatal)]);
  const retroativa = retroativaNaPublicacao(publicacao, diaDaVistagem(publicacao));
  const retroativas = agendamentos.flatMap((item) => {
    const problema = retroativa(item.data_fatal ?? item.data);
    return problema ? [`${item.tarefa}: a ${item.data_fatal ? "data fatal" : "data"} ${problema}`] : [];
  });
  if (!fatalSemExpediente && !retroativas.length && !agendamentos.some((item) => item.fluxo_datas?.length)) return;
  const [feriados, diasVios] = await Promise.all([carregarFeriados().catch(() => [] as string[]), diasSemTarefaDaPublicacao(publicacao)]);
  const ehDiaUtil = criarCalendario([...feriados, ...diasVios]);
  const problemaDaFatal = await problemaDaFatalNoTribunal(publicacao, feriados);
  const problemas = [
    ...retroativas,
    ...comFatal.flatMap((item) => {
      const problema = problemaDaFatal(String(item.data_fatal));
      return problema ? [`${item.tarefa}: ${problema}`] : [];
    }),
    ...agendamentos.flatMap((item) =>
      problemasDasDatasDoFluxo(item.fluxo_datas ?? [], { ehDiaUtil, dataFatal: item.data_fatal, retroativa }).map((problema) => `${item.tarefa}, ${problema.texto}`)
    ),
  ];
  if (problemas.length) throw new VistagemError(`Ajuste no lápis antes de mandar ao robô. ${problemas.join(" ")}`, 422);
}

/**
 * As tarefas com o número atual do VIOS, quando o da vistagem saiu da lista da área da pasta (`tipoAtualNoVios`): as
 * datas do fluxo que vão ao robô saem do número que ele vai lançar. `trocadas` traz o que gravar em cada tarefa junto
 * com o envio. Se a lista não carregar, seguem como estão.
 */
async function comTiposAtuais(
  publicacao: PublicacaoComArea,
  agendamentos: AgendamentoRow[]
): Promise<{ agendamentos: AgendamentoRow[]; trocadas: Map<string, Pick<AgendamentoRow, "tarefa_id" | "ajustes">> }> {
  const trocadas = new Map<string, Pick<AgendamentoRow, "tarefa_id" | "ajustes">>();
  try {
    const etapas = catalogoDaPublicacao(await catalogosDaPasta(publicacao), publicacao)?.etapas ?? [];
    const em = new Date().toISOString();
    for (const item of agendamentos) {
      const atual = tipoAtualNoVios({ tarefa: item.tarefa, tarefaId: item.tarefa_id }, etapas);
      if (!atual || !item.tarefa_id) continue;
      trocadas.set(item.id, { tarefa_id: atual, ajustes: [...(item.ajustes ?? []), ajusteDoTipo(item.tarefa_id, atual, em)] });
      console.info("[vistagem] número da tarefa trocado pelo atual do VIOS:", publicacao.id, item.tarefa, item.tarefa_id, "→", atual);
    }
  } catch (erro) {
    console.error("[vistagem] número atual das tarefas no VIOS", erro instanceof Error ? erro.message : erro);
  }
  return { agendamentos: agendamentos.map((item) => ({ ...item, ...trocadas.get(item.id) })), trocadas };
}

export async function validarVistagem(id: string, authUserId: string | null): Promise<{ enviadas: number; simulado: boolean; central?: ResultadoCentral }> {
  const publicacao = await carregarPublicacao(id);
  if (publicacao.status !== "controladoria_vistar") throw new VistagemError("Esta publicação não está aguardando conferência.", 409);
  if (!publicacao.numero_processo) throw new VistagemError("Publicação sem número de processo: não dá para agendar no VIOS.", 422);

  const db = admin();
  const { data, error } = await db
    .from("vistagem_agendamentos")
    .select(COLUNAS_AGENDAMENTO)
    .eq("publicacao_id", id)
    .eq("envio_status", "nao_enviado")
    .order("ordem", { ascending: true });
  if (error) falhou("carregar as tarefas para envio", error);
  if (!data?.length) throw new VistagemError("Nenhuma tarefa para enviar.", 422);
  // Sem pasta, mas com o robô abrindo uma (ou que já abriu): as tarefas vão nela, e não num pedido novo na Central.
  if (semPasta(publicacao)) {
    const aberta = await pastaAbertaDepoisDeLiberar(publicacao);
    if (aberta === "abrindo") throw new VistagemError("O robô ainda está abrindo a pasta deste processo no VIOS. Valide de novo em alguns minutos.", 409);
    if (aberta) Object.assign(publicacao, aberta);
  }
  // A área da pasta mudou desde a vistagem: o fluxo no VIOS segue a atual, e a Ciência que ela não cria vai junto.
  const publicacaoAtual = await comAreaAtualDaPasta(publicacao);
  const { agendamentos: gravadas, trocadas } = await comTiposAtuais(publicacaoAtual, data as AgendamentoRow[]);
  const agendamentos =
    publicacaoAtual.area_processo !== publicacao.area_processo ? await comCienciaDaAreaAtual(publicacaoAtual, gravadas) : gravadas;
  Object.assign(publicacao, publicacaoAtual);
  await conferirDatasDoFluxo(publicacao, agendamentos);

  // Sem pasta no VIOS o robô não tem onde agendar: validada, vira pedido de abertura de pasta na Central do SharePoint.
  if (semPasta(publicacao)) {
    const { data: marcadaCentral, error: erroCentral } = await db
      .from("vistagem_publicacoes")
      .update({ status: "abertura_pasta", conferido_por: authUserId, conferido_em: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "controladoria_vistar")
      .select("id")
      .maybeSingle();
    if (erroCentral) falhou("enviar para a abertura de pasta", erroCentral);
    if (!marcadaCentral) throw new VistagemError("A publicação foi alterada por outra pessoa. Recarregue a página.", 409);
    return { enviadas: agendamentos.length, simulado: false, central: await enviarParaCentral(id) };
  }

  // Marca a publicação antes de enfileirar: duas validações simultâneas não duplicam a tarefa no VIOS.
  const { data: marcada, error: erroMarcar } = await db
    .from("vistagem_publicacoes")
    .update({ status: "pronto_para_agendar", conferido_por: authUserId, conferido_em: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "controladoria_vistar")
    .select("id")
    .maybeSingle();
  if (erroMarcar) falhou("validar a vistagem", erroMarcar);
  if (!marcada) throw new VistagemError("A publicação foi alterada por outra pessoa. Recarregue a página.", 409);

  const simular = envioSimulado();
  try {
    const hoje = hojeEmSaoPaulo();
    const ehDiaUtil = criarCalendario(await carregarFeriados().catch(() => [] as string[]));
    const filaPorAgendamento = await enfileirarPublicacao(publicacao, agendamentos, simular, hoje, ehDiaUtil);
    const agora = new Date().toISOString();
    await Promise.all(
      agendamentos.map((item) =>
        db
          .from("vistagem_agendamentos")
          .update({
            ...dataQueFoiAoVios(item, hoje, ehDiaUtil),
            ...trocadas.get(item.id),
            envio_status: "pendente",
            envio_simulado: simular,
            sama_agendamento_id: filaPorAgendamento.get(item.id),
            enviado_em: agora,
            envio_atualizado_em: agora,
          })
          .eq("id", item.id)
      )
    );
    return { enviadas: agendamentos.length, simulado: simular };
  } catch (erro) {
    // Volta para a conferência se a fila do robô falhou.
    await db.from("vistagem_publicacoes").update({ status: "controladoria_vistar", conferido_por: null, conferido_em: null }).eq("id", id);
    throw erro;
  }
}

/**
 * Validada com a área da pasta mudada desde a vistagem (4235479-85, 07/12/2026): pela área antiga o fluxo das tarefas
 * criava a Ciência dos Agendamentos, e pela atual o VIOS não cria. Faltando, o Orquestra acrescenta a Ciência como ao
 * gravar a vistagem (`cienciaParaGravar`), e ela vai junto ao robô. Se algo falhar, segue com as tarefas como estão.
 */
async function comCienciaDaAreaAtual(publicacao: PublicacaoComArea, agendamentos: AgendamentoRow[]): Promise<AgendamentoRow[]> {
  try {
    const db = admin();
    const [areas, arvoreInteira, feriados, pessoas, todas] = await Promise.all([
      catalogosDaPasta(publicacao),
      carregarArvoreVios(),
      carregarFeriados(),
      db.from("vistagem_agendamentos").select("id, responsavel_id, revisor_id").in("id", agendamentos.map((item) => item.id)),
      // Já enviada antes (Rodar novamente, alteração): a Ciência que já está no VIOS conta.
      db.from("vistagem_agendamentos").select("tarefa, ordem").eq("publicacao_id", publicacao.id),
    ]);
    if (pessoas.error) throw new Error(pessoas.error.message);
    if (todas.error) throw new Error(todas.error.message);
    if ((todas.data ?? []).some((item: { tarefa: string }) => ehCienciaDosAgendamentos(item.tarefa))) return agendamentos;
    const catalogo = catalogoParaPublicacao(areas, publicacao);
    if (!catalogo) return agendamentos;
    const ids = new Map(
      (pessoas.data ?? []).map((item: { id: string; responsavel_id: string | null; revisor_id: string | null }) => [item.id, item])
    );
    const ciencia = await cienciaParaGravar(
      agendamentos.map((item) => ({
        tarefa: item.tarefa,
        tarefaId: item.tarefa_id ?? "",
        responsavel: item.responsavel,
        responsavelId: ids.get(item.id)?.responsavel_id ?? "",
        revisor: item.revisor,
        revisorId: ids.get(item.id)?.revisor_id ?? null,
      })),
      {
        arvore: arvoreDaPublicacao(arvoreInteira, areas, publicacao),
        catalogo,
        area: publicacao.escritorio_responsavel ?? catalogo.area,
        advogadoDaPasta: publicacao.advogado_responsavel,
        ehDiaUtil: criarCalendario(feriados),
      }
    );
    if (!ciencia) return agendamentos;
    const ordem = Math.max(0, ...(todas.data ?? []).map((item: { ordem: number }) => item.ordem)) + 1;
    const { data: criada, error } = await db
      .from("vistagem_agendamentos")
      .insert({
        publicacao_id: publicacao.id,
        ordem,
        etiqueta: ciencia.etiqueta,
        tarefa: ciencia.tarefa,
        tarefa_id: ciencia.tarefaId,
        data: ciencia.data,
        responsavel: ciencia.responsavel,
        responsavel_id: ciencia.responsavelId,
      })
      .select(COLUNAS_AGENDAMENTO)
      .single();
    if (error) throw new Error(error.message);
    console.info("[vistagem] Ciência dos Agendamentos acrescentada na validação (área da pasta mudou):", publicacao.id, publicacao.area_processo);
    return [...agendamentos, criada as AgendamentoRow];
  } catch (erro) {
    console.error("[vistagem] Ciência na área atual da pasta", erro instanceof Error ? erro.message : erro);
    return agendamentos;
  }
}

/** Pedido de ajuste de uma tarefa na Conferência. */
export interface EdicaoNaConferencia extends CamposDaTarefa {
  agendamentoId: string;
}

/**
 * A controladoria ajusta data, horário e pessoas de uma tarefa (e das do fluxo dela), sem devolver ao jurídico. Grava
 * na própria tarefa, que é o que o robô lê ao validar (ou ao rodar de novo, depois de um erro), e registra quem mudou
 * o quê. As regras são as da vistagem (`validarAgendamentos`); o tipo de tarefa e a observação não mudam aqui.
 */
export async function editarTarefaNaConferencia(id: string, edicao: EdicaoNaConferencia, authUserId: string): Promise<{ mudancas: number }> {
  const publicacao = await carregarPublicacao(id);
  const db = admin();
  const { data, error } = await db
    .from("vistagem_agendamentos")
    .select(COLUNAS_AGENDAMENTO)
    .eq("id", edicao.agendamentoId)
    .eq("publicacao_id", id)
    .maybeSingle();
  if (error) falhou("carregar a tarefa", error);
  if (!data) throw new VistagemError("Tarefa não encontrada nesta publicação.", 404);
  // Com o número que saiu da lista do VIOS, as contas (e o que se grava) são do atual.
  const row = (await comTiposAtuais(publicacao, [data as AgendamentoRow])).agendamentos[0];
  if (!podeEditarNaConferencia(publicacao.status, row.envio_status)) {
    throw new VistagemError("Esta tarefa não está mais na conferência: a alteração não chegaria ao VIOS. Recarregue a página.", 409);
  }

  const [catalogos, feriados, arvoreInteira, diasVios] = await Promise.all([
    catalogosDaPasta(publicacao),
    carregarFeriados(),
    carregarArvoreVios(),
    diasSemTarefaDaPublicacao(publicacao),
  ]);
  const ehDiaDoVios = criarCalendario([...feriados, ...diasVios]);
  const catalogo = catalogoParaPublicacao(catalogos, publicacao);
  if (!catalogo) throw new VistagemError("Não há lista de usuários do VIOS para a área desta pasta.", 422);
  const arvore = arvoreDaPublicacao(arvoreInteira, catalogos, publicacao);
  const daPublicacao = prazoDaPublicacao(publicacao, catalogos, feriados, await diasDosTribunaisEmVigor());
  const hoje = hojeEmSaoPaulo();
  const validacao = validarAgendamentos(
    [
      {
        etiqueta: row.etiqueta,
        tarefa: row.tarefa,
        tarefaId: row.tarefa_id,
        data: edicao.data,
        dataFatal: edicao.dataFatal,
        hora: edicao.hora,
        horaFim: edicao.horaFim,
        dataLimite: edicao.dataLimite,
        responsavel: edicao.responsavel,
        revisor: edicao.revisor,
        observacao: row.observacao,
        fluxoDatas: edicao.fluxoDatas,
      },
    ],
    {
      // O tipo não muda aqui: vale o que o jurídico escolheu, mesmo que a lista do VIOS tenha mudado depois.
      tarefas: { ...catalogo.tarefas, [row.etiqueta]: [{ id: row.tarefa_id ?? "", nome: row.tarefa }] },
      usuarios: catalogo.usuarios,
      ehDiaUtil: criarCalendario(feriados),
      ehDiaDoVios,
      problemaDaFatal: await problemaDaFatalNoTribunal(publicacao, feriados),
      retroativa: retroativaNaPublicacao(publicacao, diaDaVistagem(publicacao)),
      // A Conferência não manda os dias do prazo: valem os da vistagem enquanto a fatal for a mesma (como ao gravar).
      cadeiaDaTarefa: (tarefaId, prazo) =>
        cadeiaDoFluxo(
          fluxoDoPrazo(
            montarFluxo(tarefaId, arvore),
            { dataFatal: prazo.dataFatal, diasPrazo: prazo.dataFatal === row.data_fatal ? row.dias_prazo : null },
            daPublicacao
          )
        ),
      caminhosDaTarefa: (tarefaId) => caminhosDoFluxo(montarFluxo(tarefaId, arvore)),
      semPrazoProprio: (tarefaId) => semPrazoProprio(montarFluxo(tarefaId, arvore)),
      hoje,
      area: publicacao.escritorio_responsavel ?? catalogo.area,
      // A Observação não se edita aqui: uma CIÊNCIA NF vistada antes da regra não pode ficar sem ajuste de data.
      exigirObservacao: false,
    }
  );
  if (!validacao.ok) throw new VistagemError(validacao.erros.map((erro) => erro.replace(/^Tarefa 1: /, "")).join(" "));
  const item = validacao.itens[0];
  // Com fatal, `validarAgendamentos` devolve o Enviar da conta; a pessoa pode ter escolhido outro.
  const enviar = item.dataFatal
    ? enviarDoPrazo(edicao.data, { calculado: item.data, anterior: row.data, fatal: item.dataFatal, hoje, ehDiaUtil: ehDiaDoVios })
    : { ok: true as const, data: item.data };
  if (!enviar.ok) throw new VistagemError(enviar.erro);

  const mudancas = mudancasNaTarefa(
    {
      data: row.data,
      dataFatal: row.data_fatal,
      hora: row.hora,
      horaFim: row.hora_fim,
      dataLimite: row.data_limite,
      responsavel: row.responsavel,
      revisor: row.revisor,
      fluxoDatas: row.fluxo_datas ?? [],
    },
    {
      data: enviar.data,
      dataFatal: item.dataFatal,
      hora: item.hora,
      horaFim: item.horaFim,
      dataLimite: item.dataLimite,
      responsavel: item.responsavel,
      revisor: item.revisor,
      fluxoDatas: item.fluxoDatas,
    }
  );
  if (!mudancas.length) return { mudancas: 0 };

  // Segura a publicação na Conferência antes de gravar: o jurídico não reabre a vistagem no meio do ajuste.
  if (publicacao.status === "controladoria_vistar" && !(await segurarNaConferencia(id, authUserId))) {
    throw new VistagemError("O jurídico reabriu esta vistagem para alterar. Recarregue a página.", 409);
  }
  const nomes = await nomesDosUsuarios([authUserId]);
  // Outra fatal: "5 dias úteis após a publicação" não vale mais (como a fatal digitada na vistagem). A origem fica: é
  // como o vistador escolheu a fatal (botão ou calendário), que todos os históricos mostram (pedido de 18/11/2026); o
  // ajuste registra a fatal nova.
  const mesmaFatal = item.dataFatal === row.data_fatal;
  // Os dias da vistagem (botão 5/10/15…) saem da tarefa, mas ficam no ajuste: o selo da fatal mostra qual foi.
  const dosDias = mudancaDosDias({ dataFatal: row.data_fatal, diasPrazo: row.dias_prazo, contagemPrazo: row.contagem_prazo }, item.dataFatal);
  const mudancasGravadas = dosDias ? [...mudancas, dosDias] : mudancas;
  const { data: atualizada, error: erroGravar } = await db
    .from("vistagem_agendamentos")
    .update({
      tarefa_id: row.tarefa_id,
      data: enviar.data,
      data_fatal: item.dataFatal,
      dias_prazo: mesmaFatal ? row.dias_prazo : null,
      contagem_prazo: mesmaFatal ? row.contagem_prazo : null,
      origem_prazo: row.origem_prazo,
      hora: item.hora,
      hora_fim: item.horaFim,
      data_limite: item.dataLimite,
      responsavel: item.responsavel,
      responsavel_id: item.responsavelId,
      revisor: item.revisor,
      revisor_id: item.revisorId,
      fluxo_datas: item.fluxoDatas.length ? item.fluxoDatas : null,
      ajustes: [...(row.ajustes ?? []), { por: nomes.get(authUserId) || null, em: new Date().toISOString(), mudancas: mudancasGravadas } satisfies AjusteNaTarefa],
    })
    .eq("id", row.id)
    // A mesma situação de quando leu: se outra pessoa validou nesse meio-tempo, não muda o que já foi para o robô.
    .eq("envio_status", row.envio_status)
    .select("id")
    .maybeSingle();
  if (erroGravar) falhou("gravar o ajuste da tarefa", erroGravar);
  if (!atualizada) throw new VistagemError("A tarefa foi alterada por outra pessoa. Recarregue a página.", 409);
  return { mudancas: mudancas.length };
}

/** IDs de comunicação das outras publicações do mesmo grupo de duplicidade (principal e duplicadas). */
async function comunicacoesEquivalentes(publicacao: PublicacaoComArea): Promise<string[]> {
  const principal = publicacao.duplicidade_de ?? publicacao.id;
  const { data, error } = await admin()
    .from("vistagem_publicacoes")
    .select("id, djen_id_comunicacao")
    .or(`id.eq.${principal},duplicidade_de.eq.${principal}`);
  if (error) falhou("carregar as duplicadas da publicação", error);
  return (data ?? [])
    .filter((row) => row.id !== publicacao.id && row.djen_id_comunicacao)
    .map((row) => String(row.djen_id_comunicacao));
}

/**
 * Datas do fluxo que o robô grava no VIOS depois de lançar: as que o jurídico mudou, as das filhas delas (que o
 * VIOS cria pela data dele) e, no prazo curto a partir de hoje, o Revisar e o Protocolar apertados antes da fatal
 * (`enviar`: o Enviar vai hoje, não no passado). Vão junto os responsáveis que o jurídico escolheu. Sem a árvore
 * do VIOS, vai só o que o jurídico mudou.
 *
 * Mesmo sem nada mudado pelo jurídico, vão as regras do Orquestra por cima do VIOS (`mudadaPelaRegraDoOrquestra`):
 * a Ciência dos Agendamentos do fluxo com uma pessoa só, sem estagiário, e no dia útil; o Embargos de Declaração que o
 * recurso cria pela publicação, com o Revisar e o Protocolar dele.
 */
async function datasDoFluxoParaOVios(publicacao: PublicacaoComArea, itens: AgendamentoRow[]): Promise<Map<string, { datas: DataDoFluxo[]; enviar: string | null }>> {
  const mapa = new Map(itens.map((item) => [item.id, { datas: item.fluxo_datas ?? [], enviar: null as string | null }]));
  const aConferir = itens.filter((item) => item.fluxo_datas?.length || item.tarefa_id || (item.etiqueta === "PRAZO" && item.data_fatal));
  if (!aConferir.length) return mapa;
  try {
    const [arvoreInteira, feriados, catalogos, cargos] = await Promise.all([
      carregarArvoreVios(),
      carregarFeriados(),
      catalogosDaPasta(publicacao),
      cargosDaCienciaNoVios(),
    ]);
    const arvore = arvoreDaPublicacao(arvoreInteira, catalogos, publicacao);
    const daPublicacao = prazoDaPublicacao(publicacao, catalogos, feriados, await diasDosTribunaisEmVigor());
    const ehDiaUtil = criarCalendario(feriados);
    const hoje = hojeEmSaoPaulo();
    const catalogo = catalogoDaPublicacao(catalogos, publicacao);
    const embargos = prazoDosEmbargos(daPublicacao, catalogo?.area);
    const ordenados = [...itens].sort((a, b) => a.ordem - b.ordem);
    const cienciaPara = pessoaDaCienciaDoFluxo(
      ordenados.map((item) => ({
        tarefa: item.tarefa,
        tarefaId: item.tarefa_id,
        responsaveis: separarNomes(item.responsavel).map((nome) => ({ id: null, nome })),
        revisor: item.revisor?.trim() ? { id: null, nome: item.revisor.trim() } : null,
      })),
      quemRecebeCienciaPorNome({
        area: publicacao.escritorio_responsavel ?? catalogo?.area,
        advogadoDaPasta: publicacao.advogado_responsavel,
        estagiarios: nomesDosEstagiarios(catalogos, cargos.estagiarios),
        juniores: nomesDosEstagiarios(catalogos, cargos.juniores),
        operacoesLegais: nomesDosEstagiarios(catalogos, cargos.operacoesLegais),
      })
    );
    for (const item of aConferir) {
      const fluxoDaTarefa = item.tarefa_id
        ? fluxoDoPrazo(montarFluxo(item.tarefa_id, arvore), { dataFatal: item.data_fatal, diasPrazo: item.dias_prazo }, daPublicacao)
        : null;
      const apertada = prazoApertado({ etiqueta: item.etiqueta, dataFatal: item.data_fatal, data: item.data }, fluxoDaTarefa, ehDiaUtil, hoje);
      // O VIOS não conhece o fixo da área: vai como escolhido, sem mexer nas datas de quem não tinha o que mudar.
      const fixos = responsaveisFixosDoFluxo(fluxoDaTarefa);
      const previstas = fluxoPrevisto(apertada ? { ...item, data: apertada.enviar } : item, fluxoDaTarefa, ehDiaUtil, {
        hoje,
        datas: item.fluxo_datas,
        apertada,
        cienciaPara: cienciaPara(ordenados.indexOf(item)),
        embargos,
      });
      // Sem nada mudado nem prazo apertado, vão só as regras do Orquestra e os fixos da área.
      const mudou = Boolean(apertada || item.fluxo_datas?.length);
      const datas = comResponsaveisFixosNoFluxo(fluxoParaOVios(mudou ? previstas : previstas.filter(mudadaPelaRegraDoOrquestra)), fixos);
      if (mudou || datas.length) mapa.set(item.id, { datas, enviar: apertada?.enviar ?? null });
    }
  } catch (erro) {
    console.error("[vistagem] datas do fluxo para o robô", erro instanceof Error ? erro.message : erro);
  }
  return mapa;
}

/**
 * A data da Ciência dos Agendamentos que foi ao VIOS fica gravada na tarefa (para a gravar junto com o envio): o
 * Check compara com ela, e a Conferência não precisa ajustar a data à mão.
 */
function dataQueFoiAoVios(item: AgendamentoRow, hoje: string, ehDiaUtil: (iso: string) => boolean): { data?: string } {
  const data = dataDaCienciaNoEnvio(item.tarefa, item.data, hoje, ehDiaUtil);
  return data !== item.data ? { data } : {};
}

/**
 * Nome de quem vistou por último (revistado_por ?? vistado_por, como na Central): vai na descrição da CIÊNCIA NF no VIOS.
 * Sem o nome (sem quem vistou, ou se a consulta falhar), a tarefa segue sem ele: o envio não para por isso.
 */
async function nomeDeQuemVistou(publicacao: Pick<PublicacaoComArea, "vistado_por" | "revistado_por">): Promise<string | null> {
  const autor = publicacao.revistado_por ?? publicacao.vistado_por;
  if (!autor) return null;
  try {
    return (await nomesDosUsuarios([autor])).get(autor)?.trim() || null;
  } catch (erro) {
    console.error("[vistagem] nome de quem vistou, para a CIÊNCIA NF", erro instanceof Error ? erro.message : erro);
    return null;
  }
}

/** `ehDiaUtil` sem os dias em que o VIOS não guarda tarefa (feriados dele para o tribunal da publicação). */
async function calendarioDoVios(publicacao: OndeEAPublicacao, ehDiaUtil: (iso: string) => boolean): Promise<(iso: string) => boolean> {
  const dias = new Set(await diasSemTarefaDaPublicacao(publicacao).catch(() => [] as string[]));
  return (iso) => ehDiaUtil(iso) && !dias.has(iso);
}

/** Põe as tarefas da publicação na fila do robô; devolve o id da linha da fila de cada agendamento. */
async function enfileirarPublicacao(
  publicacao: PublicacaoComArea,
  itens: AgendamentoRow[],
  simular: boolean,
  hoje: string,
  ehDiaUtil: (iso: string) => boolean
): Promise<Map<string, string>> {
  // Pasta de atendimento informada na Triagem Manual: a intimação do VIOS não se liga a ela, e linhasParaFila manda
  // direto na pasta (sem marcar a publicação como colada).
  const tipoPasta = tipoDaPastaDaPublicacao(publicacao);
  const modo = modoDaPublicacao(publicacao.arquivo, modoAgendamento());
  const [equivalentes, datasDoFluxo, vistadaPor, ehDiaDoVios] = await Promise.all([
    modo === "intimacao" && !ehPastaDeAtendimento(tipoPasta) ? comunicacoesEquivalentes(publicacao) : Promise.resolve([] as string[]),
    datasDoFluxoParaOVios(publicacao, itens),
    itens.some((item) => ehCienciaNf(item.tarefa)) ? nomeDeQuemVistou(publicacao) : Promise.resolve(null),
    calendarioDoVios(publicacao, ehDiaUtil),
  ]);
  const grupos = linhasParaFila(
    { ...publicacao, comunicacoes_equivalentes: equivalentes, vistada_por: vistadaPor },
    itens.map((item) => {
      // A Ciência dos Agendamentos é para o dia do lançamento: validada noutro dia, não vai com data passada.
      // Prazo curto (ou validado noutro dia): o Enviar vai hoje, nunca no passado.
      const data = ehCienciaDosAgendamentos(item.tarefa)
        ? dataDaCienciaNoEnvio(item.tarefa, item.data, hoje, ehDiaUtil)
        : (datasDoFluxo.get(item.id)?.enviar ?? item.data);
      return {
        ...item,
        data,
        fluxoDatas: datasDoFluxo.get(item.id)?.datas ?? [],
        dataSePassar: dataSePassarDaFatal(item.data_fatal, data, ehDiaDoVios),
      };
    }),
    { simular, modo, tipoPasta }
  );
  const ids = await enfileirarNoSama(grupos.map((grupo) => grupo.linha));
  return new Map(grupos.flatMap((grupo, indice) => grupo.agendamentos.map((agendamento) => [agendamento, ids[indice]] as const)));
}

/**
 * Com o modo real ligado, reenvia ao robô as tarefas que só passaram em
 * simulação (conferidas no VIOS, sem gravar), agora para gravar.
 */
export async function reenviarGravando(id: string): Promise<{ enviadas: number }> {
  if (envioSimulado()) throw new VistagemError("O envio ainda está em modo simulação. Ligue VISTAGEM_RPA_MODO=real na Vercel.", 409);
  const publicacao = await carregarPublicacao(id);
  if (publicacao.status !== "pronto_para_agendar") throw new VistagemError("Esta publicação não está aguardando agendamento.", 409);
  const db = admin();
  const { data, error } = await db
    .from("vistagem_agendamentos")
    .select(COLUNAS_AGENDAMENTO)
    .eq("publicacao_id", id)
    .eq("envio_simulado", true)
    .in("envio_status", ["concluido", "erro"])
    .order("ordem", { ascending: true });
  if (error) falhou("carregar as tarefas simuladas", error);
  if (!data?.length) throw new VistagemError("Não há tarefas simuladas para reenviar.", 422);
  const { agendamentos: simuladas, trocadas } = await comTiposAtuais(publicacao, data as AgendamentoRow[]);

  const hoje = hojeEmSaoPaulo();
  const ehDiaUtil = criarCalendario(await carregarFeriados().catch(() => [] as string[]));
  const filaPorAgendamento = await enfileirarPublicacao(publicacao, simuladas, false, hoje, ehDiaUtil);
  const agora = new Date().toISOString();
  await Promise.all(
    simuladas.map((item) =>
      db
        .from("vistagem_agendamentos")
        .update({
          ...dataQueFoiAoVios(item, hoje, ehDiaUtil),
          ...trocadas.get(item.id),
          envio_status: "pendente",
          envio_simulado: false,
          sama_agendamento_id: filaPorAgendamento.get(item.id),
          vios_tarefa_id: null,
          envio_erro: null,
          enviado_em: agora,
          envio_atualizado_em: agora,
        })
        .eq("id", item.id)
    )
  );
  return { enviadas: simuladas.length };
}

/**
 * Roda de novo no robô as tarefas da publicação que deram erro (aba Enviadas ao robô).
 * Se o erro diz que o robô pode ter gravado no VIOS antes de falhar, só roda com confirmação.
 */
export async function rodarNovamente(
  id: string,
  forcar: boolean
): Promise<{ enviadas: number; simulado: boolean } | { precisaConfirmar: string }> {
  const publicacao = await carregarPublicacao(id);
  if (publicacao.status !== "pronto_para_agendar") throw new VistagemError("Esta publicação não está aguardando agendamento.", 409);
  if (!publicacao.numero_processo) throw new VistagemError("Publicação sem número de processo: não dá para agendar no VIOS.", 422);
  const db = admin();
  const { data, error } = await db
    .from("vistagem_agendamentos")
    .select(COLUNAS_AGENDAMENTO)
    .eq("publicacao_id", id)
    .eq("envio_status", "erro")
    .order("ordem", { ascending: true });
  if (error) falhou("carregar as tarefas com erro", error);
  if (!data?.length) throw new VistagemError("Não há tarefas com erro para rodar de novo.", 422);
  const { agendamentos: comErro, trocadas } = await comTiposAtuais(publicacao, data as AgendamentoRow[]);
  await conferirDatasDoFluxo(publicacao, comErro);
  if (!forcar && comErro.some((item) => podeTerGravadoNoVios(item.envio_erro))) {
    return {
      precisaConfirmar:
        "O robô pode ter gravado no VIOS antes do erro. Confira no VIOS se a tarefa já existe: rodar de novo pode duplicá-la. Rodar mesmo assim?",
    };
  }

  const simular = envioSimulado();
  const hoje = hojeEmSaoPaulo();
  const ehDiaUtil = criarCalendario(await carregarFeriados().catch(() => [] as string[]));
  const filaPorAgendamento = await enfileirarPublicacao(publicacao, comErro, simular, hoje, ehDiaUtil);
  const agora = new Date().toISOString();
  await Promise.all(
    comErro.map((item) =>
      db
        .from("vistagem_agendamentos")
        .update({
          ...dataQueFoiAoVios(item, hoje, ehDiaUtil),
          ...trocadas.get(item.id),
          envio_status: "pendente",
          envio_simulado: simular,
          sama_agendamento_id: filaPorAgendamento.get(item.id),
          vios_tarefa_id: null,
          envio_erro: null,
          enviado_em: agora,
          envio_atualizado_em: agora,
        })
        .eq("id", item.id)
    )
  );
  return { enviadas: comErro.length, simulado: simular };
}

/** Não validado: volta para o jurídico com o motivo, mantendo as tarefas para ajuste. */
export async function devolverVistagem(id: string, entrada: InconsistenciaEntrada, authUserId: string): Promise<void> {
  const validacao = validarInconsistencia("juridico", entrada);
  if (!validacao.ok) throw new VistagemError(validacao.erro);
  const publicacao = await carregarPublicacao(id);
  if (publicacao.status !== "controladoria_vistar") throw new VistagemError("Esta publicação não está aguardando conferência.", 409);
  const db = admin();
  const { error: erroInconsistencia } = await db.from("vistagem_inconsistencias").insert({
    publicacao_id: id,
    origem: "juridico",
    tipo: validacao.valor.tipo,
    descricao: validacao.valor.descricao,
    criado_por: authUserId,
  });
  if (erroInconsistencia) falhou("registrar a inconsistência", erroInconsistencia);
  const devolver = (comOrigem: boolean) =>
    db
      .from("vistagem_publicacoes")
      .update({
        status: "juridico_vistar",
        devolucao_motivo: `${validacao.valor.tipo}: ${validacao.valor.descricao}`.slice(0, 2000),
        devolvido_por: authUserId,
        devolvido_em: new Date().toISOString(),
        devolucoes: (publicacao.devolucoes ?? 0) + 1,
        ...(comOrigem ? { devolucao_origem: "conferencia" } : {}),
      })
      .eq("id", id)
      .eq("status", "controladoria_vistar")
      .select("id")
      .maybeSingle();
  // Sem a coluna devolucao_origem (migração 20261125180000 ainda não rodou), devolve como antes.
  let { data: atualizada, error } = await devolver(true);
  if (error && /devolucao_origem/.test(error.message)) ({ data: atualizada, error } = await devolver(false));
  if (error) falhou("devolver a vistagem", error);
  if (!atualizada) throw new VistagemError("A publicação foi alterada por outra pessoa. Recarregue a página.", 409);
}

/**
 * Lê na fila do SAMA o andamento das tarefas enviadas; publicação com todas concluídas vira "agendado". Tarefa que
 * acabou de dar erro (fora da simulação) é avisada no WhatsApp de Operações Legais, uma mensagem por rodada; e a que foi
 * gravada é conferida como no Check, com outro aviso quando o VIOS não ficou como o pedido (15/12/2026).
 */
export async function atualizarEnvios(): Promise<{
  consultadas: number;
  concluidas: number;
  erros: number;
  checadasSozinhas: number;
  avisoErros?: { enviado: boolean; motivo?: string };
  avisoDivergencias?: { enviado: boolean; motivo?: string };
}> {
  const db = admin();
  const { data, error } = await db
    .from("vistagem_agendamentos")
    .select("id, publicacao_id, sama_agendamento_id, envio_status, envio_erro, envio_simulado, responsavel")
    .in("envio_status", ["pendente", "enviado", "processando"])
    .not("sama_agendamento_id", "is", null)
    .limit(1000);
  if (error) falhou("carregar os envios em andamento", error);
  const pendentes = (data ?? []) as {
    id: string;
    publicacao_id: string;
    sama_agendamento_id: string;
    envio_status: EnvioStatus;
    envio_erro: string | null;
    envio_simulado: boolean | null;
    responsavel: string | null;
  }[];
  const resumo = { consultadas: pendentes.length, concluidas: 0, erros: 0 };
  if (!pendentes.length) return { ...resumo, checadasSozinhas: await checarSozinho() };

  const fila = await consultarFilaSama(pendentes.map((item) => item.sama_agendamento_id));
  const agora = new Date().toISOString();
  const publicacoesTocadas = new Set<string>();
  const errosNovos: { publicacaoId: string; erro: string | null }[] = [];
  const gravadasAgora: { publicacaoId: string; id: string }[] = [];
  for (const item of pendentes) {
    const atual = fila.get(item.sama_agendamento_id);
    // O texto também conta: pendente esperando o VIOS ("Aguardando a disponibilidade…", próxima tentativa) muda só ele.
    if (!atual || (atual.status === item.envio_status && (atual.erro ?? null) === (item.envio_erro ?? null))) continue;
    if (atual.status === "concluido") resumo.concluidas += 1;
    if (atual.status === "erro") resumo.erros += 1;
    publicacoesTocadas.add(item.publicacao_id);
    // Lançamento pela intimação: uma linha da fila para várias tarefas, cada uma com o seu CI.
    const viosTarefaId = atual.cisPorAgendamento.size ? atual.cisPorAgendamento.get(item.id) ?? null : atual.viosTarefaId;
    const tarefasNoVios = atual.tarefasViosPorAgendamento.get(item.id) ?? null;
    // Pedida sem ninguém (VERIFICAR RENÚNCIA da Operações Legais): fica gravado para quem o VIOS agendou.
    const doVios = atual.status === "concluido" ? responsavelQueOViosPos(item.responsavel, tarefasNoVios) : null;
    // Só grava se ninguém mudou antes (o cron e o botão Atualizar podem rodar juntos): quem grava o erro é quem avisa.
    const { data: gravada } = await db
      .from("vistagem_agendamentos")
      .update({
        envio_status: atual.status,
        vios_tarefa_id: viosTarefaId,
        // Datas como ficaram no VIOS (Check); só vêm no lançamento pela intimação.
        vios_tarefas: tarefasNoVios,
        ...(doVios ? { responsavel: doVios } : {}),
        envio_erro: atual.erro,
        envio_atualizado_em: agora,
      })
      .eq("id", item.id)
      .eq("envio_status", item.envio_status)
      .select("id");
    if (!gravada?.length || item.envio_simulado) continue;
    if (atual.status === "erro") errosNovos.push({ publicacaoId: item.publicacao_id, erro: atual.erro });
    if (atual.status === "concluido") gravadasAgora.push({ publicacaoId: item.publicacao_id, id: item.id });
  }

  for (const publicacaoId of publicacoesTocadas) {
    const { data: todas } = await db.from("vistagem_agendamentos").select("envio_status, envio_simulado").eq("publicacao_id", publicacaoId);
    // Simulação não grava nada no VIOS: a publicação só vira "agendado" com todas as tarefas gravadas.
    if ((todas ?? []).length && (todas ?? []).every((row) => row.envio_status === "concluido" && !row.envio_simulado)) {
      await db.from("vistagem_publicacoes").update({ status: "agendado" }).eq("id", publicacaoId).eq("status", "pronto_para_agendar");
    }
  }
  const avisoErros = errosNovos.length ? await avisarErrosNovos(errosNovos) : undefined;
  // Antes do check automático, que tira a publicação de "agendado".
  const avisoDivergencias = gravadasAgora.length
    ? await avisarDivergencias(
        () =>
          itensDeConferencia(["pronto_para_agendar", "agendado"], 300, true, "conferido_em", {
            ids: [...new Set(gravadasAgora.map((gravada) => gravada.publicacaoId))],
          }),
        gravadasAgora.map((gravada) => gravada.id)
      )
    : undefined;
  return {
    ...resumo,
    checadasSozinhas: await checarSozinho(),
    ...(avisoErros ? { avisoErros } : {}),
    ...(avisoDivergencias ? { avisoDivergencias } : {}),
  };
}

/** Número do processo de cada publicação com erro novo e o aviso no WhatsApp. Nunca lança. */
async function avisarErrosNovos(erros: { publicacaoId: string; erro: string | null }[]): Promise<{ enviado: boolean; motivo?: string }> {
  try {
    const ids = [...new Set(erros.map((item) => item.publicacaoId))];
    const { data, error } = await admin().from("vistagem_publicacoes").select("id, numero_processo").in("id", ids);
    if (error) throw new Error(error.message);
    const numeros = new Map(((data ?? []) as { id: string; numero_processo: string | null }[]).map((row) => [row.id, row.numero_processo]));
    return await avisarErrosDoRobo(erros.map((item) => ({ numeroProcesso: numeros.get(item.publicacaoId) ?? null, erro: item.erro })));
  } catch (erro) {
    const motivo = erro instanceof Error ? erro.message : String(erro);
    console.error("[vistagem] aviso de erro do robô:", motivo);
    return { enviado: false, motivo };
  }
}

/**
 * Check automático da tarefa única (CIÊNCIA NF, pedido de 09/11/2026; VERIFICAR RENÚNCIA, de 10/11/2026): das
 * publicações agendadas no VIOS aguardando o check, as que têm só uma delas, gravada com o CI e conferindo com o pedido
 * (notaDoCheckAutomatico), ficam "Check OK" sem a controladoria, como no check manual (inclusive o BKP), com quem
 * checou vazio. Roda junto com a atualização dos envios (cron da Kurier e Conferência); um erro aqui não atrapalha os
 * envios. Devolve quantas foram checadas.
 */
async function checarSozinho(): Promise<number> {
  try {
    const db = admin();
    const { data, error } = await db.from("vistagem_publicacoes").select("id").eq("status", "agendado").limit(1000);
    if (error) throw new Error(error.message);
    const ids = ((data ?? []) as { id: string }[]).map((row) => row.id);
    const agora = new Date().toISOString();
    const checadas: string[] = [];
    // Em lotes: a lista de ids vai na URL da consulta das tarefas.
    for (let inicio = 0; inicio < ids.length; inicio += 100) {
      const lote = ids.slice(inicio, inicio + 100);
      const tarefas = await agendamentosPorPublicacao(lote);
      for (const id of lote) {
        const nota = notaDoCheckAutomatico(tarefas.get(id) ?? []);
        if (!nota) continue;
        const { data: checada, error: erroCheck } = await db
          .from("vistagem_publicacoes")
          .update({ status: "checado", check_nota: nota, checado_por: null, checado_em: agora })
          .eq("id", id)
          .eq("status", "agendado")
          .select("id")
          .maybeSingle();
        if (erroCheck) throw new Error(erroCheck.message);
        if (checada) checadas.push(id);
      }
    }
    // Fim da esteira, como no check manual: vai para o BKP do SIOE (quando ligado).
    if (checadas.length) await registrarNoBkpSemFalhar(checadas);
    return checadas.length;
  } catch (erro) {
    console.error("[vistagem] check automático (CIÊNCIA NF / VERIFICAR RENÚNCIA):", erro instanceof Error ? erro.message : erro);
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Inconsistências: contestação do jurídico e exclusão pela controladoria
// ---------------------------------------------------------------------------

const COLUNAS_INCONSISTENCIA =
  "id, publicacao_id, origem, tipo, subtipo, descricao, criado_por, criado_em, contestacao, contestado_por, contestado_em, excluida_em, excluida_por, motivo_exclusao";

type InconsistenciaRow = {
  id: string; publicacao_id: string; origem: "juridico" | "agendamento"; tipo: string; subtipo: string | null; descricao: string;
  criado_por: string | null; criado_em: string; contestacao: string | null; contestado_por: string | null; contestado_em: string | null;
  excluida_em: string | null; excluida_por: string | null; motivo_exclusao: string | null;
};

function inconsistenciaResumo(row: InconsistenciaRow, nomes: Map<string, string>): InconsistenciaResumo {
  const nome = (id: string | null) => (id ? nomes.get(id) ?? null : null);
  return {
    id: row.id,
    origem: row.origem,
    tipo: row.tipo,
    subtipo: row.subtipo,
    descricao: row.descricao,
    criadoPor: nome(row.criado_por),
    criadoEm: row.criado_em,
    contestacao: row.contestacao,
    contestadoPor: nome(row.contestado_por),
    contestadoEm: row.contestado_em,
    excluidaEm: row.excluida_em,
    excluidaPor: nome(row.excluida_por),
    motivoExclusao: row.motivo_exclusao,
  };
}

async function resumirInconsistencias(linhas: InconsistenciaRow[]): Promise<InconsistenciaResumo[]> {
  const nomes = await nomesDosUsuarios(linhas.flatMap((row) => [row.criado_por, row.contestado_por, row.excluida_por]));
  return linhas.map((row) => inconsistenciaResumo(row, nomes));
}

async function inconsistenciasPorPublicacao(ids: string[]): Promise<Map<string, InconsistenciaResumo[]>> {
  const mapa = new Map<string, InconsistenciaResumo[]>();
  if (!ids.length) return mapa;
  const { data, error } = await admin()
    .from("vistagem_inconsistencias")
    .select(COLUNAS_INCONSISTENCIA)
    .in("publicacao_id", ids)
    .order("criado_em", { ascending: false });
  if (error) falhou("carregar as inconsistências", error);
  const linhas = (data ?? []) as InconsistenciaRow[];
  const resumos = await resumirInconsistencias(linhas);
  linhas.forEach((row, indice) => {
    const lista = mapa.get(row.publicacao_id) ?? [];
    lista.push(resumos[indice]);
    mapa.set(row.publicacao_id, lista);
  });
  return mapa;
}

async function carregarInconsistencia(id: string): Promise<InconsistenciaRow> {
  const { data, error } = await admin().from("vistagem_inconsistencias").select(COLUNAS_INCONSISTENCIA).eq("id", id).maybeSingle();
  if (error) falhou("carregar a inconsistência", error);
  if (!data) throw new VistagemError("Inconsistência não encontrada.", 404);
  return data as InconsistenciaRow;
}

/** O jurídico contesta a devolução (ex.: a controladoria devolveu errado). */
export async function contestarInconsistencia(
  id: string,
  texto: string,
  authUserId: string,
  areas: AreasVistagem = null,
  veRisco = true
): Promise<void> {
  const contestacao = texto.trim();
  if (!contestacao) throw new VistagemError("Explique por que a devolução não procede.");
  const atual = await carregarInconsistencia(id);
  if (areas) garantirArea(await carregarPublicacao(atual.publicacao_id), areas, veRisco);
  if (atual.excluida_em) throw new VistagemError("Esta inconsistência já foi excluída.", 409);
  const { error } = await admin()
    .from("vistagem_inconsistencias")
    .update({ contestacao: contestacao.slice(0, 2000), contestado_por: authUserId, contestado_em: new Date().toISOString() })
    .eq("id", id);
  if (error) falhou("registrar a contestação", error);
}

/** A controladoria exclui a inconsistência (não conta nos indicadores), com o motivo. */
export async function excluirInconsistencia(id: string, motivo: string, authUserId: string): Promise<void> {
  const texto = motivo.trim();
  if (!texto) throw new VistagemError("Informe o motivo da exclusão.");
  const atual = await carregarInconsistencia(id);
  if (atual.excluida_em) throw new VistagemError("Esta inconsistência já foi excluída.", 409);
  const { error } = await admin()
    .from("vistagem_inconsistencias")
    .update({ excluida_em: new Date().toISOString(), excluida_por: authUserId, motivo_exclusao: texto.slice(0, 2000) })
    .eq("id", id);
  if (error) falhou("excluir a inconsistência", error);
}

export async function listarInconsistencias(situacao: "contestadas" | "abertas" | "excluidas"): Promise<InconsistenciaItem[]> {
  let consulta = admin().from("vistagem_inconsistencias").select(COLUNAS_INCONSISTENCIA).order("criado_em", { ascending: false }).limit(300);
  if (situacao === "excluidas") consulta = consulta.not("excluida_em", "is", null);
  else if (situacao === "contestadas") consulta = consulta.is("excluida_em", null).not("contestado_em", "is", null);
  else consulta = consulta.is("excluida_em", null);
  const { data, error } = await consulta;
  if (error) falhou("carregar as inconsistências", error);
  const linhas = (data ?? []) as InconsistenciaRow[];
  if (!linhas.length) return [];
  const ids = [...new Set(linhas.map((row) => row.publicacao_id))];
  const { data: pubs, error: erroPubs } = await admin().from("vistagem_publicacoes").select(COLUNAS_PUBLICACAO).in("id", ids);
  if (erroPubs) falhou("carregar as publicações das inconsistências", erroPubs);
  const porId = new Map(((pubs ?? []) as PublicacaoRow[]).map((row) => [row.id, publicacaoResumo(row, 600)]));
  const resumos = await resumirInconsistencias(linhas);
  return linhas
    .map((row, indice) => ({ inconsistencia: resumos[indice], publicacao: porId.get(row.publicacao_id) }))
    .filter((item): item is InconsistenciaItem => Boolean(item.publicacao));
}

// ---------------------------------------------------------------------------
// Check dos agendamentos
// ---------------------------------------------------------------------------

/** Mesma ficha da conferência (texto maior e auxiliar da pasta): o check mostra a publicação como na vistagem. */
const FICHA_DO_CHECK = { limiteTeor: LIMITE_TEOR_CONFERENCIA, comAuxiliar: true };

/** Teto das checadas de um dia de importação (um lote tem perto de 150 publicações). */
const LIMITE_CHECADAS_DO_DIA = 500;

/** Quantos dias para trás a escolha do dia de importação alcança, nas Checadas. */
const DIAS_DE_IMPORTACAO_NO_CHECK = 60;

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Lotes (Kurier e colagens) de um dia de importação. */
async function lotesDoDia(dia: string): Promise<string[]> {
  const { data, error } = await admin().from("vistagem_kurier_arquivos").select("id").eq("data_arquivo", dia);
  if (error) falhou("carregar os lotes do dia", error);
  return ((data ?? []) as { id: string }[]).map((row) => row.id);
}

/** Dias que tiveram importação, do mais recente para o mais antigo. */
async function diasDeImportacao(hoje: string): Promise<string[]> {
  const desde = new Date(Date.parse(`${hoje}T12:00:00Z`) - DIAS_DE_IMPORTACAO_NO_CHECK * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await admin()
    .from("vistagem_kurier_arquivos")
    .select("data_arquivo")
    .gte("data_arquivo", desde)
    .order("data_arquivo", { ascending: false })
    .limit(500);
  if (error) falhou("carregar os dias de importação", error);
  return [...new Set(((data ?? []) as { data_arquivo: string | null }[]).flatMap((row) => (row.data_arquivo ? [row.data_arquivo] : [])))];
}

/**
 * Publicações com as tarefas gravadas no VIOS aguardando o check, as em revisão e as checadas de um dia de importação
 * (hoje, se não vier outro). As checadas só crescem: trazer todas pesaria a cada abertura da tela. As outras são
 * achadas pela busca, que vai ao banco (`buscarChecadas`).
 */
export async function listarCheck(importacao?: string | null): Promise<CheckResposta> {
  const hoje = hojeEmSaoPaulo();
  const dia = importacao && DATA_ISO.test(importacao) ? importacao : hoje;
  const [aChecar, revisar, checadas, importacoes] = await Promise.all([
    itensDeConferencia(["agendado"], 300, true, "conferido_em", FICHA_DO_CHECK),
    itensDeConferencia(["revisar"], 300, true, "conferido_em", FICHA_DO_CHECK),
    lotesDoDia(dia).then((arquivos) => itensDeConferencia(["checado"], LIMITE_CHECADAS_DO_DIA, false, "checado_em", { ...FICHA_DO_CHECK, arquivos })),
    diasDeImportacao(hoje),
  ]);
  // O fluxo de cada tarefa e os avisos do robô entram na conferência (pedido de 15/12/2026).
  const [comFluxo, fotos] = await Promise.all([
    fluxoDoCheck([...aChecar, ...revisar, ...checadas]),
    fotosDosItens([...aChecar, ...revisar, ...checadas], "tela de check"),
  ]);
  return { aChecar: aChecar.map(comFluxo), revisar: revisar.map(comFluxo), checadas: checadas.map(comFluxo), importacao: dia, importacoes, fotos, hoje };
}

/** Até quantas checadas a busca traz, das checadas mais recentemente para as mais antigas. */
const LIMITE_BUSCA_CHECADAS = 100;

/** Teto de cada consulta da busca (o banco não devolve mais que 1000 linhas por vez). */
const TETO_CONSULTA_BUSCA = 1000;

/** Colunas da publicação em que cada palavra é procurada (o texto fica à parte: ver `checadasComOTermo`). */
const COLUNAS_DA_BUSCA = [
  "numero_processo",
  "numero_processo_original",
  "pasta_ci",
  "cliente",
  "grupo_cliente",
  "escritorio_responsavel",
  "tribunal",
  "djen_orgao",
  "acao_processo",
  "advogado_responsavel",
];

/** Checada achada por uma palavra: quando foi checada e se a palavra só apareceu no texto da publicação. */
type Achada = { checadoEm: string; soNoTexto: boolean };

type LinhaAchada = { id: string; checado_em: string | null };

function guardarAchadas(mapa: Map<string, Achada>, linhas: LinhaAchada[], soNoTexto: boolean) {
  for (const linha of linhas) {
    const atual = mapa.get(linha.id);
    mapa.set(linha.id, { checadoEm: linha.checado_em ?? "", soNoTexto: soNoTexto && (atual?.soNoTexto ?? true) });
  }
}

/** Checadas em que alguém com esse nome vistou, vistou de novo, conferiu ou checou. */
async function checadasDasPessoas(padrao: string): Promise<LinhaAchada[]> {
  const { data: usuarios, error } = await admin().from("users").select("auth_id").filter("name", "imatch", padrao).not("auth_id", "is", null).limit(20);
  if (error) falhou("buscar as pessoas", error);
  const ids = ((usuarios ?? []) as { auth_id: string }[]).map((usuario) => usuario.auth_id);
  if (!ids.length) return [];
  const lista = `(${ids.join(",")})`;
  const { data, error: erro } = await admin()
    .from("vistagem_publicacoes")
    .select("id, checado_em")
    .eq("status", "checado")
    .or(["vistado_por", "revistado_por", "conferido_por", "checado_por"].map((coluna) => `${coluna}.in.${lista}`).join(","))
    .order("checado_em", { ascending: false, nullsFirst: false })
    .limit(TETO_CONSULTA_BUSCA);
  if (erro) falhou("buscar as checadas das pessoas", erro);
  return (data ?? []) as LinhaAchada[];
}

/** Checadas com uma tarefa que bate: nome da tarefa, responsável, revisor ou CI no VIOS. */
async function checadasDasTarefas(condicoes: string[]): Promise<LinhaAchada[]> {
  const { data, error } = await admin()
    .from("vistagem_agendamentos")
    .select("publicacao_id, publicacao:vistagem_publicacoes!inner(checado_em, status)")
    .eq("publicacao.status", "checado")
    .or(condicoes.join(","))
    .limit(TETO_CONSULTA_BUSCA);
  if (error) falhou("buscar nas tarefas das checadas", error);
  type Linha = { publicacao_id: string; publicacao: { checado_em: string | null } | { checado_em: string | null }[] | null };
  return ((data ?? []) as unknown as Linha[]).map((linha) => ({
    id: linha.publicacao_id,
    checado_em: (Array.isArray(linha.publicacao) ? linha.publicacao[0] : linha.publicacao)?.checado_em ?? null,
  }));
}

/** Checadas em que a palavra aparece: nas colunas, no texto, em quem vistou, conferiu ou checou, ou nas tarefas. */
async function checadasComOTermo(termo: string): Promise<Map<string, Achada>> {
  const padrao = padraoDoTermo(termo);
  const digitos = digitosDoTermo(termo);
  const temLetra = /[a-z]/.test(termo);
  const nasColunas = [
    ...COLUNAS_DA_BUSCA.map((coluna) => `${coluna}.imatch."${padrao}"`),
    ...(digitos ? [`processo_digitos.like.*${digitos}*`, `pasta_ci.like.*${digitos}*`] : []),
  ];
  const nasTarefas = [
    ...(temLetra ? ["tarefa", "responsavel", "revisor"].map((coluna) => `${coluna}.imatch."${padrao}"`) : []),
    ...(digitos ? [`vios_tarefa_id.like.*${digitos}*`] : []),
  ];
  const checadas = () =>
    admin().from("vistagem_publicacoes").select("id, checado_em").eq("status", "checado").order("checado_em", { ascending: false, nullsFirst: false }).limit(TETO_CONSULTA_BUSCA);
  const [colunas, texto, pessoas, tarefas] = await Promise.all([
    checadas().or(nasColunas.join(",")),
    // O texto traz as partes e os intimados, mas também o resto da decisão: o que só bate nele vem por último.
    checadas().filter("teor", "imatch", padrao),
    temLetra ? checadasDasPessoas(padrao) : Promise.resolve([]),
    nasTarefas.length ? checadasDasTarefas(nasTarefas) : Promise.resolve([]),
  ]);
  if (colunas.error) falhou("buscar nas checadas", colunas.error);
  if (texto.error) falhou("buscar no texto das checadas", texto.error);
  const mapa = new Map<string, Achada>();
  guardarAchadas(mapa, (texto.data ?? []) as LinhaAchada[], true);
  guardarAchadas(mapa, [...((colunas.data ?? []) as LinhaAchada[]), ...pessoas, ...tarefas], false);
  return mapa;
}

/**
 * Busca em todas as checadas, de qualquer dia. Cada palavra precisa aparecer, como na tela. O banco separa as
 * candidatas (com ou sem acento), e a conferência final é a mesma da tela (`combinaCampos`), para achar a mesma coisa.
 */
export async function buscarChecadas(busca: string): Promise<CheckBuscaResposta> {
  const termos = termosDaBusca(busca);
  if (normalizarBusca(busca).length < MINIMO_BUSCA_NO_BANCO) return { itens: [], fotos: {}, maisResultados: false };
  const [primeiro, ...resto] = await Promise.all(termos.map(checadasComOTermo));
  // Fica o que todas as palavras acharam. Primeiro o que bateu fora do texto; depois, do check mais novo ao mais antigo.
  const candidatas = [...primeiro.entries()]
    .filter(([id]) => resto.every((mapa) => mapa.has(id)))
    .map(([id, achada]) => ({
      id,
      checadoEm: achada.checadoEm,
      soNoTexto: [achada, ...resto.map((mapa) => mapa.get(id) as Achada)].filter((cada) => cada.soNoTexto).length,
    }))
    .sort((a, b) => a.soNoTexto - b.soNoTexto || b.checadoEm.localeCompare(a.checadoEm));
  const ids = candidatas.slice(0, LIMITE_BUSCA_CHECADAS).map((candidata) => candidata.id);
  const itens = (await itensDeConferencia(["checado"], LIMITE_BUSCA_CHECADAS, false, "checado_em", { ...FICHA_DO_CHECK, ids })).filter((item) =>
    combinaCampos(camposDoCheck(item), busca)
  );
  const [comFluxo, fotos] = await Promise.all([fluxoDoCheck(itens), fotosDosItens(itens, "busca do check")]);
  return { itens: itens.map(comFluxo), fotos, maisResultados: candidatas.length > LIMITE_BUSCA_CHECADAS };
}

/** Check OK: a esteira e o agendamento no VIOS estão corretos. */
export async function checarPublicacao(id: string, nota: string | null, authUserId: string): Promise<void> {
  const publicacao = await carregarPublicacao(id);
  if (!["agendado", "revisar"].includes(publicacao.status)) throw new VistagemError("Esta publicação não está aguardando check.", 409);
  const { data, error } = await admin()
    .from("vistagem_publicacoes")
    .update({ status: "checado", check_nota: nota?.trim().slice(0, 2000) || null, checado_por: authUserId, checado_em: new Date().toISOString() })
    .eq("id", id)
    .in("status", ["agendado", "revisar"])
    .select("id")
    .maybeSingle();
  if (error) falhou("registrar o check", error);
  if (!data) throw new VistagemError("A publicação foi alterada por outra pessoa. Recarregue a página.", 409);
  // Fim da esteira: vai para o BKP do SIOE (desligado até a troca do SharePoint; VISTAGEM_BKP_SIOE=on liga).
  await registrarNoBkpSemFalhar([id]);
}

/**
 * Devolve para a Vistagem uma publicação em revisão no Check (pedido de 25/11/2026, 2041725-27.2026.8.26.0000).
 * O erro já foi registrado ("Encontrei erro"). Na ordem:
 * 1. a publicação volta para "A vistar" da área, com a devolução do check e o retrato do que estava no VIOS
 *    (`agendamentos_cancelados`). O status muda só se ainda estiver em revisão: trava contra dois cliques;
 * 2. as tarefas voltam preenchidas para o jurídico corrigir (sem o envio de antes);
 * 3. o robô recebe na fila do SAMA uma linha de cancelamento por lançamento e cancela todas as CIs dele, com o tipo
 *    INCONSISTÊNCIA NA VISTAGEM. Tarefa já concluída fica e vira aviso.
 * Se o pedido ao robô falhar, a devolução vale assim mesmo: a Vistagem avisa o que cancelar à mão.
 */
export async function devolverPeloCheck(id: string, authUserId: string): Promise<{ cancelamentos: number; tarefas: number }> {
  const publicacao = await carregarPublicacao(id);
  if (publicacao.status !== "revisar") {
    throw new VistagemError("Só volta para a Vistagem a publicação em revisão no Check (registre o erro antes). Recarregue a página.", 409);
  }
  const db = admin();
  const [agendamentos, inconsistencias, anteriores] = await Promise.all([
    db.from("vistagem_agendamentos").select(COLUNAS_AGENDAMENTO).eq("publicacao_id", id).order("ordem", { ascending: true }),
    db
      .from("vistagem_inconsistencias")
      .select("id, tipo, subtipo, descricao")
      .eq("publicacao_id", id)
      .eq("origem", "agendamento")
      .is("excluida_em", null)
      .order("created_at", { ascending: false })
      .limit(1),
    db.from("vistagem_publicacoes").select("agendamentos_cancelados").eq("id", id).maybeSingle(),
  ]);
  if (agendamentos.error) falhou("carregar as tarefas", agendamentos.error);
  if (inconsistencias.error) falhou("carregar o erro do check", inconsistencias.error);
  if (anteriores.error) falhou("carregar as devoluções anteriores", anteriores.error);
  const inconsistencia = (inconsistencias.data ?? [])[0] as { id: string; tipo: string; subtipo: string | null; descricao: string } | undefined;
  if (!inconsistencia) throw new VistagemError("Registre o erro (Encontrei erro) antes de devolver para a Vistagem.", 422);
  const linhas = (agendamentos.data ?? []) as AgendamentoRow[];
  const plano = planoDaDevolucao(linhas as unknown as AgendamentoParaDevolver[]);
  if (!plano.ok) throw new VistagemError(plano.erro, 409);

  const motivo = motivoDaDevolucao(inconsistencia);
  const agora = new Date().toISOString();
  const registro: DevolucaoRegistrada = {
    em: agora,
    por: authUserId,
    motivo,
    inconsistenciaId: inconsistencia.id,
    tarefas: plano.tarefas,
    cancelamentos: plano.lancamentos.map((lancamento) => ({ origemId: lancamento.origemId, samaId: null, cis: lancamento.cis })),
  };
  const historicoAntes = Array.isArray(anteriores.data?.agendamentos_cancelados) ? (anteriores.data.agendamentos_cancelados as DevolucaoRegistrada[]) : [];

  // 1. A publicação volta para a Vistagem (só se ainda estiver em revisão).
  const { data: devolvida, error: erroDevolver } = await db
    .from("vistagem_publicacoes")
    .update({
      status: "juridico_vistar",
      devolucao_motivo: `Check da Operações Legais: ${motivo}`.slice(0, 2000),
      devolvido_por: authUserId,
      devolvido_em: agora,
      devolucoes: (publicacao.devolucoes ?? 0) + 1,
      devolucao_origem: "check",
      agendamentos_cancelados: [...historicoAntes, registro],
    })
    .eq("id", id)
    .eq("status", "revisar")
    .select("id")
    .maybeSingle();
  if (erroDevolver) falhou("devolver para a Vistagem", erroDevolver);
  if (!devolvida) throw new VistagemError("A publicação foi alterada por outra pessoa. Recarregue a página.", 409);

  // 2. As tarefas voltam preenchidas, sem o envio de antes (o que estava no VIOS ficou no registro acima).
  const { error: erroTarefas } = await db
    .from("vistagem_agendamentos")
    .update({
      envio_status: "nao_enviado",
      envio_simulado: false,
      sama_agendamento_id: null,
      vios_tarefa_id: null,
      vios_tarefas: null,
      envio_erro: null,
      enviado_em: null,
      envio_atualizado_em: null,
    })
    .eq("publicacao_id", id);
  if (erroTarefas) falhou("devolver as tarefas para o jurídico corrigir", erroTarefas);

  // 3. O robô cancela no VIOS (uma linha por lançamento; ele lê as CIs do lançamento).
  const pedidos: PedidoDeCancelamento[] = [];
  if (registro.cancelamentos.length) {
    const ids = registro.cancelamentos.map((pedido) => pedido.origemId);
    const origens = await sama()
      .from("vios_agendamentos")
      .select("id, tipo, tarefa, pasta, pasta_tipo, responsavel, responsavel_email, passo_texto, ci_pasta, data")
      .in("id", ids);
    const porId = new Map(((origens.data ?? []) as { id: string }[]).map((linha) => [linha.id, linha as Record<string, unknown>]));
    for (const [indice, pedido] of registro.cancelamentos.entries()) {
      const origem = porId.get(pedido.origemId);
      if (origens.error || !origem) {
        pedidos.push({ ...pedido, erro: origens.error ? `fila do robô: ${origens.error.message}` : "o lançamento não está mais na fila do robô" });
        continue;
      }
      const { data: linha, error } = await sama()
        .from("vios_agendamentos")
        .insert({
          operacao: "cancelar",
          origem_id: pedido.origemId,
          origem_sistema: ORIGEM_DEVOLUCAO_VISTAGEM,
          chave_idempotencia: `orquestra:devolucao:${id}:${historicoAntes.length + 1}:${indice + 1}`,
          tipo: origem.tipo,
          tarefa: origem.tarefa,
          observacao: motivo,
          pasta: origem.pasta,
          pasta_tipo: origem.pasta_tipo,
          responsavel: origem.responsavel,
          responsavel_email: origem.responsavel_email,
          passo_texto: origem.passo_texto,
          ci_pasta: origem.ci_pasta,
          data: origem.data,
          status: "pendente",
        })
        .select("id")
        .maybeSingle();
      if (error) {
        // 23505: já há um cancelamento ativo desse lançamento na fila (outro pedido ao mesmo tempo).
        pedidos.push({ ...pedido, erro: error.code === "23505" ? "já havia um cancelamento desse lançamento na fila" : `fila do robô: ${error.message}` });
        continue;
      }
      pedidos.push({ ...pedido, samaId: (linha as { id: string } | null)?.id ?? null });
    }
    const { error: erroRegistro } = await db
      .from("vistagem_publicacoes")
      .update({ agendamentos_cancelados: [...historicoAntes, { ...registro, cancelamentos: pedidos }] })
      .eq("id", id);
    if (erroRegistro) console.error("[vistagem] devolução do check: registrar os pedidos ao robô", id, erroRegistro.message);
  }
  return { cancelamentos: pedidos.filter((pedido) => pedido.samaId).length, tarefas: plano.tarefas.length };
}

/** Erro encontrado no check: registra a inconsistência de agendamento e deixa a publicação em revisão. */
export async function apontarErroAgendamento(id: string, entrada: InconsistenciaEntrada, authUserId: string): Promise<void> {
  const validacao = validarInconsistencia("agendamento", entrada);
  if (!validacao.ok) throw new VistagemError(validacao.erro);
  const publicacao = await carregarPublicacao(id);
  if (!["agendado", "revisar"].includes(publicacao.status)) throw new VistagemError("Esta publicação não está aguardando check.", 409);
  const db = admin();
  const { error } = await db.from("vistagem_inconsistencias").insert({
    publicacao_id: id,
    origem: "agendamento",
    tipo: validacao.valor.tipo,
    subtipo: validacao.valor.subtipo,
    descricao: validacao.valor.descricao,
    criado_por: authUserId,
  });
  if (error) falhou("registrar a inconsistência", error);
  const { error: erroStatus } = await db.from("vistagem_publicacoes").update({ status: "revisar" }).eq("id", id).in("status", ["agendado", "revisar"]);
  if (erroStatus) falhou("colocar a publicação em revisão", erroStatus);
}

// ---------------------------------------------------------------------------
// Pedido de abertura de pasta (Central de Solicitações): o editor da Vistagem sem publicação
// ---------------------------------------------------------------------------

/**
 * O processo de um pedido de abertura de pasta. Sem publicação, o editor da Vistagem usa a área (lista de tarefas do
 * VIOS), o tribunal e a UF do CNJ (feriados e expediente), a data que o jurídico informar (os atalhos de dias contam
 * dela) e a pasta, quando o processo já tem uma no SIOE (responsável e revisor sugeridos).
 */
export interface ProcessoDoPedido {
  escritorio: string;
  /** CNJ só com os dígitos (20). */
  cnj: string;
  tribunal: string | null;
  estado: string | null;
  dataReferencia: string | null;
  pasta: PastaSioe | null;
}

/** Uma "publicação" só em memória, com o que o editor e a validação das tarefas leem; nada disso é gravado. */
export function publicacaoDoPedido(pedido: ProcessoDoPedido): PublicacaoComArea {
  const base: PublicacaoComArea = {
    id: "00000000-0000-0000-0000-000000000000",
    kurier_arquivo_id: null,
    linha_arquivo: null,
    numero_processo: pedido.cnj.length === 20 ? mascararCnj(pedido.cnj) : pedido.cnj,
    numero_processo_original: pedido.cnj,
    tribunal: pedido.tribunal,
    justica: null,
    data_divulgacao: null,
    data_publicacao: pedido.dataReferencia,
    nome_localizado: null,
    djen_id_comunicacao: null,
    djen_orgao: null,
    djen_tipo_comunicacao: null,
    djen_intimados: null,
    status: "juridico_vistar",
    motivo_descarte: null,
    duplicidade_de: null,
    duplicidade_resultado: null,
    duplicidade_criterio: null,
    documento_ids: null,
    duplicidade_revisada_por: null,
    duplicidade_revisada_em: null,
    pasta_ci: null,
    pasta_vinculo: null,
    cliente: null,
    grupo_cliente: null,
    advogado_responsavel: null,
    situacao_processo: null,
    acao_processo: null,
    fase_processual: null,
    valor_acao: null,
    valor_acao_atualizado: null,
    escritorio_responsavel: pedido.escritorio,
    demanda_risco: null,
    etiquetas: null,
    pendencia: null,
    pastas_candidatas: null,
    triada_em: null,
    observacao_vistagem: null,
    vistado_por: null,
    vistado_em: null,
    conferido_por: null,
    conferido_em: null,
    devolucao_motivo: null,
    devolvido_em: null,
    devolvido_por: null,
    revistado_por: null,
    revistado_em: null,
    checado_em: null,
    check_nota: null,
    transferido_de: null,
    transferido_em: null,
    transferencia_motivo: null,
    publicacao_esocial: null,
    central_item_id: null,
    central_enviada_em: null,
    central_erro: null,
    sugestao_triagem: null,
    teor: "",
    area_processo: null,
    estado: pedido.estado,
    devolucoes: 0,
    sugestao_ia: null,
    djen_partes: null,
  };
  return pedido.pasta ? { ...base, ...dadosDaPasta(pedido.pasta), escritorio_responsavel: pedido.escritorio } : base;
}

/**
 * Os dados do editor de tarefas para um pedido de abertura de pasta: o mesmo `VistagemDetalhe` da publicação, sem o
 * que só existe nela (devolução, síntese, sugestão da IA, eSocial).
 */
export async function vistagemDoPedido(pedido: ProcessoDoPedido): Promise<VistagemDetalhe> {
  if (!(ESCRITORIOS as readonly string[]).includes(pedido.escritorio)) throw new VistagemError("Escolha a área do pedido.");
  const publicacao = publicacaoDoPedido(pedido);
  let catalogoErro: string | null = null;
  const areas = await catalogosDaPasta(publicacao).catch((erro: unknown) => {
    catalogoErro = erro instanceof Error ? erro.message : String(erro);
    return [] as CatalogoArea[];
  });
  const catalogo = areas.length ? catalogoParaPublicacao(areas, publicacao) : null;
  if (!catalogo && !catalogoErro) catalogoErro = `Não há lista de tarefas do VIOS para a área "${pedido.escritorio}".`;
  let fluxosErro: string | null = null;
  const [feriados, pastaVios, arvore, cargos, nomesVios, nomesSioe] = await Promise.all([
    carregarFeriados().catch(() => [] as string[]),
    publicacao.pasta_ci ? buscarPastasVios([publicacao.pasta_ci]) : Promise.resolve(new Map<string, { vinculo: string | null; auxiliarSigla: string | null }>()),
    carregarArvoreVios().catch((erro: unknown) => {
      fluxosErro = erro instanceof Error ? erro.message : String(erro);
      return null;
    }),
    catalogo ? cargosDaCienciaNoVios() : Promise.resolve(semCargosDaCiencia()),
    feriadosViosDaPublicacao(publicacao),
    carregarNomesDosFeriados().catch(() => ({}) as Record<string, string>),
  ]);
  const auxiliar = publicacao.pasta_ci ? pastaVios.get(publicacao.pasta_ci)?.auxiliarSigla ?? null : null;
  const responsavel = catalogo ? responsavelSugerido(publicacao.advogado_responsavel, catalogo.usuarios)?.nome ?? null : null;
  const revisor = catalogo ? usuarioPorSigla(auxiliar, catalogo.usuarios)?.nome ?? null : null;
  const pessoas = await pessoasPorNome([publicacao.advogado_responsavel, ...(catalogo?.usuarios.map((usuario) => usuario.nome) ?? [])]).catch(
    (erro: unknown): PessoasPorNome => {
      console.error("[pastas] fotos e áreas das pessoas", erro instanceof Error ? erro.message : erro);
      return { fotos: {}, areas: {}, rotulos: {} };
    }
  );
  const fluxos = catalogo && arvore ? fluxosDoCatalogo(catalogo, arvoreDaPublicacao(arvore, areas, publicacao)) : {};
  return {
    publicacao: publicacaoResumo(publicacao, null),
    agendamentos: [],
    inconsistencias: [],
    sintese: null,
    sinteseErro: null,
    sintesesPedidas: [],
    materiaVazia: false,
    materiaAtual: null,
    materiasVios: [],
    sistemaVazio: false,
    sistemaAtual: null,
    sistemasVios: [],
    catalogo,
    catalogoErro,
    responsavelSugerido: responsavel,
    revisorSugerido: revisor,
    fotos: pessoas.fotos,
    pessoasDaArea: catalogo ? pessoasDaArea(catalogo.usuarios, pessoas.areas, [pedido.escritorio, catalogo.area], [responsavel, revisor]) : null,
    areaDasPessoas: pessoas.rotulos,
    feriados,
    feriadosVios: Object.keys(nomesVios).sort(),
    nomesDosFeriados: { ...nomesSioe, ...nomesVios },
    diasSemExpediente: await diasSemExpedienteDaPublicacao(publicacao),
    devolucao: null,
    fluxos,
    fluxosErro,
    estagiarios: catalogo ? catalogo.usuarios.filter((usuario) => cargos.estagiarios.has(String(usuario.id))).map((usuario) => usuario.nome) : [],
    juniores: catalogo ? catalogo.usuarios.filter((usuario) => cargos.juniores.has(String(usuario.id))).map((usuario) => usuario.nome) : [],
    operacoesLegais: catalogo ? catalogo.usuarios.filter((usuario) => cargos.operacoesLegais.has(String(usuario.id))).map((usuario) => usuario.nome) : [],
    esocial: null,
    sugestaoIa: null,
    sugestaoIaDisponivel: false,
    hoje: hojeEmSaoPaulo(),
  };
}
