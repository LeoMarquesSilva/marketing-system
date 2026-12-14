import { ORG_DIVISIONS, roleLevel, type OrgPlacement } from "@/lib/rh/org-chart";
import type { DutyShiftInput } from "./types";

/** O mínimo do organograma para saber quem lidera cada equipe. */
export interface DutyOrgRow {
  employeeId: string;
  role: string;
  placement: OrgPlacement;
  divisionKey: string | null;
  teamKey: string | null;
  tier: number;
}

export interface DutyTeamDef {
  key: string;
  label: string;
  division: string;
  divisionKey: string;
}

/** Ordem do quadro: primeiro as áreas jurídicas, depois Operações Legais. */
const DIVISION_ORDER = ["juridica", "operacoes-legais"];
const DIVISION_LABEL: Record<string, string> = { juridica: "Áreas jurídicas" };
/** Equipes que fazem plantão no recesso (decisão de 14/12/2026); as outras do organograma ficam fora do quadro. */
const TEAMS_ON_DUTY = new Set([
  "trabalhista",
  "civel",
  "reestruturacao",
  "recuperacao-de-credito",
  "societario-e-contratos",
  "controladoria",
  "financeiro",
]);
const LEADER_LEVELS = new Set(["lideranca", "coordenacao", "supervisao"]);
/** Coordenação comercial dentro de uma área jurídica não responde pelo plantão dela (decisão de 14/12/2026). */
const COMMERCIAL_ROLE = /comercial/i;

export const MAX_SHIFTS = 30;
export const MAX_NOTE = 140;

export const DUTY_TEAMS: DutyTeamDef[] = DIVISION_ORDER.flatMap((key) => {
  const division = ORG_DIVISIONS.find((item) => item.key === key);
  return (division?.teams ?? []).filter((team) => TEAMS_ON_DUTY.has(team.key)).map((team) => ({
    key: team.key,
    label: team.label,
    division: DIVISION_LABEL[key] ?? division?.label ?? "",
    divisionKey: key,
  }));
});

/**
 * Quem deve informar o plantão da equipe: sócio, gerente, coordenador ou supervisor dela, e quem está
 * no topo da equipe no organograma (vale para equipe sem cargo de gestão).
 */
export function teamLeaders(teamKey: string, rows: DutyOrgRow[]): Set<string> {
  return new Set(
    rows
      .filter((row) => row.placement === "team" && row.teamKey === teamKey)
      .filter((row) => !COMMERCIAL_ROLE.test(row.role))
      .filter((row) => row.tier === 0 || LEADER_LEVELS.has(roleLevel(row.role)))
      .map((row) => row.employeeId)
  );
}

/** Quem informa a equipe, mais a liderança da divisão (ex.: gerente e coordenador de Operações Legais). */
export function canEditTeam(team: DutyTeamDef, employeeId: string | null, rows: DutyOrgRow[]): boolean {
  if (!employeeId) return false;
  if (teamLeaders(team.key, rows).has(employeeId)) return true;
  return rows.some(
    (row) => row.placement === "division_leader" && row.divisionKey === team.divisionKey && row.employeeId === employeeId
  );
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function isRealDay(value: string): boolean {
  return ISO_DAY.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && addDays(value, 0) === value;
}

/** Todos os dias do intervalo, inclusive as pontas. */
export function eachDay(start: string, end: string): string[] {
  const days: string[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) days.push(day);
  return days;
}

/** Primeiro problema do plantão informado, em texto para a pessoa; null quando está certo. */
export function shiftsProblem(shifts: DutyShiftInput[], start: string, end: string, offDates: string[] = []): string | null {
  if (shifts.length === 0) return "Inclua quem fica no plantão ou marque que a equipe não terá plantão.";
  if (shifts.length > MAX_SHIFTS) return `O limite é de ${MAX_SHIFTS} linhas por equipe.`;
  for (const [index, shift] of shifts.entries()) {
    const line = shifts.length > 1 ? `Linha ${index + 1}: ` : "";
    if (!shift.employeeId) return `${line}Escolha a pessoa.`;
    if (!isRealDay(shift.start) || !isRealDay(shift.end)) return `${line}Preencha as duas datas.`;
    if (shift.end < shift.start) return `${line}A data final é antes da inicial.`;
    if (shift.start < start || shift.end > end) return `${line}As datas precisam estar entre ${rangeLabel(start, end).replace(" a ", " e ")}.`;
    // Passar por um dia sem plantão no meio do intervalo não é erro: ele só não conta.
    if (eachDay(shift.start, shift.end).every((day) => offDates.includes(day))) return `${line}Não há plantão em ${rangeLabel(shift.start, shift.end)}.`;
  }
  return null;
}

/** Intervalos do período em que ninguém foi informado, fora os dias sem plantão. */
export function uncoveredRanges(
  shifts: Array<{ start: string; end: string }>,
  start: string,
  end: string,
  offDates: string[] = []
): Array<{ start: string; end: string }> {
  const gaps: Array<{ start: string; end: string }> = [];
  const sorted = [...shifts, ...offDates.map((day) => ({ start: day, end: day }))]
    .filter((shift) => isRealDay(shift.start) && isRealDay(shift.end) && shift.end >= shift.start)
    .sort((a, b) => a.start.localeCompare(b.start));
  let next = start;
  for (const shift of sorted) {
    if (shift.start > next) gaps.push({ start: next, end: addDays(shift.start, -1) });
    if (shift.end >= next) next = addDays(shift.end, 1);
  }
  if (next <= end) gaps.push({ start: next, end });
  return gaps;
}

/** "18/12", "18/12 a 23/12". */
export function rangeLabel(start: string, end: string): string {
  const day = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  return start === end ? day(start) : `${day(start)} a ${day(end)}`;
}

/** Dias em ordem, agrupados: "25/12 e 01/01", "21/12 a 23/12 e 02/01". */
export function datesLabel(dates: string[]): string {
  const ranges: Array<{ start: string; end: string }> = [];
  for (const day of dates) {
    const last = ranges.at(-1);
    if (last && addDays(last.end, 1) === day) last.end = day;
    else ranges.push({ start: day, end: day });
  }
  const labels = ranges.map((range) => rangeLabel(range.start, range.end));
  return labels.length > 1 ? `${labels.slice(0, -1).join(", ")} e ${labels.at(-1)}` : (labels[0] ?? "");
}
