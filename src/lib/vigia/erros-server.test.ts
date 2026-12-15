import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({ respostas: new Map<string, { data: unknown; error: { message: string } | null }>(), enviarAviso: vi.fn(), fecharErros: vi.fn(), jaAvisados: vi.fn(), reservarErros: vi.fn() }));
vi.mock("./registro-server", () => ({
  enviarAviso: mocks.enviarAviso,
  entregue: (envio: { enviado: boolean }) => envio.enviado,
  fecharErros: mocks.fecharErros,
  jaAvisados: mocks.jaAvisados,
  reservarErros: mocks.reservarErros,
}));
/** Qualquer consulta encadeada devolve as linhas da tabela. */
const banco = () => ({
  from: (tabela: string) => {
    const resposta = Promise.resolve(mocks.respostas.get(tabela) ?? { data: [], error: null });
    const consulta: object = new Proxy({}, { get: (_, nome) => (nome === "then" ? resposta.then.bind(resposta) : () => consulta) });
    return consulta;
  },
});
vi.mock("@/lib/vistagem/server", () => ({ admin: banco }));
vi.mock("@/lib/vistagem/sama", () => ({ sama: banco }));

const { avisarErrosDosRobos, coletarErros } = await import("./erros-server");

const AGORA = new Date("2026-12-15T15:00:00Z");
const doVios = (id: string, campos = {}) => ({ id, operacao: "criar", pasta: "1000000-11.2026.8.26.0100", erro: "Tempo limite de 180s excedido", tentativas: 1, atualizado_em: "2026-12-15T14:55:00Z", ...campos });
const dosAutos = { id: "a1", cnj: "1000000-11.2026.8.26.0100", erro: "fora do ar", tentativas: 1, atualizado_em: "2026-12-15T14:50:00Z" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.respostas.clear();
  mocks.enviarAviso.mockResolvedValue({ enviado: true });
  mocks.jaAvisados.mockResolvedValue({ avisados: new Set(), ultimoAviso: "2026-12-15T14:58:00Z" });
  mocks.reservarErros.mockImplementation(async (itens: { chave: string }[], _agora: Date, antigos: Set<string>) => new Set(itens.map((item) => item.chave).filter((chave) => !antigos.has(chave))));
});

describe("aviso de erro dos robôs", () => {
  it("cada tentativa que falha é um erro; o cancelado antes de começar não é", async () => {
    mocks.respostas.set("vios_agendamentos", { data: [doVios("1"), doVios("2", { tentativas: 3 }), doVios("3", { erro: "Cancelado antes de o robô começar." })], error: null });
    expect((await coletarErros(AGORA)).erros.map((erro) => erro.chave)).toEqual(["vios:1:1", "vios:2:3"]);
  });

  it("uma fonte que não responde não segura as outras", async () => {
    mocks.respostas.set("vios_agendamentos", { data: [doVios("1")], error: null });
    mocks.respostas.set("proc_autos_pedidos", { data: null, error: { message: "x" } });
    const silencio = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { erros, semResposta } = await coletarErros(AGORA);
    silencio.mockRestore();
    expect(erros).toHaveLength(1);
    expect(semResposta).toEqual(["download dos autos"]);
  });

  it("erro do VIOS sai na hora; o já avisado não sai de novo", async () => {
    mocks.respostas.set("vios_agendamentos", { data: [doVios("1"), doVios("2")], error: null });
    mocks.jaAvisados.mockResolvedValue({ avisados: new Set(["vios:2:1"]), ultimoAviso: "2026-12-15T14:58:00Z" });
    expect(await avisarErrosDosRobos(AGORA)).toMatchObject({ lidos: 2, avisados: 1, enviado: true });
    expect(mocks.fecharErros).toHaveBeenCalledWith(new Set(["vios:1:1"]), true);
  });

  it("os outros robôs esperam meia hora do último aviso, para sair num só", async () => {
    mocks.respostas.set("proc_autos_pedidos", { data: [dosAutos], error: null });
    expect(await avisarErrosDosRobos(AGORA)).toMatchObject({ avisados: 0, enviado: false });
    mocks.jaAvisados.mockResolvedValue({ avisados: new Set(), ultimoAviso: "2026-12-15T14:20:00Z" });
    expect(await avisarErrosDosRobos(AGORA)).toMatchObject({ avisados: 1, enviado: true });
  });

  it("na primeira rodada da vida, o que é de ontem para trás não sai", async () => {
    mocks.respostas.set("vios_agendamentos", { data: [doVios("1"), doVios("2", { atualizado_em: "2026-12-12T14:00:00Z" })], error: null });
    mocks.jaAvisados.mockResolvedValue({ avisados: new Set(), ultimoAviso: null });
    expect(await avisarErrosDosRobos(AGORA)).toMatchObject({ avisados: 1 });
  });

  it("WhatsApp fora do ar: solta para a próxima rodada tentar", async () => {
    mocks.respostas.set("vios_agendamentos", { data: [doVios("1")], error: null });
    mocks.enviarAviso.mockResolvedValue({ enviado: false, motivo: "sem rede" });
    await avisarErrosDosRobos(AGORA);
    expect(mocks.fecharErros).toHaveBeenCalledWith(new Set(["vios:1:1"]), false);
  });
});
