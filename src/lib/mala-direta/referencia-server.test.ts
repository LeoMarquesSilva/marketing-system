import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ator, SaidaDoProcesso } from "./tipos";

vi.mock("server-only", () => ({}));

type Linha = Record<string, unknown>;
const banco: Record<string, Linha[]> = {};
const historico: string[] = [];

/** Um Supabase de mentira, com só o que estas filas usam (filtros, ordem, limite, update com select). */
function consulta(tabela: string) {
  const filtros: ((l: Linha) => boolean)[] = [];
  let mudar: Linha | null = null;
  let limite = Infinity;
  const ler = (l: Linha, coluna: string) => coluna.split(/->>?/).reduce<unknown>((v, p) => (v as Linha | null | undefined)?.[p], l) ?? null;
  const executar = () => {
    const achadas = (banco[tabela] ?? []).filter((l) => filtros.every((f) => f(l))).slice(0, limite);
    if (mudar) for (const l of achadas) Object.assign(l, structuredClone(mudar));
    return { data: structuredClone(achadas), error: null };
  };
  const q = {
    select: () => q,
    update: (campos: Linha) => ((mudar = campos), q),
    eq: (c: string, v: unknown) => (filtros.push((l) => ler(l, c) === v), q),
    neq: (c: string, v: unknown) => (filtros.push((l) => ler(l, c) !== v), q),
    in: (c: string, v: unknown[]) => (filtros.push((l) => v.includes(ler(l, c))), q),
    is: (c: string, v: unknown) => (filtros.push((l) => ler(l, c) === v), q),
    not: (c: string, _op: string, v: unknown) => (filtros.push((l) => ler(l, c) !== v), q),
    contains: (c: string, v: unknown[]) => (filtros.push((l) => v.every((x) => (ler(l, c) as unknown[])?.includes(x))), q),
    or: (regra: string) => {
      const antes = /lt\."([^"]+)"/.exec(regra)![1];
      filtros.push((l) => ler(l, "referencia_reservada_em") === null || (ler(l, "referencia_reservada_em") as string) < antes);
      return q;
    },
    order: () => q,
    limit: (n: number) => ((limite = n), q),
    maybeSingle: async () => ({ data: executar().data[0] ?? null, error: null }),
    then: (ok: (r: unknown) => unknown, ruim: (e: unknown) => unknown) => Promise.resolve(executar()).then(ok, ruim),
  };
  return q;
}

vi.mock("./server", async () => {
  class MalaDiretaError extends Error {
    constructor(mensagem: string, public status = 400) {
      super(mensagem);
    }
  }
  return {
    MalaDiretaError,
    db: () => ({ from: consulta }),
    exigirQueTrata: (ator: Ator) => {
      if (!ator.trata) throw new MalaDiretaError("Só a controladoria.", 403);
    },
    falhou: (contexto: string) => {
      throw new Error(contexto);
    },
    registrar: async (_l: string, _p: string, acao: string, detalhe: string) => void historico.push(`${acao}: ${detalhe}`),
    texto: (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : ""),
  };
});
vi.mock("./lotes-server", () => ({
  lerLoteRow: async (id: string) => {
    const lote = banco.mala_direta_lotes.find((l) => l.id === id)!;
    return { ...lote, modelo: banco.mala_direta_modelos.find((m) => m.id === lote.modelo_id) };
  },
  detalheDoLote: async () => ({ ok: true }),
}));

const { proximasReferencias, gravarReferencias, escolherReferencia, buscarReferenciaDeNovo } = await import("./referencia-server");

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const controladoria: Ator = { userId: "u", nome: "Fulana", email: null, trata: true, admin: false };
const saida = (id: string | null, data: string, confirmada = true): SaidaDoProcesso => ({ tipo: "renuncia", id, data, documento: `peticao ${data}.pdf`, assinante: null, confirmada, motivo: confirmada ? null : "Escaneada." });
const doBanco = (n: number) => banco.mala_direta_itens.find((i) => i.id === uuid(n))!;

beforeEach(() => {
  historico.length = 0;
  banco.mala_direta_modelos = [
    { id: "reiteracao", campos: ["N_CNJ", "CLIENTE", "REFERENCIA"] },
    { id: "outro", campos: ["N_CNJ", "CLIENTE"] },
  ];
  banco.mala_direta_lotes = [
    { id: "L1", status: "validacao", modelo_id: "reiteracao" },
    { id: "L2", status: "validacao", modelo_id: "outro" },
    { id: "L3", status: "validado", modelo_id: "reiteracao" },
  ];
  const item = (n: number, lote_id: string, campos: Linha = {}) => ({ id: uuid(n), lote_id, cnj: `000000${n}-00.2022.5.15.0007`, decisao: "recebe", referencia: null, referencia_em: null, referencia_reservada_em: null, referencia_tentativas: 0, peca_path: null, ...campos });
  banco.mala_direta_itens = [item(1, "L1"), item(2, "L1", { decisao: "nao_recebe" }), item(3, "L1", { cnj: null }), item(4, "L2"), item(5, "L3"), item(6, "L1", { decisao: "pendente" })];
});

describe("fila da última renúncia", () => {
  it("só as malas do modelo que cita, antes da validação; reserva por 15 minutos", async () => {
    expect((await proximasReferencias({ robo: "r" })).itens.map((i) => i.id)).toEqual([uuid(1), uuid(6)]);
    expect(await proximasReferencias({ robo: "r" })).toEqual({ itens: [] });
    doBanco(1).referencia_reservada_em = new Date(Date.now() - 16 * 60_000).toISOString();
    expect((await proximasReferencias({ robo: "r" })).itens.map((i) => i.id)).toEqual([uuid(1)]);
  });

  it("a confirmada já fica escolhida, e a peça antiga sai de novo", async () => {
    doBanco(1).peca_path = "lotes/L1/pecas/1.pdf";
    const saidas = [saida("2222222", "2025-05-05", false), saida("b87ecad", "2024-02-09")];
    expect(await gravarReferencias({ robo: "r", resultados: [{ id: uuid(1), situacao: "achou", saidas }] })).toEqual({ gravados: 1 });
    expect(doBanco(1)).toMatchObject({ peca_path: null, referencia_reservada_em: null, referencia: { situacao: "achou", escolhida: { id: "b87ecad" }, saidas } });
    expect(doBanco(1).referencia_em).toEqual(expect.any(String));
  });

  it("resposta atrasada não desfaz o que já está gravado", async () => {
    await gravarReferencias({ resultados: [{ id: uuid(1), situacao: "achou", saidas: [saida("b87ecad", "2024-02-09")] }] });
    expect(await gravarReferencias({ resultados: [{ id: uuid(1), situacao: "nao_achou", saidas: [] }] })).toEqual({ gravados: 0 });
    expect(doBanco(1)).toMatchObject({ referencia: { escolhida: { id: "b87ecad" } } });
  });

  it("falha: tenta 3 vezes e desiste", async () => {
    const falha = { resultados: [{ id: uuid(1), situacao: "erro", saidas: [], mensagem: "O Jus.br está instável." }] };
    await gravarReferencias(falha);
    await gravarReferencias(falha);
    expect(doBanco(1)).toMatchObject({ referencia_em: null, referencia_tentativas: 2 });
    expect(await proximasReferencias({})).toMatchObject({ itens: [{ id: uuid(6) }] });
    await gravarReferencias(falha);
    expect(doBanco(1).referencia_em).toEqual(expect.any(String));
  });

  it("recusa o que não pode ir numa petição", async () => {
    await expect(gravarReferencias({ resultados: [{ id: uuid(1), situacao: "achou", saidas: [{ ...saida("b87ecad", "2024-02-09"), id: "<script>" }] }] })).rejects.toThrow(/formato inválido/);
    await expect(gravarReferencias({ resultados: [{ id: uuid(1), situacao: "achou", saidas: [saida("b87ecad", "2024-02-09", false)] }] })).rejects.toThrow(/sem nenhuma saída confirmada/);
    await expect(gravarReferencias({})).rejects.toThrow(/resultados/);
    expect(doBanco(1).referencia).toBeNull();
  });
});

describe("a controladoria na tela", () => {
  const nova = saida("2222222", "2025-05-05", false);
  beforeEach(async () => {
    await gravarReferencias({ resultados: [{ id: uuid(1), situacao: "achou", saidas: [nova, saida("b87ecad", "2024-02-09")] }] });
    await gravarReferencias({ resultados: [{ id: uuid(6), situacao: "nao_achou", saidas: [] }] });
  });

  it("escolhe outra das que o robô achou; a peça sai de novo", async () => {
    doBanco(1).peca_path = "x.pdf";
    await escolherReferencia("L1", { itemId: uuid(1), saida: nova }, controladoria);
    expect(doBanco(1)).toMatchObject({ peca_path: null, referencia: { escolhida: { id: "2222222" }, escolhidaPor: "Fulana", saidas: [{ id: "2222222" }, { id: "b87ecad" }] } });
    expect(historico).toEqual(["Renúncia escolhida: 0000001-00.2022.5.15.0007: conforme o Id 2222222"]);
  });

  it("não aceita uma que o robô não achou, nem de quem não é da controladoria", async () => {
    await expect(escolherReferencia("L1", { itemId: uuid(1), saida: saida("9999999", "2025-05-05") }, controladoria)).rejects.toThrow(/não está entre/);
    await expect(escolherReferencia("L1", { itemId: uuid(1), saida: nova }, { ...controladoria, trata: false })).rejects.toThrow(/controladoria/);
    await expect(escolherReferencia("L3", { itemId: uuid(5), saida: nova }, controladoria)).rejects.toThrow(/já foi validada/);
    await expect(escolherReferencia("L2", { itemId: uuid(4), saida: nova }, controladoria)).rejects.toThrow(/não cita/);
  });

  it("buscar de novo: sem escolher processos, só os que ficaram sem referência", async () => {
    await buscarReferenciaDeNovo("L1", {}, controladoria);
    expect(doBanco(6)).toMatchObject({ referencia: null, referencia_em: null, referencia_tentativas: 0 });
    expect(doBanco(1)).toMatchObject({ referencia: { escolhida: { id: "b87ecad" } } });
    await buscarReferenciaDeNovo("L1", { itemIds: [uuid(1)] }, controladoria);
    expect(doBanco(1).referencia).toBeNull();
    expect((await proximasReferencias({})).itens.map((i) => i.id)).toEqual([uuid(1), uuid(6)]);
  });
});
