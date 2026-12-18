import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TENTATIVAS, lerDeNovoSeCortada } from "./leitura-cortada";

vi.mock("server-only", () => ({}));

const CORTADA = { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } };
const BOA = { data: [] as unknown[], error: null };

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("lerDeNovoSeCortada", () => {
  const lendo = (...respostas: { data: unknown; error: { code?: string; message: string } | null }[]) => vi.fn(async () => respostas.shift() ?? CORTADA);

  it("repete a leitura cortada por tempo e devolve a que deu certo", async () => {
    const ler = lendo(CORTADA, BOA);
    expect(await lerDeNovoSeCortada(ler, "teste", 0)).toBe(BOA);
    expect(ler).toHaveBeenCalledTimes(2);
  });

  it("reconhece o corte também pelo texto, sem o código", async () => {
    const ler = lendo({ data: null, error: { message: "canceling statement due to statement timeout" } }, BOA);
    expect(await lerDeNovoSeCortada(ler, "teste", 0)).toBe(BOA);
  });

  it("para na última tentativa e devolve o erro", async () => {
    const ler = lendo();
    expect(await lerDeNovoSeCortada(ler, "teste", 0)).toBe(CORTADA);
    expect(ler).toHaveBeenCalledTimes(TENTATIVAS);
  });

  it("não repete a que deu certo nem outro erro", async () => {
    const certa = lendo(BOA);
    await lerDeNovoSeCortada(certa, "teste", 0);
    expect(certa).toHaveBeenCalledTimes(1);
    const semPermissao = lendo({ data: null, error: { code: "42501", message: "permission denied" } }, BOA);
    expect((await lerDeNovoSeCortada(semPermissao, "teste", 0)).error?.code).toBe("42501");
    expect(semPermissao).toHaveBeenCalledTimes(1);
  });
});

/** Consulta do Supabase de mentira: qualquer filtro devolve ela mesma, e o `await` pega a próxima resposta. */
function consulta(responder: () => unknown) {
  const ela: unknown = new Proxy({}, { get: (_, nome) => (nome === "then" ? (ok: (r: unknown) => void, erro: (e: unknown) => void) => Promise.resolve().then(responder).then(ok, erro) : () => ela) });
  return ela;
}

describe("conferirComVios com o SAMA lento", () => {
  const leituras: unknown[] = [];
  const gravadas: string[] = [];

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    leituras.length = 0;
    gravadas.length = 0;
    vi.doMock("@/lib/vistagem/sama", () => ({ sama: () => ({ from: () => consulta(() => leituras.shift() ?? BOA) }) }));
    vi.doMock("@/lib/vistagem/pessoas-server", () => ({ pessoasPorNome: vi.fn() }));
    vi.doMock("@/lib/ops-planner/business-days-server", () => ({ loadEhDiaUtil: vi.fn() }));
    vi.doMock("./server", () => ({
      GestaoPrazosError: Error,
      exigirQueAcompanha: vi.fn(),
      falhou: (contexto: string) => {
        throw new Error(`Não foi possível ${contexto}.`);
      },
      db: () => ({ from: (tabela: string) => consulta(() => (gravadas.push(tabela), BOA)) }),
    }));
  });
  afterEach(() => vi.useRealTimers());

  const rodar = async () => {
    const { conferirComVios } = await import("./prazos-server");
    const rodada = conferirComVios("2026-12-21").then(
      () => "saiu",
      (erro: Error) => erro.message
    );
    await vi.runAllTimersAsync();
    return rodada;
  };

  it("monta a lista quando só a primeira leitura é cortada", async () => {
    leituras.push(CORTADA, CORTADA);
    expect(await rodar()).toBe("saiu");
    expect(gravadas).toContain("gestao_prazos_dias");
  });

  it("falha, sem registrar o dia, quando todas são cortadas", async () => {
    leituras.push(...Array(2 * TENTATIVAS).fill(CORTADA));
    expect(await rodar()).toBe("Não foi possível ler os prazos do VIOS.");
    expect(gravadas).not.toContain("gestao_prazos_dias");
  });
});
