import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgendamentoResumo, ConferenciaItem } from "./types";

vi.mock("server-only", () => ({}));
const fluxoDoCheck = vi.hoisted(() => vi.fn());
const enviarNoGrupoDeOperacoesLegais = vi.hoisted(() => vi.fn());
vi.mock("./fluxo-no-check-server", () => ({ fluxoDoCheck }));
vi.mock("./aviso-erro-robo-server", () => ({ enviarNoGrupoDeOperacoesLegais }));

import { mensagemDivergencias, problemasNoVios } from "./aviso-divergencia";
import { avisarDivergencias } from "./aviso-divergencia-server";

const DR = "Letícia Zamarion Julio";
const noVios = (ci: string, tipo: string, data: string | null, principal = false) => ({ ci, tipo, principal, data, dataLimite: data, hora: null, responsaveis: DR });
const esperada = (caminho: string[], data: string, dataPedida = true) => ({ nome: caminho.at(-1)!, caminho, data, dataPedida, responsaveis: null, responsaveisPedidos: false });

/** A SENTENÇA do 1000820-93 (15/12/2026): o 3. PROTOCOLAR ficou com a data que o VIOS deu. */
const sentenca = (campos: Partial<AgendamentoResumo> = {}) =>
  ({
    id: "a1",
    tarefa: "SENTENÇA",
    data: "2026-12-15",
    hora: null,
    responsavel: DR,
    revisor: null,
    viosTarefaId: "960437",
    viosTarefas: [noVios("960437", "SENTENÇA", "2026-12-15", true), noVios("960445", "3. PROTOCOLAR", "2026-12-28")],
    fluxoDatas: [],
    fluxoEsperado: [esperada(["RECURSO ORDINÁRIO", "3. PROTOCOLAR"], "2027-01-27")],
    envioStatus: "concluido",
    envioSimulado: false,
    ...campos,
  }) as AgendamentoResumo;
const item = (agendamentos: AgendamentoResumo[]) =>
  ({ publicacao: { numeroProcesso: "1000820-93.2026.5.02.0362", status: "agendado" }, agendamentos }) as unknown as ConferenciaItem;
const DIVERGENCIA = "RECURSO ORDINÁRIO › 3. PROTOCOLAR (CI 960445): data pedida 27/01/2027, no VIOS 28/12/2026";

describe("o que não bateu no VIOS", () => {
  it("data pedida e não gravada; com tudo igual, nada", () => {
    expect(problemasNoVios(sentenca())).toEqual([DIVERGENCIA]);
    expect(problemasNoVios(sentenca({ fluxoEsperado: [esperada(["RECURSO ORDINÁRIO", "3. PROTOCOLAR"], "2026-12-28")] }))).toEqual([]);
  });

  it("previsão diferente, tarefa que não apareceu, falha e aviso do robô também entram", () => {
    const problemas = problemasNoVios(
      sentenca({
        fluxoEsperado: [esperada(["RECURSO ORDINÁRIO", "3. PROTOCOLAR"], "2027-01-27", false), esperada(["INFORMAR CLIENTE"], "2026-12-16", false)],
        retornoDoRobo: { avisos: ["O campo de horário não foi preenchido. Confira no VIOS."], falhas: [{ ci: "960445", motivo: "O robô teve um erro ao conferir esta tarefa." }] },
      })
    );
    expect(problemas).toEqual([
      "RECURSO ORDINÁRIO › 3. PROTOCOLAR (CI 960445): data prevista 27/01/2027, no VIOS 28/12/2026",
      "RECURSO ORDINÁRIO › 3. PROTOCOLAR (CI 960445): O robô teve um erro ao conferir esta tarefa.",
      "INFORMAR CLIENTE (16/12/2026): era esperada no fluxo e não apareceu no VIOS",
      "O campo de horário não foi preenchido. Confira no VIOS.",
    ]);
  });

  it("robô que não disse como ficou, ou fluxo que não deu para ler, nunca passa calado", () => {
    expect(problemasNoVios(sentenca({ viosTarefas: null, fluxoEsperado: [] }))).toEqual(["o robô não disse como a tarefa ficou no VIOS"]);
    expect(problemasNoVios(sentenca({ fluxoEsperado: null }))).toEqual(["não deu para conferir o fluxo das tarefas"]);
    expect(problemasNoVios(sentenca({ viosTarefas: [noVios("960437", "SENTENÇA", null, true)], fluxoEsperado: [] }))).toEqual(["o robô não leu no VIOS a data"]);
  });
});

describe("mensagem das divergências no grupo de Operações Legais", () => {
  it("processo, tarefa e cada ponto; sem problema, null", () => {
    expect(mensagemDivergencias([{ numeroProcesso: "1", tarefa: "SENTENÇA", ci: "2", problemas: [] }])).toBeNull();
    expect(mensagemDivergencias([{ numeroProcesso: "1000820-93.2026.5.02.0362", tarefa: "SENTENÇA", ci: "960437", problemas: [DIVERGENCIA] }])).toBe(
      [
        "⚠️ *Divergência no agendamento do VIOS*",
        `*1000820-93.2026.5.02.0362*\nSENTENÇA (CI 960437)\n• ${DIVERGENCIA}`,
        "O robô gravou as tarefas. Confira e corrija no VIOS; os detalhes estão em Vistagem › Check.",
      ].join("\n\n")
    );
  });

  it("corta o que passa do limite, dizendo quanto ficou de fora", () => {
    const tarefas = Array.from({ length: 12 }, (_, i) => ({ numeroProcesso: null, tarefa: `T${i}`, ci: null, problemas: Array.from({ length: 10 }, (_, p) => `p${p}`) }));
    const texto = mensagemDivergencias(tarefas)!;
    expect(texto).toContain("• … e mais 2");
    expect(texto).toContain("… e mais 2 no Check.");
    expect(texto).toContain("*Sem número de processo*");
  });
});

describe("avisarDivergencias", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    fluxoDoCheck.mockResolvedValue((cada: ConferenciaItem) => cada);
    enviarNoGrupoDeOperacoesLegais.mockResolvedValue({ enviado: true });
  });

  it("avisa só as tarefas gravadas nesta rodada", async () => {
    const carregar = async () => [item([sentenca(), sentenca({ id: "a2", tarefa: "OUTRA" })])];
    expect(await avisarDivergencias(carregar, ["a1"])).toEqual({ enviado: true });
    expect(enviarNoGrupoDeOperacoesLegais).toHaveBeenCalledTimes(1);
    const [texto, destino] = enviarNoGrupoDeOperacoesLegais.mock.calls[0];
    expect(texto).toContain(DIVERGENCIA);
    expect(texto).not.toContain("OUTRA");
    expect(destino).toBe("VISTAGEM_ERRO_ROBO_WHATSAPP");
  });

  it("tudo certo: não manda nada; erro ao carregar: não lança", async () => {
    expect((await avisarDivergencias(async () => [item([sentenca({ fluxoEsperado: [] })])], ["a1"])).enviado).toBe(false);
    expect(
      await avisarDivergencias(async () => {
        throw new Error("banco fora");
      }, ["a1"])
    ).toEqual({ enviado: false, motivo: "banco fora" });
    expect(enviarNoGrupoDeOperacoesLegais).not.toHaveBeenCalled();
  });
});
