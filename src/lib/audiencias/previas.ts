import { iniciais } from "./pje";
import type { Audiencia } from "./tipos";

/**
 * Prévias da agenda do Outlook (30/11/2026). Toda semana o cliente marca na agenda da equipe a reunião de alinhamento
 * antes da audiência ("Alinhamento Audiência de Instrução - Reclamante: Fulana de Tal", pelo Teams, sem o número do
 * processo); a equipe também marca as suas ("PRÉVIA ALINHAMENTO … - 0001111-22.2026.5.15.0001"). Elas entram na pauta
 * como "Prévia", ligadas ao processo da audiência.
 */

/** O que a leitura pede ao Graph de cada evento da agenda (horários em UTC). */
export interface EventoDaAgenda {
  iCalUId: string;
  subject: string | null;
  bodyPreview?: string | null;
  start: { dateTime: string; timeZone?: string };
  end: { dateTime: string; timeZone?: string };
  isCancelled?: boolean;
  isOnlineMeeting?: boolean;
  onlineMeeting?: { joinUrl?: string | null } | null;
  organizer?: { emailAddress?: { address?: string | null } | null } | null;
}

/** É prévia: "Prévia …" ou "Alinhamento (da) Audiência …". "AGENDAR PRÉVIA" é lembrete, e "Cancelado: …" já caiu. */
export function ehPrevia(assunto: string | null | undefined): boolean {
  const texto = (assunto ?? "").trim();
  if (!texto || /^(cancelad[oa]|agendar)\b/i.test(texto)) return false;
  return /pr[eé]via|alinhamento\s+(?:d[ao]\s+)?audi[eê]ncia/i.test(texto);
}

/**
 * Domínios de quem marca as prévias que entram na pauta (pedido da equipe, 01/12/2026): só as reuniões de alinhamento
 * que o cliente manda; as que a equipe marca com outros clientes (ex.: reunião com cliente novo) ficam fora.
 */
export const DOMINIOS_DAS_PREVIAS = ["supermercadospaguemenos.com.br"];

/** A prévia veio de quem marca as reuniões de alinhamento (o organizador é de um dos `DOMINIOS_DAS_PREVIAS`). */
export function previaDoCliente(evento: Pick<EventoDaAgenda, "organizer">, dominios: readonly string[] = DOMINIOS_DAS_PREVIAS): boolean {
  const dominio = (evento.organizer?.emailAddress?.address ?? "").trim().toLowerCase().split("@")[1] ?? "";
  return dominios.some((d) => dominio === d || dominio.endsWith(`.${d}`));
}

/** O CNJ citado no texto, no formato da pauta ("0001111-22.2026.5.15.0001"). */
export function cnjDoTexto(texto: string | null | undefined): string | null {
  const achado = (texto ?? "").match(/(\d{7})-?(\d{2})\.?(\d{4})\.?(\d)\.?(\d{2})\.?(\d{4})/);
  return achado ? `${achado[1]}-${achado[2]}.${achado[3]}.${achado[4]}.${achado[5]}.${achado[6]}` : null;
}

/** "… - Reclamante: Joao Carlos Pereira - Subsidiária …" → "Joao Carlos Pereira". */
export function reclamanteDoAssunto(assunto: string | null | undefined): string | null {
  const achado = (assunto ?? "").match(/reclamante\s*:\s*([^-–|(\n]+)/i);
  return achado?.[1]?.trim() || null;
}

/** O Graph manda "2026-11-30T14:00:00.0000000" (com Prefer: outlook.timezone="UTC"). */
export function instanteDoGraph(valor: { dateTime: string; timeZone?: string }): string {
  return new Date(`${valor.dateTime.replace(/Z$/, "")}Z`).toISOString();
}

const DIA_MS = 24 * 60 * 60 * 1000;
/** Até quantos dias depois da prévia a audiência pode estar. */
const PREVIA_ANTES_DIAS = 30;

type AudienciaDaPauta = Pick<Audiencia, "cnj" | "inicio" | "tipo" | "origem" | "situacao" | "reclamanteIniciais" | "cliente" | "grupoCliente">;

const soLetras = (texto: string | null | undefined) =>
  (texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^grupo\s+/, "")
    .replace(/[^a-z]/g, "");

/**
 * O processo da prévia: pelo CNJ no assunto ou no corpo; senão, pelas iniciais do reclamante, a audiência designada
 * mais próxima depois da prévia (até 30 dias). Com mais de um processo com as mesmas iniciais, vale o do cliente que
 * marcou (o domínio do e-mail do organizador traz o nome, ex.: "supermercadosexemplo" → Supermercados Exemplo); sem
 * desempate, não liga (melhor faltar do que ligar ao processo errado).
 */
export function processoDaPrevia<A extends AudienciaDaPauta>(evento: EventoDaAgenda, pauta: A[]): { cnj: string; audiencia: A | null } | null {
  const inicio = Date.parse(instanteDoGraph(evento.start));
  const audiencias = pauta.filter((a) => a.situacao === "designada" && a.origem !== "outlook" && a.tipo !== "previa");
  const depois = (a: A) => Date.parse(a.inicio) >= inicio - DIA_MS && Date.parse(a.inicio) <= inicio + PREVIA_ANTES_DIAS * DIA_MS;
  const maisProxima = (lista: A[]) => [...lista].sort((x, y) => Math.abs(Date.parse(x.inicio) - inicio) - Math.abs(Date.parse(y.inicio) - inicio))[0] ?? null;

  const cnj = cnjDoTexto(`${evento.subject ?? ""} ${evento.bodyPreview ?? ""}`);
  if (cnj) return { cnj, audiencia: maisProxima(audiencias.filter((a) => a.cnj === cnj && depois(a))) };

  const alvo = iniciais(reclamanteDoAssunto(evento.subject));
  if (!alvo) return null;
  let candidatas = audiencias.filter((a) => a.reclamanteIniciais === alvo && depois(a));
  if (new Set(candidatas.map((a) => a.cnj)).size > 1) {
    const dominio = soLetras((evento.organizer?.emailAddress?.address ?? "").split("@")[1]?.split(".")[0]);
    candidatas = candidatas.filter((a) => {
      const nomes = [soLetras(a.grupoCliente), soLetras(a.cliente?.split(/\s+/).slice(0, 2).join(" "))].filter((n) => n.length >= 4);
      return Boolean(dominio) && nomes.some((n) => dominio.includes(n));
    });
    if (new Set(candidatas.map((a) => a.cnj)).size !== 1) return null;
  }
  const audiencia = maisProxima(candidatas);
  return audiencia ? { cnj: audiencia.cnj, audiencia } : null;
}
