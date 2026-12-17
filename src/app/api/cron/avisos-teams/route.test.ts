import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const retirarAvisosDoTeams = vi.fn(async (): Promise<unknown[]> => [{ id: "a" }]);
const registrarEnviosDoTeams = vi.fn(async () => ({ enviados: 1, falhas: 0 }));
const registrarFalhaDaRotina = vi.fn(async () => undefined);
vi.mock("@/lib/notifications/avisos-teams-server", () => ({ ROTINA: "Aviso no Teams", retirarAvisosDoTeams, registrarEnviosDoTeams }));
vi.mock("@/lib/vigia/rotina-com-falha", () => ({ registrarFalhaDaRotina }));

const { POST } = await import("./route");
const chamada = (corpo: unknown, token = "segredo") =>
  new Request("http://localhost/api/cron/avisos-teams", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(corpo) });

describe("POST /api/cron/avisos-teams", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("VISTAGEM_RESUMO_SLA_TOKEN", "segredo");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("recusa sem a chave do n8n, e tudo se a variável não existir", async () => {
    expect((await POST(chamada({ acao: "retirar" }, "outra"))).status).toBe(401);
    vi.stubEnv("VISTAGEM_RESUMO_SLA_TOKEN", "");
    expect((await POST(chamada({ acao: "retirar" }, ""))).status).toBe(401);
    expect(retirarAvisosDoTeams).not.toHaveBeenCalled();
  });

  it("retira, registra o resultado e recusa o que não conhece", async () => {
    expect(await (await POST(chamada({ acao: "retirar" }))).json()).toEqual({ avisos: [{ id: "a" }] });
    const id = "11111111-1111-4111-8111-111111111111";
    expect(await (await POST(chamada({ acao: "resultado", envios: [{ id, ok: true }] }))).json()).toEqual({ enviados: 1, falhas: 0 });
    expect(registrarEnviosDoTeams).toHaveBeenCalledWith([{ id, ok: true, erro: null }]);
    expect((await POST(chamada({}))).status).toBe(400);
  });

  it("falha fica registrada para o vigia", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    retirarAvisosDoTeams.mockRejectedValueOnce(new Error("banco fora"));
    expect((await POST(chamada({ acao: "retirar" }))).status).toBe(500);
    expect(registrarFalhaDaRotina).toHaveBeenCalledWith("Aviso no Teams", expect.any(Error));
  });
});
