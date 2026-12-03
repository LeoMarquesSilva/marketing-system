import { describe, expect, it } from "vitest";
import { pontuacaoMaxima } from "./qualificacao";
import { classificarLeadFerias, PERGUNTAS_FERIAS, validarRespostasFerias } from "./qualificacao-ferias";

const base = { situacao: "avaliando-2027", porte: "51-200", casos: "um", norma: "duvidas", contato: "depois" };

describe("classificarLeadFerias", () => {
  it("a régua vai até 16 pontos, como a da 6x1", () => {
    expect(pontuacaoMaxima(PERGUNTAS_FERIAS)).toBe(16);
  });

  it("pedido de contato de quem usa férias coletivas é quente, mesmo com pontuação baixa", () => {
    const r = classificarLeadFerias({ situacao: "pronto", porte: "ate-50", casos: "nao", norma: "sim", contato: "sim" });
    expect(r.temperatura).toBe("quente");
    expect(r.motivo).toBe("Pediu para conversar com o sócio.");
  });

  it("quem não usa férias coletivas é frio, e morno se pedir contato", () => {
    expect(classificarLeadFerias({ ...base, situacao: "nao-usa", contato: "nao" }).temperatura).toBe("frio");
    const comContato = classificarLeadFerias({ ...base, situacao: "nao-usa", contato: "sim" });
    expect(comContato.temperatura).toBe("morno");
    expect(comContato.motivo).toContain("não usar férias coletivas");
  });

  it("soma alta sem pedido de contato é quente", () => {
    const r = classificarLeadFerias({ situacao: "organizando", porte: "mais-200", casos: "varios", norma: "nao", contato: "nao" });
    expect(r.pontos).toBe(12);
    expect(r.temperatura).toBe("quente");
    expect(r.motivo).toBe("Somou 12 de 16 pontos.");
  });

  it("soma no meio é morna e soma baixa é fria", () => {
    expect(classificarLeadFerias(base).pontos).toBe(9);
    expect(classificarLeadFerias(base).temperatura).toBe("morno");
    const baixo = classificarLeadFerias({ situacao: "pronto", porte: "ate-50", casos: "nao", norma: "sim", contato: "depois" });
    expect(baixo.pontos).toBe(3);
    expect(baixo.temperatura).toBe("frio");
  });
});

describe("validarRespostasFerias", () => {
  it("exige todas as perguntas com opção válida", () => {
    expect(validarRespostasFerias(base)).toBeNull();
    expect(validarRespostasFerias({ ...base, norma: "" })).toContain("Responda");
    expect(validarRespostasFerias({ ...base, porte: "mil" })).toContain("inválida");
  });

  it("tem de 3 a 5 perguntas, como na 6x1", () => {
    expect(PERGUNTAS_FERIAS.length).toBeGreaterThanOrEqual(3);
    expect(PERGUNTAS_FERIAS.length).toBeLessThanOrEqual(5);
  });
});
