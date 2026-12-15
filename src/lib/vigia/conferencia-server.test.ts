import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  abrirRodada: vi.fn(),
  fecharRodada: vi.fn(),
  avisarRodadaComErro: vi.fn(),
  registrarInconsistencias: vi.fn(),
  semChamado: vi.fn(),
  abrirChamado: vi.fn(),
  linhas: vi.fn(),
  copia: vi.fn(),
}));
vi.mock("./registro-server", () => ({
  abrirRodada: mocks.abrirRodada,
  fecharRodada: mocks.fecharRodada,
  avisarRodadaComErro: mocks.avisarRodadaComErro,
  registrarInconsistencias: mocks.registrarInconsistencias,
  semChamado: mocks.semChamado,
  todasAsLinhas: mocks.linhas,
  emLotes: <T,>(itens: T[]) => (itens.length ? [itens] : []),
}));
vi.mock("./chamado-server", () => ({ abrirChamado: mocks.abrirChamado }));
vi.mock("@/lib/vistagem/juridico-server", () => ({ COLUNAS_AGENDAMENTO: "id", agendamentoResumo: (linha: unknown) => linha }));
vi.mock("@/lib/vistagem/feriados", () => ({ carregarFeriados: async () => [] }));
vi.mock("@/lib/vistagem/server", () => ({ admin: () => ({}), hojeEmSaoPaulo: () => "2026-12-15" }));
vi.mock("@/lib/vistagem/sama", () => ({
  sama: () => ({ from: () => ({ select: () => ({ order: () => ({ limit: mocks.copia }) }) }) }),
}));

const { rodarConferencia } = await import("./conferencia-server");

const CHAVE = "sem_agendamento:p1";
const publicacao = { id: "p1", numero_processo: "1000000-11.2026.8.26.0100", status: "agendado", pasta_ci: "500", area_processo: "Cível", agendamentos_cancelados: null, central_item_id: null };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.abrirRodada.mockResolvedValue("r1");
  mocks.fecharRodada.mockResolvedValue({ enviado: true });
  mocks.copia.mockResolvedValue({ data: [{ sincronizado_em: new Date().toISOString() }], error: null });
  // Uma publicação encerrada e sem nenhuma tarefa.
  mocks.linhas.mockImplementation(async (oQue: string) => (oQue === "ler as publicações" ? [publicacao] : []));
  mocks.semChamado.mockImplementation(async (chaves: string[]) => new Set(chaves));
  mocks.abrirChamado.mockResolvedValue({ id: "c1", url: "https://r/tickets/c1", responsavel: null });
});

describe("rodada diária da conferência", () => {
  it("inconsistência nova: um chamado, o registro com o número dele e a mensagem com o link", async () => {
    const rodada = await rodarConferencia();
    expect(rodada).toMatchObject({ achadas: 1, novas: 1, chamado: "https://r/tickets/c1", enviado: true });
    expect(mocks.abrirChamado).toHaveBeenCalledTimes(1);
    expect(mocks.registrarInconsistencias).toHaveBeenLastCalledWith([expect.objectContaining({ chave: CHAVE })], "c1");
    expect(mocks.fecharRodada.mock.calls[0][1]).toMatchObject({ chamadoId: "c1", mensagem: expect.stringContaining("https://r/tickets/c1") });
  });

  it("a que já tem chamado não abre outro", async () => {
    mocks.semChamado.mockResolvedValue(new Set());
    expect(await rodarConferencia()).toMatchObject({ achadas: 1, novas: 0, chamado: null });
    expect(mocks.abrirChamado).not.toHaveBeenCalled();
    expect(mocks.fecharRodada.mock.calls[0][1].mensagem).toContain("Nenhuma inconsistência nova");
  });

  it("Responsum fora do ar: avisa assim mesmo e deixa para a próxima", async () => {
    mocks.abrirChamado.mockRejectedValue(new Error("fora do ar"));
    const silencio = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await rodarConferencia()).toMatchObject({ novas: 1, chamado: null, enviado: true });
    silencio.mockRestore();
    expect(mocks.registrarInconsistencias).toHaveBeenCalledTimes(1);
    expect(mocks.registrarInconsistencias).toHaveBeenCalledWith(expect.anything(), null);
    expect(mocks.fecharRodada.mock.calls[0][1].mensagem).toContain("Não consegui abrir o chamado");
  });

  it("a rodada de hoje já começou: não faz nada", async () => {
    mocks.abrirRodada.mockResolvedValue(null);
    expect(await rodarConferencia()).toMatchObject({ jaRodou: true, enviado: false });
    expect(mocks.linhas).not.toHaveBeenCalled();
  });

  it("simulação não grava, não abre chamado e não manda", async () => {
    const rodada = await rodarConferencia({ simular: true });
    expect(rodada.previa?.titulo).toContain("1 inconsistência");
    for (const gravacao of [mocks.abrirRodada, mocks.fecharRodada, mocks.registrarInconsistencias, mocks.abrirChamado]) expect(gravacao).not.toHaveBeenCalled();
  });

  it("leitura do VIOS parada: diz que não conferiu, em vez de acusar falta", async () => {
    mocks.copia.mockResolvedValue({ data: [{ sincronizado_em: "2026-12-01T05:00:00Z" }], error: null });
    const rodada = await rodarConferencia();
    expect(rodada.mensagem).toContain("Não consegui conferir hoje: a leitura do VIOS no SAMA está parada desde 01/12/2026");
    expect(mocks.abrirChamado).not.toHaveBeenCalled();
  });

  it("falha no meio: o grupo fica sabendo", async () => {
    mocks.linhas.mockRejectedValue(new Error("banco fora"));
    await expect(rodarConferencia()).rejects.toThrow("banco fora");
    expect(mocks.avisarRodadaComErro).toHaveBeenCalledWith("r1", "a conferência dos agendamentos", expect.any(Error));
  });
});
