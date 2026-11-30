import { alertasDaAudiencia } from "./agenda";
import type { AlertaAudiencia, Audiencia } from "./tipos";

/**
 * Por que uma audiência está na fila "A conferir" do Check Conferências. Uma audiência pode ter mais de um motivo
 * (o horário mudou no PJe e a tarefa do VIOS ficou com a data antiga, por exemplo).
 */
export type MotivoCheck = "falta" | "horario" | "aberta" | "concluida" | "cancelada" | "mudou";

export const ROTULO_MOTIVO: Record<MotivoCheck, string> = {
  falta: "Falta no VIOS",
  horario: "Data diferente no VIOS",
  aberta: "Aberta no VIOS",
  concluida: "Concluída no VIOS",
  cancelada: "Cancelada no PJe",
  mudou: "Mudou no tribunal",
};

/** O que cada motivo quer dizer, para a dica e para o "por que apareceu". */
export const DICA_MOTIVO: Record<MotivoCheck, string> = {
  falta: "Designada no tribunal e sem tarefa de audiência no VIOS (ou com a tarefa cancelada).",
  horario: "A tarefa do VIOS está com outro dia ou horário.",
  aberta: "Cancelada no PJe e a tarefa ainda está aberta no VIOS.",
  concluida: "A tarefa do VIOS foi concluída antes da audiência acontecer.",
  cancelada: "Cancelada no PJe: conferir se já saiu do VIOS.",
  mudou: "O PJe mudou o horário, a vara, o tipo ou o link desde a última leitura.",
};

/** Do mais grave para o menos: a falta no VIOS vem primeiro, porque é assim que se perde uma audiência. */
export const ORDEM_MOTIVO: MotivoCheck[] = ["falta", "horario", "aberta", "concluida", "cancelada", "mudou"];

const DO_ALERTA: Partial<Record<AlertaAudiencia["tipo"], MotivoCheck>> = {
  vios_falta: "falta",
  vios_diverge: "horario",
  vios_aberta: "aberta",
  vios_concluida: "concluida",
  cancelada: "cancelada",
  mudou: "mudou",
};

/**
 * Os motivos da audiência na fila, na ordem de gravidade. Vêm dos mesmos alertas que a Distribuição usa (os que somem
 * com "Conferido no VIOS"), então a fila do Check e o "pendente no VIOS" nunca discordam. Sem motivo = nada a conferir.
 */
export function motivosDaConferencia(aud: Audiencia): MotivoCheck[] {
  const motivos = new Set<MotivoCheck>();
  for (const alerta of alertasDaAudiencia(aud, { pessoas: new Map(), todas: [] })) {
    const motivo = DO_ALERTA[alerta.tipo];
    if (motivo) motivos.add(motivo);
  }
  return ORDEM_MOTIVO.filter((m) => motivos.has(m));
}

/**
 * Quem marcou "Conferido no VIOS". A rotina grava "sistema: <motivo>" quando resolve sozinha (o VIOS passou a bater,
 * a audiência foi redesignada…); o resto é o nome de quem clicou.
 */
export function quemConferiu(por: string | null | undefined): { automatica: boolean; texto: string } | null {
  const valor = por?.trim();
  if (!valor) return null;
  const sistema = /^sistema:\s*(.*)$/i.exec(valor);
  if (!sistema) return { automatica: false, texto: valor };
  const motivo = sistema[1]!.trim();
  if (!motivo || /^conferido no vios$/i.test(motivo)) return { automatica: true, texto: "o VIOS passou a bater" };
  // "substituída pela audiência <id>": o id não diz nada para quem lê.
  if (/^substitu[ií]da pela audi[eê]ncia/i.test(motivo)) return { automatica: true, texto: "trocada pela audiência nova do tribunal" };
  if (/^redesignada$/i.test(motivo)) return { automatica: true, texto: "redesignada no tribunal" };
  return { automatica: true, texto: motivo };
}

/** A leitura mais recente entre as fontes (PJe de cada tribunal, DJEN e VIOS): é o "Atualizado em" do Check. */
export function ultimaAtualizacao(leituras: { iniciadaEm: string; terminadaEm: string | null; erro: string | null }[]): string | null {
  let maior: string | null = null;
  for (const l of leituras) {
    if (l.erro) continue;
    const quando = l.terminadaEm ?? l.iniciadaEm;
    if (!maior || new Date(quando).getTime() > new Date(maior).getTime()) maior = quando;
  }
  return maior;
}
