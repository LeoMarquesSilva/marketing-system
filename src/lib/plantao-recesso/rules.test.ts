import { describe, expect, it } from "vitest";
import { DUTY_TEAMS, canEditTeam, rangeLabel, shiftsProblem, teamLeaders, uncoveredRanges, type DutyOrgRow } from "./rules";

const START = "2026-12-18";
const END = "2027-01-06";

const row = (employeeId: string, role: string, teamKey: string | null, tier = 0, extra: Partial<DutyOrgRow> = {}): DutyOrgRow => ({
  employeeId,
  role,
  placement: "team",
  divisionKey: "juridica",
  teamKey,
  tier,
  ...extra,
});

const ORG: DutyOrgRow[] = [
  row("socio", "Sócio de Área", "civel"),
  row("coordenadora", "Advogada Sênior Coordenadora I", "civel", 1),
  row("comercial", "Coordenadora Comercial", "civel", 1),
  row("pleno", "Advogada Pleno", "civel", 2),
  row("analista", "Analista Júnior", "financeiro", 0, { divisionKey: "operacoes-legais" }),
  row("gerente", "Gerente", null, 0, { placement: "division_leader", divisionKey: "operacoes-legais" }),
  row("pleno", "Advogada Pleno", "clima", 0, { placement: "committee", divisionKey: null }),
];
const team = (key: string) => DUTY_TEAMS.find((item) => item.key === key)!;
const shift = (start: string, end: string, employeeId = "a") => ({ employeeId, start, end, note: null });

describe("quem informa o plantão", () => {
  it("é quem tem cargo de gestão na equipe ou está no topo dela", () => {
    expect([...teamLeaders("civel", ORG)]).toEqual(["socio", "coordenadora"]);
    expect([...teamLeaders("financeiro", ORG)]).toEqual(["analista"]);
  });

  it("a coordenação comercial da área não é chamada nem informa", () => {
    expect(teamLeaders("civel", ORG).has("comercial")).toBe(false);
    expect(canEditTeam(team("civel"), "comercial", ORG)).toBe(false);
  });

  it("a liderança da divisão corrige as equipes dela, e só elas", () => {
    expect(canEditTeam(team("financeiro"), "gerente", ORG)).toBe(true);
    expect(canEditTeam(team("civel"), "gerente", ORG)).toBe(false);
  });

  it("quem não lidera e quem não tem ficha não informa", () => {
    expect(canEditTeam(team("civel"), "pleno", ORG)).toBe(false);
    expect(canEditTeam(team("civel"), null, ORG)).toBe(false);
  });

  it("só entram as equipes com plantão, com as áreas jurídicas antes de Operações Legais", () => {
    expect(DUTY_TEAMS.map((item) => item.key)).toEqual([
      "trabalhista",
      "civel",
      "reestruturacao",
      "recuperacao-de-credito",
      "societario-e-contratos",
      "controladoria",
      "financeiro",
    ]);
  });
});

describe("shiftsProblem", () => {
  it("aceita o período dividido entre pessoas, inclusive no mesmo dia", () => {
    expect(shiftsProblem([shift(START, "2026-12-26"), shift("2026-12-26", END, "b")], START, END)).toBeNull();
  });

  it("recusa lista vazia, pessoa em branco, data invertida, inexistente ou fora do recesso", () => {
    expect(shiftsProblem([], START, END)).toMatch(/Inclua quem fica/);
    expect(shiftsProblem([shift(START, END, "")], START, END)).toMatch(/Escolha a pessoa/);
    expect(shiftsProblem([shift("2026-12-28", "2026-12-20")], START, END)).toMatch(/antes da inicial/);
    expect(shiftsProblem([shift("2026-12-32", END)], START, END)).toMatch(/Preencha as duas datas/);
    expect(shiftsProblem([shift("2026-12-17", END)], START, END)).toMatch(/entre 18\/12 e 06\/01/);
    expect(shiftsProblem([shift(START, "2027-01-07")], START, END)).toMatch(/entre 18\/12 e 06\/01/);
  });

  it("diz qual linha está errada quando há mais de uma", () => {
    expect(shiftsProblem([shift(START, END), shift(START, "")], START, END)).toMatch(/^Linha 2: /);
  });
});

describe("uncoveredRanges", () => {
  it("não acusa nada com o período todo coberto, mesmo com linhas fora de ordem ou sobrepostas", () => {
    expect(uncoveredRanges([shift("2026-12-27", END), shift(START, "2026-12-28")], START, END)).toEqual([]);
  });

  it("mostra os dias sem ninguém no começo, no meio (na virada do ano) e no fim", () => {
    expect(uncoveredRanges([shift("2026-12-20", "2026-12-31"), shift("2027-01-03", "2027-01-04")], START, END)).toEqual([
      { start: START, end: "2026-12-19" },
      { start: "2027-01-01", end: "2027-01-02" },
      { start: "2027-01-05", end: END },
    ]);
  });

  it("um plantão contido em outro não reabre dias já cobertos", () => {
    expect(uncoveredRanges([shift(START, END), shift("2026-12-20", "2026-12-21")], START, END)).toEqual([]);
  });
});

it("rangeLabel resume um dia só", () => {
  expect(rangeLabel("2026-12-24", "2026-12-24")).toBe("24/12");
  expect(rangeLabel(START, END)).toBe("18/12 a 06/01");
});
