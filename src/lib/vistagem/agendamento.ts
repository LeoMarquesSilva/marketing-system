import { CONTAGENS_PRAZO, DIAS_PRAZO, DIAS_PRAZO_TRABALHISTA, calendarioDasTarefas, datasDoPrazo, somarDiasUteis, type ContagemPrazo } from "./dias-uteis";
import { papelNoFluxo, type CadeiaDoPrazo } from "./fluxo-vios";
import { pedeDiasCorridos } from "./etiquetas";
import { textoDaRepeticao } from "./repeticao-mensal";
import { diaEmSaoPaulo } from "./resumo-sla";
import type { DataDoFluxo } from "./types";

/**
 * Classe da tarefa, igual à etiqueta do tipo no VIOS: PRAZO = ENVIAR; PROVIDENCIA =
 * PROVIDÊNCIA; COMPROMISSO = COMPROMISSO (audiência, perícia, leilão, sessão…).
 */
export type EtiquetaAgendamento = "PRAZO" | "PROVIDENCIA" | "COMPROMISSO";

export const ETIQUETAS_AGENDAMENTO: readonly EtiquetaAgendamento[] = ["PRAZO", "PROVIDENCIA", "COMPROMISSO"];

export const ROTULO_ETIQUETA: Record<EtiquetaAgendamento, string> = { PRAZO: "Prazo", PROVIDENCIA: "Providência", COMPROMISSO: "Compromisso" };

/**
 * Id da etiqueta no VIOS (tipos_tarefas_x_etiquetas) de cada classe. As demais etiquetas
 * (2. REVISAR, 3. PROTOCOLAR…) são de tarefas que o fluxo do VIOS cria sozinho.
 */
export const ETIQUETA_VIOS: Record<EtiquetaAgendamento, number> = { PRAZO: 1, PROVIDENCIA: 204, COMPROMISSO: 205 };

/** Classe do tipo de tarefa pelas etiquetas dele no VIOS; null sem nenhuma das três ou com mais de uma. */
export function classeDasEtiquetas(etiquetas: readonly number[]): EtiquetaAgendamento | null {
  const classes = (Object.keys(ETIQUETA_VIOS) as EtiquetaAgendamento[]).filter((classe) => etiquetas.includes(ETIQUETA_VIOS[classe]));
  return classes.length === 1 ? classes[0] : null;
}

/** Opção do VIOS (tipo de tarefa ou usuário), como o robô do SAMA guarda no catálogo. */
export interface OpcaoVios {
  id: string;
  nome: string;
}

/** Tipo de tarefa que o VIOS aceita na área, com as etiquetas configuradas nele (SAMA: vios_tipos_tarefa). */
export interface EtapaVios extends OpcaoVios {
  etiquetas: number[];
  /** Responsáveis fixos do tipo no VIOS (ex.: ATUALIZAÇÃO DE CADASTRO); vazio = segue o advogado da pasta. */
  responsaveis?: string[];
}

/** Tarefa da lista do jurídico. `nome` é único na lista; `nomeVios` vem quando o nome ganhou o tipo para desempatar. */
export interface OpcaoTarefa extends OpcaoVios {
  nomeVios?: string;
  /** Responsáveis fixos do tipo no VIOS: a vistagem já vem com eles. */
  responsaveis?: string[];
}

/** O que o jurídico escolhe para cada tarefa vinculada à publicação. */
export interface AgendamentoEntrada {
  etiqueta: EtiquetaAgendamento;
  tarefa: string;
  /** Tipo de tarefa do VIOS escolhido na lista (desempata nomes repetidos). */
  tarefaId?: string | null;
  /** AAAA-MM-DD, escolhida no calendário (Providência/Compromisso). No Prazo é recalculada a partir da fatal (Enviar). */
  data: string;
  /** PRAZO: data fatal escolhida no calendário ou pelos atalhos de dias. */
  dataFatal?: string | null;
  /** PRAZO: atalho usado (5/10/15/30/60/90/180 dias), se houver. */
  diasPrazo?: number | null;
  /** PRAZO com atalho: dias úteis ou corridos, escolhido no modal. */
  contagemPrazo?: ContagemPrazo | null;
  /** PRAZO: de onde vieram os dias ou a fatal (botões, calendário, prazo legal, publicação, IA). */
  origemPrazo?: string | null;
  /** COMPROMISSO: HH:MM da audiência, perícia, sessão… (obrigatório). */
  hora?: string | null;
  /** COMPROMISSO: HH:MM em que termina (Hora final no VIOS); sem ela, 1 hora depois da inicial. */
  horaFim?: string | null;
  /** SESSÃO DE JULGAMENTO: data limite no VIOS (AAAA-MM-DD), a data para conclusão ou depois; sem ela, a mesma data. */
  dataLimite?: string | null;
  responsavel: string;
  revisor?: string | null;
  observacao?: string | null;
  /** Datas e responsáveis de tarefas do fluxo que a pessoa mudou (o robô grava no VIOS depois de lançar). */
  fluxoDatas?: DataDoFluxo[] | null;
  /**
   * COMPROVAR PAGAMENTO recorrente (`repeteTodoMes`): as fatais dos meses seguintes, além da `dataFatal` (sugeridas por
   * `fatalNoMes` ou mudadas pela pessoa, `editada`). Ao gravar, cada uma vira uma tarefa. Sem elas, só a da fatal.
   */
  repeticoes?: RepeticaoPedida[] | null;
}

/** Um mês seguinte do Prazo recorrente: a fatal (AAAA-MM-DD) e se a pessoa mudou a data sugerida. */
export interface RepeticaoPedida {
  fatal: string;
  editada?: boolean | null;
}

export interface AgendamentoValidado {
  etiqueta: EtiquetaAgendamento;
  tarefa: string;
  tarefaId: string;
  /** Data que vai para a tarefa no VIOS (no Prazo, o Enviar: fatal − 1 − dias do 3. PROTOCOLAR do fluxo). */
  data: string;
  dataFatal: string | null;
  diasPrazo: number | null;
  /** Só com diasPrazo; sem atalho (fatal no calendário), null. */
  contagemPrazo: ContagemPrazo | null;
  /** Só no Prazo com fatal; sem saber de onde veio, null. */
  origemPrazo: OrigemPrazo | null;
  /** COMPROMISSO: HH:MM; nas outras classes, null. */
  hora: string | null;
  /** COMPROMISSO: Hora final no VIOS (HH:MM, depois da inicial); nas outras classes, null. */
  horaFim: string | null;
  /** SESSÃO DE JULGAMENTO: data limite no VIOS (a data para conclusão ou depois); nos outros tipos, null. */
  dataLimite: string | null;
  responsavel: string;
  responsavelId: string;
  revisor: string | null;
  revisorId: string | null;
  observacao: string | null;
  fluxoDatas: DataDoFluxo[];
}

/**
 * De onde vieram os dias ou a data fatal do Prazo, para a Conferência saber (pedido de 11/11/2026): os botões de dias,
 * a data no calendário, o prazo legal que a tarefa traz sozinha, o "Usar N dias" do leitor da publicação ou a sugestão
 * da IA.
 */
export const ORIGENS_PRAZO = ["atalho", "calendario", "tarefa", "publicacao", "sugestao_ia", "repeticao"] as const;
export type OrigemPrazo = (typeof ORIGENS_PRAZO)[number];

export const ROTULO_ORIGEM_PRAZO: Record<OrigemPrazo, string> = {
  atalho: "Escolhido nos botões de dias",
  calendario: "Data fatal escolhida no calendário",
  tarefa: "Prazo legal da tarefa, preenchido sozinho",
  publicacao: "Dias lidos na publicação",
  sugestao_ia: "Da sugestão da IA",
  repeticao: "Repetição mensal da primeira fatal",
};

/** Origens que só existem com os dias marcados: sem eles, a fatal foi mudada no calendário depois. */
const ORIGENS_COM_DIAS: readonly OrigemPrazo[] = ["atalho", "tarefa", "publicacao"];

/** A origem que vale gravar: só as conhecidas, e as de dias só com os dias marcados. */
export function origemDoPrazo(origem: unknown, diasPrazo: number | null): OrigemPrazo | null {
  const valida = ORIGENS_PRAZO.find((item) => item === origem) ?? null;
  if (!valida) return null;
  return ORIGENS_COM_DIAS.includes(valida) && !diasPrazo ? null : valida;
}

export const MAX_AGENDAMENTOS = 10;
export const MAX_OBSERVACAO = 2000;
/** O maior fluxo do VIOS cria uns 15 tipos junto (Audiência UNA/Inicial com Contestação e Revisar/Protocolar dela). */
const MAX_DATAS_DO_FLUXO = 40;
/** Pessoas numa tarefa do fluxo escolhidas pelo jurídico. */
const MAX_RESPONSAVEIS_DO_FLUXO = 10;

/** Chave de uma tarefa do fluxo pelo caminho de tipos a partir da agendada (ex.: "EMBARGOS DE DECLARACAO > 2. REVISAR"). */
export function chaveDoCaminho(caminho: string[]): string {
  return caminho.map(chaveNome).join(" > ");
}

export function chaveNome(texto: string | null | undefined): string {
  return String(texto ?? "")
    .replace(/[​-‍⁠﻿]/g, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

/**
 * Tarefas que o jurídico pode escolher: as que o VIOS aceita na área da pasta (catálogo
 * do SAMA) e que têm no VIOS a etiqueta da classe escolhida. Nada fora disso é aceito. Tipos diferentes com o mesmo nome (ex.: APELAÇÃO 36 e 486, com fluxos
 * diferentes) aparecem os dois, com o número do tipo no nome.
 */
export function tarefasPermitidas(etapasDaArea: EtapaVios[], etiqueta: EtiquetaAgendamento): OpcaoTarefa[] {
  const alvo = ETIQUETA_VIOS[etiqueta];
  const vistos = new Set<string>();
  const etapas = etapasDaArea.filter((etapa) => {
    if (!etapa.etiquetas.includes(alvo) || vistos.has(etapa.id)) return false;
    vistos.add(etapa.id);
    return true;
  });
  const repetidos = new Map<string, number>();
  for (const etapa of etapas) repetidos.set(chaveNome(etapa.nome), (repetidos.get(chaveNome(etapa.nome)) ?? 0) + 1);
  return etapas
    .map((etapa): OpcaoTarefa => {
      const opcao: OpcaoTarefa =
        (repetidos.get(chaveNome(etapa.nome)) ?? 0) > 1 ? { id: etapa.id, nome: `${etapa.nome} (tipo ${etapa.id})`, nomeVios: etapa.nome } : { id: etapa.id, nome: etapa.nome };
      return etapa.responsaveis?.length ? { ...opcao, responsaveis: etapa.responsaveis } : opcao;
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
}

/** Nomes que existem na lista de usuários do VIOS da área, com a grafia de lá. */
export function responsaveisNaArea(nomes: string[], usuarios: OpcaoVios[]): string[] {
  const porChave = new Map(usuarios.map((usuario) => [chaveNome(usuario.nome), usuario.nome]));
  return [...new Set(nomes.map((nome) => porChave.get(chaveNome(nome))).filter((nome): nome is string => Boolean(nome)))];
}

/**
 * Quem a vistagem já traz em tipos que, numa área, só uma pessoa faz, embora o VIOS não tenha responsável fixo neles.
 * Trabalhista: só a Manoela insere compromissos em pauta (pedido de 24/11/2026: a INSERIR PAUTA + ATUALIZAR SISTEMA
 * vinha com o advogado da pasta e era trocada à mão). O nome é o do usuário dela no VIOS (id 266). A tarefa é achada
 * pelo começo do nome; a área, pela do catálogo da pasta (vios_catalogo_tarefas.area).
 */
export const RESPONSAVEL_FIXO_DA_AREA: readonly { area: string; tarefa: string; responsavel: string }[] = [
  { area: "Trabalhista", tarefa: "INSERIR PAUTA", responsavel: "Manoela Brisighello Angotti" },
];

/** A área tem algum responsável fixo (`RESPONSAVEL_FIXO_DA_AREA`). */
export function temResponsavelFixoNaArea(area: string | null | undefined): boolean {
  const chave = chaveNome(area);
  return Boolean(chave) && RESPONSAVEL_FIXO_DA_AREA.some((regra) => chaveNome(regra.area) === chave);
}

/** O responsável fixo da área para o tipo de tarefa (`RESPONSAVEL_FIXO_DA_AREA`); null nos outros. */
export function responsavelFixoDaArea(areaDoCatalogo: string | null | undefined, nomeDaTarefa: string | null | undefined): string | null {
  const area = chaveNome(areaDoCatalogo);
  const tarefa = chaveNome(nomeDaTarefa);
  if (!area || !tarefa) return null;
  return RESPONSAVEL_FIXO_DA_AREA.find((regra) => chaveNome(regra.area) === area && tarefa.startsWith(chaveNome(regra.tarefa)))?.responsavel ?? null;
}

/**
 * As tarefas da lista com o responsável fixo da área (`responsavelFixoDaArea`) onde o VIOS não fixa ninguém. Os fixos
 * do VIOS valem mais. Depois, `responsaveisNaArea` tira quem não estiver na lista de usuários do VIOS da área.
 */
export function comResponsavelFixoDaArea(areaDoCatalogo: string | null | undefined, tarefas: OpcaoTarefa[]): OpcaoTarefa[] {
  return tarefas.map((tarefa) => {
    if (tarefa.responsaveis?.length) return tarefa;
    const fixo = responsavelFixoDaArea(areaDoCatalogo, tarefa.nomeVios ?? tarefa.nome);
    return fixo ? { ...tarefa, responsaveis: [fixo] } : tarefa;
  });
}

/** Escopo "*" (liderança em Usuários) e sócio patrimonial (departamento "Sócio" no RH): a pessoa vale para todas as áreas. */
export const TODAS_AS_AREAS = "*";

/**
 * Área no nome dos escritórios da vistagem. RH, VIOS e Usuários chamam a mesma área de jeitos diferentes:
 * Insolvência e "Cível | Insolvência" são Reestruturação; Special Situations é Distressed Deals;
 * "Operações Legais (Legal Ops)" é Operações Legais; "Societário e Contratos" é Contratos.
 */
export function escritorioDaArea(area: string | null | undefined): string | null {
  const chave = chaveNome(area);
  if (!chave) return null;
  if (chave.includes("INSOLV")) return "Reestruturação";
  if (chave.includes("SPECIAL SITUATIONS")) return "Distressed Deals";
  if (chave.includes("LEGAL OPS")) return "Operações Legais";
  if (chave.includes("CONTRATOS")) return "Contratos";
  return String(area).trim();
}

/** Time da Controladoria Jurídica no organograma: dentro de Operações Legais, é ele que vista e agenda. */
export const TIME_CONTROLADORIA = "controladoria";

/**
 * Departamento que vale para a vistagem. O departamento "Operações Legais" do RH junta Controladoria, Financeiro,
 * Marketing, Facilities, P&C e outros: só a Controladoria (e a liderança da área, que não tem time) fica em
 * Operações Legais; quem é de outro time passa a ter o nome do time e sai da lista da área.
 */
export function departamentoNaVistagem(departamento: string | null, times: { chave: string; rotulo: string }[]): string | null {
  if (chaveNome(escritorioDaArea(departamento)) !== chaveNome("Operações Legais") || !times.length) return departamento;
  return times.some((time) => time.chave === TIME_CONTROLADORIA) ? departamento : times[0].rotulo;
}

/** Áreas de uma pessoa: o departamento no RH e o escopo de liderança em Usuários (Férias personalizado), sem repetir. */
export function areasDaPessoa(departamento: string | null | undefined, escopo?: string[] | null): string[] {
  const areas = new Map<string, string>();
  for (const valor of [departamento, ...(escopo ?? [])]) {
    const area = valor?.trim() === TODAS_AS_AREAS || chaveNome(valor) === "SOCIO" ? TODAS_AS_AREAS : escritorioDaArea(valor);
    if (area && !areas.has(chaveNome(area))) areas.set(chaveNome(area), area);
  }
  return [...areas.values()];
}

/** Quem aparece nos campos de pessoa da publicação: `area` é o rótulo (ex.: "Trabalhista"); `nomes`, com a grafia do VIOS. */
export interface PessoasDaArea {
  area: string;
  nomes: string[];
}

/**
 * Usuários do VIOS que aparecem em Responsável e Revisor: os das áreas da publicação (escritório da fila e área
 * do processo; no ex-cliente, Operações Legais e a área do processo). Também aparecem quem vale para todas as
 * áreas (sócio patrimonial, escopo "*"), quem não tem área conhecida (fora do RH e de Usuários: não some sem
 * critério) e as pessoas da pasta (advogado e auxiliar). Null quando nenhum usuário é das áreas (ex.: Distressed
 * Deals sem colaborador ativo) ou a área é desconhecida: a lista fica inteira.
 */
export function pessoasDaArea(
  usuarios: OpcaoVios[],
  areasDe: Record<string, string[]>,
  areasDaPublicacao: (string | null | undefined)[],
  daPasta: (string | null | undefined)[] = []
): PessoasDaArea | null {
  const alvo = new Map<string, string>();
  for (const valor of areasDaPublicacao) {
    const area = escritorioDaArea(valor);
    if (area && !alvo.has(chaveNome(area))) alvo.set(chaveNome(area), area);
  }
  if (!alvo.size) return null;
  const areasDoUsuario = (nome: string) => (areasDe[chaveNome(nome)] ?? []).map(chaveNome);
  const ehDaArea = (nome: string) => areasDoUsuario(nome).some((area) => alvo.has(area));
  if (!usuarios.some((usuario) => ehDaArea(usuario.nome))) return null;
  const fixos = new Set(daPasta.map(chaveNome).filter(Boolean));
  const nomes = usuarios
    .filter((usuario) => {
      const areas = areasDoUsuario(usuario.nome);
      return !areas.length || areas.includes(TODAS_AS_AREAS) || ehDaArea(usuario.nome) || fixos.has(chaveNome(usuario.nome));
    })
    .map((usuario) => usuario.nome);
  return { area: [...alvo.values()].join(" e "), nomes };
}

/**
 * Pessoas de um campo de responsáveis como aparece nas telas: separadas por vírgula ou por " + " (no Protocolar o
 * fluxo junta o responsável e a pessoa fixa), sem repetir.
 */
export function nomesDasPessoas(texto: string | null | undefined): string[] {
  return separarNomes(String(texto ?? "").replace(/\s\+\s/g, ","));
}

/** Nomes separados por vírgula, sem repetir (a fila do robô usa o mesmo formato). */
export function separarNomes(texto: string | null | undefined): string[] {
  const vistos = new Set<string>();
  return String(texto ?? "")
    .split(",")
    .map((nome) => nome.trim())
    .filter((nome) => {
      const chave = chaveNome(nome);
      if (!chave || vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    });
}

/** Mesmas pessoas, sem olhar acento, maiúscula nem ordem. */
export function mesmasPessoas(a: string[], b: string[]): boolean {
  const chaves = (lista: string[]) => [...new Set(lista.map(chaveNome))].sort().join("|");
  return chaves(a) === chaves(b);
}

/**
 * Audiência da Trabalhista pelo nome do tipo no VIOS: AUDIÊNCIA UNA/INICIAL, AUDIÊNCIA DE JULGAMENTO e também AUD.
 * INSTRUÇÃO e AUD. CONCILIAÇÃO (pedido de 07/12/2026, 0010010-24: a AUD. INSTRUÇÃO não era reconhecida e foi sem o
 * revisor). A PERÍCIA e a SESSÃO DE JULGAMENTO não são audiência.
 */
export function ehAudienciaTrabalhista(tarefa: string | null | undefined, area: string | null | undefined): boolean {
  return chaveNome(area) === "TRABALHISTA" && /^AUD(IENCIA)?\b/.test(chaveNome(tarefa));
}

/** PERÍCIA da Trabalhista (o Compromisso só existe lá): como na audiência, vão as duas pessoas (pedido de 10/12/2026). */
export function ehPericiaTrabalhista(tarefa: string | null | undefined, area: string | null | undefined): boolean {
  return chaveNome(area) === "TRABALHISTA" && /^PERICIA\b/.test(chaveNome(tarefa));
}

/** Audiência ou perícia da Trabalhista: o revisor vai com o responsável e é obrigatório. */
function vaiComORevisorNaTrabalhista(tarefa: string | null | undefined, area: string | null | undefined): boolean {
  return ehAudienciaTrabalhista(tarefa, area) || ehPericiaTrabalhista(tarefa, area);
}

/**
 * O revisor fica na própria tarefa, junto com o responsável:
 * - SESSÃO DE JULGAMENTO: o fluxo dela não tem "2. REVISAR";
 * - audiência no Trabalhista (`ehAudienciaTrabalhista`): o advogado auxiliar vai à audiência
 *   (pedido de 12/11/2026: na 0012645-71 o robô deixou só a Pamela, sem a Lorena);
 * - perícia no Trabalhista (`ehPericiaTrabalhista`), pelo mesmo motivo (pedido de 10/12/2026: na 0010648-36 o robô
 *   deixou só a Vanessa, sem a Fernanda).
 * O Orquestra manda a decisão ao robô em `revisor_na_tarefa` (fila-vios.ts); o robô junta o revisor
 * (RPAS-BP vios/regras-fluxo.js, responsaveisDaTarefaLancada).
 */
export function revisorFicaNaTarefa(tarefa: string | null | undefined, area: string | null | undefined = null): boolean {
  if (chaveNome(tarefa) === "SESSAO DE JULGAMENTO") return true;
  return vaiComORevisorNaTrabalhista(tarefa, area);
}

/**
 * O revisor é obrigatório: no Prazo e na audiência ou perícia da Trabalhista, que vão para o advogado auxiliar junto
 * com o responsável (pedido de 07/12/2026: 11 de 70 audiências foram sem revisor e a Conferência pôs à mão em 7;
 * perícia em 10/12/2026: 4 de 9 foram sem revisor).
 */
export function revisorObrigatorio(etiqueta: string, tarefa: string | null | undefined, area: string | null | undefined): boolean {
  return etiqueta === "PRAZO" || (etiqueta === "COMPROMISSO" && vaiComORevisorNaTrabalhista(tarefa, area));
}

/** Área do catálogo do SAMA para a pasta: a área do processo no VIOS ou, sem ela, a do escritório. */
export function areaDoCatalogo(areaProcesso: string | null, escritorio: string | null, areasDisponiveis: string[]): string | null {
  const porChave = new Map(areasDisponiveis.map((area) => [chaveNome(area), area]));
  const candidatas = [areaProcesso, escritorio];
  for (const candidata of candidatas) {
    const area = candidata ? porChave.get(chaveNome(candidata)) : undefined;
    if (area) return area;
  }
  return null;
}

/**
 * Como o Prazo começa marcado na vistagem: na Insolvência, dias corridos (Lei 11.101, art. 189); nas outras áreas
 * (inclusive Cível | Insolvência), dias úteis. O jurídico pode trocar na tarefa.
 */
export function contagemPadraoDaArea(area: string | null | undefined): ContagemPrazo {
  return chaveNome(area) === "INSOLVENCIA" ? "corridos" : "uteis";
}

/**
 * Como o Prazo começa marcado na publicação: a contagem da área (`contagemPadraoDaArea`) ou, se a pasta tiver uma
 * etiqueta de dias corridos (RC-Insolvência), dias corridos em qualquer área. O jurídico pode trocar na tarefa.
 */
export function contagemPadraoDaPublicacao(area: string | null | undefined, etiquetas?: readonly string[] | null): ContagemPrazo {
  return pedeDiasCorridos(etiquetas) ? "corridos" : contagemPadraoDaArea(area);
}

/** Responsável sugerido: o advogado responsável da pasta, se for usuário do VIOS. */
export function responsavelSugerido(advogadoResponsavel: string | null, usuarios: OpcaoVios[]): OpcaoVios | null {
  const chave = chaveNome(advogadoResponsavel);
  if (!chave) return null;
  return usuarios.find((usuario) => chaveNome(usuario.nome) === chave) ?? null;
}

export function dataValida(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const data = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === iso;
}

/** HH:MM de 00:00 a 23:59. */
export function horaValida(hora: string | null | undefined): hora is string {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(hora ?? ""));
}

/** Hora final padrão do Compromisso: 1 hora depois da inicial, sem passar das 23:59 ("09:30" → "10:30"). */
export function horaFinalPadrao(hora: string | null | undefined): string {
  if (!horaValida(hora)) return "";
  const [h, m] = hora.split(":").map(Number);
  const minutos = Math.min(h * 60 + m + 60, 23 * 60 + 59);
  return `${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`;
}

/** AAAA-MM-DD → DD/MM/AAAA (contrato da fila do robô). */
export function paraDataVios(iso: string): string {
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

/** A partir desta hora (Brasília), nenhuma tarefa da vistagem fica para hoje: vai a partir do dia útil seguinte. */
export const HORA_LIMITE_DO_DIA = 18;

/** Hora de agora em São Paulo (0 a 23), no servidor e no navegador. */
export function horaEmSaoPaulo(agora: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }).format(agora));
}

/**
 * Primeiro dia que uma tarefa da vistagem pode ter (pedido de 13/11/2026): hoje; às 18h ou depois, o dia útil
 * seguinte. Depois do expediente ninguém faz mais nada no dia, e a Conferência só manda ao robô no próximo dia de
 * trabalho. Vale para as datas que o jurídico escolhe (a da tarefa e as do fluxo) e para o Enviar do Prazo; a data
 * fatal, que é do processo, não muda.
 */
export function primeiroDiaDaTarefa(hoje: string, hora: number, ehDiaUtil: (iso: string) => boolean): string {
  return hora >= HORA_LIMITE_DO_DIA ? somarDiasUteis(hoje, 1, ehDiaUtil) : hoje;
}

/**
 * O primeiro dia que a vistagem usou para as datas (`primeiroDiaDaTarefa` na hora em que a pessoa vistou): é dele que
 * contam as tarefas do fluxo que o VIOS contaria do dia do lançamento. Com a publicação vistada de novo, vale a última.
 * Null sem vistagem.
 */
export function primeiroDiaNaVistagem(
  publicacao: { vistadoEm?: string | null; revistadoEm?: string | null },
  ehDiaUtil: (iso: string) => boolean
): string | null {
  const vistada = publicacao.revistadoEm ?? publicacao.vistadoEm;
  if (!vistada) return null;
  const quando = new Date(vistada);
  return primeiroDiaDaTarefa(diaEmSaoPaulo(quando), horaEmSaoPaulo(quando), ehDiaUtil);
}

/** O aviso de quando já passou das 18h: as datas vão a partir do dia útil seguinte. */
export function avisoDepoisDoHorario(primeiroDia: string): string {
  return `Já passou das ${HORA_LIMITE_DO_DIA}h: a data tem de ser a partir de ${paraDataVios(primeiroDia)} (próximo dia útil).`;
}

/**
 * Avisos (não bloqueiam) sobre a data escolhida. Com o calendário (`ehDiaUtil`), avisa também o feriado: até
 * 25/11/2026 só o fim de semana aparecia, e uma data na segunda de Carnaval passava sem aviso.
 */
export function avisosDaData(iso: string, hoje: string, ehDiaUtil?: (iso: string) => boolean): string[] {
  if (!dataValida(iso)) return [];
  const avisos: string[] = [];
  if (iso < hoje) avisos.push("Data no passado.");
  const diaSemana = new Date(`${iso}T12:00:00Z`).getUTCDay();
  if (diaSemana === 0 || diaSemana === 6) avisos.push("Data cai em fim de semana.");
  else if (ehDiaUtil && !ehDiaUtil(iso)) avisos.push("Data cai em feriado.");
  return avisos;
}

/**
 * Primeiro dia que uma data da vistagem pode ter (pedido de 14/12/2026): a data da publicação. A publicação vistada na
 * véspera (o diário sai num dia e ela conta no seguinte) pode ter tarefa para o próprio dia da vistagem: vale o menor
 * dos dois. Sem a data da publicação, null (sem trava).
 */
export function limiteRetroativo(dataPublicacao: string | null | undefined, diaDaVistagem: string | null | undefined): string | null {
  if (!dataPublicacao || !dataValida(dataPublicacao)) return null;
  return diaDaVistagem && dataValida(diaDaVistagem) && diaDaVistagem < dataPublicacao ? diaDaVistagem : dataPublicacao;
}

/**
 * Trava da data retroativa (pedido de 14/12/2026): o texto do erro quando a data é de antes da publicação, ou null. Antes
 * só havia o aviso "Data no passado.", e a 0018917-20.2026.5.15.0000 foi vistada com a fatal em 03/02/2026 no lugar de 2027.
 */
export function problemaDataRetroativa(
  data: string | null | undefined,
  dataPublicacao: string | null | undefined,
  diaDaVistagem: string | null | undefined
): string | null {
  const limite = limiteRetroativo(dataPublicacao, diaDaVistagem);
  if (!limite || !data || !dataValida(data) || data >= limite) return null;
  return `${paraDataVios(data)} é antes da publicação (${paraDataVios(dataPublicacao as string)}). Confira o dia, o mês e o ano.`;
}

/**
 * Datas do fluxo que não podem ir ao VIOS como estão (bloqueiam a vistagem e a Conferência):
 * - um dia que não é útil (fim de semana ou feriado). O VIOS não guarda tarefa nesse dia e passa para o dia útil
 *   seguinte;
 * - 2. REVISAR ou 3. PROTOCOLAR depois da data fatal;
 * - data de antes da publicação (`retroativa`, `problemaDataRetroativa`).
 * Exemplo: 0056354-65, 25/11/2026, o 3. PROTOCOLAR pedido para 08/02/2027 (segunda de Carnaval) ficou em 10/02 no VIOS,
 * depois da fatal de 09/02. `curto` vai ao lado do campo; `texto`, com o caminho da tarefa, nas mensagens de erro.
 */
export function problemasDasDatasDoFluxo(
  fluxoDatas: readonly { caminho: readonly string[]; data?: string | null }[],
  contexto: { ehDiaUtil: (iso: string) => boolean; dataFatal?: string | null; retroativa?: (iso: string) => string | null }
): { caminho: readonly string[]; curto: string; texto: string }[] {
  const fatal = contexto.dataFatal && dataValida(contexto.dataFatal) ? contexto.dataFatal : null;
  return fluxoDatas.flatMap((item) => {
    const data = item.data;
    if (!data || !dataValida(data)) return [];
    const curtos: string[] = [];
    if (!contexto.ehDiaUtil(data)) {
      curtos.push(`não é dia útil (fim de semana ou feriado), e o VIOS passaria para ${paraDataVios(somarDiasUteis(data, 1, contexto.ehDiaUtil))}. Escolha um dia útil.`);
    }
    const retroativa = contexto.retroativa?.(data);
    if (retroativa) curtos.push(retroativa);
    const papel = papelNoFluxo(item.caminho[item.caminho.length - 1] ?? "");
    if (fatal && data > fatal && papel !== "responsavel") curtos.push(`fica depois da data fatal (${paraDataVios(fatal)}).`);
    return curtos.map((curto) => ({ caminho: item.caminho, curto, texto: `${item.caminho.join(" › ")} em ${paraDataVios(data)}: ${curto}` }));
  });
}

/**
 * Tipos de tarefa em que a Observação é obrigatória. Na CIÊNCIA NF ela vai para o VIOS como a justificativa de
 * não agendar nada (pedido de 09/11/2026). Recebe o nome como está no VIOS.
 */
export function observacaoObrigatoria(nomeDaTarefa: string | null | undefined): boolean {
  return chaveNome(nomeDaTarefa) === "CIENCIA NF";
}

/** Área Operações Legais (escritório da pasta ou área do catálogo, com os nomes do RH e do VIOS). */
export function ehOperacoesLegais(area: string | null | undefined): boolean {
  return chaveNome(escritorioDaArea(area)) === "OPERACOES LEGAIS";
}

/** Dias úteis da VERIFICAR RENÚNCIA da Operações Legais, contados do dia da vistagem (pedido de 18/11/2026). */
export const DIAS_DA_RENUNCIA = 2;

/**
 * VERIFICAR RENÚNCIA na Operações Legais (pedido de 18/11/2026): a data é sempre 2 dias úteis depois da vistagem, e a
 * tela não deixa mudar (o servidor grava a do dia em que vistou). O VIOS divide a tarefa entre as estagiárias.
 */
export function renunciaComDataFixa(nomeDaTarefa: string | null | undefined, area: string | null | undefined): boolean {
  return chaveNome(nomeDaTarefa) === "VERIFICAR RENUNCIA" && ehOperacoesLegais(area);
}

/** O que aparece no responsável da VERIFICAR RENÚNCIA pedida sem ninguém, até o robô trazer quem o VIOS pôs. */
export const RESPONSAVEL_PELO_VIOS = "O VIOS define";

/**
 * Tarefa pedida sem responsável (VERIFICAR RENÚNCIA da Operações Legais, pedido de 18/11/2026): o VIOS define, e a
 * Orquestra grava quem ele pôs quando o robô volta (`responsavelQueOViosPos`). Enquanto isso, as telas mostram
 * `RESPONSAVEL_PELO_VIOS`.
 */
export function responsavelFicaComOVios(tarefa: string | null | undefined, responsavel: string | null | undefined): boolean {
  return !String(responsavel ?? "").trim() && chaveNome(tarefa) === "VERIFICAR RENUNCIA";
}

/**
 * Data que o tipo de tarefa já traz ao ser escolhido. A CIÊNCIA NF vai para o dia útil seguinte ao da vistagem
 * (pedido de 11/11/2026; era o que o jurídico preenchia à mão), como o Inserir E-social. Na Operações Legais, a
 * VERIFICAR RENÚNCIA vai para 2 dias úteis depois (`renunciaComDataFixa`). Os outros tipos começam vazios (null).
 * Recebe o nome como está no VIOS e a área da publicação. `hoje` é o dia de trabalho da vistagem: às 18h ou depois, o
 * dia útil seguinte (`primeiroDiaDaTarefa`, pedido de 03/12/2026). A CIÊNCIA NF vistada às 19h de 02/12 vai para 04/12.
 * O recesso de fim de ano conta como feriado (`calendarioDasTarefas`).
 */
export function dataPadraoDaTarefa(
  nomeDaTarefa: string | null | undefined,
  hoje: string,
  ehDiaUtil: (iso: string) => boolean,
  area: string | null = null
): string | null {
  const ehDiaDeTarefa = calendarioDasTarefas(ehDiaUtil);
  if (renunciaComDataFixa(nomeDaTarefa, area)) return somarDiasUteis(hoje, DIAS_DA_RENUNCIA, ehDiaDeTarefa);
  return chaveNome(nomeDaTarefa) === "CIENCIA NF" ? somarDiasUteis(hoje, 1, ehDiaDeTarefa) : null;
}

/**
 * Tipos de tarefa em que a data limite do VIOS pode ser diferente da data para conclusão. Na SESSÃO DE JULGAMENTO a
 * sessão é num dia e o prazo da tarefa pode ir além (pedido de 09/11/2026); começa igual e a pessoa ajusta. Nos outros
 * tipos a data limite é a própria data. Recebe o nome como está no VIOS.
 */
export function pedeDataLimite(nomeDaTarefa: string | null | undefined): boolean {
  return chaveNome(nomeDaTarefa) === "SESSAO DE JULGAMENTO";
}

/** Data limite que vai para o VIOS: a pedida, se for válida e não antes da data; senão, a própria data. */
export function dataLimiteDaTarefa(nomeDaTarefa: string | null | undefined, data: string, pedida: string | null | undefined): string | null {
  if (!pedeDataLimite(nomeDaTarefa) || !dataValida(data)) return null;
  const limite = pedida?.trim() || "";
  return dataValida(limite) && limite >= data ? limite : data;
}

/**
 * Confere a vistagem antes de gravar: ao menos uma tarefa; cada uma com etiqueta,
 * tarefa da lista travada, data válida e responsável/revisor entre os usuários do VIOS
 * (revisor obrigatório no Prazo, opcional no Compromisso e ignorado na Providência).
 */
export function validarAgendamentos(
  entradas: AgendamentoEntrada[],
  contexto: {
    tarefas: Record<EtiquetaAgendamento, OpcaoTarefa[]>;
    usuarios: OpcaoVios[];
    ehDiaUtil: (iso: string) => boolean;
    /**
     * Dia em que o VIOS deixa uma tarefa deste processo: o calendário acima mais os feriados do VIOS que valem para o
     * processo (UF e tribunal). Trava as datas do fluxo; sem ele, vale `ehDiaUtil`.
     */
    ehDiaDoVios?: (iso: string) => boolean;
    /**
     * Problema da data fatal no tribunal do processo: num dia sem expediente (07 ou 08/12/2026 no TJSP), a fatal não
     * grava e o texto diz a data que vale (`avisoDaFatal`, regra de 27/11/2026). Null: a fatal pode ficar.
     */
    problemaDaFatal?: (fatal: string) => string | null;
    /** Data de antes da publicação: o texto do erro (`problemaDataRetroativa`, pedido de 14/12/2026). Null: pode ficar. */
    retroativa?: (data: string) => string | null;
    /**
     * Cadeia do fluxo do VIOS para o tipo de tarefa (null: o VIOS não cria Protocolar). Recebe o prazo marcado: a regra
     * da insolvência antecipa o Enviar com 10 dias ou mais e o adia no prazo curto, com menos de 10 (`fluxoDoPrazo`).
     */
    cadeiaDaTarefa: (tarefaId: string, prazo: { dataFatal: string | null; diasPrazo: number | null }) => CadeiaDoPrazo | null;
    /** Tarefas que o fluxo do tipo cria junto (chaveDoCaminho), para aceitar só datas delas. */
    caminhosDaTarefa?: (tarefaId: string) => Set<string>;
    /** Tarefa de Prazo sem prazo próprio no VIOS (a SENTENÇA): vai com a data dela, sem fatal. */
    semPrazoProprio?: (tarefaId: string) => boolean;
    /** Dia da vistagem: o Enviar do Prazo nunca fica antes dele (prazo curto aperta a cadeia). */
    hoje?: string;
    /**
     * Já passou das 18h: as datas que o jurídico escolhe (a da tarefa e as do fluxo) têm de ser a partir deste dia, o
     * útil seguinte (`primeiroDiaDaTarefa`). Só a vistagem do jurídico passa; a Conferência ajusta sem essa trava.
     */
    depoisDoHorario?: string | null;
    /**
     * Exige a Observação nos tipos que pedem (CIÊNCIA NF). Padrão: sim. A Conferência desliga: ali só se ajusta data
     * e pessoas, e uma tarefa vistada antes da regra não pode ficar sem ajuste.
     */
    exigirObservacao?: boolean;
    /**
     * Área da publicação (escritório da pasta ou área do catálogo). Na Operações Legais, a VERIFICAR RENÚNCIA vai sem
     * responsável: o VIOS define e divide entre as estagiárias (`renunciaComDataFixa`, pedido de 18/11/2026).
     */
    area?: string | null;
  }
): { ok: true; itens: AgendamentoValidado[] } | { ok: false; erros: string[] } {
  const erros: string[] = [];
  if (!entradas.length) erros.push("Vincule ao menos uma tarefa à publicação.");
  if (entradas.length > MAX_AGENDAMENTOS) erros.push(`No máximo ${MAX_AGENDAMENTOS} tarefas por publicação.`);
  const usuarioPorChave = new Map(contexto.usuarios.map((usuario) => [chaveNome(usuario.nome), usuario]));

  const itens = entradas.map((entrada, indice): AgendamentoValidado | null => {
    const n = `Tarefa ${indice + 1}`;
    if (!ETIQUETAS_AGENDAMENTO.includes(entrada.etiqueta)) {
      erros.push(`${n}: escolha Prazo, Providência ou Compromisso.`);
      return null;
    }
    const opcoes = contexto.tarefas[entrada.etiqueta];
    const tarefa = entrada.tarefaId
      ? opcoes.find((opcao) => opcao.id === entrada.tarefaId)
      : opcoes.find((opcao) => chaveNome(opcao.nome) === chaveNome(entrada.tarefa));
    if (!tarefa) erros.push(`${n}: escolha uma tarefa da lista.`);
    const prazo = entrada.etiqueta === "PRAZO";
    const semFatal = prazo && Boolean(tarefa && contexto.semPrazoProprio?.(tarefa.id));
    const fatalPedida = prazo && entrada.dataFatal && dataValida(entrada.dataFatal) ? entrada.dataFatal : null;
    const fatal = semFatal ? null : fatalPedida;
    // No Prazo, o VIOS recebe o Enviar e cria sozinho o Revisar e o Protocolar conforme o
    // fluxo do tipo de tarefa. Recalculado aqui; não vem da tela. Sem prazo próprio, vale a data da tela
    // (ou, de uma aba aberta antes desta versão, o Enviar da fatal que ela ainda pede).
    const data =
      prazo && !(semFatal && entrada.data)
        ? fatalPedida && tarefa
          ? datasDoPrazo(
              fatalPedida,
              contexto.ehDiaUtil,
              contexto.cadeiaDaTarefa(tarefa.id, {
                dataFatal: fatalPedida,
                diasPrazo: Number.isInteger(entrada.diasPrazo) && (entrada.diasPrazo ?? 0) > 0 ? (entrada.diasPrazo as number) : null,
              }),
              contexto.hoje ?? null
            ).enviar
          : ""
        : entrada.data;
    if (prazo && !semFatal && !fatal) erros.push(`${n}: escolha a data fatal do prazo.`);
    const problemaDaFatal = fatal ? contexto.problemaDaFatal?.(fatal) ?? null : null;
    if (problemaDaFatal) erros.push(`${n}: ${problemaDaFatal}`);
    // Nada fica para antes da publicação: a fatal (o Enviar sai dela) ou, sem fatal, a data escolhida.
    const retroativa = contexto.retroativa?.(fatal ?? data) ?? null;
    if (retroativa) erros.push(`${n}: a ${fatal ? "data fatal" : "data"} ${retroativa}`);
    if ((!prazo || semFatal) && !dataValida(data)) erros.push(`${n}: escolha a data no calendário.`);
    // Depois das 18h, a data escolhida não fica para hoje (o Enviar do Prazo já vem do `hoje`, que é o dia seguinte).
    const depois = contexto.depoisDoHorario;
    if (depois && (!prazo || semFatal) && dataValida(data) && data < depois) erros.push(`${n}: ${avisoDepoisDoHorario(depois)}`);
    // Audiência, perícia, sessão…: o horário vai junto para o VIOS.
    const compromisso = entrada.etiqueta === "COMPROMISSO";
    const hora = compromisso && horaValida(entrada.hora?.trim()) ? (entrada.hora as string).trim() : null;
    if (compromisso && !hora) erros.push(`${n}: informe o horário do compromisso.`);
    // Hora final: a escolhida (depois da inicial) ou 1 hora depois; sem ela o VIOS grava 00:00 (CI 934918).
    const horaFimPedida = entrada.horaFim?.trim() || "";
    if (compromisso && hora && horaFimPedida && (!horaValida(horaFimPedida) || horaFimPedida <= hora)) {
      erros.push(`${n}: a hora final tem de ser depois da hora do compromisso.`);
    }
    const horaFim = compromisso && hora ? (horaValida(horaFimPedida) && horaFimPedida > hora ? horaFimPedida : horaFinalPadrao(hora)) : null;
    // SESSÃO DE JULGAMENTO: a data limite pode ir além da data para conclusão, nunca antes dela.
    const nomeVios = tarefa?.nomeVios ?? tarefa?.nome ?? null;
    const limitePedido = entrada.dataLimite?.trim() || "";
    if (pedeDataLimite(nomeVios) && limitePedido && dataValida(data) && (!dataValida(limitePedido) || limitePedido < data)) {
      erros.push(`${n}: a data limite tem de ser a data para conclusão ou depois.`);
    }
    const dataLimite = dataLimiteDaTarefa(nomeVios, data, limitePedido);
    // Pode haver mais de um responsável (ex.: tipos com responsáveis fixos no VIOS), separados por vírgula. Na
    // VERIFICAR RENÚNCIA da Operações Legais não vai ninguém: o VIOS define e divide entre as estagiárias.
    const peloVios = renunciaComDataFixa(nomeVios, contexto.area);
    const nomesResponsaveis = peloVios ? [] : separarNomes(entrada.responsavel);
    const encontrados = nomesResponsaveis.map((nome) => usuarioPorChave.get(chaveNome(nome)));
    const responsavel = peloVios ? [] : nomesResponsaveis.length && encontrados.every(Boolean) ? (encontrados as OpcaoVios[]) : null;
    if (!responsavel) erros.push(`${n}: escolha o responsável na lista de usuários do VIOS.`);
    // Providência não tem revisor: nenhum tipo de Providência cria 2. REVISAR no VIOS (conferido em 05/11/2026).
    const comRevisor = entrada.etiqueta !== "PROVIDENCIA";
    const revisor = comRevisor && entrada.revisor?.trim() ? usuarioPorChave.get(chaveNome(entrada.revisor)) : null;
    if (comRevisor && entrada.revisor?.trim() && !revisor) erros.push(`${n}: escolha o revisor na lista de usuários do VIOS.`);
    if (prazo && !entrada.revisor?.trim()) erros.push(`${n}: no Prazo o revisor é obrigatório.`);
    // Audiência e perícia da Trabalhista: o revisor vai com o responsável (pedidos de 07/12 e 10/12/2026).
    const revisorNaAudiencia = compromisso && Boolean(tarefa) && revisorObrigatorio(entrada.etiqueta, nomeVios, contexto.area);
    if (revisorNaAudiencia && !entrada.revisor?.trim()) {
      erros.push(`${n}: na ${ehPericiaTrabalhista(nomeVios, contexto.area) ? "perícia" : "audiência"} da Trabalhista o revisor é obrigatório (vai com o responsável).`);
    }
    // Observação: vai na descrição da tarefa no VIOS, abaixo da data da publicação; na CIÊNCIA NF, é a justificativa e é obrigatória.
    const observacao = entrada.observacao?.trim() || null;
    if (observacao && observacao.length > MAX_OBSERVACAO) erros.push(`${n}: observação com mais de ${MAX_OBSERVACAO} caracteres.`);
    const pedeObservacao = Boolean(tarefa) && contexto.exigirObservacao !== false && observacaoObrigatoria(tarefa?.nomeVios ?? tarefa?.nome);
    if (pedeObservacao && !observacao) erros.push(`${n}: na CIÊNCIA NF a observação é obrigatória (vai como justificativa no VIOS).`);
    const diasPrazo = prazo && !semFatal && Number.isInteger(entrada.diasPrazo) && (entrada.diasPrazo ?? 0) > 0 ? (entrada.diasPrazo as number) : null;
    const contagemPrazo = diasPrazo ? CONTAGENS_PRAZO.find((contagem) => contagem === entrada.contagemPrazo) ?? null : null;
    if (diasPrazo && !contagemPrazo) erros.push(`${n}: escolha se o prazo é em dias úteis ou corridos.`);
    const origemPrazo = fatal ? origemDoPrazo(entrada.origemPrazo, diasPrazo) : null;
    // O que a pessoa mudou no fluxo do VIOS: só de tarefas que o fluxo do tipo cria, com data válida e/ou
    // responsáveis da lista de usuários do VIOS (com o nome como está no VIOS, que o robô procura).
    let pessoaForaDoVios = false;
    const fluxoDatas = (Array.isArray(entrada.fluxoDatas) ? entrada.fluxoDatas : [])
      .filter(
        (item) =>
          Array.isArray(item?.caminho) &&
          item.caminho.length > 0 &&
          item.caminho.length <= 5 &&
          item.caminho.every((parte) => typeof parte === "string" && parte.trim() && parte.length <= 200)
      )
      .slice(0, MAX_DATAS_DO_FLUXO)
      .flatMap((item): DataDoFluxo[] => {
        const dataDoFluxo = item.data && dataValida(String(item.data)) ? item.data : null;
        const pedidos = (Array.isArray(item.responsaveis) ? item.responsaveis : [])
          .filter((nome): nome is string => typeof nome === "string" && Boolean(nome.trim()))
          .slice(0, MAX_RESPONSAVEIS_DO_FLUXO)
          .map((nome) => usuarioPorChave.get(chaveNome(nome)));
        if (pedidos.some((usuario) => !usuario)) pessoaForaDoVios = true;
        const responsaveis = [...new Set(pedidos.flatMap((usuario) => (usuario ? [usuario.nome] : [])))];
        if (!dataDoFluxo && !responsaveis.length) return [];
        return [
          {
            caminho: item.caminho.map((parte) => parte.trim()),
            ...(dataDoFluxo ? { data: dataDoFluxo } : {}),
            ...(responsaveis.length ? { responsaveis } : {}),
          },
        ];
      });
    if (pessoaForaDoVios) erros.push(`${n}: escolha os responsáveis das tarefas do fluxo na lista de usuários do VIOS.`);
    for (const problema of problemasDasDatasDoFluxo(fluxoDatas, {
      ehDiaUtil: contexto.ehDiaDoVios ?? contexto.ehDiaUtil,
      dataFatal: fatal,
      retroativa: contexto.retroativa,
    })) {
      erros.push(`${n}: ${problema.texto}`);
    }
    if (depois && fluxoDatas.some((item) => item.data && item.data < depois)) {
      erros.push(`${n}, Fluxo das tarefas: ${avisoDepoisDoHorario(depois)}`);
    }
    const caminhos = tarefa && contexto.caminhosDaTarefa ? contexto.caminhosDaTarefa(tarefa.id) : null;
    if (caminhos && fluxoDatas.some((item) => !caminhos.has(chaveDoCaminho(item.caminho)))) {
      erros.push(`${n}: há data ou responsável de tarefa do fluxo que esse tipo não cria no VIOS; confira o Fluxo das tarefas.`);
    }
    if (
      !tarefa ||
      !responsavel ||
      !dataValida(data) ||
      (prazo && !revisor) ||
      (revisorNaAudiencia && !revisor) ||
      (compromisso && !hora) ||
      (diasPrazo && !contagemPrazo) ||
      (pedeObservacao && !observacao)
    ) {
      return null;
    }
    return {
      etiqueta: entrada.etiqueta,
      tarefa: tarefa.nomeVios ?? tarefa.nome,
      tarefaId: tarefa.id,
      data,
      dataFatal: fatal,
      diasPrazo,
      contagemPrazo,
      origemPrazo,
      hora,
      horaFim,
      dataLimite,
      responsavel: responsavel.map((usuario) => usuario.nome).join(", "),
      responsavelId: responsavel.map((usuario) => usuario.id).join(","),
      revisor: revisor?.nome ?? null,
      revisorId: revisor?.id ?? null,
      observacao,
      fluxoDatas,
    };
  });

  // COMPROVAR PAGAMENTO recorrente: mais uma tarefa para cada mês seguinte pedido, com a fatal dele.
  const comRepeticoes = itens.flatMap((item, indice) => {
    if (!item) return [null];
    const pedidas = Array.isArray(entradas[indice].repeticoes) ? (entradas[indice].repeticoes as RepeticaoPedida[]) : [];
    if (!pedidas.length || item.etiqueta !== "PRAZO" || !item.dataFatal || !repeteTodoMes(item.tarefa)) return [item];
    const problema = problemaNaRecorrencia(item.dataFatal, pedidas);
    if (problema) {
      erros.push(`Tarefa ${indice + 1}: ${problema}`);
      return [null];
    }
    return repeticoesDoPrazo(item, pedidas, contexto);
  });
  if (comRepeticoes.length > MAX_AGENDAMENTOS && entradas.length <= MAX_AGENDAMENTOS) {
    erros.push(`No máximo ${MAX_AGENDAMENTOS} tarefas por publicação, contando as repetições mensais (são ${comRepeticoes.length}).`);
  }
  if (erros.length) return { ok: false, erros };
  return { ok: true, itens: comRepeticoes as AgendamentoValidado[] };
}

/** Tipos de Prazo que podem ir ao VIOS todo mês (`repeticao-mensal.ts`). Recebe o nome como está no VIOS. */
export function repeteTodoMes(nomeDaTarefa: string | null | undefined): boolean {
  return chaveNome(nomeDaTarefa) === "COMPROVAR PAGAMENTO";
}

/** A observação com "Repetição mensal: k de N." no fim, no lugar da que já houver (vistagem alterada e repetida de novo). */
export function observacaoDaRepeticao(observacao: string | null, vez: number, vezes: number): string {
  const sem = (observacao ?? "")
    .split("\n")
    .filter((linha) => !/^Repetição mensal: \d+ de \d+\.$/.test(linha.trim()))
    .join("\n")
    .trim();
  return [sem, textoDaRepeticao(vez, vezes)].filter(Boolean).join("\n");
}

/**
 * O que impede gravar os meses seguintes da recorrência: data que falta ou inválida, antes (ou no dia) da primeira fatal,
 * ou repetida. Null quando estão certos.
 */
export function problemaNaRecorrencia(primeira: string, pedidas: readonly (RepeticaoPedida | null | undefined)[]): string | null {
  const fatais = pedidas.map((pedida) => (typeof pedida?.fatal === "string" ? pedida.fatal.trim() : ""));
  if (fatais.some((fatal) => !dataValida(fatal))) return "escolha a data fatal de cada mês da recorrência.";
  if (fatais.some((fatal) => fatal <= primeira)) return "as datas da recorrência têm de ser depois da primeira fatal.";
  if (new Set(fatais).size !== fatais.length) return "há datas repetidas na recorrência.";
  return null;
}

/**
 * As tarefas do Prazo recorrente, a primeira inclusive, em ordem de data: cada mês com a fatal pedida e o Enviar pela
 * regra do fluxo, como numa fatal escolhida no calendário. A origem da fatal é a repetição mensal ou, na data mudada pela
 * pessoa, o calendário. As datas do fluxo que o jurídico mudou valem só para a primeira (nas outras, o VIOS conta pela
 * fatal de cada mês); os responsáveis escolhidos no fluxo valem para todas. O INFORMAR CLIENTE + INTERESSE RECURSAL +
 * GUIA de cada parcela vai 5 dias úteis antes do Enviar dela (`comInformarAntesDoEnviar`).
 */
function repeticoesDoPrazo(
  primeiro: AgendamentoValidado,
  pedidas: readonly RepeticaoPedida[],
  contexto: Pick<Parameters<typeof validarAgendamentos>[1], "ehDiaUtil" | "ehDiaDoVios" | "cadeiaDaTarefa" | "caminhosDaTarefa" | "hoje" | "depoisDoHorario">
): AgendamentoValidado[] {
  const vezes = pedidas.length + 1;
  const fluxoSemDatas = primeiro.fluxoDatas.flatMap((item) => (item.responsaveis?.length ? [{ caminho: item.caminho, responsaveis: item.responsaveis }] : []));
  const seguintes = [...pedidas]
    .map((pedida) => ({ fatal: pedida.fatal.trim(), editada: pedida.editada === true }))
    .sort((a, b) => a.fatal.localeCompare(b.fatal))
    .map(({ fatal, editada }, indice): AgendamentoValidado => {
      const cadeia = contexto.cadeiaDaTarefa(primeiro.tarefaId, { dataFatal: fatal, diasPrazo: null });
      const data = datasDoPrazo(fatal, contexto.ehDiaUtil, cadeia, contexto.hoje ?? null).enviar;
      return {
        ...primeiro,
        data,
        dataFatal: fatal,
        diasPrazo: null,
        contagemPrazo: null,
        origemPrazo: editada ? "calendario" : "repeticao",
        observacao: observacaoDaRepeticao(primeiro.observacao, indice + 2, vezes),
        fluxoDatas: comInformarAntesDoEnviar(fluxoSemDatas, primeiro.tarefaId, data, contexto),
      };
    });
  return [
    {
      ...primeiro,
      observacao: observacaoDaRepeticao(primeiro.observacao, 1, vezes),
      fluxoDatas: comInformarAntesDoEnviar(primeiro.fluxoDatas, primeiro.tarefaId, primeiro.data, contexto),
    },
    ...seguintes,
  ];
}

/** A tarefa do fluxo do COMPROVAR PAGAMENTO que avisa o cliente da parcela. */
export const INFORMAR_DA_PARCELA = "INFORMAR CLIENTE + INTERESSE RECURSAL + GUIA";
/** Quantos dias úteis antes do Enviar da parcela vai o INFORMAR (pedido da equipe, 02/12/2026; o VIOS punha em D+1). */
export const DIAS_UTEIS_INFORMAR_ANTES_DO_ENVIAR = 5;

/**
 * Na repetição mensal, o INFORMAR CLIENTE + INTERESSE RECURSAL + GUIA de cada parcela vai 5 dias úteis antes do Enviar
 * dela (no calendário do VIOS para o processo). Data que o jurídico já escolheu para ele fica. Nunca antes de hoje (nem
 * do dia útil seguinte, depois das 18h); se nem assim fica antes do Enviar, vai a do VIOS. Só quando o fluxo do tipo cria
 * essa tarefa.
 */
export function comInformarAntesDoEnviar(
  fluxo: DataDoFluxo[],
  tarefaId: string,
  enviar: string,
  contexto: Pick<Parameters<typeof validarAgendamentos>[1], "ehDiaUtil" | "ehDiaDoVios" | "caminhosDaTarefa" | "hoje" | "depoisDoHorario">
): DataDoFluxo[] {
  const caminho = [INFORMAR_DA_PARCELA];
  const chave = chaveDoCaminho(caminho);
  if (!dataValida(enviar) || (contexto.caminhosDaTarefa && !contexto.caminhosDaTarefa(tarefaId).has(chave))) return fluxo;
  const atual = fluxo.find((item) => chaveDoCaminho(item.caminho) === chave);
  if (atual?.data) return fluxo;
  const ehDia = calendarioDasTarefas(contexto.ehDiaDoVios ?? contexto.ehDiaUtil);
  let data = somarDiasUteis(enviar, -DIAS_UTEIS_INFORMAR_ANTES_DO_ENVIAR, ehDia);
  const minimo = [contexto.hoje, contexto.depoisDoHorario].filter((d): d is string => Boolean(d)).sort().at(-1);
  if (minimo && data < minimo) data = ehDia(minimo) ? minimo : somarDiasUteis(minimo, 1, ehDia);
  if (data >= enviar) return fluxo;
  return atual ? fluxo.map((item) => (item === atual ? { ...item, data } : item)) : [...fluxo, { caminho, data }];
}

/** Referência curta da publicação (só para a linha da fila do robô, não vai para a tarefa). */
export function referenciaDaPublicacao(publicacao: {
  dataPublicacao: string | null;
  tribunal: string | null;
  numeroProcesso: string | null;
  djenIdComunicacao: number | null;
}): string {
  return [
    publicacao.dataPublicacao ? `Publicação de ${paraDataVios(publicacao.dataPublicacao)}` : "Publicação",
    publicacao.tribunal,
    publicacao.numeroProcesso ? `Processo ${publicacao.numeroProcesso}` : null,
    publicacao.djenIdComunicacao ? `ID comunicação ${publicacao.djenIdComunicacao}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Descrição da tarefa no VIOS: "Publicação de dd/mm/aaaa" e, se houver, a observação do vistador.
 * O teor não vai: lançada na publicação, o próprio VIOS junta o texto da intimação.
 */
export function montarObservacaoVios(dataPublicacao: string | null | undefined, observacao: string | null): string {
  const cabecalho = dataPublicacao ? `Publicação de ${paraDataVios(dataPublicacao)}` : "Publicação";
  const texto = observacao?.trim();
  return texto ? `${cabecalho}\n${texto}` : cabecalho;
}

/** Atalhos de dias do Prazo: o Trabalhista tem também 8 e 16 dias. */
export function atalhosDePrazo(areaDoCatalogo: string | null | undefined): readonly number[] {
  return chaveNome(areaDoCatalogo) === "TRABALHISTA" ? DIAS_PRAZO_TRABALHISTA : DIAS_PRAZO;
}

/** Sigla do VIOS a partir do nome (ex.: "Fernanda Voltarelli Arnoni" → "FVA"), com e sem preposições. */
export function siglasDoNome(nome: string): string[] {
  const palavras = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\(.*?\)/g, "")
    .split(/\s+/)
    .filter(Boolean);
  const sigla = (lista: string[]) => lista.map((palavra) => palavra[0].toUpperCase()).join("");
  return [...new Set([sigla(palavras.filter((p) => !/^(de|da|do|das|dos|e)$/i.test(p))), sigla(palavras)])];
}

/** Usuário do VIOS cuja sigla é a do auxiliar da pasta; null se não houver ou se for ambígua. */
export function usuarioPorSigla(sigla: string | null, usuarios: OpcaoVios[]): OpcaoVios | null {
  const alvo = sigla?.trim().toUpperCase();
  if (!alvo) return null;
  const candidatos = usuarios.filter((usuario) => siglasDoNome(usuario.nome).includes(alvo));
  return candidatos.length === 1 ? candidatos[0] : null;
}
