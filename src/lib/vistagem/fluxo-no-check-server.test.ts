import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgendamentoResumo, ConferenciaItem } from "./types";

vi.mock("server-only", () => ({}));
const retornosDoRobo = vi.hoisted(() => vi.fn());
const comFluxoPrevisto = vi.hoisted(() => vi.fn());
const carregarBaseDoFluxo = vi.hoisted(() => vi.fn());
vi.mock("./sama", () => ({ retornosDoRobo }));
vi.mock("./fluxo-previsto-server", () => ({ comFluxoPrevisto, carregarBaseDoFluxo, areaDoItem: () => ({}) }));

import { fluxoDoCheck } from "./fluxo-no-check-server";

const agendamento = (campos: Partial<AgendamentoResumo> = {}) =>
  ({ id: "a1", ordem: 1, tarefa: "SENTENÇA", envioStatus: "concluido", envioSimulado: false, samaAgendamentoId: "f1", viosTarefaId: "1", viosTarefas: [], fluxoDatas: [], ...campos }) as AgendamentoResumo;
const item = (agendamentos: AgendamentoResumo[]) => ({ publicacao: { status: "agendado" }, agendamentos }) as unknown as ConferenciaItem;
const retorno = (rodouEm: string) => new Map([["f1", { rodouEm, avisos: [], enviadoPorAgendamento: new Map() }]]);

describe("fluxoDoCheck", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    carregarBaseDoFluxo.mockResolvedValue({ feriados: [] });
    comFluxoPrevisto.mockImplementation((lista: AgendamentoResumo[]) => lista.map((cada) => ({ ...cada, fluxoPrevisto: [] })));
  });

  it("prevê o fluxo para o dia em que o robô rodou; no domingo, o VIOS conta da segunda", async () => {
    retornosDoRobo.mockResolvedValue(retorno("2026-12-15T16:41:34Z"));
    (await fluxoDoCheck([item([agendamento()])]))(item([agendamento()]));
    expect(comFluxoPrevisto.mock.calls[0][3]).toBe("2026-12-15");
    // 01h de segunda em UTC ainda é domingo em São Paulo.
    retornosDoRobo.mockResolvedValue(retorno("2026-12-14T01:00:00Z"));
    (await fluxoDoCheck([item([agendamento()])]))(item([agendamento()]));
    expect(comFluxoPrevisto.mock.calls[1][3]).toBe("2026-12-14");
  });

  it("sem a fila do robô ou sem a árvore do VIOS, o fluxo vai como não lido", async () => {
    retornosDoRobo.mockRejectedValue(new Error("fora do ar"));
    expect((await fluxoDoCheck([item([agendamento()])]))(item([agendamento()])).agendamentos[0].fluxoEsperado).toBeNull();
    retornosDoRobo.mockResolvedValue(retorno("2026-12-15T16:41:34Z"));
    carregarBaseDoFluxo.mockResolvedValue(null);
    expect((await fluxoDoCheck([item([agendamento()])]))(item([agendamento()])).agendamentos[0].fluxoEsperado).toBeNull();
  });

  it("não consulta nada quando nenhuma tarefa foi gravada de verdade", async () => {
    const simulada = item([agendamento({ envioSimulado: true }), agendamento({ id: "a2", samaAgendamentoId: null })]);
    expect((await fluxoDoCheck([simulada]))(simulada)).toBe(simulada);
    expect(retornosDoRobo).not.toHaveBeenCalled();
  });
});
