import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Linha = Record<string, unknown>;
const mocks = vi.hoisted(() => ({
  tabelas: {} as Record<string, Record<string, unknown>[]>,
  erro: null as { message: string } | null,
  avisar: vi.fn(),
  teams: vi.fn(),
  /** Roda entre a leitura e a marca do lembrete: simula outra rodada ou alguém vistando no meio. */
  antesDeMarcar: null as (() => void) | null,
}));

/** Banco de mentira com os filtros que o aviso usa (eq, is, in, not is null, or do login). */
const banco = () => ({
  from: (tabela: string) => {
    const filtros: ((linha: Linha) => boolean)[] = [];
    let mudanca: Linha | null = null;
    const rodar = () => {
      if (mocks.erro) return { data: null, error: mocks.erro };
      if (mudanca) mocks.antesDeMarcar?.();
      const achadas = (mocks.tabelas[tabela] ?? []).filter((linha) => filtros.every((filtro) => filtro(linha)));
      if (mudanca) for (const linha of achadas) Object.assign(linha, mudanca);
      return { data: achadas.map((linha) => ({ ...linha })), error: null };
    };
    const consulta = {
      select: () => consulta,
      order: () => consulta,
      limit: () => consulta,
      update: (valores: Linha) => ((mudanca = valores), consulta),
      eq: (coluna: string, valor: unknown) => (filtros.push((linha) => linha[coluna] === valor), consulta),
      is: (coluna: string, valor: unknown) => (filtros.push((linha) => (linha[coluna] ?? null) === valor), consulta),
      in: (coluna: string, valores: unknown[]) => (filtros.push((linha) => valores.includes(linha[coluna])), consulta),
      not: (coluna: string) => (filtros.push((linha) => linha[coluna] != null), consulta),
      or: (texto: string) => (filtros.push((linha) => texto.split(",").some((parte) => linha[parte.split(".eq.")[0]] === parte.split(".eq.")[1])), consulta),
      maybeSingle: async () => {
        const { data, error } = rodar();
        return { data: data?.[0] ?? null, error };
      },
      then: (pronto: (r: unknown) => void) => pronto(rodar()),
    };
    return consulta;
  },
});
vi.mock("./server", () => ({
  admin: banco,
  falhou: (contexto: string, erro: { message: string }) => {
    throw new Error(`${contexto}: ${erro.message}`);
  },
}));
vi.mock("./feriados", () => ({ carregarFeriados: async () => [] }));
vi.mock("@/lib/notifications/avisos-teams-server", () => ({ avisarNoTeams: mocks.teams }));
vi.mock("@/lib/notifications/navegador-server", () => ({ avisarNoNavegador: mocks.avisar }));

const { avisarDevolucao, devolucoesParaRefazer, lembrarDevolucoes } = await import("./devolucao-aviso-server");

const DEVOLVIDA_EM = "2026-12-16T16:34:00.000Z"; // 13h34
const DEPOIS = new Date("2026-12-16T18:40:00Z"); // 15h40
const publicacao = (campos: Linha = {}): Linha => ({
  id: "p1",
  numero_processo: "0007949-31.2024.8.26.0068",
  numero_processo_original: "x",
  status: "juridico_vistar",
  vistado_por: "login-mariana",
  revistado_por: null,
  revistado_em: null,
  reaberta_em: null,
  transferido_em: null,
  devolvido_por: "login-giovanna",
  devolvido_em: DEVOLVIDA_EM,
  devolucao_motivo: "Data fatal: errada",
  devolucao_origem: "conferencia",
  devolucao_lembrete_em: null,
  ...campos,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.erro = null;
  mocks.antesDeMarcar = null;
  mocks.avisar.mockResolvedValue({ enviados: 1, avisadas: ["user-mariana"] });
  mocks.teams.mockResolvedValue({ naFila: false, motivo: "o Teams está desligado" });
  mocks.tabelas = {
    vistagem_publicacoes: [publicacao()],
    users: [
      { id: "user-mariana", auth_id: "login-mariana", name: "Mariana Araújo", is_active: true },
      { id: "user-ana", auth_id: "login-ana", name: "Ana Clara", is_active: true },
      { id: "user-giovanna", auth_id: "login-giovanna", name: "Giovanna Pereira", is_active: true },
    ],
  };
});

describe("aviso na hora da devolução", () => {
  it("vai só para quem vistou, com quem devolveu no texto", async () => {
    expect(await avisarDevolucao("p1")).toEqual({ avisada: true });
    expect(mocks.avisar).toHaveBeenCalledTimes(1);
    const [pessoas, aviso] = mocks.avisar.mock.calls[0];
    expect(pessoas).toEqual(["user-mariana"]);
    expect(aviso.body).toContain("Devolvida por Giovanna Pereira na Conferência");
  });

  it("na segunda devolução, vai para quem refez", async () => {
    mocks.tabelas.vistagem_publicacoes = [publicacao({ revistado_por: "login-ana", revistado_em: "2026-12-16T15:00:00.000Z" })];
    await avisarDevolucao("p1");
    expect(mocks.avisar.mock.calls[0][0]).toEqual(["user-ana"]);
  });

  it("não avisa quem devolveu a própria vistagem, nem quem saiu do escritório", async () => {
    mocks.tabelas.vistagem_publicacoes = [publicacao({ devolvido_por: "login-mariana" })];
    expect((await avisarDevolucao("p1")).avisada).toBe(false);
    mocks.tabelas.vistagem_publicacoes = [publicacao()];
    mocks.tabelas.users[0].is_active = false;
    expect((await avisarDevolucao("p1")).avisada).toBe(false);
    expect(mocks.avisar).not.toHaveBeenCalled();
  });

  it("vai também no Teams, com uma chave por devolução; basta um dos caminhos para contar como avisada", async () => {
    mocks.avisar.mockResolvedValue({ enviados: 0, avisadas: [] });
    expect(await avisarDevolucao("p1")).toEqual({ avisada: false, motivo: "navegador: a pessoa ainda não ativou os avisos; Teams: o Teams está desligado" });
    mocks.teams.mockResolvedValue({ naFila: true });
    expect(await avisarDevolucao("p1")).toEqual({ avisada: true });
    expect(mocks.teams.mock.calls[0][0]).toMatchObject({ chave: `devolucao:p1:${DEVOLVIDA_EM}`, userId: "user-mariana", publicacaoId: "p1" });
  });

  it("nunca derruba a devolução", async () => {
    mocks.erro = { message: "banco fora" };
    expect(await avisarDevolucao("p1")).toEqual({ avisada: false, motivo: "carregar a vistagem devolvida: banco fora" });
  });
});

describe("lembrete de 2 horas úteis", () => {
  it("sai uma vez só, mesmo com a rotina rodando de 5 em 5 minutos", async () => {
    expect(await lembrarDevolucoes(new Date("2026-12-16T18:30:00Z"))).toEqual({ lembradas: 0, semAviso: 0 });
    expect(await lembrarDevolucoes(DEPOIS)).toEqual({ lembradas: 1, semAviso: 0 });
    expect(await lembrarDevolucoes(new Date(DEPOIS.getTime() + 5 * 60_000))).toEqual({ lembradas: 0, semAviso: 0 });
    expect(mocks.avisar).toHaveBeenCalledTimes(1);
    expect(mocks.avisar.mock.calls[0][1].title).toBe("Lembrete: vistagem devolvida sem refazer");
    expect(mocks.teams).toHaveBeenCalledTimes(1);
    expect(mocks.teams.mock.calls[0][0].chave).toBe(`lembrete:p1:${DEVOLVIDA_EM}`);
  });

  it("não sai se outra rodada marcou antes ou se a pessoa vistou no meio", async () => {
    mocks.antesDeMarcar = () => (mocks.tabelas.vistagem_publicacoes[0].devolucao_lembrete_em = "2026-12-16T18:39:59.000Z");
    expect((await lembrarDevolucoes(DEPOIS)).lembradas).toBe(0);
    mocks.tabelas.vistagem_publicacoes = [publicacao()];
    mocks.antesDeMarcar = () => (mocks.tabelas.vistagem_publicacoes[0].status = "controladoria_vistar");
    expect((await lembrarDevolucoes(DEPOIS)).lembradas).toBe(0);
    expect(mocks.avisar).not.toHaveBeenCalled();
  });

  it("a devolução nova ganha lembrete de novo", async () => {
    mocks.tabelas.vistagem_publicacoes = [publicacao({ devolucao_lembrete_em: "2026-12-15T18:00:00.000Z" })];
    expect((await lembrarDevolucoes(DEPOIS)).lembradas).toBe(1);
  });

  it("antes de a coluna existir, não manda nada (senão repetiria a cada rodada)", async () => {
    mocks.erro = { message: 'column vistagem_publicacoes.devolucao_lembrete_em does not exist' };
    expect(await lembrarDevolucoes(DEPOIS)).toEqual({ lembradas: 0, semAviso: 0 });
  });
});

describe("sino", () => {
  it("mostra só as que esperam por esta pessoa", async () => {
    mocks.tabelas.vistagem_publicacoes = [
      publicacao(),
      publicacao({ id: "p2", revistado_por: "login-ana" }),
      publicacao({ id: "p3", status: "controladoria_vistar" }),
      publicacao({ id: "p4", transferido_em: "2026-12-16T17:00:00.000Z" }),
    ];
    expect(await devolucoesParaRefazer("login-mariana")).toEqual([
      { id: "p1", processo: "0007949-31.2024.8.26.0068", motivo: "Data fatal: errada", por: "Giovanna Pereira", em: DEVOLVIDA_EM, origem: "conferencia" },
    ]);
    expect((await devolucoesParaRefazer("login-ana")).map((item) => item.id)).toEqual(["p2"]);
  });
});
