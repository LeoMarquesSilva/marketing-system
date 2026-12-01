import { describe, expect, it } from "vitest";
import { REGRAS_PADRAO, rescisaoVazia, triarRescisao, type DadosRescisao } from "./rescisao-indireta";
import { COLUNAS_DO_RELATORIO, linhasDoRelatorio, resumoDoRelatorio, type ProcessoDoRelatorio } from "./rescisao-relatorio";

function processo(id: string, parcial: Partial<ProcessoDoRelatorio>, dados: Partial<DadosRescisao> | null): ProcessoDoRelatorio {
  const lido = dados ? { ...rescisaoVazia(), ...dados } : null;
  const base: ProcessoDoRelatorio = {
    id,
    ci: id,
    cnj: null,
    grupoCliente: "Grupo X",
    cliente: "Empresa X",
    reclamante: `Reclamante ${id}`,
    acao: "Ação trabalhista",
    cargo: "Atendente",
    admissao: "2020-01-02",
    termino: null,
    encerrado: false,
    valorDaCausa: 50000,
    dataDistribuicao: "2026-05-04",
    faseDoCadastro: null,
    pedidosDaFicha: [],
    triagem: triarRescisao({ dados: lido, origens: {}, pedidosDaFicha: parcial.pedidosDaFicha ?? [], resultadoRiDaFicha: null, afastamentoEmCursoNaFicha: false }),
    dados: lido,
    origens: {},
    proximoAto: null,
    ...parcial,
  };
  return base;
}

describe("relatório de rescisão indireta", () => {
  const ri = { pedidoRi: true, alineas: ["d" as const], situacaoDeclarada: "continua_trabalhando" as const, assedio: false, danoMoral: false, discriminacao: false, estabilidadeAlegada: false, tutelaPedida: false };

  it("tem as colunas A–V na ordem, com T–V em branco", () => {
    const letras = COLUNAS_DO_RELATORIO.filter((coluna) => /^[A-V]$/.test(coluna.chave)).map((coluna) => coluna.chave);
    expect(letras.join("")).toBe("ABCDEFGHIJKLMNOPQRSTUV");
    const [linha] = linhasDoRelatorio([processo("1", { pedidosDaFicha: ["Rescisão indireta", "Horas extras"] }, ri)], new Map(), REGRAS_PADRAO);
    expect([linha.celulas.T, linha.celulas.U, linha.celulas.V]).toEqual([null, null, null]);
    expect(linha.celulas.A).toBe("Sim");
    expect(linha.celulas.D).toBe("Somente d/g");
    expect(linha.celulas.E).toBe("Continua trabalhando");
    expect(linha.celulas.G).toBe("horas extras");
    expect(linha.celulas.H).toBe(1);
    expect(linha.celulas.K).toBe(50000);
    expect(linha.celulas.P).toBe("Verde");
    expect(linha.celulas.S).toBe("Não");
    expect(linha.celulas.ajuizamento).toBe("04/05/2026");
  });

  it("o que não foi lido sai \"Não localizado\", nunca em branco", () => {
    const [linha] = linhasDoRelatorio([processo("1", {}, null)], new Map(), REGRAS_PADRAO);
    for (const chave of ["A", "B", "C", "E", "F", "G", "I", "J", "L", "M", "N", "O", "Q", "R"]) expect(linha.celulas[chave]).toBe("Não localizado");
    expect(linha.celulas.P).toBe("Não lido");
  });

  it("escopo, reclamante com dois processos ativos e o resumo", () => {
    const linhas = linhasDoRelatorio(
      [
        processo("1", { reclamante: "Fulana de Tal" }, ri),
        processo("2", { reclamante: "FULANA DE TAL" }, { ...ri, alineas: ["b"], assedio: true }),
        processo("3", { cargo: "Terceiro" }, { ...ri, estabilidadeAlegada: true, estabilidadeTipos: ["gestante"] }),
      ],
      new Map(),
      REGRAS_PADRAO
    );
    expect(linhas[0].celulas.duplicado).toBe("Sim");
    expect(linhas[2].celulas.escopo).toBe("Não");
    expect(linhas[1].celulas.B).toBe("b");
    const resumo = resumoDoRelatorio(linhas);
    expect(resumo).toMatchObject({ total: 3, noEscopo: 2, comRi: 2 });
    expect(resumo.porAlinea.find((item) => item.alinea === "d")?.quantidade).toBe(1);
    expect(resumo.porAlinea.find((item) => item.alinea === "b")?.quantidade).toBe(1);
    expect(resumo.porCor.find((item) => item.cor === "Verde")?.quantidade).toBe(1);
    expect(resumo.porCor.find((item) => item.cor === "Amarelo")?.quantidade).toBe(1);
    // O vermelho (cargo fora do escopo) não entra no resumo.
    expect(resumo.porCor.find((item) => item.cor === "Vermelho")?.quantidade).toBe(0);
  });
});
