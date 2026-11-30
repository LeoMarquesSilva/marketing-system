import { describe, expect, it } from "vitest";
import { pastaEncerrada, situacaoExCliente } from "./pastas";

describe("pasta no VIOS", () => {
  it("encerrada: o SIOE manda texto, e \"Não\" não é encerrada", () => {
    expect(pastaEncerrada("Sim")).toBe(true);
    expect(pastaEncerrada(true)).toBe(true);
    expect(pastaEncerrada("Não")).toBe(false);
    expect(pastaEncerrada(null)).toBe(false);
  });
  it("Ex-Cliente pela situação do processo", () => {
    expect(situacaoExCliente("Encerrado - Ex-Cliente")).toBe(true);
    expect(situacaoExCliente("Encerrado - Ex Cliente")).toBe(true);
    expect(situacaoExCliente("Encerrado - Acordo")).toBe(false);
    expect(situacaoExCliente("Ativo")).toBe(false);
    expect(situacaoExCliente(null)).toBe(false);
  });
});
