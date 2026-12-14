import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LeaveLaunchesSection } from "@/components/ferias/leave-launches-section";
import { computeEmployeeBalance, generateAccrualPeriods } from "./balance";
import { dutyDatesLabel, markDutyDates, type DutyRange } from "./duty-days";
import { chargedDays, type VacationLeave } from "./types";

const ADMISSION = "2025-03-01";

function leave(overrides: Partial<VacationLeave> = {}): VacationLeave {
  return {
    id: "recesso",
    employee_id: "ana",
    start_date: "2026-12-21",
    end_date: "2027-01-04",
    days: 15,
    kind: "recesso",
    notes: null,
    ...overrides,
  };
}

const duty = (start: string, end: string, employeeId = "ana"): DutyRange => ({ employeeId, start, end });

function balanceOn(referenceDate: string, leaves: VacationLeave[]) {
  return computeEmployeeBalance({
    admissionDate: ADMISSION,
    periods: generateAccrualPeriods(ADMISSION, referenceDate).map((period, index) => ({
      id: `p${index}`,
      employee_id: "ana",
      notes: null,
      ...period,
    })),
    leaves,
    referenceDate,
  });
}

describe("plantão do recesso na conta de férias", () => {
  it("quem fica o recesso todo no plantão não perde nenhum dia", () => {
    const leaves = markDutyDates([leave()], [duty("2026-12-18", "2027-01-06")]);
    expect(chargedDays(leaves[0])).toBe(0);
    expect(balanceOn("2027-01-10", leaves)).toMatchObject({ totalTakenDays: 0, pendingDays: 30 });
  });

  it("no plantão dividido, cada pessoa só desconta os dias em que ficou fora", () => {
    const leaves = markDutyDates(
      [leave(), leave({ id: "recesso-bia", employee_id: "bia" }), leave({ id: "recesso-caio", employee_id: "caio" })],
      [duty("2026-12-18", "2026-12-27"), duty("2026-12-28", "2027-01-06", "bia")]
    );
    // 21 a 27/12 são 7 dias; 28/12 a 04/01 são 8; quem não está no plantão desconta os 15.
    expect(leaves.map(chargedDays)).toEqual([8, 7, 15]);
    expect(leaves[2].duty_dates).toBeUndefined();
  });

  it("não devolve duas vezes o dia em duas equipes nem o que o RH já lançou como trabalhado", () => {
    const credit = leave({ id: "credito", kind: "trabalho_recesso", start_date: "2026-12-23", end_date: "2026-12-23", days: 1 });
    const leaves = markDutyDates([leave(), credit], [duty("2026-12-21", "2026-12-23"), duty("2026-12-22", "2026-12-24")]);
    expect(leaves[0].duty_dates).toEqual(["2026-12-21", "2026-12-22", "2026-12-24"]);
    expect(leaves[1]).toBe(credit);
    expect(balanceOn("2027-01-10", leaves).totalTakenDays).toBe(11);
  });

  it("vale também para férias marcadas no período e nunca para abono", () => {
    const ferias = leave({ id: "ferias", kind: "ferias", start_date: "2027-01-04", end_date: "2027-01-10", days: 7 });
    const abono = leave({ id: "abono", kind: "abono", start_date: "2027-01-04", end_date: "2027-01-06", days: 3 });
    const leaves = markDutyDates([ferias, abono], [duty("2027-01-04", "2027-01-06")]);
    expect(leaves.map(chargedDays)).toEqual([4, 3]);
  });

  it("antes do recesso, o programado já vem sem os dias de plantão", () => {
    const leaves = markDutyDates([leave()], [duty("2026-12-28", "2026-12-31")]);
    expect(balanceOn("2026-12-14", leaves)).toMatchObject({ scheduledDays: 11, totalTakenDays: 0 });
    const all = markDutyDates([leave()], [duty("2026-12-18", "2027-01-06")]);
    expect(balanceOn("2026-12-14", all).scheduledLeaves).toEqual([]);
  });

  it("não aparece como de férias no dia do plantão", () => {
    const leaves = markDutyDates([leave()], [duty("2026-12-28", "2026-12-31")]);
    expect(balanceOn("2026-12-29", leaves).onLeaveNow).toBeNull();
    expect(balanceOn("2026-12-22", leaves).onLeaveNow?.id).toBe("recesso");
  });

  it("agrupa os dias para leitura", () => {
    expect(dutyDatesLabel(["2026-12-28"])).toBe("28/12");
    expect(dutyDatesLabel(["2026-12-21", "2026-12-22", "2026-12-31", "2027-01-01", "2027-01-04"])).toBe("21/12 a 22/12, 31/12 a 01/01 e 04/01");
  });

  it("a ficha mostra quanto desconta e quais dias são de plantão", () => {
    const ficha = (leaves: VacationLeave[]) =>
      renderToStaticMarkup(
        createElement(LeaveLaunchesSection, { leaves, error: null, onRegisterWorkedDay: () => {}, onEdit: () => {}, onDelete: () => {} })
      );
    const parte = ficha(markDutyDates([leave()], [duty("2026-12-28", "2026-12-31")]));
    expect(parte).toContain("−11 dias");
    expect(parte).toContain("Plantão do recesso (28/12 a 31/12): 4 dias não contam como férias");
    expect(ficha(markDutyDates([leave()], [duty("2026-12-18", "2027-01-06")]))).toContain("nada a descontar do saldo");
    expect(ficha([leave()])).not.toContain("Plantão");
  });
});
