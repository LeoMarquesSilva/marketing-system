import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const upsert = vi.hoisted(() => vi.fn());
vi.mock("@/lib/vistagem/server", () => ({ admin: () => ({ from: () => ({ upsert }) }), hojeEmSaoPaulo: () => "2026-12-16" }));

const { registrarEtapasComFalha, registrarFalhaDaRotina } = await import("./rotina-com-falha");
const chaves = () => upsert.mock.calls.map(([linha]) => (linha as { chave: string }).chave);

beforeEach(() => {
  upsert.mockReset();
  upsert.mockResolvedValue({ error: null });
});

describe("falha de uma rotina do Orquestra", () => {
  it("o mesmo erro no mesmo dia tem a mesma chave, mesmo com outro número no texto", async () => {
    await registrarFalhaDaRotina("Gestão de Prazos", new Error("tempo esgotado em 8012 ms"));
    await registrarFalhaDaRotina("Gestão de Prazos", new Error("tempo esgotado em 9120 ms"));
    await registrarFalhaDaRotina("Gestão de Prazos", new Error("sem rede"));
    const [a, b, c] = chaves();
    expect(a).toMatch(/^rotina:\w+:\w+:2026-12-16$/);
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });

  it("não atrapalha quem chama quando o banco não responde", async () => {
    upsert.mockRejectedValue(new Error("fora do ar"));
    const silencio = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(registrarFalhaDaRotina("Busca no DJEN", "x")).resolves.toBeUndefined();
    silencio.mockRestore();
  });

  it("das etapas, só as que falharam, com o nome que o grupo entende", async () => {
    await registrarEtapasComFalha("Importação da Kurier", { pastasVios: { erro: "sem rede" }, central: { enviadas: 2 }, triagem: { erro: null }, bkp: null, resultados: [] });
    expect(upsert.mock.calls.map(([linha]) => (linha as { robo: string }).robo)).toEqual(["Importação da Kurier, pastas do VIOS"]);
  });
});
