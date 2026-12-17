import { VISTAGEM_JURIDICO_PATH } from "@/lib/access-control";
import { devolucaoPendente } from "./devolucao-check";

/**
 * Aviso de vistagem devolvida (pedido de 17/12/2026): quando a Conferência ou o Check devolve, quem vistou recebe uma
 * notificação no canto da tela do computador e um item no sino do ORQESTRAI. Se a publicação continua sem vistar 2
 * horas úteis depois, sai um lembrete, uma vez por devolução. A faixa amarela da Vistagem segue aparecendo para a área.
 */

/** Tipo do aviso no navegador: o service worker (public/sw.js) e a página reconhecem por ele. */
export const TIPO_AVISO_DEVOLUCAO = "vistagem-devolucao";

/** Parâmetro do endereço da Vistagem que abre direto uma publicação. */
export const PARAMETRO_PUBLICACAO = "publicacao";

/** Horário de trabalho para contar as 2 horas do lembrete (9h às 18h dos dias úteis, horário de Brasília). */
export const EXPEDIENTE = { inicio: 9, fim: 18 } as const;

export const HORAS_ATE_O_LEMBRETE = 2;

export interface PublicacaoDevolvida {
  id: string;
  numero_processo: string | null;
  numero_processo_original: string;
  status: string;
  vistado_por: string | null;
  revistado_por: string | null;
  revistado_em: string | null;
  reaberta_em: string | null;
  transferido_em: string | null;
  devolvido_por: string | null;
  devolvido_em: string | null;
  devolucao_motivo: string | null;
  devolucao_origem: string | null;
}

/** Um item da seção "Vistagens devolvidas" do sino. */
export interface DevolucaoParaRefazer {
  id: string;
  processo: string;
  motivo: string;
  por: string | null;
  em: string;
  origem: "conferencia" | "check";
}

export function enderecoDaDevolucao(id: string): string {
  return `${VISTAGEM_JURIDICO_PATH}?${PARAMETRO_PUBLICACAO}=${encodeURIComponent(id)}`;
}

/** Quem refaz: a última pessoa que vistou (na segunda devolução, quem refez a primeira). Devolve o id de login. */
export function quemRefaz(publicacao: Pick<PublicacaoDevolvida, "vistado_por" | "revistado_por">): string | null {
  return publicacao.revistado_por ?? publicacao.vistado_por;
}

/** Ainda espera quem vistou: não foi vistada de novo, reaberta nem transferida para outra área depois da devolução. */
export function esperaQuemVistou(publicacao: PublicacaoDevolvida): boolean {
  if (publicacao.transferido_em && publicacao.devolvido_em && publicacao.transferido_em > publicacao.devolvido_em) return false;
  return devolucaoPendente({
    status: publicacao.status,
    devolvidoEm: publicacao.devolvido_em,
    revistadoEm: publicacao.revistado_em,
    reabertaEm: publicacao.reaberta_em,
  });
}

/** O motivo numa linha só, sem o "Check da Operações Legais:" que a origem já diz. */
export function motivoCurto(motivo: string | null, limite = 160): string {
  const limpo = (motivo ?? "").replace(/^Check da Operações Legais:\s*/, "").replace(/\s+/g, " ").trim();
  if (!limpo) return "Sem motivo registrado";
  return limpo.length > limite ? `${limpo.slice(0, limite - 1).trimEnd()}…` : limpo;
}

export function processoDaDevolucao(publicacao: Pick<PublicacaoDevolvida, "numero_processo" | "numero_processo_original">): string {
  return publicacao.numero_processo ?? publicacao.numero_processo_original;
}

export function origemDaDevolucao(publicacao: Pick<PublicacaoDevolvida, "devolucao_origem">): "conferencia" | "check" {
  return publicacao.devolucao_origem === "check" ? "check" : "conferencia";
}

const NOME_DA_ORIGEM = { conferencia: "na Conferência", check: "no Check" } as const;

function partesEmSaoPaulo(data: Date): { dia: string; hora: number; minuto: number } {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(data);
  const valor = (tipo: string) => partes.find((parte) => parte.type === tipo)?.value ?? "";
  return { dia: `${valor("year")}-${valor("month")}-${valor("day")}`, hora: Number(valor("hour")), minuto: Number(valor("minute")) };
}

/** "às 13:34" no mesmo dia; "em 16/12 às 17:20" em outro. */
export function quandoDevolveu(devolvidoEm: string, agora: Date): string {
  const devolucao = partesEmSaoPaulo(new Date(devolvidoEm));
  const hora = `${String(devolucao.hora).padStart(2, "0")}:${String(devolucao.minuto).padStart(2, "0")}`;
  if (devolucao.dia === partesEmSaoPaulo(agora).dia) return `às ${hora}`;
  const [, mes, dia] = devolucao.dia.split("-");
  return `em ${dia}/${mes} às ${hora}`;
}

/** O aviso que sai na hora da devolução. */
export function avisoDaDevolucao(publicacao: PublicacaoDevolvida, devolveu: string | null) {
  const por = `Devolvida${devolveu ? ` por ${devolveu}` : ""} ${NOME_DA_ORIGEM[origemDaDevolucao(publicacao)]}`;
  return {
    type: TIPO_AVISO_DEVOLUCAO,
    title: "Vistagem devolvida para você",
    body: `${processoDaDevolucao(publicacao)}\n${motivoCurto(publicacao.devolucao_motivo)}\n${por}`,
    url: enderecoDaDevolucao(publicacao.id),
    tag: `vistagem-${publicacao.id}`,
  };
}

/** O lembrete de 2 horas úteis: troca o primeiro aviso na tela (mesma marca). */
export function lembreteDaDevolucao(publicacao: PublicacaoDevolvida, devolveu: string | null, agora: Date) {
  const quando = publicacao.devolvido_em ? ` ${quandoDevolveu(publicacao.devolvido_em, agora)}` : "";
  return {
    ...avisoDaDevolucao(publicacao, devolveu),
    title: "Lembrete: vistagem devolvida sem refazer",
    body: `${processoDaDevolucao(publicacao)}\n${motivoCurto(publicacao.devolucao_motivo)}\nDevolvida${quando}${devolveu ? ` por ${devolveu}` : ""}`,
  };
}

const MINUTO = 60_000;
/** Brasília é UTC−3 o ano todo (sem horário de verão desde 2019). */
const noDia = (dia: string, hora: number) => new Date(`${dia}T${String(hora).padStart(2, "0")}:00:00-03:00`);

function diaSeguinte(dia: string): string {
  const data = new Date(`${dia}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + 1);
  return data.toISOString().slice(0, 10);
}

/**
 * Soma horas de expediente: devolvida às 17h, 2 horas úteis caem às 10h do próximo dia útil; devolvida à noite ou no
 * fim de semana, começam a contar às 9h do próximo dia útil.
 */
export function somarHorasUteis(inicio: Date, horas: number, ehDiaUtil: (iso: string) => boolean): Date {
  let faltam = horas * 60 * MINUTO;
  let dia = partesEmSaoPaulo(inicio).dia;
  let de = inicio;
  // Um ano de folga: calendário sem dia útil nenhum não pode prender a rotina.
  for (let i = 0; i < 366; i += 1) {
    if (ehDiaUtil(dia)) {
      const abre = noDia(dia, EXPEDIENTE.inicio);
      const fecha = noDia(dia, EXPEDIENTE.fim);
      const comeca = de > abre ? de : abre;
      const cabe = fecha.getTime() - comeca.getTime();
      if (cabe >= faltam) return new Date(comeca.getTime() + faltam);
      if (cabe > 0) faltam -= cabe;
    }
    dia = diaSeguinte(dia);
    de = noDia(dia, 0);
  }
  return de;
}

/** Já passaram as 2 horas úteis e o lembrete desta devolução ainda não saiu? */
export function horaDoLembrete(
  publicacao: PublicacaoDevolvida & { devolucao_lembrete_em: string | null },
  agora: Date,
  ehDiaUtil: (iso: string) => boolean
): boolean {
  if (!publicacao.devolvido_em || !esperaQuemVistou(publicacao)) return false;
  if (publicacao.devolucao_lembrete_em && new Date(publicacao.devolucao_lembrete_em) >= new Date(publicacao.devolvido_em)) return false;
  return somarHorasUteis(new Date(publicacao.devolvido_em), HORAS_ATE_O_LEMBRETE, ehDiaUtil) <= agora;
}
