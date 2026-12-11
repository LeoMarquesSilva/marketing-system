import { describe, expect, it } from "vitest";
import { escolherAreaDeCobranca } from "./area-cobranca";

describe("escolherAreaDeCobranca", () => {
  const linha = (area: string | null, confirmada: string | null, repetida: string | null = null) => ({ area, areaConfirmadaEm: confirmada, repetidaDe: repetida });

  it("usa a área do cadastro do processo", () => {
    expect(escolherAreaDeCobranca("Trabalhista", [linha("Cível", "2026-12-10T10:00:00Z")])).toBe("Trabalhista");
  });

  it("sem área no cadastro, usa a confirmada na entrada (a mais recente)", () => {
    expect(escolherAreaDeCobranca(null, [linha("Cível", "2026-12-09T10:00:00Z"), linha("Recuperação de Crédito", "2026-12-10T10:00:00Z")])).toBe("Recuperação de Crédito");
  });

  it("a área só sugerida ou de linha repetida não vale", () => {
    expect(escolherAreaDeCobranca("", [linha("Cível", null), linha("Tributário", "2026-12-10T10:00:00Z", "outra")])).toBeNull();
  });

  it("sem nada, nenhuma", () => {
    expect(escolherAreaDeCobranca(null, [])).toBeNull();
  });
});
