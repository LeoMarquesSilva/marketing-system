import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx-js-style";
import {
  areaDaEntrada,
  classeInformativa,
  clienteDaLinha,
  coresDaFonte,
  dvDoCnjConfere,
  estadoDosAutos,
  lerNumeroCnj,
  lerListaDeProcessos,
  lerRegrasDeArea,
  lerValor,
  nomesDaParte,
  acaoDaClasse,
  classeEhRito,
  nomeDaCor,
  poloDoCliente,
  posicaoDaCelula,
  progressoDosAutos,
  REGRAS_PADRAO_DE_AREA,
  type EstadoDosAutos,
  partesParaAPasta,
} from "./entrada";
import { clienteDoViosParaParte } from "./entrada";

// Dados fictícios: números no formato CNJ, sem processo real por trás.
// Dígito verificador calculado (módulo 97), para os números passarem na conferência.
const A = "0000001-68.2026.8.26.0100";
const B = "0000002-84.2025.8.13.0024";
const C = "0000003-33.2024.5.02.0001";

describe("lerListaDeProcessos", () => {
  const linhas: unknown[][] = [
    ["Relação de processos"],
    ["Nº", "Autor", "Réu", "Processo", "Valor da Causa (R$)", "Valor conforme relação", "Observação", "Comarca"],
    [1, "Empresa Fictícia Ltda.", "Fulano de Tal", A, 1500.5, "R$ 1.200,00", null, "São Paulo"],
    [2, "Beltrano", "Empresa Fictícia Ltda.", B, "2.000,00", null, "urgente", null],
    [3, "Empresa Fictícia Ltda.", "Sicrano", A, null, null, "Processo repetido na relação", null],
    [4, "Outro", "Empresa Fictícia Ltda.", "123-45", null, null, null, null],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, 3500.5, null, null, null],
  ];

  it("acha o cabeçalho, as colunas pelo nome, repetidos e inválidos", () => {
    const cores = new Map([["2:3", "FFFF0000"]]);
    const leitura = lerListaDeProcessos(linhas, cores);
    expect(leitura.linhaDoCabecalho).toBe(2);
    expect(leitura.colunas.cnj).toBe("Processo");
    expect(leitura.colunas.valorRelacao).toBe("Valor conforme relação");
    expect(leitura.itens).toHaveLength(4);
    const [primeira, segunda, terceira, quarta] = leitura.itens;
    expect(primeira).toMatchObject({ linha: 3, cnj: "00000016820268260100", valorCausa: 1500.5, valorRelacao: 1200, cor: "FFFF0000", outras: { Comarca: "São Paulo" } });
    expect(segunda).toMatchObject({ valorCausa: 2000, observacao: "urgente", cor: null });
    expect(terceira.repetidaDe).toBe(3);
    expect(quarta.problema).toBe("cnj_invalido");
    expect(leitura.totais).toEqual({ linhas: 4, processos: 2, repetidas: 1, invalidas: 1, corrigidas: 0, dvNaoConfere: 0, porCor: { Vermelho: 1, Preto: 3 } });
  });

  it("sem cabeçalho, usa a coluna que tem CNJ", () => {
    const leitura = lerListaDeProcessos([["x", A], ["y", C]]);
    expect(leitura.itens.map((item) => item.cnj)).toEqual(["00000016820268260100", "00000033320245020001"]);
    expect(leitura.avisos[0]).toMatch(/cabeçalho/);
  });

  it("sem número de processo nenhum, avisa", () => {
    expect(lerListaDeProcessos([["a", "b"]]).avisos[0]).toMatch(/Nenhuma coluna/);
  });
});

describe("número CNJ", () => {
  it("confere o dígito verificador", () => {
    expect(dvDoCnjConfere("00000016820268260100")).toBe(true);
    expect(dvDoCnjConfere("00000016920268260100")).toBe(false);
  });
  it("corrige um dígito a mais no 1º bloco", () => {
    expect(lerNumeroCnj("00000001-68.2026.8.26.0100")).toEqual({ digitos: "00000016820268260100", corrigido: true, dvNaoConfere: false });
    expect(lerNumeroCnj("0000001-69.2026.8.26.0100")).toMatchObject({ corrigido: false, dvNaoConfere: true });
    expect(lerNumeroCnj("123").digitos).toBeNull();
  });
});

describe("valores e cores", () => {
  it("lê valor em real", () => {
    expect(lerValor("R$ 12.345,67")).toBe(12345.67);
    expect(lerValor(10)).toBe(10);
    expect(lerValor("1234.5")).toBe(1234.5);
    expect(lerValor("-")).toBeNull();
  });

  it("dá nome à cor", () => {
    expect(nomeDaCor("FFFF0000")).toBe("Vermelho");
    expect(nomeDaCor("FF000000")).toBe("Preto");
    expect(nomeDaCor(null)).toBe("Preto");
    expect(nomeDaCor("FF0070C0")).toBe("Azul");
    expect(nomeDaCor("FF00B050")).toBe("Verde");
  });

  it("posição da célula", () => {
    expect(posicaoDaCelula("D5")).toEqual({ linha: 4, coluna: 3 });
    expect(posicaoDaCelula("AA1")).toEqual({ linha: 0, coluna: 26 });
  });

  it("lê a cor da fonte do próprio .xlsx", async () => {
    const ws = XLSX.utils.aoa_to_sheet([["Processo"], [A], [B]]);
    ws.A2.s = { font: { color: { rgb: "FF0000" } } };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Processos");
    const arquivo = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
    const cores = await coresDaFonte(arquivo, "Processos");
    expect(nomeDaCor(cores.get("1:0"))).toBe("Vermelho");
    expect(cores.get("2:0")).toBeUndefined();
  });

  it("arquivo que não é xlsx: sem cores", async () => {
    expect((await coresDaFonte(new TextEncoder().encode("a;b"))).size).toBe(0);
  });
});

describe("poloDoCliente", () => {
  it("acha o cliente no autor ou no réu", () => {
    expect(poloDoCliente("Empresa Fictícia Serviços Ltda.", "EMPRESA FICTICIA LTDA", "Fulano")).toBe("ativo");
    expect(poloDoCliente("Empresa Fictícia Serviços Ltda.", "Fulano", "Empresa Fictícia S/A")).toBe("passivo");
    expect(poloDoCliente("Empresa Fictícia", "Fulano", "Beltrano")).toBeNull();
    expect(poloDoCliente(["ficticia", "fantasia"], "Fantasia Comércio", "Fulano")).toBe("ativo");
  });
});

describe("areaDaEntrada", () => {
  it("Justiça do Trabalho → Trabalhista", () => {
    expect(areaDaEntrada({ cnj: C, classe: "Ação Trabalhista - Rito Ordinário" }).area).toBe("Trabalhista");
  });
  it("execução fiscal → Tributário", () => {
    expect(areaDaEntrada({ cnj: A, classe: "Execução Fiscal" }).area).toBe("Tributário");
  });
  it("falência e RJ sem o cliente como credor → Insolvência", () => {
    expect(areaDaEntrada({ cnj: A, classe: "Recuperação Judicial" }).area).toBe("Insolvência");
    expect(areaDaEntrada({ cnj: A, classe: "Falência de Empresários", polo: "passivo" }).area).toBe("Insolvência");
    expect(areaDaEntrada({ cnj: A, classe: "Petição Cível", assuntos: ["Impugnação de Crédito"] }).area).toBe("Insolvência");
  });
  it("cliente credor numa RJ ou falência → Recuperação de Crédito", () => {
    expect(areaDaEntrada({ cnj: A, classe: "Recuperação Judicial", polo: "ativo" }).area).toBe("Recuperação de Crédito");
    expect(areaDaEntrada({ cnj: A, classe: "Habilitação de Crédito", polo: "ativo" }).area).toBe("Recuperação de Crédito");
  });
  it("cliente cobrando → Recuperação de Crédito", () => {
    const sugerida = areaDaEntrada({ cnj: A, classe: "Execução de Título Extrajudicial", polo: "ativo" });
    expect(sugerida.area).toBe("Recuperação de Crédito");
    expect(sugerida.incerta).toBe(false);
    expect(areaDaEntrada({ cnj: A, classe: "Monitória", polo: "ativo" }).area).toBe("Recuperação de Crédito");
  });
  it("cliente cobrado depois da sentença ou com risco de constrição → Cível | Insolvência", () => {
    expect(areaDaEntrada({ cnj: A, classe: "Execução de Título Extrajudicial", polo: "passivo" }).area).toBe("Cível | Insolvência");
    expect(areaDaEntrada({ cnj: A, classe: "Cumprimento de sentença", polo: "passivo" }).area).toBe("Cível | Insolvência");
    expect(areaDaEntrada({ cnj: A, classe: "Busca e Apreensão em Alienação Fiduciária", polo: "passivo" }).area).toBe("Cível | Insolvência");
    expect(areaDaEntrada({ cnj: A, classe: "Embargos à Execução", polo: "ativo" }).area).toBe("Cível | Insolvência");
  });
  it("ação comum, em qualquer polo → Cível", () => {
    expect(areaDaEntrada({ cnj: A, classe: "Procedimento Comum Cível", polo: "passivo" })).toMatchObject({ area: "Cível", incerta: false });
    expect(areaDaEntrada({ cnj: A, classe: "Procedimento Comum Cível", polo: "ativo" }).area).toBe("Cível");
    expect(areaDaEntrada({ cnj: A, classe: "Cobrança", polo: "passivo" }).area).toBe("Cível");
  });
  it("sem classe nem polo: Cível, marcado como incerto", () => {
    expect(areaDaEntrada({ cnj: A })).toMatchObject({ area: "Cível", incerta: true });
  });
  it("regras da configuração", () => {
    const regras = lerRegrasDeArea([{ area: "Contratos", assunto: "locacao", motivo: "Locação." }, { area: "Cível", motivo: "Resto." }, { area: "X", classe: "(", motivo: "inválida" }]);
    expect(regras).toHaveLength(2);
    expect(areaDaEntrada({ cnj: A, assuntos: ["Locação de Imóvel"] }, regras).area).toBe("Contratos");
    expect(lerRegrasDeArea("lixo")).toBe(REGRAS_PADRAO_DE_AREA);
  });
});

describe("classeInformativa", () => {
  it("a classe de erro do tribunal e a de recurso não dizem a ação", () => {
    expect(classeInformativa("Execução de Título Extrajudicial")).toBe(true);
    expect(classeInformativa("Recuperação Judicial")).toBe(true);
    expect(classeInformativa("Código de movimento inválido na origem")).toBe(false);
    expect(classeInformativa("Apelação Cível")).toBe(false);
    expect(classeInformativa("Recurso Especial")).toBe(false);
    expect(classeInformativa("Agravo em Recurso Especial")).toBe(false);
    expect(classeInformativa("Embargos de Declaração Cível")).toBe(false);
    expect(classeInformativa("Embargos à Execução")).toBe(true);
    expect(classeInformativa("")).toBe(false);
    expect(classeInformativa(null)).toBe(false);
  });
});

describe("classeEhRito / acaoDaClasse", () => {
  it("o rito não é ação; execução, monitória e despejo são", () => {
    for (const rito of ["Procedimento Comum Cível", "PROCEDIMENTO COMUM", "Procedimento Ordinário", "Procedimento do Juizado Especial Cível", "Procedimento Comum - Contratos Administrativos", "Petição Cível"]) {
      expect(classeEhRito(rito)).toBe(true);
      expect(acaoDaClasse(rito)).toBeNull();
    }
    for (const acao of ["Execução de Título Extrajudicial", "Monitória", "Despejo por Falta de Pagamento", "Consignação em Pagamento"]) {
      expect(classeEhRito(acao)).toBe(false);
      expect(acaoDaClasse(acao)).toBe(acao);
    }
    expect(acaoDaClasse("Apelação Cível")).toBeNull();
    expect(acaoDaClasse(null)).toBeNull();
  });
});

describe("nomesDaParte", () => {
  it("separa duas empresas e mantém o nome com 'e' no meio", () => {
    expect(nomesDaParte("Fictícia Serviços Ltda e Fictícia Gerais Ltda")).toEqual(["Fictícia Serviços Ltda", "Fictícia Gerais Ltda"]);
    expect(nomesDaParte("Fictícia Serviços de Vigilância e Segurança Ltda e Fictícia Serviços Gerais Ltda")).toEqual([
      "Fictícia Serviços de Vigilância e Segurança Ltda",
      "Fictícia Serviços Gerais Ltda",
    ]);
    expect(nomesDaParte("Alfa S/A; Beta Ltda")).toEqual(["Alfa S/A", "Beta Ltda"]);
    expect(nomesDaParte("Alfa S/A")).toEqual(["Alfa S/A"]);
    expect(nomesDaParte("Comércio e Indústria Fantasia Ltda")).toEqual(["Comércio e Indústria Fantasia Ltda"]);
    expect(nomesDaParte("Fulano de Tal e outros")).toEqual(["Fulano de Tal e outros"]);
    expect(nomesDaParte("  ")).toEqual([]);
  });
});

describe("clienteDaLinha", () => {
  it("o nome da entrada, o do processo, a parte da lista no polo do cliente e, por último, as palavras", () => {
    expect(clienteDaLinha({ cliente: "Fictícia Ltda", autor: "Outra", polo: "ativo" })).toBe("Fictícia Ltda");
    expect(clienteDaLinha({ clienteDoProcesso: "Fictícia S.A.", autor: "Outra", polo: "ativo" })).toBe("Fictícia S.A.");
    expect(clienteDaLinha({ autor: "Fictícia Serviços Ltda", reu: "Fulano", polo: "ativo" })).toBe("Fictícia Serviços Ltda");
    expect(clienteDaLinha({ autor: "Fulano", reu: "Fictícia Serviços Ltda", polo: "passivo" })).toBe("Fictícia Serviços Ltda");
    expect(clienteDaLinha({ autor: "Fulano", reu: "Beltrano", polo: null, palavras: ["ficticia"] })).toBe("ficticia");
    expect(clienteDaLinha({})).toBeNull();
  });
});

describe("estadoDosAutos e progressoDosAutos", () => {
  const pedido = (status: string, criadoEm = "2026-12-08T10:00:00Z") => ({ status, criadoEm });

  it("pedido aberto vale mais que um concluído (o resto de um processo enorme ainda vem)", () => {
    expect(estadoDosAutos(1, [pedido("concluido"), pedido("pendente")])).toBe("na_fila");
    expect(estadoDosAutos(0, [pedido("aguardando_pessoa")])).toBe("na_fila");
  });

  it("documento anexado ou pedido concluído = baixado", () => {
    expect(estadoDosAutos(1, [])).toBe("baixado");
    expect(estadoDosAutos(0, [pedido("erro", "2026-12-08T09:00:00Z"), pedido("concluido")])).toBe("baixado");
  });

  it("erro só quando o último pedido deu erro; sem nada, sem pedido", () => {
    expect(estadoDosAutos(0, [pedido("cancelado", "2026-12-08T09:00:00Z"), pedido("erro")])).toBe("erro");
    expect(estadoDosAutos(0, [pedido("erro", "2026-12-08T09:00:00Z"), pedido("cancelado")])).toBe("sem_pedido");
    expect(estadoDosAutos(0, [])).toBe("sem_pedido");
  });

  it("o percentual é dos baixados e só chega a 100 com todos", () => {
    const estados = [...Array(199).fill("baixado"), "na_fila"] as EstadoDosAutos[];
    expect(progressoDosAutos(estados)).toMatchObject({ processos: 200, baixados: 199, naFila: 1, percentual: 99 });
    expect(progressoDosAutos([]).percentual).toBe(0);
  });
});

describe("clienteDoViosParaParte", () => {
  const clientes = [
    { nome: "Empresa Alfa Servicos Ltda - Em Recuperacao Judicial", pastas: 40 },
    { nome: "Empresa Alfa Servicos Ltda", pastas: 3 },
    { nome: "Empresa Alfa Servicos Nordeste Ltda", pastas: 9 },
    { nome: "Outra Empresa S.A.", pastas: 2 },
  ];
  it("acha o nome do VIOS sem olhar Ltda, acento nem recuperação judicial (o de mais pastas)", () => {
    expect(clienteDoViosParaParte(["Empresa Alfa Serviços Ltda."], clientes)).toBe("Empresa Alfa Servicos Ltda - Em Recuperacao Judicial");
    expect(clienteDoViosParaParte(["Outra Empresa SA"], clientes)).toBe("Outra Empresa S.A.");
    expect(clienteDoViosParaParte(["Outra Empresa S.A"], clientes)).toBe("Outra Empresa S.A.");
  });
  it("sem um igual, aceita o que começa pelo outro; sigla não confere", () => {
    expect(clienteDoViosParaParte(["Empresa Alfa Servicos Nordeste"], clientes)).toBe("Empresa Alfa Servicos Nordeste Ltda");
    expect(clienteDoViosParaParte(["GSV"], clientes)).toBeNull();
  });
});

describe("partesParaAPasta", () => {
  it("leva só as partes (sem advogados), o cadastro antes da IA e a mesma pessoa uma vez, com o documento", () => {
    const partes = partesParaAPasta([
      { nome: "Empresa Cliente Ltda", documento: null, polo: "passivo", papel: "parte", origem: "cadastro" },
      { nome: "Fulano de Tal", documento: "111.444.777-35", polo: "ativo", papel: "parte", origem: "ia" },
      { nome: "Advogada Exemplo", documento: null, polo: "ativo", papel: "advogado", origem: "ia" },
      { nome: "EMPRESA CLIENTE LTDA", documento: "11.222.333/0001-81", polo: "passivo", papel: "parte", origem: "ia" },
      { nome: "Sem Polo", documento: null, polo: null, papel: "parte", origem: "cadastro" },
      { nome: "Banco Exemplo", documento: "123", polo: "terceiro", papel: null, origem: "cadastro" },
    ]);
    expect(partes).toEqual([
      { nome: "Empresa Cliente Ltda", cpf_cnpj: "11222333000181", polo: "Passivo", origem: "cadastro" },
      { nome: "Banco Exemplo", cpf_cnpj: null, polo: "Terceiro", origem: "cadastro" },
      { nome: "Fulano de Tal", cpf_cnpj: "11144477735", polo: "Ativo", origem: "ia" },
    ]);
  });
});
