import { chaveNome } from "@/lib/vistagem/agendamento";
import { PROTOCOLAR, REVISAR, etapasDoFluxo, type TarefaVios } from "./montar";

/**
 * Gestão de Prazos › Redistribuições (14/12/2026): a planilha "REDISTRIBUIÇÕES E ORIENTAÇÕES" da Insolvência, com os três
 * quadros dela: as trocas de responsável e data, as tarefas de 24 horas com as orientações e o que está pronto para revisão.
 */

export type TipoDeEtapa = "ENVIAR" | "REVISAR";
export type SituacaoNoVios = "pendente" | "enviado" | "ok" | "erro" | "desfeita";
/** manual: a pessoa troca no VIOS; simular: o robô preenche e não grava; gravar: o robô troca. */
export type ModoDoRobo = "manual" | "simular" | "gravar";

export interface Redistribuicao {
  id: string;
  dia: string;
  ci: string;
  tipo: TipoDeEtapa;
  cnj: string | null;
  area: string | null;
  carteira: string | null;
  tarefa: string | null;
  dataTarefa: string;
  protocolarCi: string | null;
  protocolarEm: string | null;
  responsavel: string;
  novoResponsavel: string | null;
  novaData: string | null;
  vios: SituacaoNoVios;
  viosPor: string | null;
  viosEm: string | null;
  viosDetalhe: string | null;
  pedidoPor: string;
  criadoEm: string;
}

export type QuadroOrientacao = "24h" | "revisao";

export interface Orientacao {
  id: string;
  dia: string;
  quadro: QuadroOrientacao;
  ci: string;
  dataTarefa: string;
  cnj: string | null;
  area: string | null;
  carteira: string | null;
  tarefa: string | null;
  etapa: string | null;
  responsaveis: string[];
  protocolarEm: string | null;
  viosSituacao: string | null;
  viosData: string | null;
  viosConcluidaEm: string | null;
  status: string | null;
  observacao: string | null;
  incluidaPor: string | null;
  removida: boolean;
  atualizadoPor: string | null;
  atualizadoEm: string | null;
}

/** Tarefa que pode ser redistribuída: o Enviar ou o Revisar aberto de um fluxo com o Protocolar aberto. */
export interface Candidata {
  ci: string;
  tipo: TipoDeEtapa;
  ciProcesso: string | null;
  cnj: string | null;
  area: string | null;
  carteira: string | null;
  tarefa: string | null;
  data: string;
  protocolarCi: string;
  protocolarEm: string;
  responsaveis: string[];
}

export interface DiaDeRedistribuicoes {
  dia: string;
  hoje: string;
  dias: string[];
  redistribuicoes: Redistribuicao[];
  orientacoes: Orientacao[];
  viosLidoEm: string | null;
  pessoas: string[];
  fotos: Record<string, string>;
  eu: string;
  /** Redistribui e confere com o VIOS. */
  acompanha: boolean;
  robo: ModoDoRobo;
}

/** O que a tela manda para cada tarefa redistribuída. */
export interface PedidoDeRedistribuicao {
  ci: string;
  /** Quem sai, quando a tarefa tem mais de um responsável. */
  responsavel: string;
  novoResponsavel: string | null;
  novaData: string | null;
}

/** Os status que a equipe escrevia na planilha, sem as variações. O nome de quem valida vai na observação. */
export const OPCOES_STATUS: { valor: string; rotulo: string; final?: boolean }[] = [
  { valor: "pendente", rotulo: "Pendente" },
  { valor: "pendente_validacao", rotulo: "Pendente validação" },
  { valor: "pendente_email", rotulo: "Pendente validação de e-mail" },
  { valor: "pendente_cliente", rotulo: "Pendente retorno do cliente" },
  { valor: "pendente_baixa", rotulo: "Pendente dar baixa" },
  { valor: "verificar_reagendamento", rotulo: "Verificar reagendamento" },
  { valor: "aprovar_cancelamento", rotulo: "Pendente aprovação do cancelamento" },
  { valor: "cancelar_revisar", rotulo: "Pendente cancelamento do Revisar" },
  { valor: "cancelar_enviar", rotulo: "Pendente cancelamento do Enviar" },
  { valor: "cancelar_fluxo", rotulo: "Pendente cancelamento do fluxo" },
  { valor: "feito", rotulo: "Feito", final: true },
  { valor: "reagendado", rotulo: "Reagendado", final: true },
  { valor: "cancelado", rotulo: "Cancelado", final: true },
];

export const OPCOES_REVISAO: typeof OPCOES_STATUS = [
  { valor: "revisado", rotulo: "Revisado", final: true },
  { valor: "reagendado", rotulo: "Reagendado", final: true },
];

export const opcoesDoQuadro = (quadro: QuadroOrientacao) => (quadro === "24h" ? OPCOES_STATUS : OPCOES_REVISAO);

/** Feito, reagendado, cancelado ou com baixa no VIOS: não cobra mais ninguém. */
export function resolvida(o: Pick<Orientacao, "quadro" | "status" | "viosSituacao">): boolean {
  if (o.viosSituacao === "Concluída" || o.viosSituacao === "Cancelada") return true;
  return opcoesDoQuadro(o.quadro).some((s) => s.final && s.valor === o.status);
}

/** O status que a linha mostra: o que a equipe marcou ou, em branco, o que o VIOS já diz. */
export function rotuloDoStatus(o: Pick<Orientacao, "quadro" | "status" | "viosSituacao">): string {
  const marcado = opcoesDoQuadro(o.quadro).find((s) => s.valor === o.status);
  if (marcado) return marcado.rotulo;
  if (o.viosSituacao === "Cancelada") return "Cancelada no VIOS";
  if (o.viosSituacao === "Concluída") return o.quadro === "24h" ? "Feito" : "Revisado";
  return o.quadro === "24h" ? "" : "Disponível para revisão";
}

/** As tarefas de 24 horas que a planilha trazia. "INFORMAR CLIENTE" sozinho não está entre elas. */
export const TAREFAS_24H = [
  "1. CIÊNCIA DOS AGENDAMENTOS",
  "INFORMAR CLIENTE + INTERESSE RECURSAL + GUIA",
  "INFORMAR CLIENTE + SUBSÍDIOS DE PENHORA",
  "SUBSÍDIOS / PROCURAÇÃO",
  "SUBSÍDIOS E PROCURAÇÃO + QUESTIONAR PGTO DÍVIDA",
] as const;

/** Revisões com Protocolar mais longe que isto só entram quando chegarem perto. */
export const DIAS_DA_REVISAO = 15;

/** Colunas do VIOS de uma linha de `gestao_orientacoes`. */
export interface LinhaOrientacao {
  ci: string;
  ci_processo: string | null;
  cnj: string | null;
  area: string | null;
  carteira: string | null;
  tarefa: string | null;
  etapa: string | null;
  responsaveis: string[];
  protocolar_em: string | null;
  vios_situacao: string | null;
  vios_data: string | null;
  vios_concluida_em: string | null;
}

/** As CIs que podem ser o Revisar e o Protocolar de uma tarefa. */
export function cisSeguintes(ci: string): string[] {
  const n = Number(ci);
  return Number.isSafeInteger(n) && n > 0 ? [n + 1, n + 2, n + 3].map(String) : [];
}

/** O Protocolar do mesmo fluxo de um Enviar ou Revisar. */
export function protocolarDe(t: TarefaVios, porCi: ReadonlyMap<string, TarefaVios>): TarefaVios | null {
  const peca = t.tarefa === REVISAR ? t.tarefa_pai : t.tarefa;
  for (const ci of cisSeguintes(t.ci)) {
    const p = porCi.get(ci);
    if (p && p.tarefa === PROTOCOLAR && p.tarefa_pai === peca && p.ci_do_processo === t.ci_do_processo) return p;
  }
  return null;
}

export function linhaDaOrientacao(t: TarefaVios, porCi: ReadonlyMap<string, TarefaVios>): LinhaOrientacao {
  const protocolar = t.tarefa === PROTOCOLAR ? t : protocolarDe(t, porCi);
  const doFluxo = t.tarefa === REVISAR || t.tarefa === PROTOCOLAR;
  return {
    ci: t.ci,
    ci_processo: t.ci_do_processo,
    cnj: t.nro_cnj,
    area: t.area_do_processo,
    carteira: t.grupo_cliente,
    tarefa: doFluxo ? (t.tarefa_pai ?? t.tarefa) : t.tarefa,
    etapa: t.tarefa === REVISAR ? "Revisar" : t.tarefa === PROTOCOLAR ? "Protocolar" : protocolar ? "Enviar" : null,
    responsaveis: t.responsaveis ?? [],
    protocolar_em: protocolar?.data_para_conclusao ?? null,
    vios_situacao: t.vios_status,
    vios_data: t.data_para_conclusao,
    vios_concluida_em: t.vios_status === "Concluída" ? t.data_conclusao : null,
  };
}

/** Enviar já tem baixa e o Revisar continua aberto: a peça está pronta para revisão. */
export function prontasParaRevisao(protocolares: TarefaVios[], porCi: ReadonlyMap<string, TarefaVios>): TarefaVios[] {
  return protocolares.flatMap((p) => {
    const { enviar, revisar } = etapasDoFluxo(p, porCi);
    return revisar?.vios_status === "Aberta" && enviar?.vios_status === "Concluída" && revisar.data_para_conclusao ? [revisar] : [];
  });
}

export function candidatas(protocolares: TarefaVios[], porCi: ReadonlyMap<string, TarefaVios>): Candidata[] {
  const lista: Candidata[] = [];
  for (const p of protocolares) {
    if (p.vios_status !== "Aberta" || !p.data_para_conclusao) continue;
    const { enviar, revisar } = etapasDoFluxo(p, porCi);
    for (const [tipo, t] of [["ENVIAR", enviar], ["REVISAR", revisar]] as const) {
      if (!t || t.vios_status !== "Aberta" || !t.data_para_conclusao || !t.responsaveis?.length) continue;
      lista.push({
        ci: t.ci,
        tipo,
        ciProcesso: t.ci_do_processo,
        cnj: t.nro_cnj,
        area: t.area_do_processo,
        carteira: t.grupo_cliente,
        tarefa: p.tarefa_pai,
        data: t.data_para_conclusao,
        protocolarCi: p.ci,
        protocolarEm: p.data_para_conclusao,
        responsaveis: t.responsaveis,
      });
    }
  }
  return lista.sort((a, b) => a.protocolarEm.localeCompare(b.protocolarEm) || Number(a.ci) - Number(b.ci));
}

/** Por que a troca não pode ser pedida; null quando pode. */
export function problemaDoPedido(
  pedido: PedidoDeRedistribuicao,
  tarefa: Pick<Candidata, "data" | "protocolarEm" | "responsaveis">,
  { hoje, ehDiaUtil }: { hoje: string; ehDiaUtil: (iso: string) => boolean }
): string | null {
  if (!pedido.novoResponsavel && !pedido.novaData) return "Escolha o novo responsável ou a nova data.";
  if (!tarefa.responsaveis.includes(pedido.responsavel)) return "O responsável mudou no VIOS. Abra a lista de novo.";
  if (pedido.novoResponsavel && tarefa.responsaveis.some((r) => chaveNome(r) === chaveNome(pedido.novoResponsavel!))) return "Essa pessoa já é responsável pela tarefa.";
  if (!pedido.novaData) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(pedido.novaData) || Number.isNaN(Date.parse(pedido.novaData))) return "Data inválida.";
  if (pedido.novaData === tarefa.data) return "A nova data é igual à atual.";
  if (pedido.novaData < hoje) return "A nova data já passou.";
  if (pedido.novaData > tarefa.protocolarEm) return "A nova data passa do Protocolar.";
  return ehDiaUtil(pedido.novaData) ? null : "A nova data não é dia útil.";
}

/** Uma tarefa que o robô altera. Com `se_tiver`, ela só muda se quem sai for responsável nela. */
export interface TarefaDoRobo {
  ci: string;
  sai?: string;
  entra?: string;
  /** dd/mm/aaaa, como o VIOS escreve. */
  data?: string;
  data_anterior?: string;
  se_tiver?: boolean;
}

const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/**
 * Trocar quem envia leva o Protocolar junto: foi assim nas 53 trocas de dezembro que já estavam no VIOS. Trocar quem revisa
 * muda só o Revisar, e a data muda só na própria tarefa.
 */
export function tarefasDoRobo(r: Pick<Redistribuicao, "ci" | "tipo" | "responsavel" | "novoResponsavel" | "novaData" | "dataTarefa" | "protocolarCi">): TarefaDoRobo[] {
  const troca = r.novoResponsavel ? { sai: r.responsavel, entra: r.novoResponsavel } : {};
  const tarefas: TarefaDoRobo[] = [{ ci: r.ci, ...troca, ...(r.novaData ? { data: dataBr(r.novaData), data_anterior: dataBr(r.dataTarefa) } : {}) }];
  if (r.tipo === "ENVIAR" && r.novoResponsavel && r.protocolarCi) tarefas.push({ ci: r.protocolarCi, ...troca, se_tiver: true });
  return tarefas;
}

/** A cópia do VIOS já mostra a troca (feita pelo robô ou por alguém direto lá). */
export function trocaJaNoVios(r: Pick<Redistribuicao, "responsavel" | "novoResponsavel" | "novaData">, t: Pick<TarefaVios, "responsaveis" | "data_para_conclusao">): boolean {
  const tem = (nome: string) => (t.responsaveis ?? []).some((x) => chaveNome(x) === chaveNome(nome));
  if (r.novoResponsavel && (!tem(r.novoResponsavel) || tem(r.responsavel))) return false;
  return !r.novaData || r.novaData === t.data_para_conclusao;
}

/**
 * O que a linha leva para o dia seguinte. A observação sempre vai; o status, se ainda cobra alguém. Marcada como feita e
 * ainda aberta no VIOS, volta como "Pendente dar baixa".
 */
export function herdarOrientacao(anterior: { quadro: string; status: string | null; observacao: string | null } | undefined): { status: string | null; observacao: string | null } {
  if (!anterior) return { status: null, observacao: null };
  const { quadro, status, observacao } = anterior;
  if (quadro === "24h" && status === "feito") return { status: "pendente_baixa", observacao };
  const final = opcoesDoQuadro(quadro === "revisao" ? "revisao" : "24h").some((s) => s.final && s.valor === status);
  return { status: final ? null : status, observacao };
}

/* Linha do banco (snake_case) → a linha da tela. Serve à API e ao tempo real, que entrega a linha crua. */

const s = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));

export function paraRedistribuicao(l: Record<string, unknown>): Redistribuicao {
  return {
    id: String(l.id),
    dia: String(l.dia),
    ci: String(l.ci),
    tipo: l.tipo === "ENVIAR" ? "ENVIAR" : "REVISAR",
    cnj: s(l.cnj),
    area: s(l.area),
    carteira: s(l.carteira),
    tarefa: s(l.tarefa),
    dataTarefa: String(l.data_tarefa),
    protocolarCi: s(l.protocolar_ci),
    protocolarEm: s(l.protocolar_em),
    responsavel: String(l.responsavel),
    novoResponsavel: s(l.novo_responsavel),
    novaData: s(l.nova_data),
    vios: String(l.vios) as SituacaoNoVios,
    viosPor: s(l.vios_por),
    viosEm: s(l.vios_em),
    viosDetalhe: s(l.vios_detalhe),
    pedidoPor: String(l.pedido_por),
    criadoEm: String(l.criado_em),
  };
}

export function paraOrientacao(l: Record<string, unknown>): Orientacao {
  return {
    id: String(l.id),
    dia: String(l.dia),
    quadro: l.quadro === "revisao" ? "revisao" : "24h",
    ci: String(l.ci),
    dataTarefa: String(l.data_tarefa),
    cnj: s(l.cnj),
    area: s(l.area),
    carteira: s(l.carteira),
    tarefa: s(l.tarefa),
    etapa: s(l.etapa),
    responsaveis: Array.isArray(l.responsaveis) ? l.responsaveis.map(String) : [],
    protocolarEm: s(l.protocolar_em),
    viosSituacao: s(l.vios_situacao),
    viosData: s(l.vios_data),
    viosConcluidaEm: s(l.vios_concluida_em),
    status: s(l.status),
    observacao: s(l.observacao),
    incluidaPor: s(l.incluida_por),
    removida: l.removida === true,
    atualizadoPor: s(l.atualizado_por),
    atualizadoEm: s(l.atualizado_em),
  };
}
