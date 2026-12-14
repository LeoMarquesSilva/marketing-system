/**
 * Plantão do recesso na conta de férias (decisão de 14/12/2026): quem responde pela equipe no recesso está
 * trabalhando, então esses dias não são descontados do saldo. Nada é gravado nos lançamentos: a conta é feita na
 * leitura, a partir do plantão informado pelos gestores, e acompanha qualquer troca de pessoa ou de data.
 */

import { addDays } from "@/lib/ferias/balance";
import { isVacationCreditKind, type VacationLeave } from "@/lib/ferias/types";
import { rangeLabel } from "@/lib/plantao-recesso/rules";

export interface DutyRange {
  employeeId: string;
  start: string;
  end: string;
}

function eachDay(start: string, end: string): string[] {
  const days: string[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) days.push(day);
  return days;
}

/** Marca em cada férias ou recesso os dias em que a pessoa está no plantão (`duty_dates`). */
export function markDutyDates(leaves: VacationLeave[], duty: DutyRange[]): VacationLeave[] {
  if (duty.length === 0) return leaves;

  // Set: a mesma pessoa pode estar no plantão de duas equipes no mesmo dia.
  const dutyByEmployee = new Map<string, Set<string>>();
  for (const range of duty) {
    const days = dutyByEmployee.get(range.employeeId) ?? new Set<string>();
    for (const day of eachDay(range.start, range.end)) days.add(day);
    dutyByEmployee.set(range.employeeId, days);
  }

  // Dia que o RH já devolveu à mão ("Dia trabalhado") não pode ser devolvido de novo.
  for (const credit of leaves) {
    if (!isVacationCreditKind(credit.kind)) continue;
    for (const day of eachDay(credit.start_date, credit.end_date)) dutyByEmployee.get(credit.employee_id)?.delete(day);
  }

  return leaves.map((leave) => {
    if (leave.kind !== "recesso" && leave.kind !== "ferias") return leave;
    const dates = [...(dutyByEmployee.get(leave.employee_id) ?? [])]
      .filter((day) => day >= leave.start_date && day <= leave.end_date)
      .sort();
    return dates.length > 0 ? { ...leave, duty_dates: dates } : leave;
  });
}

/** "28/12 a 31/12", "21/12 a 23/12 e 02/01". */
export function dutyDatesLabel(dates: string[]): string {
  const ranges: Array<{ start: string; end: string }> = [];
  for (const day of dates) {
    const last = ranges.at(-1);
    if (last && addDays(last.end, 1) === day) last.end = day;
    else ranges.push({ start: day, end: day });
  }
  const labels = ranges.map((range) => rangeLabel(range.start, range.end));
  return labels.length > 1 ? `${labels.slice(0, -1).join(", ")} e ${labels.at(-1)}` : (labels[0] ?? "");
}
