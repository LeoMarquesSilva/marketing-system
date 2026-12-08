import { describe, expect, it } from "vitest";
import type { ProcessoDaPlanilha } from "./planilha";
import type { LinhaCarteira } from "./rec-credito";
import { relatorioDaCarteira, relatorioDoCadastro } from "./relatorios-dados";
import { MODELOS_PRONTOS, catalogoDoRelatorio, colunasDoModelo, entraNoRelatorio, modeloDoCorpo, modelosGuardados, nomeDoArquivo, separarEmAbas, type ModeloDeRelatorio } from "./relatorios";

// Aba Relatórios (item 5). Só dados fictícios.

const processo = (valores: Record<string, string | number | null>): ProcessoDaPlanilha => ({ valores, partes: [] });

const base: ModeloDeRelatorio = {
  id: "avulso",
  nome: "Teste",
  descricao: null,
  fonte: "processos",
  colunas: ["ci", "cliente", "valor_acao"],
  areas: [],
  grupos: [],
  situacao: "todos",
  abas: "grupo",
  pronto: false,
};

describe("catálogo e modelos prontos", () => {
  it("todo modelo pronto só usa colunas que existem no catálogo da sua fonte", () => {
    for (const modelo of MODELOS_PRONTOS) {
      const catalogo = new Set(catalogoDoRelatorio(modelo.fonte).map((coluna) => coluna.chave));
      expect(modelo.colunas.filter((chave) => !catalogo.has(chave)), modelo.id).toEqual([]);
      expect(modelo.id.startsWith("pronto:")).toBe(true);
    }
  });

  it("há modelos prontos de cada área e o fechamento de todas as áreas", () => {
    const areas = new Set(MODELOS_PRONTOS.map((modelo) => modelo.areaDoModelo));
    for (const area of ["Recuperação de Crédito", "Trabalhista", "Cível", "Tributário", "Contratos", "Insolvência", "Todas as áreas"]) expect(areas).toContain(area);
  });

  it("o catálogo do cadastro não repete colunas e põe cada uma numa seção", () => {
    const catalogo = catalogoDoRelatorio("processos");
    expect(new Set(catalogo.map((coluna) => coluna.chave)).size).toBe(catalogo.length);
    expect(catalogo.find((coluna) => coluna.chave === "parte_ativa")?.secao).toBe("Partes");
    expect(catalogo.find((coluna) => coluna.chave === "_faltando")?.secao).toBe("Saneamento");
    expect(catalogo.find((coluna) => coluna.chave === "valor_credito")?.secao).toBe("Insolvência");
  });

  it("colunas do modelo: na ordem dada, sem repetir e sem as que não existem", () => {
    expect(colunasDoModelo({ fonte: "processos", colunas: ["cliente", "ci", "nao_existe", "cliente"] }).map((coluna) => coluna.chave)).toEqual(["cliente", "ci"]);
  });
});

describe("modelo enviado pela tela", () => {
  it("exige nome e ao menos uma coluna", () => {
    expect(() => modeloDoCorpo({ nome: " ", colunas: ["ci"] })).toThrow(/nome/);
    expect(() => modeloDoCorpo({ nome: "X", colunas: ["nao_existe"] })).toThrow(/coluna/);
  });

  it("confere áreas, situação e abas; a carteira não tem área", () => {
    const modelo = modeloDoCorpo({ nome: "  Meu   relatório ", fonte: "carteira", colunas: ["ci", "valor_atualizado"], areas: ["trabalhista"], abas: "area", situacao: "qualquer", grupos: ["Grupo A", "Grupo A", ""] });
    expect(modelo).toMatchObject({ nome: "Meu relatório", fonte: "carteira", areas: [], abas: "unica", situacao: "todos", grupos: ["Grupo A"], id: null });
    expect(modeloDoCorpo({ nome: "X", colunas: ["ci"], areas: ["civel", "invalida"] }).areas).toEqual(["civel"]);
  });

  it("os guardados sem id válido ficam de fora", () => {
    const guardados = modelosGuardados({ modelos: [{ id: "00000000-0000-4000-8000-000000000001", nome: "A", colunas: ["ci"] }, { id: "x", nome: "B", colunas: ["ci"] }, { nome: "", colunas: [] }] });
    expect(guardados.map((modelo) => modelo.nome)).toEqual(["A"]);
    expect(guardados[0].pronto).toBe(false);
  });
});

describe("filtro e abas", () => {
  it("filtra por situação, área e grupo (sem caixa nem acento)", () => {
    const linha = { grupo: "Grupo Ação", area: "Trabalhista", encerrado: false };
    expect(entraNoRelatorio({ ...base, situacao: "encerrados" }, linha)).toBe(false);
    expect(entraNoRelatorio({ ...base, areas: ["civel"] }, linha)).toBe(false);
    expect(entraNoRelatorio({ ...base, areas: ["trabalhista"], grupos: ["grupo acao"] }, linha)).toBe(true);
    // Área vazia é da Rec. Crédito, como no saneamento.
    expect(entraNoRelatorio({ ...base, areas: ["rec_credito"] }, { ...linha, area: null })).toBe(true);
  });

  it("uma aba por grupo, em ordem, com os sem grupo no fim", () => {
    const itens = [{ g: "Beta" }, { g: null }, { g: "alfa" }, { g: "Beta" }];
    const abas = separarEmAbas(itens, "grupo", (item) => ({ grupo: item.g, area: null, encerrado: false }), "Tudo", ["Resumo"]);
    expect(abas.map((aba) => [aba.titulo, aba.itens.length])).toEqual([["alfa", 1], ["Beta", 2], ["Sem grupo de cliente", 1]]);
  });

  it("uma aba por área na ordem das áreas, e nomes que o Excel aceita", () => {
    const itens = [{ a: "Cível" }, { a: "Trabalhista" }, { a: null }];
    const abas = separarEmAbas(itens, "area", (item) => ({ grupo: null, area: item.a, encerrado: false }), "Tudo");
    expect(abas.map((aba) => aba.titulo)).toEqual(["Recuperação de Crédito", "Trabalhista", "Cível"]);
    expect(separarEmAbas([1], "unica", () => ({ grupo: null, area: null, encerrado: false }), "Relatório: fechamento / mensal", ["Resumo"])[0].nome).toBe("Relatório fechamento mensal");
  });

  it("nome do arquivo sem acento nem símbolo", () => {
    expect(nomeDoArquivo("Fechamento — Cível & Tributário", "2026-12-08")).toBe("fechamento-civel-tributario-2026-12-08.xlsx");
  });
});

describe("conteúdo do relatório", () => {
  it("cadastro: uma aba por grupo, colunas na ordem do modelo, valor como número e o resumo com a soma", () => {
    const processos = [
      processo({ ci: "1", cliente: "Cliente Um", grupo_cliente: "Grupo A", area: "Cível", situacao: "Ativo", valor_acao: 1000 }),
      processo({ ci: "2", cliente: "Cliente Dois", grupo_cliente: "Grupo A", area: "Cível", situacao: "Ativo", valor_acao: 500.5 }),
      processo({ ci: "3", cliente: "Cliente Três", grupo_cliente: "Grupo B", area: "Trabalhista", situacao: "Arquivado", valor_acao: 200 }),
    ];
    const dados = relatorioDoCadastro({ ...base, colunas: ["valor_acao", "ci"], situacao: "ativos" }, processos, "08/12/2026 10:00");
    expect(dados.total).toBe(2);
    expect(dados.colunas.map((coluna) => coluna.chave)).toEqual(["valor_acao", "ci"]);
    expect(dados.abas).toHaveLength(1);
    expect(dados.abas[0].titulo).toBe("Grupo A");
    expect(dados.abas[0].linhas[0]).toEqual([1000, "1"]);
    expect(dados.resumo.cabecalho).toEqual(["Aba", "Processos", dados.colunas[0].rotulo]);
    expect(dados.resumo.linhas).toEqual([["Grupo A", 2, 1500.5]]);
  });

  it("cadastro: o saneamento sai como percentual e o que falta", () => {
    const dados = relatorioDoCadastro({ ...base, colunas: ["ci", "_percentual"], abas: "unica" }, [processo({ ci: "1", area: "Cível", situacao: "Ativo" })], "agora");
    expect(typeof dados.abas[0].linhas[0][1]).toBe("number");
  });

  it("carteira: as colunas da carteira e a aba única", () => {
    const linha = { id: "p1", ci: "10", cnj: null, grupoCliente: "Grupo A", encerrado: false, valorAtualizado: 1234.56, valorDaCausaAtualizado: null, rj: null } as unknown as LinhaCarteira;
    const dados = relatorioDaCarteira({ ...base, fonte: "carteira", colunas: ["ci", "valor_atualizado"], abas: "area" }, [linha], "agora", "2026-11-01");
    expect(dados.abas).toHaveLength(1);
    expect(dados.abas[0].linhas[0]).toEqual(["10", 1234.56]);
    expect(dados.colunas[1].formato).toBe("moeda");
    expect(dados.legenda).toMatch(/11\/2026/);
  });
});
