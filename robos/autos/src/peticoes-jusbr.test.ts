import { describe, expect, it } from "vitest";
import type { FichaJusbr } from "./conectores/jusbr-urls.ts";
import { classificar, dataDistribuicaoDoPortal, listaDoCatalogo, resultadoDaSondagem, resumoDaFase, resumoDaFicha, resumoDaPeticao } from "./peticoes-jusbr.ts";

function ficha(fase: Record<string, unknown>, extra: Partial<FichaJusbr> = {}): FichaJusbr {
  return {
    numeroProcesso: "00000000000000000000",
    tramitacaoAtual: {
      permitePeticionar: true,
      tribunal: { sigla: "TRT2", nome: "Tribunal Regional do Trabalho da 2ª Região", segmento: "Trabalhista", jtr: "502" },
      grau: { sigla: "G1", numero: 1 },
      idFonteDadosCodex: 1001,
      idOrigem: "abc",
      classe: [{ codigo: 985, descricao: "AÇÃO TRABALHISTA - RITO ORDINÁRIO" }],
      distribuicao: [{ dataHora: "2024-01-15T10:30:00.000Z", orgaoJulgador: [{ id: 77, nome: "1ª Vara do Trabalho de São Paulo" }] }],
      ...fase,
    } as FichaJusbr["tramitacaoAtual"],
    ...extra,
  };
}

const fase = (dados: Record<string, unknown>) => resumoDaFase({ permitePeticionar: true, distribuicao: [{ dataHora: "2024-01-15T10:30:00Z" }], ...dados }, true);

describe("data de distribuição como o portal manda", () => {
  it("14 primeiros dígitos da data e hora", () => {
    expect(dataDistribuicaoDoPortal("2024-01-15T10:30:00.000Z")).toBe(20240115103000);
    expect(dataDistribuicaoDoPortal("2024-01-15")).toBe(20240115);
    expect(dataDistribuicaoDoPortal(undefined)).toBeNull();
    expect(dataDistribuicaoDoPortal("")).toBeNull();
  });
});

describe("resumo da ficha", () => {
  it("lê a fase atual (distribuicao) e as outras (distribuicoes)", () => {
    const resumo = resumoDaFicha([
      ficha({}, { nivelSigilo: 0, tramitacoes: [{ tribunal: { sigla: "TRT2" }, grau: { sigla: "G2" }, distribuicoes: [{ dataHora: "2025-03-01T08:00:00Z", orgaoJulgador: [{ nome: "3ª Turma" }] }] } as never] }),
    ]);
    expect(resumo.atual).toMatchObject({ tribunal: "TRT2", grau: "G1", numeroGrau: "1", orgao: "1ª Vara do Trabalho de São Paulo", idOrgao: "77", codex: 1001, dataDistribuicao: 20240115103000, permitePeticionar: true, codigoClasse: 985 });
    expect(resumo.outras).toHaveLength(1);
    expect(resumo.outras[0]).toMatchObject({ grau: "G2", orgao: "3ª Turma", dataDistribuicao: 20250301080000 });
    expect(resumo.sigilo).toBe(0);
  });

  it("sem tramitação atual não há fase", () => {
    expect(resumoDaFicha([{ numeroProcesso: "1" }]).atual).toBeNull();
    expect(resumoDaFicha([]).atual).toBeNull();
  });
});

describe("onde a petição termina (regras do portal)", () => {
  it("PJe e outros integrados: direto no portal", () => {
    expect(classificar(fase({ tribunal: { sigla: "TRT2" }, idFonteDadosCodex: 1001 })).situacao).toBe("pode");
    expect(classificar(fase({ tribunal: { sigla: "TJBA" }, idFonteDadosCodex: 9 })).situacao).toBe("pode");
  });

  it("TJSP com fonte de eproc termina no eproc; TJSP com outra fonte (e-SAJ) fica no portal", () => {
    expect(classificar(fase({ tribunal: { sigla: "TJSP" }, idFonteDadosCodex: 2430 }))).toMatchObject({ situacao: "eproc", sistema: "TJSP_EPROC_PG" });
    expect(classificar(fase({ tribunal: { sigla: "TJSP" }, idFonteDadosCodex: 1500 })).situacao).toBe("pode");
  });

  it("TRF2, TRF4 e TRF6 terminam no eproc qualquer que seja a fonte", () => {
    for (const sigla of ["TRF2", "TRF4", "TRF6"]) expect(classificar(fase({ tribunal: { sigla }, idFonteDadosCodex: 5 })).situacao).toBe("eproc");
    expect(classificar(fase({ tribunal: { sigla: "TRF3" }, idFonteDadosCodex: 5 })).situacao).toBe("pode");
  });

  it("STJ termina no sistema do STJ", () => {
    expect(classificar(fase({ tribunal: { sigla: "STJ" } })).situacao).toBe("stj");
  });

  it("o portal não deixa: sem Peticionar, fonte recusada ou não distribuído", () => {
    expect(classificar(fase({ tribunal: { sigla: "TRT2" }, permitePeticionar: false })).situacao).toBe("nao_permite");
    expect(classificar(fase({ tribunal: { sigla: "TRT2" }, idFonteDadosCodex: 2360 })).situacao).toBe("nao_permite");
    expect(classificar(resumoDaFase({ permitePeticionar: true, tribunal: { sigla: "TRT2" } }, true))).toMatchObject({ situacao: "nao_permite", mensagem: expect.stringContaining("não Distribuído") });
  });

  it("a fonte recusada vence o STJ e o eproc", () => {
    expect(classificar(fase({ tribunal: { sigla: "STJ" }, idFonteDadosCodex: 2361 })).situacao).toBe("nao_permite");
  });
});

describe("resultado que vai ao Orquestra", () => {
  it("resumo com mensagem, sigilo e a resposta da API de petição sem partes", () => {
    const peticao = resumoDaPeticao(200, { dadosResposta: [ficha({}, { partes: [{ nome: "FULANO" }] } as never)] });
    expect(peticao).toMatchObject({ status: 200, encontrado: true, tribunal: "TRT2", permitePeticionar: true });
    expect(JSON.stringify(peticao)).not.toContain("FULANO");
    const { situacao, sondagem } = resultadoDaSondagem([ficha({}, { nivelSigilo: 1 })], peticao);
    expect(situacao).toBe("pode");
    expect(sondagem).toMatchObject({ tribunal: "TRT2", grau: "G1", orgao: "1ª Vara do Trabalho de São Paulo", sigilo: 1 });
    expect(String(sondagem.mensagem)).toContain("sigilo");
  });

  it("avisa quando a API de petição não acha o processo", () => {
    const { sondagem } = resultadoDaSondagem([ficha({})], resumoDaPeticao(404, null));
    expect(String(sondagem.mensagem)).toContain("API de petição respondeu 404");
  });

  it("ficha sem fase atual vira 'não encontrado'", () => {
    expect(resultadoDaSondagem([{ numeroProcesso: "1" }], null).situacao).toBe("nao_encontrado");
  });
});

describe("catálogo de tipos de documento", () => {
  it("aceita lista pura ou envelopada", () => {
    expect(listaDoCatalogo([{ id: 1 }])).toEqual([{ id: 1 }]);
    expect(listaDoCatalogo({ content: [{ id: 2 }] })).toEqual([{ id: 2 }]);
    expect(listaDoCatalogo({ dadosResposta: [{ id: 3 }] })).toEqual([{ id: 3 }]);
    expect(listaDoCatalogo({ outro: 1 })).toBeNull();
    expect(listaDoCatalogo(null)).toBeNull();
  });
});
