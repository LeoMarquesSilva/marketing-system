import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const tabelas = vi.hoisted(() => ({ linhas: {} as Record<string, unknown[]> }));
/** Qualquer filtro devolve a própria consulta; o await entrega as linhas da tabela. */
const banco = vi.hoisted(() => () => ({
  from: (tabela: string) => {
    const consulta: unknown = new Proxy(
      {},
      { get: (_, nome) => (nome === "then" ? (pronto: (r: unknown) => void) => pronto({ data: tabelas.linhas[tabela] ?? [], error: null }) : () => consulta) }
    );
    return consulta;
  },
}));
vi.mock("@/lib/vistagem/sama", () => ({ sama: banco }));
vi.mock("@/lib/vistagem/server", () => ({ admin: banco, hojeEmSaoPaulo: () => "2026-12-15" }));
vi.mock("@/lib/vistagem/feriados", () => ({ carregarFeriados: async () => [] }));
vi.mock("./conferencia-server", () => ({ leituraDoVios: async () => "2026-12-15T15:10:00Z" }));
vi.mock("./erros-server", () => ({ ROBO_POR_OPERACAO: {} }));
vi.mock("./registro-server", () => ({ emLotes: () => [] }));

const { coletarParados } = await import("./parados-server");

describe("o que está parado na Vistagem", () => {
  it("a pendente de vistagem não entra (o resumo do SLA já cobra); a que espera a Conferência, sim", async () => {
    const parada = (status: string, processo: string) => ({ id: processo, numero_processo: processo, status, area_processo: "Cível", created_at: "2026-12-10T12:00:00Z", vistado_em: null });
    tabelas.linhas = { vistagem_publicacoes: [parada("juridico_vistar", "A"), parada("controladoria_vistar", "B")] };
    const { grupos } = await coletarParados(new Date("2026-12-15T15:10:00Z"));
    const daVistagem = grupos.filter((grupo) => grupo.titulo.startsWith("Sem agendamento"));
    expect(daVistagem).toEqual([{ titulo: "Sem agendamento: na Conferência, sem liberar", itens: [{ rotulo: "B (Cível)", desde: "2026-12-10T12:00:00Z" }] }]);
  });
});
