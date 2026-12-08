import { describe, expect, it } from "vitest";
import { TabelaTjsp } from "./calculo-tjsp";
import { AJUDA_DOS_VALORES, CAMPOS, ajudaDoCampo, camposDoGrupo } from "./campos";
import { calcularCredito, linhaDaCarteira, memoriaDoValorDaAcao, resumoDosTitulos, valoresDaMemoria, type DadosDoProcessoNaCarteira } from "./rec-credito";
import { sugestoesDePartesEmLote } from "./sugestoes";
import { numeroDaBusca, processoDoNumero } from "./visao-carteira";

// Ajustes pedidos pela equipe de Processos. Só dados fictícios.

const tabela = new TabelaTjsp([
  { mes: "2023-01-01", tabelaPratica: 100, taxaLegal: null },
  { mes: "2023-02-01", tabelaPratica: 101, taxaLegal: null },
  { mes: "2023-03-01", tabelaPratica: 110, taxaLegal: null },
]);

const processo: DadosDoProcessoNaCarteira = {
  id: "p1",
  ci: "100",
  cnj: null,
  grupoCliente: "Grupo Teste",
  cliente: "Cliente Teste",
  devedor: "Devedor Teste",
  acao: "Procedimento Comum Cível",
  fase: "Conhecimento",
  situacao: "Ativo",
  dataDistribuicao: "2023-01-15",
  dataCadastro: "2023-01-20",
  dataEncerramento: null,
  valorAcao: 1000,
  valorOriginalCadastro: null,
  proximosPassos: null,
  advogadoResponsavel: null,
};
const semItens = { titulos: [], citacoes: [], pedidos: [], lancamentos: [] };
const comum = { origem: "manual" as const, documentoId: null, pagina: null, criadoPorNome: null };

describe("campos de valor", () => {
  it("o valor atualizado vem antes do valor da causa", () => {
    const chaves = camposDoGrupo("valores").map((campo) => campo.chave);
    expect(chaves.indexOf("valor_acao_atualizado")).toBeLessThan(chaves.indexOf("valor_acao"));
  });

  it("todo campo de valor ou percentual explica o que preencher", () => {
    const semAjuda = CAMPOS.filter((campo) => (campo.tipo === "valor" || campo.tipo === "percentual") && !ajudaDoCampo(campo.chave)).map((campo) => campo.chave);
    expect(semAjuda).toEqual([]);
    // E nenhuma ajuda sobra para campo que não existe.
    expect(Object.keys(AJUDA_DOS_VALORES).filter((chave) => !CAMPOS.some((campo) => campo.chave === chave))).toEqual([]);
    expect(ajudaDoCampo("cnj")).toBeNull();
  });
});

describe("carteira: valor atualizado sem títulos", () => {
  it("sem títulos, o atualizado é o valor da causa pela mesma conta da ficha", () => {
    const linha = linhaDaCarteira(processo, semItens, tabela, "2023-03-15", "2023-03-01");
    const memoria = memoriaDoValorDaAcao(tabela, 1000, "2023-01-15", [], "2023-03-15", "2023-03-01")!;
    expect(linha.valorAtualizado).toBeNull();
    expect(linha.valorDaCausaAtualizado).toBe(memoria.total);
  });

  it("abate o recebido em acordo e soma os encargos informados", () => {
    const comAcordo = linhaDaCarteira({ ...processo, honorariosPercentual: 10 }, semItens, tabela, "2023-03-15", "2023-03-01", undefined, {
      destaque: null,
      recebido: 100,
      levantamentos: [{ tipo: "levantamento", data: "2023-02-15", valor: 100, descricao: "1ª parcela do acordo" }],
    });
    const sem = linhaDaCarteira(processo, semItens, tabela, "2023-03-15", "2023-03-01");
    expect(comAcordo.valorDaCausaAtualizado).not.toBeNull();
    expect(comAcordo.valorDaCausaAtualizado).not.toBe(sem.valorDaCausaAtualizado);
  });

  it("com títulos, fica no crédito pelos títulos", () => {
    const itens = { ...semItens, titulos: [{ ...comum, id: "t1", tipo: "Duplicata", numero: "1", valor: 1000, vencimento: "2023-01-15" }] };
    const linha = linhaDaCarteira(processo, itens, tabela, "2023-03-15", "2023-03-01");
    expect(linha.valorAtualizado).toBe(1122);
    expect(linha.valorDaCausaAtualizado).toBeNull();
  });

  it("sem índices ou sem causa, nada", () => {
    expect(linhaDaCarteira(processo, semItens, null, "2023-03-15", null).valorDaCausaAtualizado).toBeNull();
    expect(linhaDaCarteira({ ...processo, valorAcao: null }, semItens, tabela, "2023-03-15", "2023-03-01").valorDaCausaAtualizado).toBeNull();
  });
});

describe("memória do cálculo com todos os valores", () => {
  const titulos = [
    { valor: 600, vencimento: "2023-01-15" },
    { valor: 400, vencimento: "2023-01-15" },
  ];

  it("resume os títulos em face, ajuizamento e atualizado", () => {
    const resumo = resumoDosTitulos(titulos, calcularCredito(tabela, titulos, "2023-02-15", "2023-03-15", "2023-03-01"))!;
    expect(resumo.quantidade).toBe(2);
    expect(resumo.original).toBe(1000);
    expect(resumo.atualizado).toBe(1122);
    expect(resumo.noAjuizamento).toBe(1020.59);
    expect(resumo.ate).toBe("2023-03-15");
    expect(resumoDosTitulos([], { ajuizamento: null, atual: null, avisos: [] })).toBeNull();
    // Sem cálculo (sem índices), a soma de face continua.
    expect(resumoDosTitulos(titulos, { ajuizamento: null, atual: null, avisos: [] })?.original).toBe(1000);
  });

  it("junta atualizado, causa, VIOS, títulos, dinheiro e os demais valores preenchidos", () => {
    const memoria = memoriaDoValorDaAcao(
      tabela,
      1000,
      "2023-01-15",
      [
        { tipo: "guia_paga", data: "2023-02-15", valor: 100, descricao: null },
        { tipo: "levantamento", data: "2023-02-15", valor: 200, descricao: null },
      ],
      "2023-03-15",
      "2023-03-01"
    )!;
    const resumo = resumoDosTitulos(titulos, calcularCredito(tabela, titulos, "2023-02-15", "2023-03-15", "2023-03-01"));
    const lista = valoresDaMemoria({ valor_acao: 1000, valor_acao_atualizado: 1500, data_distribuicao: "2023-01-15", valor_risco: 300, valor_envolvido: 0 }, memoria, resumo);
    const porRotulo = Object.fromEntries(lista.map((item) => [item.rotulo, item.valor]));
    expect(lista[0]).toMatchObject({ rotulo: "Valor atualizado (TJSP)", valor: memoria.total, destaque: true });
    expect(porRotulo).toMatchObject({
      "Valor da causa": 1000,
      "Valor atualizado no VIOS": 1500,
      "Títulos (valor de face)": 1000,
      "Títulos atualizados": 1122,
      "Guias pagas": 100,
      Recebido: 200,
      "Valor de risco": 300,
    });
    // Zero ou vazio nos demais valores não entra.
    expect(porRotulo).not.toHaveProperty("Valor envolvido");
    expect(porRotulo).not.toHaveProperty("Valor original do crédito");
  });

  it("sem títulos, mostra o valor original do cadastro", () => {
    const memoria = memoriaDoValorDaAcao(tabela, 1000, "2023-01-15", [], "2023-03-15", "2023-03-01")!;
    const lista = valoresDaMemoria({ valor_acao: "1000", valor_original: 800 }, memoria, null);
    expect(lista.find((item) => item.rotulo === "Valor original do crédito")?.valor).toBe(800);
    expect(lista.find((item) => item.rotulo === "Valor atualizado no VIOS")?.valor).toBeNull();
    expect(lista.some((item) => item.rotulo.startsWith("Títulos"))).toBe(false);
  });
});

describe("busca pelo número do processo", () => {
  const lista = [
    { id: "a", cnj: "0000001-23.2024.8.26.0100", ci: "50001" },
    { id: "b", cnj: "0000002-45.2023.8.26.0001", ci: "50002" },
    { id: "c", cnj: null, ci: "7" },
  ];

  it("aceita o CNJ com ou sem máscara e a CI", () => {
    expect(numeroDaBusca("00000012320248260100")).toEqual({ cnj: "00000012320248260100" });
    expect(numeroDaBusca(" 0000001-23.2024.8.26.0100 ")).toEqual({ cnj: "00000012320248260100" });
    expect(numeroDaBusca("nº 0000001 23 2024 8 26 0100")).toEqual({ cnj: "00000012320248260100" });
    expect(numeroDaBusca("50001")).toEqual({ ci: "50001" });
    expect(numeroDaBusca("CI 50001")).toEqual({ ci: "50001" });
  });

  it("texto, número pela metade ou vazio não é número", () => {
    expect(numeroDaBusca("")).toBeNull();
    expect(numeroDaBusca("Cliente Exemplo")).toBeNull();
    expect(numeroDaBusca("0000001-23.2024")).toBeNull();
    expect(numeroDaBusca("123456789")).toBeNull();
  });

  it("acha o processo do número, com ou sem máscara", () => {
    expect(processoDoNumero(lista, "00000012320248260100")?.id).toBe("a");
    expect(processoDoNumero(lista, "0000002-45.2023.8.26.0001")?.id).toBe("b");
    expect(processoDoNumero(lista, "7")?.id).toBe("c");
    expect(processoDoNumero(lista, "0000009-99.2020.8.26.0100")).toBeNull();
    expect(processoDoNumero(lista, "500")).toBeNull();
  });

  it("número repetido em dois processos não abre nenhum", () => {
    expect(processoDoNumero([...lista, { id: "d", cnj: "0000001-23.2024.8.26.0100", ci: "50009" }], "00000012320248260100")).toBeNull();
  });
});

describe("salvar todas as sugestões de partes", () => {
  it("grava as partes novas antes e deixa de fora as de parte que saiu do processo", () => {
    const lista = [
      { id: "1", tipo: "parte_contato" as const, parteId: "pA" },
      { id: "2", tipo: "parte_nova" as const, parteId: null },
      { id: "3", tipo: "parte_endereco" as const, parteId: "pSaiu" },
      { id: "4", tipo: "parte_documento" as const, parteId: "pB" },
      { id: "5", tipo: "parte_nova" as const, parteId: null },
    ];
    expect(sugestoesDePartesEmLote(lista, ["pA", "pB"]).map((item) => item.id)).toEqual(["2", "5", "1", "4"]);
  });
});
