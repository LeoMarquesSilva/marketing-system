import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { faltaColunaNova, gravarNoBkp, type LinhaParaGravar } from "./bkp-sioe-lote";

const linha = (id: string) => ({ orquestra_id: id, sintese: "Síntese", reclamante: "Ana Souza", criado: "2026-12-11" }) as unknown as LinhaParaGravar;

/** Cliente falso do SIOE: anota cada upsert e responde com os erros da fila (depois, sucesso). */
function sioeFalso(erros: ({ message: string; code?: string } | null)[]) {
  const gravados: Record<string, unknown>[][] = [];
  const upsert = vi.fn(async (registros: Record<string, unknown>[]) => {
    gravados.push(registros);
    return { error: erros.shift() ?? null };
  });
  return { cliente: { from: () => ({ upsert }) } as unknown as SupabaseClient, gravados };
}

describe("faltaColunaNova", () => {
  it("reconhece a coluna nova fora do esquema do SIOE", () => {
    expect(faltaColunaNova({ code: "PGRST204", message: "Could not find the 'reclamante' column of 'sp_publicacoes' in the schema cache" })).toBe(true);
    expect(faltaColunaNova({ code: "42703", message: 'column "sintese" of relation "sp_publicacoes" does not exist' })).toBe(true);
  });

  it("não confunde com outro erro", () => {
    expect(faltaColunaNova({ code: "PGRST204", message: "Could not find the 'excludente' column of 'sp_publicacoes' in the schema cache" })).toBe(false);
    expect(faltaColunaNova({ code: "23505", message: "duplicate key value violates unique constraint" })).toBe(false);
  });
});

describe("gravarNoBkp", () => {
  it("grava síntese e reclamante com a origem", async () => {
    const { cliente, gravados } = sioeFalso([]);
    await gravarNoBkp(cliente, [linha("a")]);
    expect(gravados).toEqual([[{ orquestra_id: "a", sintese: "Síntese", reclamante: "Ana Souza", criado: "2026-12-11", origem: "orquestra" }]]);
  });

  it("sem as colunas no SIOE, grava o resto (e nos lotes seguintes também)", async () => {
    const { cliente, gravados } = sioeFalso([{ code: "PGRST204", message: "Could not find the 'reclamante' column of 'sp_publicacoes' in the schema cache" }]);
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    await gravarNoBkp(cliente, Array.from({ length: 101 }, (_, i) => linha(String(i))));
    expect(gravados).toHaveLength(3);
    expect(gravados[1]![0]).toEqual({ orquestra_id: "0", criado: "2026-12-11", origem: "orquestra" });
    expect(gravados[2]![0]).toEqual({ orquestra_id: "100", criado: "2026-12-11", origem: "orquestra" });
    expect(aviso).toHaveBeenCalledTimes(1);
    aviso.mockRestore();
  });

  it("outro erro continua derrubando", async () => {
    const { cliente } = sioeFalso([{ code: "23505", message: "duplicate key" }]);
    await expect(gravarNoBkp(cliente, [linha("a")])).rejects.toThrow("gravar no BKP do SIOE: duplicate key");
  });
});
