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
vi.mock("./erros-server", () => ({ coletarErros: async () => ({ erros: [], semResposta: [] }) }));
vi.mock("./fontes-server", () => ({ ROBO_POR_OPERACAO: {} }));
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

describe("a pasta que o robô não abriu", () => {
  const AGORA = new Date("2026-12-16T15:10:00Z");
  const pastas = async () => (await coletarParados(AGORA)).grupos.find((grupo) => grupo.titulo === "Abertura de pasta: o robô não abriu")?.itens ?? [];
  const pedido = { id: "p1", status: "pendente", origem: "orquestra", processo: "1000000-11.2026.8.26.0100", robo: { erro: "fora do ar" }, criado_em: "2026-12-14T12:00:00Z" };
  const naEntrada = (envio: object) => ({ id: "i1", cnj: "1000000-11.2026.8.26.0100", envio });

  it("o pedido antigo da Central sai da lista quando a linha foi de novo, direto ao robô", async () => {
    tabelas.linhas = { pastas_solicitacoes: [pedido], proc_entrada_itens: [naEntrada({ situacao: "erro", pedidoId: "p1", enviadoEm: "2026-12-14T12:00:00Z" })] };
    expect(await pastas()).toHaveLength(1);
    tabelas.linhas = { pastas_solicitacoes: [pedido], proc_entrada_itens: [naEntrada({ situacao: "feito", enviadoEm: "2026-12-16T12:00:00Z" })] };
    expect(await pastas()).toEqual([]);
  });

  it("a linha da Entrada de clientes com erro há mais de 1 dia entra; a de hoje, não", async () => {
    tabelas.linhas = { proc_entrada_itens: [naEntrada({ situacao: "erro", erro: "Abertura da pasta: fora do ar", enviadoEm: "2026-12-15T12:00:00Z" })] };
    expect(await pastas()).toEqual([{ rotulo: "1000000-11.2026.8.26.0100", desde: "2026-12-15T12:00:00Z", detalhe: "fora do ar" }]);
    tabelas.linhas = { proc_entrada_itens: [naEntrada({ situacao: "erro", enviadoEm: "2026-12-16T12:00:00Z" })] };
    expect(await pastas()).toEqual([]);
  });
});

describe("rotina que parou de rodar", () => {
  it("avisa a lista da Gestão de Prazos que não saiu e o catálogo do VIOS de mais de uma semana", async () => {
    tabelas.linhas = { gestao_prazos_dias: [{ dia: "2026-12-14", atualizado_em: "2026-12-14T15:20:00Z" }], vios_fluxos_tarefas: [{ atualizado_em: "2026-12-01T17:29:00Z" }], vios_materias: [{ atualizado_em: "2026-12-14T17:29:00Z" }] };
    const { grupos } = await coletarParados(new Date("2026-12-15T15:10:00Z"));
    expect(grupos.find((grupo) => grupo.titulo === "Rotina que parou de rodar")?.itens.map((item) => item.rotulo)).toEqual(["Lista de hoje da Gestão de Prazos, que não saiu às 6h15", "Atualização do catálogo do VIOS (fluxos, tipos, matérias e feriados)"]);
  });
});
