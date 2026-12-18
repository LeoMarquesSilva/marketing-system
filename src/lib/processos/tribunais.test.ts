import { describe, expect, it } from "vitest";
import { fonteDosAutos, lerSistema, roboDoProcesso, roboPeloJusbr, tribunalDoCnj } from "./tribunais";

describe("tribunalDoCnj", () => {
  it("lê o tribunal do J.TR", () => {
    expect(tribunalDoCnj("1012345-67.2023.8.26.0100")).toBe("TJSP");
    expect(tribunalDoCnj("0001234-56.2020.8.06.0001")).toBe("TJCE");
    expect(tribunalDoCnj("0001234-56.2020.5.02.0001")).toBe("TRT2");
  });

  it("devolve nulo sem os 20 dígitos", () => {
    expect(tribunalDoCnj("1012345-67.2023")).toBeNull();
    expect(tribunalDoCnj(null)).toBeNull();
  });
});

describe("lerSistema", () => {
  it("entende as grafias do cadastro", () => {
    expect(lerSistema("E-saj")).toBe("esaj");
    expect(lerSistema("E-PROC")).toBe("eproc");
    expect(lerSistema("pje")).toBe("pje");
    expect(lerSistema("projudi")).toBe("projudi");
    expect(lerSistema("Próprio")).toBe("outro");
    expect(lerSistema("")).toBeNull();
  });
});

describe("roboDoProcesso", () => {
  it("atende o e-SAJ do TJSP", () => {
    expect(roboDoProcesso("10123456720238260100", "E-saj")).toMatchObject({ cnj: "1012345-67.2023.8.26.0100", tribunal: "TJSP", sistema: "esaj", disponivel: true, motivo: null });
  });

  it("usa o sistema mais comum do tribunal quando o cadastro não diz", () => {
    expect(roboDoProcesso("1012345-67.2023.8.26.0100", null)).toMatchObject({ sistema: "esaj", disponivel: true });
  });

  it("respeita o sistema do cadastro: processo do TJSP no eproc vai para o conector do eproc", () => {
    expect(roboDoProcesso("1012345-67.2023.8.26.0100", "E-PROC")).toMatchObject({ tribunal: "TJSP", sistema: "eproc", disponivel: true, motivo: null });
    const santaCatarina = roboDoProcesso("5001234-56.2023.8.24.0001", "E-PROC");
    expect(santaCatarina.disponivel).toBe(false);
    expect(santaCatarina.motivo).toContain("eproc do TJSC");
  });

  it("atende o e-SAJ do TJCE, do TJAL e do TJMS", () => {
    expect(roboDoProcesso("0001234-56.2020.8.06.0001", "E-saj")).toMatchObject({ tribunal: "TJCE", sistema: "esaj", disponivel: true });
    expect(roboDoProcesso("0001234-56.2020.8.02.0001", null)).toMatchObject({ tribunal: "TJAL", sistema: "esaj", disponivel: true });
    expect(roboDoProcesso("0001234-56.2020.8.12.0001", "E-saj")).toMatchObject({ tribunal: "TJMS", disponivel: true });
  });

  // Números fictícios (dígito verificador inválido de propósito).
  it("TJRJ: Próprio vai ao DCP, PJe ao PJe; E-PROC e sem sistema vão ao eproc", () => {
    expect(roboDoProcesso("00123456720198190001", "Próprio")).toMatchObject({ cnj: "0012345-67.2019.8.19.0001", tribunal: "TJRJ", sistema: "dcp", disponivel: true, motivo: null });
    expect(roboDoProcesso("0801234-56.2024.8.19.0001", "pje")).toMatchObject({ tribunal: "TJRJ", sistema: "pje", disponivel: true });
    expect(roboDoProcesso("3001234-56.2026.8.19.0001", "E-PROC")).toMatchObject({ tribunal: "TJRJ", sistema: "eproc", disponivel: true });
    expect(roboDoProcesso("0012345-67.2019.8.19.0001", null)).toMatchObject({ tribunal: "TJRJ", sistema: "eproc", disponivel: true });
  });

  it("Próprio fora do TJRJ não tem robô", () => {
    expect(roboDoProcesso("0001234-56.2020.8.13.0024", "Próprio")).toMatchObject({ tribunal: "TJMG", sistema: "outro", disponivel: false });
  });

  it("não atende e-SAJ de tribunal sem conector nem processo sem CNJ", () => {
    expect(roboDoProcesso("0001234-56.2020.8.04.0001", "E-saj").disponivel).toBe(false);
    expect(roboDoProcesso("0001234-56.2020.8.13.0024", "pje").motivo).toContain("PJe do TJMG");
    expect(roboDoProcesso("123", "E-saj")).toMatchObject({ disponivel: false, cnj: null });
  });
});

describe("Justiça do Trabalho", () => {
  it("TRT usa o PJe-JT por padrão; só o TRT2 tem robô por enquanto", () => {
    expect(roboDoProcesso("0001234-56.2020.5.02.0001", null)).toMatchObject({ tribunal: "TRT2", sistema: "pje", disponivel: true, motivo: null });
    expect(roboDoProcesso("0001234-56.2020.5.02.0001", "PJE")).toMatchObject({ tribunal: "TRT2", sistema: "pje", disponivel: true });
    expect(roboDoProcesso("0001234-56.2020.5.15.0001", null)).toMatchObject({ tribunal: "TRT15", sistema: "pje", disponivel: false });
    expect(roboDoProcesso("0001234-56.2020.5.15.0001", null).motivo).toContain("PJe do TRT15");
  });
});

describe("Jus.br como fonte dos autos", () => {
  it("todo tribunal reconhecido vai ao Jus.br, com o robô do tribunal de reserva quando houver", () => {
    expect(roboPeloJusbr("0012345-67.2019.8.19.0001", "Próprio")).toMatchObject({ sistema: "jusbr", tribunal: "TJRJ", disponivel: true, reserva: "dcp:TJRJ" });
    expect(roboPeloJusbr("0001234-56.2020.5.15.0001", "pje")).toMatchObject({ sistema: "jusbr", tribunal: "TRT15", disponivel: true, reserva: null });
    expect(roboPeloJusbr("0001234-56.2020.5.02.0001", null)).toMatchObject({ sistema: "jusbr", tribunal: "TRT2", disponivel: true, reserva: "pje:TRT2" });
    expect(roboPeloJusbr("123", "E-saj")).toMatchObject({ disponivel: false, reserva: null });
  });
});

describe("fonteDosAutos", () => {
  it("Jus.br primeiro por padrão; 'tribunal' volta ao robô de cada tribunal", () => {
    expect(fonteDosAutos(undefined)).toBe("jusbr");
    expect(fonteDosAutos("")).toBe("jusbr");
    expect(fonteDosAutos("jusbr")).toBe("jusbr");
    expect(fonteDosAutos(" Tribunal ")).toBe("tribunal");
  });
});
