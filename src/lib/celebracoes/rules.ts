import { CELEBRATION_WINDOW_DAYS } from "@/lib/inicio/celebrations";
import { daysBetween } from "@/lib/inicio/dates";
import { TENURE_MILESTONES, type DateKind, type MuralFilter, type MuralItem } from "./types";

/** Regras do mural de celebrações, sem banco (testadas em rules.test.ts). */

const DAY_MS = 24 * 60 * 60 * 1000;

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekday(isoDate: string): number {
  return new Date(`${isoDate}T12:00:00Z`).getUTCDay();
}

/** Dia em que a data cai no ano pedido; 29/02 vira 28/02 nos anos sem dia 29. */
export function anniversaryIn(date: string, year: number): string {
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

/** Comemoração no sábado sai na sexta; no domingo, na segunda (ninguém olha o mural no fim de semana). */
export function publishDay(celebratedOn: string): string {
  const day = weekday(celebratedOn);
  if (day === 6) return addDays(celebratedOn, -1);
  if (day === 0) return addDays(celebratedOn, 1);
  return celebratedOn;
}

/** 8h de Brasília (UTC-3, sem horário de verão) do dia de publicação. */
export function publishAt(day: string): string {
  return `${day}T11:00:00.000Z`;
}

export interface DateSource {
  id: string;
  birth_date: string | null;
  admission_date: string | null;
}

export interface DateCandidate {
  kind: DateKind;
  employeeId: string;
  year: number;
  celebratedOn: string;
  publishDay: string;
  /** Tempo de casa (só "empresa"). */
  years: number | null;
}

/**
 * Datas que já deveriam estar no mural: publicadas entre `today - lookback` e hoje.
 * Aniversário todo ano; tempo de casa a partir de 1 ano; boas-vindas no dia da admissão.
 */
export function dateCandidates(
  people: DateSource[],
  today: string,
  enabled: { aniversario: boolean; empresa: boolean; boas_vindas: boolean },
  lookback = CELEBRATION_WINDOW_DAYS,
): DateCandidate[] {
  const from = addDays(today, -lookback);
  const years = [Number(today.slice(0, 4)) - 1, Number(today.slice(0, 4)), Number(today.slice(0, 4)) + 1];
  const inWindow = (celebratedOn: string) => {
    const day = publishDay(celebratedOn);
    return day >= from && day <= today;
  };
  const result: DateCandidate[] = [];
  for (const person of people) {
    if (enabled.aniversario && person.birth_date) {
      for (const year of years) {
        const on = anniversaryIn(person.birth_date, year);
        if (inWindow(on)) result.push({ kind: "aniversario", employeeId: person.id, year, celebratedOn: on, publishDay: publishDay(on), years: null });
      }
    }
    if (person.admission_date) {
      const start = Number(person.admission_date.slice(0, 4));
      if (enabled.empresa) {
        for (const year of years) {
          if (year - start < 1) continue;
          const on = anniversaryIn(person.admission_date, year);
          if (inWindow(on)) result.push({ kind: "empresa", employeeId: person.id, year, celebratedOn: on, publishDay: publishDay(on), years: year - start });
        }
      }
      if (enabled.boas_vindas && inWindow(person.admission_date)) {
        result.push({
          kind: "boas_vindas",
          employeeId: person.id,
          year: start,
          celebratedOn: person.admission_date,
          publishDay: publishDay(person.admission_date),
          years: null,
        });
      }
    }
  }
  return result;
}

/** Felicitar uma data: do dia em que o post sai até uma semana depois da data real. */
export function canInteractWithDate(celebratedOn: string, today: string): boolean {
  return today >= publishDay(celebratedOn) && daysBetween(celebratedOn, today) <= CELEBRATION_WINDOW_DAYS;
}

export function isMilestone(years: number | null): boolean {
  return years !== null && TENURE_MILESTONES.includes(years);
}

export function matchesFilter(item: MuralItem, filter: MuralFilter): boolean {
  if (filter === "todas") return true;
  if (filter === "datas") return item.type === "aniversario" || item.type === "empresa" || item.type === "boas_vindas";
  if (filter === "reconhecimento") return item.type === "reconhecimento";
  return item.type === "post" && item.topic === filter;
}

/** "Ana e Bruno", "Ana, Bruno e mais 3", "Área Trabalhista", "Todos". */
export function audienceText(item: Pick<MuralItem, "audience" | "celebrated" | "department">): string {
  if (item.audience === "area") return item.department ? `Área ${item.department}` : "Uma área";
  if (item.audience === "todos" && item.celebrated.length === 0) return "Todos";
  const names = item.celebrated.map((person) => person.name.split(" ")[0]);
  if (names.length <= 2) return names.join(" e ");
  return `${names.slice(0, 2).join(", ")} e mais ${names.length - 2}`;
}

/** Dias entre agora e a publicação, para "Hoje", "Ontem", "Há 3 dias". */
export function daysAgo(iso: string, now: Date = new Date()): number {
  const day = (value: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(value);
  return Math.round((Date.parse(`${day(now)}T12:00:00Z`) - Date.parse(`${day(new Date(iso))}T12:00:00Z`)) / DAY_MS);
}
