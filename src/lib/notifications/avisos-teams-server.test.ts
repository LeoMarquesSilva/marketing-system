import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Linha = Record<string, unknown>;
const mocks = vi.hoisted(() => ({
  tabelas: {} as Record<string, Record<string, unknown>[]>,
  erro: null as { message: string } | null,
  falha: vi.fn(),
  conta: vi.fn(),
}));

/** Banco de mentira com o que a fila usa, inclusive a chave única de avisos_teams. */
const banco = () => ({
  from: (tabela: string) => {
    const filtros: ((linha: Linha) => boolean)[] = [];
    let mudanca: Linha | null = null;
    let nova: Linha | null = null;
    const rodar = () => {
      if (mocks.erro) return { data: null, error: mocks.erro };
      const linhas = (mocks.tabelas[tabela] ??= []);
      if (nova) {
        if (linhas.some((linha) => linha.chave === nova!.chave)) return { data: [], error: null };
        const criada = { id: `aviso-${linhas.length + 1}`, criado_em: "2026-12-17T13:00:00.000Z", tentativas: 0, ...nova };
        linhas.push(criada);
        return { data: [criada], error: null };
      }
      const achadas = linhas.filter((linha) => filtros.every((filtro) => filtro(linha)));
      if (mudanca) for (const linha of achadas) Object.assign(linha, mudanca);
      return { data: achadas.map((linha) => ({ ...linha })), error: null };
    };
    const consulta = {
      select: () => consulta,
      order: () => consulta,
      limit: () => consulta,
      update: (valores: Linha) => ((mudanca = valores), consulta),
      upsert: (valores: Linha) => ((nova = valores), consulta),
      eq: (coluna: string, valor: unknown) => (filtros.push((linha) => linha[coluna] === valor), consulta),
      is: (coluna: string, valor: unknown) => (filtros.push((linha) => (linha[coluna] ?? null) === valor), consulta),
      in: (coluna: string, valores: unknown[]) => (filtros.push((linha) => valores.includes(linha[coluna])), consulta),
      maybeSingle: async () => {
        const { data, error } = rodar();
        return { data: data?.[0] ?? null, error };
      },
      then: (pronto: (r: unknown) => void) => pronto(rodar()),
    };
    return consulta;
  },
});
vi.mock("@/lib/vistagem/server", () => ({
  admin: banco,
  falhou: (contexto: string, erro: { message: string }) => {
    throw new Error(`${contexto}: ${erro.message}`);
  },
}));
vi.mock("@/lib/vigia/rotina-com-falha", () => ({ registrarFalhaDaRotina: mocks.falha }));
vi.mock("@/lib/microsoft-mail", () => ({ idDaContaMicrosoft: mocks.conta }));

const { avisarNoTeams, cobrarAvisosDoTeams, registrarEnviosDoTeams, retirarAvisosDoTeams } = await import("./avisos-teams-server");

const AGORA = new Date("2026-12-17T13:05:00Z");
const pedido = (campos = {}) => ({
  chave: "devolucao:p1:2026-12-17T13:00:00.000Z",
  userId: "u-mariana",
  publicacaoId: "p1",
  aviso: { title: "Vistagem devolvida para você", body: "0007949-31.2024.8.26.0068\nData errada", url: "/x" },
  ...campos,
});
const fila = () => mocks.tabelas.avisos_teams;
const chamadas = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-17T13:00:00Z") });
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  chamadas.mockResolvedValue({ ok: true, status: 200 });
  vi.stubGlobal("fetch", chamadas);
  mocks.erro = null;
  mocks.conta.mockImplementation(async (email: string) => `conta-${email.split("@")[0]}`);
  mocks.tabelas = {
    avisos_teams: [],
    vistagem_configuracoes: [{ chave: "avisosNoTeams", valor: { chamada: "https://n8n.exemplo/webhook/x", remetente: "controladoria@e.com" } }],
    vistagem_publicacoes: [{ id: "p1", status: "juridico_vistar", vistado_por: "l1", devolvido_em: "2026-12-17T13:00:00.000Z" }],
    users: [
      { id: "u-mariana", email: "mariana@e.com", is_active: true },
      { id: "u-ana", email: "ana@e.com", is_active: true },
      { id: "u-samuel", email: "controladoria@e.com", is_active: true },
    ],
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("pôr na fila", () => {
  it("guarda o aviso e chama o n8n sem levar conteúdo", async () => {
    expect(await avisarNoTeams(pedido())).toEqual({ naFila: true });
    expect(fila()).toHaveLength(1);
    expect(fila()[0]).toMatchObject({ user_id: "u-mariana", publicacao_id: "p1", vence_em: "2026-12-18T13:00:00.000Z" });
    const [endereco, opcoes] = chamadas.mock.calls[0];
    expect(endereco).toBe("https://n8n.exemplo/webhook/x");
    expect(opcoes.body).toBeUndefined();
  });

  it("o mesmo aviso não entra duas vezes", async () => {
    await avisarNoTeams(pedido());
    expect((await avisarNoTeams(pedido())).naFila).toBe(false);
    expect(fila()).toHaveLength(1);
    expect(chamadas).toHaveBeenCalledTimes(1);
  });

  it("no teste, só entra quem está na lista", async () => {
    (mocks.tabelas.vistagem_configuracoes[0].valor as Linha).somentePara = ["u-ana"];
    expect((await avisarNoTeams(pedido())).naFila).toBe(false);
    expect((await avisarNoTeams(pedido({ userId: "u-ana" }))).naFila).toBe(true);
    expect(fila().map((linha) => linha.user_id)).toEqual(["u-ana"]);
  });

  it("desligado ou sem a tabela, não faz nada nem acusa erro", async () => {
    mocks.tabelas.vistagem_configuracoes = [];
    expect(await avisarNoTeams(pedido())).toEqual({ naFila: false, motivo: "o Teams está desligado" });
    mocks.erro = { message: 'relation "public.avisos_teams" does not exist' };
    expect((await avisarNoTeams(pedido())).naFila).toBe(false);
    expect(await cobrarAvisosDoTeams(AGORA)).toEqual({ naFila: 0, semResposta: 0 });
    expect(mocks.falha).not.toHaveBeenCalled();
  });

  it("n8n fora do ar: o aviso fica na fila e a rodada seguinte chama de novo", async () => {
    chamadas.mockRejectedValueOnce(new Error("fora"));
    expect((await avisarNoTeams(pedido())).naFila).toBe(true);
    expect(await cobrarAvisosDoTeams(AGORA)).toEqual({ naFila: 1, semResposta: 0 });
    expect(chamadas).toHaveBeenCalledTimes(2);
    chamadas.mockResolvedValueOnce({ ok: false, status: 404 });
    await cobrarAvisosDoTeams(AGORA);
    expect(mocks.falha).toHaveBeenCalledTimes(1);
  });
});

describe("retirar", () => {
  it("entrega o chat das duas contas e a mensagem, uma vez só", async () => {
    await avisarNoTeams(pedido());
    const [aviso] = await retirarAvisosDoTeams(AGORA);
    expect(aviso.chat.members.map((membro) => membro["user@odata.bind"])).toEqual([
      "https://graph.microsoft.com/v1.0/users('conta-controladoria')",
      "https://graph.microsoft.com/v1.0/users('conta-mariana')",
    ]);
    expect(aviso.mensagem.body.content).toContain("0007949-31.2024.8.26.0068");
    expect(await retirarAvisosDoTeams(AGORA)).toEqual([]);
  });

  it("já vistada de novo, vencido, pessoa inativa ou a própria conta: sai da fila sem mandar", async () => {
    await avisarNoTeams(pedido());
    mocks.tabelas.vistagem_publicacoes[0].status = "controladoria_vistar";
    expect(await retirarAvisosDoTeams(AGORA)).toEqual([]);
    mocks.tabelas.vistagem_publicacoes[0].status = "juridico_vistar";

    await avisarNoTeams(pedido({ chave: "b" }));
    expect(await retirarAvisosDoTeams(new Date("2026-12-18T13:00:01Z"))).toEqual([]);
    await avisarNoTeams(pedido({ chave: "c" }));
    mocks.tabelas.users[0].is_active = false;
    expect(await retirarAvisosDoTeams(AGORA)).toEqual([]);
    await avisarNoTeams(pedido({ chave: "d", userId: "u-samuel" }));
    expect(await retirarAvisosDoTeams(AGORA)).toEqual([]);

    expect(fila().every((linha) => linha.encerrado_em)).toBe(true);
    expect(fila().map((linha) => linha.erro)).toEqual([
      "não precisa mais: já foi vistada de novo",
      "venceu antes de sair",
      "a pessoa não está mais ativa",
      "é a própria conta que manda os avisos",
    ]);
  });

  it("conta que não se acha não segura o aviso dos outros", async () => {
    await avisarNoTeams(pedido());
    await avisarNoTeams(pedido({ chave: "b", userId: "u-ana" }));
    mocks.conta.mockImplementation(async (email: string) => {
      if (email.startsWith("mariana")) throw new Error("A caixa não foi encontrada.");
      return email;
    });
    expect((await retirarAvisosDoTeams(AGORA)).map((aviso) => aviso.id)).toEqual(["aviso-2"]);
    expect(mocks.falha).toHaveBeenCalledTimes(1);
  });
});

describe("resultado", () => {
  it("enviado sai da fila", async () => {
    await avisarNoTeams(pedido());
    await retirarAvisosDoTeams(AGORA);
    expect(await registrarEnviosDoTeams([{ id: "aviso-1", ok: true, erro: null }], AGORA)).toEqual({ enviados: 1, falhas: 0 });
    expect(await cobrarAvisosDoTeams(AGORA)).toEqual({ naFila: 0, semResposta: 0 });
  });

  it("recusado volta para a fila até 3 tentativas; depois encerra e o vigia avisa", async () => {
    await avisarNoTeams(pedido());
    for (let i = 1; i <= 3; i += 1) {
      expect(await retirarAvisosDoTeams(AGORA)).toHaveLength(1);
      await registrarEnviosDoTeams([{ id: "aviso-1", ok: false, erro: "403" }], AGORA);
      expect(mocks.falha).toHaveBeenCalledTimes(i === 3 ? 1 : 0);
    }
    expect(await retirarAvisosDoTeams(AGORA)).toEqual([]);
    expect(fila()[0].encerrado_em).toBeTruthy();
  });

  it("retirado sem resposta não sai de novo: fecha em 10 minutos e o vigia avisa", async () => {
    await avisarNoTeams(pedido());
    await retirarAvisosDoTeams(AGORA);
    expect((await cobrarAvisosDoTeams(new Date(AGORA.getTime() + 5 * 60_000))).semResposta).toBe(0);
    expect((await cobrarAvisosDoTeams(new Date(AGORA.getTime() + 11 * 60_000))).semResposta).toBe(1);
    expect(mocks.falha).toHaveBeenCalledTimes(1);
    expect(await retirarAvisosDoTeams(AGORA)).toEqual([]);
  });
});
