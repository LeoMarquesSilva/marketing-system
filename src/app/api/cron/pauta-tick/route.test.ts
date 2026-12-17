import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chaveDosEnvios } from "@/lib/vistagem/envios-auth";

const rodarRotina = vi.fn(async () => ({ vios: "em dia" }));
const avisarLembretes = vi.fn(async () => ({ lembretes: 1 }));
const verificarRobos = vi.fn(async () => ({ conferidos: 6 }));
const falhas = { registrarFalhaDaRotina: vi.fn(async () => undefined), registrarEtapasComFalha: vi.fn(async () => undefined) };
const vigiar = vi.fn(async (): Promise<unknown> => ({ erros: null, reenviadas: 0, rodadas: [] }));
vi.mock("@/lib/notifications/avisos-teams-server", () => ({ ROTINA: "Aviso no Teams", cobrarAvisosDoTeams: vi.fn(async () => ({ naFila: 0, semResposta: 0 })) }));
const lembrarDevolucoes = vi.fn(async () => ({ lembradas: 1, semAviso: 0 }));
vi.mock("@/lib/vistagem/devolucao-aviso-server", () => ({ lembrarDevolucoes }));
vi.mock("@/lib/audiencias/rotina-server", () => ({ rodarRotina }));
vi.mock("@/lib/audiencias/avisos-server", () => ({ avisarLembretes }));
vi.mock("@/lib/robos/saude-server", () => ({ verificarRobos }));
vi.mock("@/lib/vigia/vigia-server", () => ({ vigiar }));
vi.mock("@/lib/vigia/rotina-com-falha", () => falhas);

const { GET } = await import("./route");

function chamada(token?: string, parametro = ""): Request {
  return new Request(`http://localhost/api/cron/pauta-tick${parametro && `?${parametro}`}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
}

describe("GET /api/cron/pauta-tick", () => {
  beforeEach(() => {
    rodarRotina.mockClear();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-de-teste");
    vi.stubEnv("CRON_SECRET", "segredo-do-cron");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("recusa sem chave ou com chave errada, sem rodar a rotina", async () => {
    expect((await GET(chamada())).status).toBe(401);
    expect((await GET(chamada("errada"))).status).toBe(401);
    expect((await GET(chamada("service-role-de-teste"))).status).toBe(401);
    expect(rodarRotina).not.toHaveBeenCalled();
  });

  it("?ping com a chave do SAMA só confere a chave", async () => {
    const resposta = await GET(chamada(chaveDosEnvios("service-role-de-teste")!, "ping"));
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ success: true, ping: true });
    expect(rodarRotina).not.toHaveBeenCalled();
  });

  it("?lembretes manda os lembretes, confere os robôs e roda o vigia; um que cai não segura os outros", async () => {
    verificarRobos.mockRejectedValueOnce(new Error("sem rede"));
    const silencio = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const resposta = await GET(chamada("segredo-do-cron", "lembretes"));
    silencio.mockRestore();
    expect(await resposta.json()).toEqual({ success: true, lembretes: { lembretes: 1 }, robos: null, vigia: { erros: null, reenviadas: 0, rodadas: [] }, devolucoes: { lembradas: 1, semAviso: 0 }, teams: { naFila: 0, semResposta: 0 } });
    expect(vigiar).toHaveBeenCalledWith({ rodadasDoDia: true });
    expect(falhas.registrarFalhaDaRotina).toHaveBeenCalledWith("Conferência dos robôs no ar", expect.any(Error));
    expect(rodarRotina).not.toHaveBeenCalled();
  });

  it("falha no lembrete das devolvidas fica registrada e não segura os lembretes da Pauta", async () => {
    lembrarDevolucoes.mockRejectedValueOnce(new Error("banco fora"));
    const silencio = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const corpo = await (await GET(chamada("segredo-do-cron", "lembretes"))).json();
    silencio.mockRestore();
    expect(corpo).toMatchObject({ success: true, lembretes: { lembretes: 1 }, devolucoes: null });
    expect(falhas.registrarFalhaDaRotina).toHaveBeenCalledWith("Lembrete das vistagens devolvidas", expect.any(Error));
  });

  it("roda a rotina com a chave do SAMA (pg_cron) ou com o CRON_SECRET (Vercel)", async () => {
    expect((await GET(chamada(chaveDosEnvios("service-role-de-teste")!))).status).toBe(200);
    expect((await GET(chamada("segredo-do-cron"))).status).toBe(200);
    expect(rodarRotina).toHaveBeenCalledTimes(2);
  });
});
