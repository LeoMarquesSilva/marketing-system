/**
 * Plantão do recesso na conta de férias (decisão de 14/12/2026): quem responde pela equipe no recesso está
 * trabalhando, então esses dias não são descontados do saldo. Nada é gravado nos lançamentos: a conta é feita na
 * leitura, a partir do plantão informado pelos gestores, e acompanha qualquer troca de pessoa ou de data.
 */

import { isVacationCreditKind, type VacationLeave } from "@/lib/ferias/types";
import { eachDay } from "@/lib/plantao-recesso/rules";

export interface DutyRange {
  employeeId: string;
  start: string;
  end: string;
  /** Dias do recesso em que ninguém trabalha (Natal e Ano-Novo): continuam contando como recesso. */
  offDates: string[];
}

/** Marca em cada férias ou recesso os dias em que a pessoa está no plantão (`duty_dates`). */
export function markDutyDates(leaves: VacationLeave[], duty: DutyRange[]): VacationLeave[] {
  if (duty.length === 0) return leaves;

  // Set: a mesma pessoa pode estar no plantão de duas equipes no mesmo dia.
  const dutyByEmployee = new Map<string, Set<string>>();
  for (const range of duty) {
    const days = dutyByEmployee.get(range.employeeId) ?? new Set<string>();
    for (const day of eachDay(range.start, range.end)) if (!range.offDates.includes(day)) days.add(day);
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
