import { describe, expect, it } from "vitest";
import { digitosDoProcesso, explicacaoNoProcesso, publicacoesNoProcesso, rotuloNoProcesso, type LinhaDoProcesso } from "./mesmo-processo";

const PROCESSO = "00109884320265150126";
const linha = (id: string, extra: Partial<LinhaDoProcesso> = {}): LinhaDoProcesso => ({
  id,
  processo_digitos: PROCESSO,
  data_publicacao: "2026-12-14",
  status: "juridico_vistar",
  vistado_por: null,
  ...extra,
});
const nomes = new Map([
  ["u1", "Isadora Conte"],
  ["u2", "Pamela Klava"],
]);

describe("publicações do mesmo processo", () => {
  it("conta as da mesma data, inclusive as já vistadas, e diz por quem", () => {
    const mapa = publicacoesNoProcesso([linha("a"), linha("b", { status: "controladoria_vistar", vistado_por: "u1" })], nomes);
    expect(mapa.get("a")).toEqual({ total: 2, outras: [{ situacao: "vistada", vistadaPor: "Isadora Conte" }] });
    expect(mapa.get("b")).toEqual({ total: 2, outras: [{ situacao: "a_vistar", vistadaPor: null }] });
  });

  it("não conta duplicidade, descartada, outra data nem outro processo", () => {
    const mapa = publicacoesNoProcesso(
      [
        linha("a"),
        linha("b", { status: "duplicidade" }),
        linha("c", { status: "descartada" }),
        linha("d", { data_publicacao: "2026-12-11" }),
        linha("e", { processo_digitos: "10016581420265020001" }),
      ],
      nomes
    );
    expect(mapa.size).toBe(0);
  });

  it("sem número do processo ou sem data, não agrupa", () => {
    const mapa = publicacoesNoProcesso(
      [linha("a", { processo_digitos: null }), linha("b", { processo_digitos: null }), linha("c", { data_publicacao: null }), linha("d", { data_publicacao: null })],
      nomes
    );
    expect(mapa.size).toBe(0);
  });

  it("devolvida ao jurídico volta a contar como a vistar", () => {
    const mapa = publicacoesNoProcesso([linha("a"), linha("b", { vistado_por: "u1" })], nomes);
    expect(mapa.get("a")?.outras).toEqual([{ situacao: "a_vistar", vistadaPor: null }]);
  });
});

describe("textos da etiqueta", () => {
  it("mostra o total com a própria", () => {
    expect(rotuloNoProcesso({ total: 3, outras: [] })).toBe("3 publicações neste processo");
  });

  it("uma outra, já vistada", () => {
    expect(explicacaoNoProcesso({ total: 2, outras: [{ situacao: "vistada", vistadaPor: "Isadora Conte" }] }, "14/12/2026")).toBe(
      "Este processo tem mais 1 publicação de 14/12/2026: já vistada por Isadora Conte. Não entrou como duplicidade: o texto ou o ID é diferente. Confira as duas antes de agendar."
    );
  });

  it("várias, com mais de uma pessoa e sem repetir o nome", () => {
    const texto = explicacaoNoProcesso(
      {
        total: 5,
        outras: [
          { situacao: "a_vistar", vistadaPor: null },
          { situacao: "vistada", vistadaPor: "Isadora Conte" },
          { situacao: "vistada", vistadaPor: "Pamela Klava" },
          { situacao: "vistada", vistadaPor: "Isadora Conte" },
        ],
      },
      "14/12/2026"
    );
    expect(texto).toContain("mais 4 publicações de 14/12/2026: 1 a vistar e 3 já vistadas por Isadora Conte e Pamela Klava.");
    expect(texto).toContain("Não entraram como duplicidade");
    expect(texto).toContain("Confira todas antes de agendar.");
  });

  it("vistada sem o nome de quem vistou", () => {
    expect(explicacaoNoProcesso({ total: 2, outras: [{ situacao: "vistada", vistadaPor: null }] }, "14/12/2026")).toContain("já vistada. Não entrou como duplicidade");
  });
});

describe("dígitos do processo", () => {
  it("tira a máscara e o sufixo; número incompleto não serve", () => {
    expect(digitosDoProcesso("0010988-43.2026.5.15.0126")).toBe(PROCESSO);
    expect(digitosDoProcesso("2197342-77.2026.8.26.0000/5000")).toBe("21973427720268260000");
    expect(digitosDoProcesso("123")).toBeNull();
    expect(digitosDoProcesso(null)).toBeNull();
  });
});
