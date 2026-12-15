import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PedidoDeAbertura } from "./capa-abertura";
import type { PastaSioe } from "./triagem";

const fila = vi.hoisted(() => ({ pedidos: [] as unknown[], noSioe: new Map<string, unknown[]>(), gravado: [] as Record<string, unknown>[], achou: true }));

vi.mock("server-only", () => ({}));
vi.mock("./sama", async (original) => ({ ...(await original<typeof import("./sama")>()), aberturasDaPublicacao: async () => fila.pedidos }));
vi.mock("./sioe", async (original) => ({ ...(await original<typeof import("./sioe")>()), buscarPastasPorCnj: async () => fila.noSioe }));
vi.mock("./server", async (original) => {
  const consulta = {
    eq: () => consulta,
    is: () => consulta,
    select: () => consulta,
    maybeSingle: async () => ({ data: fila.achou ? { id: "pub" } : null, error: null }),
  };
  return {
    ...(await original<typeof import("./server")>()),
    admin: () => ({ from: () => ({ update: (campos: Record<string, unknown>) => (fila.gravado.push(campos), consulta) }) }),
  };
});

import { pastaAbertaDepoisDeLiberar } from "./capa-abertura-server";

/** A abertura do 4184585-17 (07/12/2026), pedida 16 segundos depois de a publicação ser liberada. */
const pedido = (extra: Partial<PedidoDeAbertura> = {}): PedidoDeAbertura => ({
  id: "0f41f35e",
  status: "concluido",
  erro: null,
  simulado: false,
  autor: "Isadora Godoy Conte",
  criadoEm: "2026-12-07T14:01:16Z",
  atualizadoEm: "2026-12-07T14:03:31Z",
  resultado: { ci_pasta: "61738" },
  capa: {
    cnj: "4184585-17.2026.8.26.0000",
    cliente: "Axpr Valve Science Distribuicao e Manutencao Industrial Ltda",
    area: "Cível | Insolvência",
    responsavel: "Fernanda Andrade Camolesi",
    situacao: "Ativo",
    etiquetas: ["Crítico", "Carteira AXPR"],
    acao: "Agravo de instrumento",
    fase: "Recursal",
    valor: "1.000,00",
  } as unknown as PedidoDeAbertura["capa"],
  ...extra,
});
const publicacao = { id: "pub", status: "controladoria_vistar", pasta_ci: null as string | null, grupo_cliente: "Grupo AXPR" };

describe("pasta que o robô abriu depois de a publicação sair da Triagem Manual", () => {
  beforeEach(() => Object.assign(fila, { pedidos: [pedido()], noSioe: new Map(), gravado: [], achou: true }));

  it("grava a CI com os dados da capa, sem mexer no escritório, no grupo e no risco", async () => {
    const campos = await pastaAbertaDepoisDeLiberar(publicacao);
    expect(campos).toMatchObject({ pasta_ci: "61738", area_processo: "Cível | Insolvência", advogado_responsavel: "Fernanda Andrade Camolesi", valor_acao: 1000, pendencia: null });
    expect(fila.gravado).toEqual([campos]);
    for (const coluna of ["status", "escritorio_responsavel", "grupo_cliente", "demanda_risco"]) expect(campos).not.toHaveProperty(coluna);
  });

  it("com a pasta já copiada para o SIOE, valem os dados dele", async () => {
    const copia = { ci: "61738", vinculo: "PROCESSO PRINCIPAL", cliente: "AXPR", area: "Cível | Insolvência", situacao: "Ativo" } as unknown as PastaSioe;
    fila.noSioe = new Map([["41845851720268260000", [{ ...copia, ci: "1" }, copia]]]);
    expect(await pastaAbertaDepoisDeLiberar(publicacao)).toMatchObject({ pasta_ci: "61738", pasta_vinculo: "PROCESSO PRINCIPAL", cliente: "AXPR" });
  });

  it("enquanto o robô abre, diz que está abrindo e não grava", async () => {
    for (const status of ["pendente", "enviado", "processando"] as const) {
      fila.pedidos = [pedido({ status, resultado: null })];
      expect(await pastaAbertaDepoisDeLiberar(publicacao)).toBe("abrindo");
    }
    expect(fila.gravado).toEqual([]);
  });

  it("a pasta que já existia no VIOS também vale", async () => {
    fila.pedidos = [pedido({ status: "erro", resultado: null, erro: "O processo 4184585-17.2026.8.26.0000 já tem pasta no VIOS (CI 61738): nada foi gravado." })];
    expect(await pastaAbertaDepoisDeLiberar(publicacao)).toMatchObject({ pasta_ci: "61738" });
  });

  it("sem pedido, só com simulação ou com erro, segue sem pasta", async () => {
    for (const pedidos of [[], [pedido({ simulado: true })], [pedido({ status: "erro", resultado: null, erro: "VIOS fora do ar" })]]) {
      fila.pedidos = pedidos;
      expect(await pastaAbertaDepoisDeLiberar(publicacao)).toBeNull();
    }
    expect(fila.gravado).toEqual([]);
  });

  it("não mexe na que já tem pasta nem na que ainda está na triagem ou já seguiu", async () => {
    expect(await pastaAbertaDepoisDeLiberar({ ...publicacao, pasta_ci: "61594" })).toBeNull();
    for (const status of ["triagem_pendente", "abertura_pasta", "pronto_para_agendar", "checado"]) expect(await pastaAbertaDepoisDeLiberar({ ...publicacao, status })).toBeNull();
    expect(fila.gravado).toEqual([]);
  });

  it("se outra pessoa mexeu no meio, pede para recarregar", async () => {
    fila.achou = false;
    await expect(pastaAbertaDepoisDeLiberar(publicacao)).rejects.toThrow("Recarregue a página");
  });
});
