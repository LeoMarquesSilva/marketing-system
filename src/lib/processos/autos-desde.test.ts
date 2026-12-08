import { describe, expect, it } from "vitest";
import { desdeParaTexto, lerDesde } from "./autos-desde";

const hoje = new Date("2026-12-08T15:00:00Z");

describe("data inicial do pedido de autos", () => {
  it("vazio é nulo: o pedido traz tudo o que falta", () => {
    for (const valor of [undefined, null, ""]) expect(lerDesde(valor, hoje)).toBeNull();
  });

  it("aceita AAAA-MM-DD e DD/MM/AAAA", () => {
    expect(lerDesde("2026-02-26", hoje)).toBe("2026-02-26");
    expect(lerDesde(" 26/02/2026 ", hoje)).toBe("2026-02-26");
    expect(lerDesde("2026-12-08", hoje)).toBe("2026-12-08");
  });

  it("recusa data que não existe, no futuro ou em outro formato", () => {
    for (const valor of ["2026-02-30", "2026-12-09", "26-02-2026", "ontem", 20260226, "1980-01-01"]) {
      expect(() => lerDesde(valor, hoje)).toThrow(/inválida|futuro/);
    }
  });

  it("texto para o histórico", () => {
    expect(desdeParaTexto("2026-02-26")).toBe("26/02/2026");
  });
});
