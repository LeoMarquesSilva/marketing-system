import { describe, expect, it } from "vitest";
import { ehTrabalhista, reclamanteDaPublicacao, reclamanteDoDjen, reclamanteDoVios, sinteseLimpa } from "./sintese-reclamante";

describe("ehTrabalhista", () => {
  it("pela justiça ou pelo segmento 5 do CNJ (TST também)", () => {
    expect(ehTrabalhista("trabalhista", null)).toBe(true);
    expect(ehTrabalhista("superior", "10002345620245000000")).toBe(true);
    expect(ehTrabalhista("estadual", "10012345620248260100")).toBe(false);
    expect(ehTrabalhista(null, null)).toBe(false);
  });
});

describe("reclamanteDoVios", () => {
  it("usa a parte marcada Reclamante", () => {
    expect(
      reclamanteDoVios(
        { ativas: ["Reclamante: EDUARDO CAMPOS RIBEIRO"], passivas: ["Reclamado: Engefaz Engenharia LtdaReclamado: Rhodia Brasil S.a."], cliente: "Engefaz Engenharia Ltda" },
        null
      )
    ).toBe("Eduardo Campos Ribeiro");
  });

  it("pega a marca em qualquer polo e junta mais de um", () => {
    expect(
      reclamanteDoVios({ ativas: ["Recorrente: Pague Menos SA"], passivas: ["Reclamante: Ana SouzaReclamante: João Lima"], cliente: "Pague Menos SA" }, null)
    ).toBe("Ana Souza, João Lima");
  });

  it("sem a marca, o polo em que o cliente não está", () => {
    expect(reclamanteDoVios({ ativas: ["Requerente: Alx Industria Ltda"], passivas: ["Requerido: Carlos Pereira"], cliente: "Alx Industria Ltda" }, null)).toBe(
      "Carlos Pereira"
    );
  });
});

describe("reclamanteDoDjen", () => {
  it("polo ativo quando o cliente está no passivo", () => {
    expect(
      reclamanteDoDjen(
        [
          { nome: "MARIA DE SOUZA", polo: "A" },
          { nome: "PAGUE MENOS COMERCIO LTDA", polo: "P" },
        ],
        "Pague Menos Comercio Ltda"
      )
    ).toBe("Maria de Souza");
  });

  it("no recurso com o cliente recorrente (polo ativo), o outro polo", () => {
    expect(
      reclamanteDoDjen(
        [
          { nome: "PAGUE MENOS COMERCIO LTDA", polo: "A" },
          { nome: "JOSE DA SILVA", polo: "P" },
        ],
        "Pague Menos Comercio Ltda"
      )
    ).toBe("Jose da Silva");
  });

  it("tira o cliente que aparece nos dois polos", () => {
    expect(
      reclamanteDoDjen(
        [
          { nome: "JOAO PEDRO RODRIGUES DA SILVA", polo: "A" },
          { nome: "RAPIDO 900 DE TRANSPORTES RODOVIARIOS LTDA", polo: "A" },
          { nome: "RAPIDO 900 DE TRANSPORTES RODOVIARIOS LTDA", polo: "P" },
        ],
        "RAPIDO 900 DE TRANSPORTES RODOVIARIOS LTDA"
      )
    ).toBe("Joao Pedro Rodrigues da Silva");
  });

  it("com pessoa física no polo, deixa de fora banco, vara e empresa", () => {
    expect(
      reclamanteDoDjen(
        [
          { nome: "3 VARA CIVEL DE GUARATINGUETA", polo: "A" },
          { nome: "BANCO CNH INDUSTRIAL CAPITAL S.A.", polo: "A" },
          { nome: "JOSE CARLOS TEIXEIRA DO ROSARIO", polo: "A" },
          { nome: "MARFRAN PARTICIPACOES S/A", polo: "A" },
          { nome: "RAPIDO 900 DE TRANSPORTES RODOVIARIOS LTDA", polo: "P" },
        ],
        "RAPIDO 900 DE TRANSPORTES RODOVIARIOS LTDA"
      )
    ).toBe("Jose Carlos Teixeira do Rosario");
  });

  it("só com empresas no polo, ficam as empresas", () => {
    expect(reclamanteDoDjen([{ nome: "SINDICATO DOS METALURGICOS", polo: "A" }, { nome: "EMPRESA LTDA", polo: "P" }], "Empresa Ltda")).toBe(
      "Sindicato dos Metalurgicos"
    );
  });

  it("sem achar o cliente, o polo ativo; sem partes, nada", () => {
    expect(reclamanteDoDjen([{ nome: "ANA", polo: "A" }, { nome: "EMPRESA X", polo: "P" }], null)).toBe("Ana");
    expect(reclamanteDoDjen([], "Cliente")).toBeNull();
    expect(reclamanteDoDjen(null, "Cliente")).toBeNull();
  });
});

describe("reclamanteDaPublicacao", () => {
  const djenPartes = [
    { nome: "FULANO DO DJEN", polo: "A" },
    { nome: "EMPRESA LTDA", polo: "P" },
  ];

  it("VIOS antes do DJEN", () => {
    expect(
      reclamanteDaPublicacao({
        trabalhista: true,
        vios: { ativas: ["Reclamante: Beltrano do Vios"], passivas: ["Reclamado: Empresa Ltda"], cliente: "Empresa Ltda" },
        djenPartes,
        cliente: "Empresa Ltda",
      })
    ).toBe("Beltrano do Vios");
  });

  it("sem o processo no VIOS, o DJEN", () => {
    expect(reclamanteDaPublicacao({ trabalhista: true, vios: null, djenPartes, cliente: "Empresa Ltda" })).toBe("Fulano do Djen");
  });

  it("fora da Justiça do Trabalho, nenhum", () => {
    expect(reclamanteDaPublicacao({ trabalhista: false, vios: null, djenPartes, cliente: "Empresa Ltda" })).toBeNull();
  });
});

describe("sinteseLimpa", () => {
  it("tira espaços e anula a vazia", () => {
    expect(sinteseLimpa("  Ação de cobrança.  ")).toBe("Ação de cobrança.");
    expect(sinteseLimpa("   ")).toBeNull();
    expect(sinteseLimpa(null)).toBeNull();
  });
});
