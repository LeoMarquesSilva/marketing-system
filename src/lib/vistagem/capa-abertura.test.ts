import {
  describe,
  expect,
  it } from "vitest";
import {
  acaoDoVios,
  capaDoDjen,
  capaParaOVios,
  cidadeDoOrgao,
  cidadeDoVios,
  documentoDoClienteEntre,
  lerCapaDoEsaj,
  faseDoVios,
  lerCnj,
  materiaDoVios,
  montarCapa,
  orgaoDoVios,
  ordinalPorExtenso,
  parteDoCliente,
  problemasParaOVios,
  resumoDaCapa,
  rotuloDoCampoDoRobo,
  separarVara,
  sistemaDoTribunal,
  urlDoEsaj,
  varaNaLista,
  valorEmReais,
  type AjustesDaCapa,
  type CampoDaCapa,
  type ChaveDaCapa,
  type ComunicacaoDjen,
  foraDasListasDoVios,
  ufDoVios,
  valorNaListaDoVios,
} from "./capa-abertura";

// Agravo 2266041-23.2026.8.26.0000: chegou sem pasta em 09/11/2026 e virou a CI 61365 pela Central (gabarito).
const DJEN_AGRAVO: ComunicacaoDjen[] = [
  {
    siglaTribunal: "TJSP",
    nomeOrgao: "Unidade de Processamento Judicial de Direito Privado",
    nomeClasse: "AGRAVO DE INSTRUMENTO",
    codigoClasse: "202",
    data_disponibilizacao: "2026-11-09",
    destinatarios: [
      { nome: "BON MART FRIGORIFICO LTDA", polo: "A" },
      { nome: "LIRA ALIMENTOS EIRELI", polo: "P" },
    ],
    destinatarioadvogados: [
      { advogado: { nome: "JULIO MATUCH DE CARVALHO", numero_oab: "98885", uf_oab: "RJ" } },
      { advogado: { nome: "GUSTAVO BISMARCHI MOTTA", numero_oab: "275477", uf_oab: "SP" } },
    ],
  },
  {
    siglaTribunal: "TJSP",
    nomeOrgao: "Unidade de Processamento Judicial de Direito Privado",
    nomeClasse: "AGRAVO DE INSTRUMENTO",
    codigoClasse: "202",
    data_disponibilizacao: "2026-11-06",
    destinatarios: [{ nome: "LIRA ALIMENTOS EIRELI", polo: "P" }],
    destinatarioadvogados: [{ advogado: { nome: "GUSTAVO BISMARCHI MOTTA", numero_oab: "275477", uf_oab: "SP" } }],
  },
];

// Trechos da página do e-SAJ (os campos têm ids fixos; 2º grau no cposg, 1º grau no cpopg).
const ESAJ_2G = `
  <span id="numeroProcesso">2266041-23.2026.8.26.0000</span>
  <div class="lh-1-1 line-clamp__2" id="classeProcesso"> <span title="Agravo de Instrumento">Agravo de Instrumento</span></div>
  <div class="lh-1-1 line-clamp__2" id="assuntoProcesso"> <span title="Recuperação judicial e Falência">Recuperação judicial e Falência</span></div>
  <div class="lh-1-1 line-clamp__2" id="orgaoJulgadorProcesso"> <span title="2ª Câmara Reservada de Direito Empresarial">2ª Câmara Reservada de Direito Empresarial</span></div>
  <div class="line-clamp__2" id="valorAcaoProcesso"><span title="729.764,00">729.764,00</span></div>`;
const ESAJ_1G = `
  <span id="numeroProcesso" class="unj-larger-1">1000015-20.2024.8.26.0354</span>
  <span id="classeProcesso" title="Falência de Empresários, Sociedades Empresáriais, Microempresas e Empresas de Pequeno Porte">Falência de Empresários, Sociedades Empresáriais, Microempresas e Empresas de Pequeno Porte</span>
  <span id="foroProcesso" title="Foro Especializado da 4ª e da 10ª RAJs">Foro Especializado da 4ª e da 10ª RAJs</span>
  <div class="lh-1-1 line-clamp__2"><span id="varaProcesso" title="1ª Vara Regional de Competência Empresarial">1ª Vara Regional de Competência Empresarial</span></div>
  <div id="dataHoraDistribuicaoProcesso">06/02/2024 às 02:33 - Livre</div>
  <div id="valorAcaoProcesso">R$         174.938.139,07</div>`;

const valorDe = (campos: CampoDaCapa[], chave: ChaveDaCapa) => campos.find((campo) => campo.chave === chave);

describe("lerCnj", () => {
  it("lê justiça, tribunal, UF e grau pelo número", () => {
    expect(lerCnj("2266041-23.2026.8.26.0000")).toMatchObject({ justica: "Justiça Estadual", tribunal: "TJSP", uf: "SP", grau: "SEGUNDO GRAU", ano: 2026 });
    expect(lerCnj("1001666-18.2026.5.02.0231")).toMatchObject({ justica: "Justiça Trabalhista", tribunal: "TRT2", uf: "SP", grau: "PRIMEIRO GRAU" });
    expect(lerCnj("0011877-60.2026.5.15.0105")).toMatchObject({ tribunal: "TRT15", uf: "SP" });
    expect(lerCnj("2851405-63.2026.8.13.0000")).toMatchObject({ tribunal: "TJMG", uf: "MG", grau: "SEGUNDO GRAU" });
    expect(lerCnj("123")).toBeNull();
  });

  it("monta a consulta do e-SAJ só no TJSP (cposg no 2º grau, cpopg no 1º)", () => {
    expect(urlDoEsaj(lerCnj("2266041-23.2026.8.26.0000"))).toContain("/cposg/search.do?");
    expect(urlDoEsaj(lerCnj("1000015-20.2024.8.26.0354"))).toContain("dadosConsulta.valorConsultaNuUnificado=1000015-20.2024.8.26.0354");
    expect(urlDoEsaj(lerCnj("1001666-18.2026.5.02.0231"))).toBeNull();
  });
});

describe("capaDoDjen", () => {
  it("junta as comunicações: classe e órgão da mais recente, partes e advogados sem repetir", () => {
    const capa = capaDoDjen(DJEN_AGRAVO);
    expect(capa).toMatchObject({ comunicacoes: 2, tribunal: "TJSP", classe: "AGRAVO DE INSTRUMENTO", ativas: ["BON MART FRIGORIFICO LTDA"], passivas: ["LIRA ALIMENTOS EIRELI"] });
    expect(capa.advogados).toEqual([
      { nome: "JULIO MATUCH DE CARVALHO", oab: "98885", uf: "RJ", doEscritorio: false },
      { nome: "GUSTAVO BISMARCHI MOTTA", oab: "275477", uf: "SP", doEscritorio: true },
    ]);
  });
});

describe("e-SAJ", () => {
  it("lê a capa do 2º e do 1º grau, com o valor da ação", () => {
    expect(lerCapaDoEsaj(ESAJ_2G)).toMatchObject({ classe: "Agravo de Instrumento", orgaoJulgador: "2ª Câmara Reservada de Direito Empresarial", valor: 729764 });
    expect(lerCapaDoEsaj(ESAJ_1G)).toMatchObject({ vara: "1ª Vara Regional de Competência Empresarial", distribuicao: "06/02/2024", valor: 174938139.07 });
    expect(lerCapaDoEsaj("<html>Não existem informações disponíveis</html>")).toBeNull();
    expect(valorEmReais("R$ 1.000,00")).toBe(1000);
  });
});

describe("regras", () => {
  it("classe → ação do VIOS: os pares conferidos e o resto para conferir", () => {
    expect(acaoDoVios("AçãO TRABALHISTA - RITO ORDINáRIO")).toEqual({ acao: "Reclamação Trabalhista", conferida: true });
    expect(acaoDoVios("CUMPRIMENTO PROVISóRIO DE SENTENçA")).toEqual({ acao: "Cumprimento de sentença", conferida: true });
    expect(acaoDoVios("HABILITAçãO DE CRéDITO")).toEqual({ acao: "Habilitação de crédito", conferida: false });
    expect(acaoDoVios(null)).toBeNull();
  });

  it("vara, tipo e cidade pelo nome do órgão", () => {
    expect(separarVara("2ª Câmara Reservada de Direito Empresarial")).toEqual({ vara: "2ª", tipo: "Câmara Reservada de Direito Empresarial" });
    // Juízos do PJe do TRT15 por sigla e número: no VIOS, vara pelo número e tipo pela sigla (CON, EXE e LIQ na lista).
    expect(separarVara("EXE3 - Jundiaí")).toEqual({ vara: "3ª", tipo: "EXE" });
    expect(separarVara("CON1 - Jundiaí", "Jundiaí")).toEqual({ vara: "1ª", tipo: "CON" });
    // Órgão do DJEN no eproc do TJSP (agravos de 18/11/2026): o gabinete sai.
    expect(separarVara("Gab. 06 - 23ª Câmara de Direito Privado")).toEqual({ vara: "23ª", tipo: "Câmara de Direito Privado" });
    expect(separarVara("Gab. 03 - 1ª Câmara Reservada de Direito Empresarial")).toEqual({ vara: "1ª", tipo: "Câmara Reservada de Direito Empresarial" });
    expect(separarVara("Gabinete 12 - Câmara Especial")).toEqual({ vara: null, tipo: "Câmara Especial" });
    // 01/12/2026: TJMT com a câmara por extenso (1054622-24) e o Núcleo 4.0 de Execuções Fiscais do TJSP.
    expect(separarVara("Terceira Câmara de Direito Privado", "Cuiabá")).toEqual({ vara: "3ª", tipo: "Câmara de Direito Privado" });
    expect(separarVara("Vigésima Primeira Câmara Cível")).toEqual({ vara: "21ª", tipo: "Câmara Cível" });
    expect(separarVara("Décima Câmara de Direito Público")).toEqual({ vara: "10ª", tipo: "Câmara de Direito Público" });
    expect(separarVara("Unidade 3 - Núcleo 4.0 Execuções Fiscais Estaduais", "Campinas")).toEqual({
      vara: "3ª",
      tipo: "NUCLEO DE JUSTICA 4.0 - EXECUCOES FISCAIS ESTADUAIS",
    });
    expect(separarVara("Núcleo de Justiça 4.0 - Execuções Fiscais Estaduais")).toEqual({ vara: null, tipo: "NUCLEO DE JUSTICA 4.0 - EXECUCOES FISCAIS ESTADUAIS" });
    // Sem ordinal no começo, nada muda ("Segunda" sozinha não é câmara).
    expect(ordinalPorExtenso("Segunda")).toBe("Segunda");
    expect(ordinalPorExtenso("Câmara Especial")).toBe("Câmara Especial");
    // 25/11/2026: a lista de tipos do VIOS não tem a cidade (vai no campo Cidade) nem o nome abreviado do eproc.
    expect(separarVara("1ª Vara do Trabalho de Hortolândia", "Hortolândia")).toEqual({ vara: "1ª", tipo: "Vara do Trabalho" });
    expect(separarVara("1ª Vara do Trabalho de Mogi das Cruzes", "Mogi das Cruzes")).toEqual({ vara: "1ª", tipo: "Vara do Trabalho" });
    expect(separarVara("2ª Vara Cível da Comarca de Campinas", "Campinas")).toEqual({ vara: "2ª", tipo: "Vara Cível" });
    expect(separarVara("1ª Vara do Trabalho de Sumaré", "Hortolândia")).toEqual({ vara: "1ª", tipo: "Vara do Trabalho de Sumaré" });
    expect(separarVara("1ª Vara do Trabalho de Hortolândia")).toEqual({ vara: "1ª", tipo: "Vara do Trabalho de Hortolândia" });
    expect(separarVara("1ªVara Reg. Comp. Empresarial e Conflitos à Arbitragem Foro Espec. 4ªe10ª RAJs", "Campinas")).toEqual({
      vara: "1ª",
      tipo: "Vara Regional de Competência Empresarial e de Conflitos Relacionados à Arbitragem",
    });
    expect(separarVara("17ª Câmara Cível em Composição Isolada", "Curitiba")).toEqual({ vara: "17ª", tipo: "Câmara Cível em Composição Isolada" });
    // 30/11/2026: gabinete do TRT no 2º grau e UPJ da capital de SP.
    expect(separarVara("Gabinete da Desembargadora Maria Exemplo - 2ª SDI", "Campinas")).toEqual({ vara: "2ª", tipo: "Seção de Dissídios Individuais" });
    expect(separarVara("Gabinete do Desembargador João Exemplo - 5ª Turma", "Campinas")).toEqual({ vara: "5ª", tipo: "Turma" });
    expect(separarVara("Gabinete do Desembargador João Exemplo")).toEqual({ vara: null, tipo: "Gabinete do(a) Desembargador(a)" });
    expect(separarVara("UPJ da 41ª a 45ª Varas Cíveis", "Foro Central Cível")).toEqual({ vara: null, tipo: "UPJ DAS VARAS CÍVEIS" });
    expect(separarVara("UPJ da 41ª a 45ª Varas Cíveis - Foro Central Cível", "Foro Central Cível")).toEqual({ vara: null, tipo: "UPJ DAS VARAS CÍVEIS" });
    expect(cidadeDoOrgao("1ª Vara do Trabalho de Carapicuíba")).toBe("Carapicuíba");
    expect(cidadeDoOrgao("UPJ da 5ª a 8ª Varas Cíveis da Comarca de Campinas")).toBe("Campinas");
    expect(cidadeDoOrgao("EXE3 - Jundiaí")).toBe("Jundiaí");
  });

  it("16/12/2026: foro ou comarca na frente da vara, e a especialidade que não é cidade", () => {
    expect(separarVara("Foro de Campinas - 2ª Vara da Fazenda Pública", "Campinas")).toEqual({ vara: "2ª", tipo: "Vara da Fazenda Pública" });
    expect(cidadeDoOrgao("Foro de Campinas - 2ª Vara da Fazenda Pública")).toBe("Campinas");
    expect(cidadeDoOrgao("2ª Vara da Fazenda Pública")).toBeNull();
    expect(cidadeDoOrgao("1ª Vara da Família e Sucessões")).toBeNull();
    expect(separarVara("Vila Velha - Comarca da Capital - 2ª Vara Cível", "Vila Velha")).toEqual({ vara: "2ª", tipo: "Vara Cível" });
    expect(separarVara("Juizado Especial Cível Anexo UNIP")).toEqual({ vara: null, tipo: "Juizado Especial Cível" });
    expect(separarVara("4ª Vara Cível da Regional da Barra da Tijuca")).toEqual({ vara: "4ª", tipo: "Vara Cível" });
    expect(separarVara("13ª Vara Cível Federal de São Paulo")).toEqual({ vara: "13ª", tipo: "Vara Federal" });
  });

  it("16/12/2026: a cidade como a lista do VIOS escreve", () => {
    const tjsp = (foro: string) => lerCnj(`1000000-00.2024.8.26.${foro}`);
    expect(cidadeDoVios("Lapa", tjsp("0004"))).toBe("FORO REGIONAL IV - LAPA");
    expect(cidadeDoVios("Foro Regional de Vila Prudente", tjsp("0009"))).toBe("FORO REGIONAL IX - VILA PRUDENTE");
    expect(cidadeDoVios("FORO REGIONAL VIII - TATUAPE", tjsp("0008"))).toBe("FORO REGIONAL VIII - TATUAPE");
    // Santo Amaro existe no VIOS com o próprio nome; Santana e Jabaquara não existem e vão como São Paulo.
    expect(cidadeDoVios("Santo Amaro", tjsp("0002"))).toBe("Santo Amaro");
    expect(cidadeDoVios("Santana", tjsp("0001"))).toBe("São Paulo");
    expect(cidadeDoVios("Foro Central Cível", tjsp("0100"))).toBe("Foro Central Cível");
    expect(cidadeDoVios("Comarca de Amparo", tjsp("0022"))).toBe("Amparo");
    expect(cidadeDoVios("SUBSECAO JUDICIARIA DE SAO PAULO (VARAS CIVEIS)", tjsp("0100"))).toBe("São Paulo");
    expect(cidadeDoVios("CAPITAL", lerCnj("0809315-32.2024.8.19.0209"))).toBe("Rio de Janeiro");
    // Fora de SP, um lugar com o mesmo nome fica como está (Lapa, no Paraná).
    expect(cidadeDoVios("Lapa", lerCnj("0001000-00.2024.8.16.0103"))).toBe("Lapa");
    expect(cidadeDoVios("  ", tjsp("0100"))).toBeNull();
  });

  it("16/12/2026: a vara pelo nome que está na lista do VIOS", () => {
    const tipos = ["Vara Cível", "1ª VARA JUDICIAL", "2ª VARA JUDICIAL", "2º JUIZADO ESPECIAL CIVEL", "Juizado Especial Cível"];
    expect(varaNaLista("1ª", "Vara Judicial", "Nova Prata", tipos)).toEqual({ vara: "1ª", tipo: "1ª VARA JUDICIAL", fora: false });
    expect(varaNaLista("10ª", "10ª VARA CIVEL", "Fortaleza", tipos)).toEqual({ vara: "10ª", tipo: "Vara Cível", fora: false });
    expect(varaNaLista("18ª", "Vara Cível de Curitiba", "Curitiba", tipos)).toEqual({ vara: "18ª", tipo: "Vara Cível", fora: false });
    expect(varaNaLista(null, "Vila Velha - Comarca da Capital - 2ª Vara Cível", "Vila Velha", tipos)).toEqual({ vara: "2ª", tipo: "Vara Cível", fora: false });
    expect(varaNaLista(null, "2º JUIZADO ESPECIAL CIVEL", "Rio de Janeiro", tipos)).toEqual({ vara: null, tipo: "2º JUIZADO ESPECIAL CIVEL", fora: false });
    expect(varaNaLista(null, "SPF COORDENADORIA", "São Paulo", tipos)).toEqual({ vara: null, tipo: "SPF COORDENADORIA", fora: true });
  });

  it("CPF/CNPJ do cliente: o único com o nome; com homônimos, o que tem mais pastas (AXPR, 18/11/2026)", () => {
    const matriz = { id: "61490a05", cpf_cnpj: "36.243.599/0001-31" };
    const filial = { id: "deacbb81", cpf_cnpj: "36.243.599/0002-12" };
    expect(documentoDoClienteEntre([matriz], new Map())).toBe("36.243.599/0001-31");
    expect(documentoDoClienteEntre([matriz, filial], new Map([["61490a05", 74]]))).toBe("36.243.599/0001-31");
    expect(documentoDoClienteEntre([matriz, filial], new Map([["deacbb81", 2]]))).toBe("36.243.599/0002-12");
    // Sem pasta de nenhuma, ou empate: não escolhe.
    expect(documentoDoClienteEntre([matriz, filial], new Map())).toBeNull();
    expect(documentoDoClienteEntre([matriz, filial], new Map([["61490a05", 3], ["deacbb81", 3]]))).toBeNull();
    expect(documentoDoClienteEntre([], new Map())).toBeNull();
    expect(documentoDoClienteEntre([{ id: "x", cpf_cnpj: " " }, matriz], new Map())).toBe("36.243.599/0001-31");
  });

  it("sistema: o do DataJud; sem ele, o provável (TJSP com número 4… é eproc)", () => {
    expect(sistemaDoTribunal(lerCnj("4048327-46.2026.8.26.0114"), "eSAJ")).toEqual({ sistema: "E-saj", provavel: false });
    expect(sistemaDoTribunal(lerCnj("4048327-46.2026.8.26.0114"), null)).toEqual({ sistema: "E-PROC", provavel: true });
    expect(sistemaDoTribunal(lerCnj("2266041-23.2026.8.26.0000"), null)).toEqual({ sistema: "E-saj", provavel: true });
    expect(sistemaDoTribunal(lerCnj("1001666-18.2026.5.02.0231"), null)).toEqual({ sistema: "pje", provavel: true });
    expect(sistemaDoTribunal(lerCnj("2851405-63.2026.8.13.0000"), null)).toEqual({ sistema: "E-PROC", provavel: true });
    expect(sistemaDoTribunal(lerCnj("5001234-11.2024.8.13.0024"), null)).toEqual({ sistema: "pje", provavel: true });
    expect(sistemaDoTribunal(lerCnj("1079803-32.2025.8.13.0024"), null)).toEqual({ sistema: "E-PROC", provavel: true });
  });

  it("o DataJud troca os nomes do eproc e do Projudi (TJSC e TJRS vêm como Projudi; TJPR, como Eproc)", () => {
    expect(sistemaDoTribunal(lerCnj("5012686-39.2024.8.24.0038"), "Projudi")).toEqual({ sistema: "E-PROC", provavel: false });
    expect(sistemaDoTribunal(lerCnj("5002202-83.2024.8.21.0058"), "Projudi")).toEqual({ sistema: "E-PROC", provavel: false });
    expect(sistemaDoTribunal(lerCnj("0004446-85.2024.8.16.0001"), "Eproc")).toEqual({ sistema: "projudi", provavel: false });
  });

  it("órgão, justiça e fase com a grafia do VIOS (CIs 61365 e 61361)", () => {
    expect(orgaoDoVios(lerCnj("2266041-23.2026.8.26.0000"))).toBe("Tribunal de Justiça do Estado de São Paulo");
    expect(orgaoDoVios(lerCnj("1001666-18.2026.5.02.0231"))).toBe("TRT2 - Tribunal Regional do Trabalho da 2ª Região");
    expect(orgaoDoVios(lerCnj("2851405-63.2026.8.13.0000"))).toBe("Tribunal de Justiça do Estado de Minas Gerais");
    expect(lerCnj("1001666-18.2026.5.02.0231")?.justica).toBe("Justiça Trabalhista");
    expect(faseDoVios(lerCnj("2266041-23.2026.8.26.0000"), "AGRAVO DE INSTRUMENTO", "Agravo de instrumento")).toEqual({ fase: "Recursal", certa: true });
    expect(faseDoVios(lerCnj("1001666-18.2026.5.02.0231"), "CUMPRIMENTO DE SENTENÇA", "Cumprimento de sentença")).toEqual({ fase: "Execução", certa: true });
    expect(faseDoVios(lerCnj("1001666-18.2026.5.02.0231"), "AÇÃO TRABALHISTA - RITO ORDINÁRIO", "Reclamação Trabalhista")).toEqual({ fase: "Conhecimento", certa: false });
  });

  it("matéria da lista do VIOS pela folha do assunto (e-SAJ manda o caminho, DataJud a folha)", () => {
    const materias = ["FALENCIA", "RECUPERACAO JUDICIAL E FALENCIA", "HABILITACAO DE CREDITO"];
    expect(materiaDoVios(["DIREITO CIVIL - Empresas - Recuperação judicial e Falência"], materias)).toBe("RECUPERACAO JUDICIAL E FALENCIA");
    expect(materiaDoVios(["Habilitação de Crédito"], materias)).toBe("HABILITACAO DE CREDITO");
    expect(materiaDoVios(["Indenização por Dano Moral"], materias)).toBeNull();
    const alugueis = ["SEM DESPEJO", "COBRANCA DE ALUGUEIS - SEM DESPEJO"];
    expect(materiaDoVios(["Cobrança de Aluguéis - Sem despejo"], alugueis)).toBe("COBRANCA DE ALUGUEIS - SEM DESPEJO");
  });

  it("acha o cliente entre as partes mesmo com o nome diferente do VIOS", () => {
    const capa = capaDoDjen(DJEN_AGRAVO);
    expect(parteDoCliente("Lira Alimentos Industria e Comercio Ltda", capa)).toEqual({ nome: "LIRA ALIMENTOS EIRELI", polo: "P" });
    expect(parteDoCliente("Biracril Intermediacao e Participacao Societaria Ltda", capa)).toBeNull();
  });
});

describe("montarCapa", () => {
  const base = {
    numero: "2266041-23.2026.8.26.0000",
    djen: capaDoDjen(DJEN_AGRAVO),
    esaj: lerCapaDoEsaj(ESAJ_2G),
    datajud: null,
    area: "Insolvência",
    grupo: "Lira",
    cliente: "Lira Alimentos Industria e Comercio Ltda",
    par: { responsavel: "Manuela Lutke", auxiliar: "Pedro Vittale Rossi", pastas: 4 },
  };
  const listas = { materias: ["FALENCIA", "RECUPERACAO JUDICIAL E FALENCIA"], sistemas: ["E-saj", "E-PROC", "pje"], usuarios: [] };

  it("TRT15 no 2º grau: a cidade é a sede (Campinas), não a capital", () => {
    const djen = { ...capaDoDjen(DJEN_AGRAVO), orgao: "Gabinete da Desembargadora Maria Exemplo - 2ª SDI" };
    const campos = montarCapa({ ...base, numero: "0022885-58.2026.5.15.0000", esaj: null, djen }, { listas });
    expect(valorDe(campos, "orgao")?.valor).toBe("TRT15 - Tribunal Regional do Trabalho da 15ª Região");
    expect(valorDe(campos, "cidade")?.valor).toBe("Campinas");
    expect(valorDe(campos, "vara")?.valor).toBe("2ª");
    expect(valorDe(campos, "tipoVara")?.valor).toBe("Seção de Dissídios Individuais");
    expect(valorDe(montarCapa(base, { listas }), "cidade")?.valor).toBe("São Paulo");
  });

  it("foro da capital de SP: o órgão no VIOS é o próprio foro", () => {
    const djen = { ...capaDoDjen(DJEN_AGRAVO), orgao: "UPJ da 41ª a 45ª Varas Cíveis - Foro Central Cível" };
    const campos = montarCapa({ ...base, numero: "4235479-85.2026.8.26.0100", esaj: null, djen }, { listas });
    expect(valorDe(campos, "cidade")?.valor).toBe("Foro Central Cível");
    expect(valorDe(campos, "orgao")?.valor).toBe("Foro Central Cível");
    expect(valorDe(campos, "tipoVara")?.valor).toBe("UPJ DAS VARAS CÍVEIS");
    const campinas = { ...capaDoDjen(DJEN_AGRAVO), orgao: "2ª Vara Cível da Comarca de Campinas" };
    expect(valorDe(montarCapa({ ...base, numero: "4051524-09.2026.8.26.0114", esaj: null, djen: campinas }, { listas }), "orgao")?.valor).toBe(
      "Tribunal de Justiça do Estado de São Paulo"
    );
  });

  it("16/12/2026: a cidade escolhida à mão manda no órgão, e nos foros regionais o órgão é o próprio foro", () => {
    const em = (cidade: string): AjustesDaCapa => ({ cidade: { valor: cidade, por: null, porNome: "Teste", em: "2026-12-16T12:00:00Z" } });
    const djen = { ...capaDoDjen(DJEN_AGRAVO), orgao: "16ª Vara Cível" };
    const dados = { ...base, numero: "1064126-96.2024.8.26.0100", esaj: null, djen };
    const central = montarCapa(dados, { listas, ajustes: em("FORO CENTRAL CIVEL") });
    expect(valorDe(central, "orgao")?.valor).toBe("FORO CENTRAL CIVEL");
    const lapa = montarCapa(dados, { listas, ajustes: em("Lapa") });
    expect(valorDe(lapa, "cidade")?.valor).toBe("FORO REGIONAL IV - LAPA");
    expect(valorDe(lapa, "orgao")?.valor).toBe("FORO REGIONAL IV - LAPA");
    const campinas = montarCapa(dados, { listas, ajustes: em("Foro de Campinas") });
    expect(valorDe(campinas, "orgao")?.valor).toBe("Tribunal de Justiça do Estado de São Paulo");
  });

  it("16/12/2026: sem a lista de varas (Triagem), nada muda; com ela, o que está fora fica marcado", () => {
    const djen = { ...capaDoDjen(DJEN_AGRAVO), orgao: "SPF Coordenadoria de Feitos" };
    const dados = { ...base, numero: "1064126-96.2024.8.26.0100", esaj: null, djen };
    expect(valorDe(montarCapa(dados, { listas }), "tipoVara")?.foraDaLista).toBeUndefined();
    expect(valorDe(montarCapa(dados, { listas: { ...listas, tiposVara: ["Vara Cível"] } }), "tipoVara")?.foraDaLista).toEqual(["SPF Coordenadoria de Feitos"]);
  });

  it("bate com a capa que a Central abriu no VIOS (CI 61365)", () => {
    const campos = montarCapa(base, { listas });
    const v = (chave: ChaveDaCapa) => valorDe(campos, chave)?.valor;
    expect(v("jurisdicao")).toBe("SEGUNDO GRAU");
    expect(v("justica")).toBe("Justiça Estadual");
    expect(v("orgao")).toBe("Tribunal de Justiça do Estado de São Paulo");
    expect(v("cidade")).toBe("São Paulo");
    expect(v("vara")).toBe("2ª");
    expect(v("tipoVara")).toBe("Câmara Reservada de Direito Empresarial");
    expect(v("acao")).toBe("Agravo de instrumento");
    expect(v("fase")).toBe("Recursal");
    expect(v("sistema")).toBe("E-saj");
    expect(v("valor")).toBe("729.764,00");
    expect(valorDe(campos, "valor")?.fonte).toBe("esaj");
    expect(v("polo")).toBe("Passivo");
    expect(v("tipoParteAtiva")).toBe("Agravante");
    expect(v("tipoPartePassiva")).toBe("Agravado");
    expect(v("escritorio")).toBe("BISMARCHI PIRES SOCIEDADE DE ADVOGADOS");
    expect(v("departamento")).toBe("Insolvência");
    expect(v("responsavel")).toBe("Manuela Lutke");
    expect(v("auxiliar")).toBe("Pedro Vittale Rossi");
    expect(v("etiqueta")).toBe("Carteira Lira");
    expect(v("advogadoContrario")).toBe("JULIO MATUCH DE CARVALHO");
    expect(v("oabContrario")).toBe("98885/RJ");
    expect(v("situacao")).toBe("Ativo");
    expect(v("materias")).toBe("RECUPERACAO JUDICIAL E FALENCIA");
  });

  it("os 21 obrigatórios do VIOS estão na capa; o que falta aparece no resumo", () => {
    expect(montarCapa(base, { listas }).filter((campo) => campo.obrigatorio)).toHaveLength(21);
    expect(resumoDaCapa(montarCapa(base, { listas })).faltando).toEqual([]);
    // Sem pasta viva do grupo na área, faltam o responsável e o auxiliar.
    const { faltando } = resumoDaCapa(montarCapa({ ...base, par: null }, { listas }));
    expect(faltando.map((campo) => campo.chave)).toEqual(["responsavel", "auxiliar"]);
  });

  it("a edição da controladoria vale por cima da fonte e guarda o valor de antes", () => {
    const ajuste = { valor: "1.000,00", por: "u1", porNome: "Maria Ponce", em: "2026-11-10T18:00:00.000Z" };
    const valor = valorDe(montarCapa(base, { ajustes: { valor: ajuste } }), "valor");
    expect(valor).toMatchObject({ valor: "1.000,00", fonte: "editado", conferir: false, original: { valor: "729.764,00", fonte: "esaj" }, editado: { por: "Maria Ponce" } });
    const apagado = valorDe(montarCapa(base, { ajustes: { cliente: { ...ajuste, valor: null } } }), "cliente");
    expect(apagado).toMatchObject({ valor: null, fonte: "editado", conferir: true });
  });

  it("demanda de risco leva a etiqueta; sem e-SAJ nem DataJud, a data vem da lista de distribuição do DJEN", () => {
    const djen = capaDoDjen([
      { ...DJEN_AGRAVO[0], data_disponibilizacao: "2026-11-09", tipoComunicacao: "Intimação" },
      { ...DJEN_AGRAVO[1], data_disponibilizacao: "2026-11-06", tipoComunicacao: "Lista de distribuição" },
    ]);
    const campos = montarCapa({ ...base, esaj: null, djen, demandaRisco: true });
    expect(valorDe(campos, "etiqueta")?.valor).toBe("Carteira Lira; Demanda de risco");
    expect(valorDe(campos, "dataAcao")).toMatchObject({ valor: "06/11/2026", fonte: "djen", conferir: true });
  });

  it("sem valor em nenhuma fonte, vai R$ 0,01 para corrigir depois", () => {
    const valor = valorDe(montarCapa({ ...base, esaj: null }), "valor");
    expect(valor).toMatchObject({ valor: "0,01", fonte: "regra", conferir: true });
  });

  it("campo sem fonte fica marcado como falta e para conferir", () => {
    const responsavel = valorDe(montarCapa({ ...base, par: null }), "responsavel");
    expect(responsavel).toMatchObject({ valor: null, fonte: "falta", conferir: true });
  });

  it("Cível | Insolvência fica no departamento Insolvência; o DataJud completa a data da ação", () => {
    const campos = montarCapa({
      ...base,
      numero: "4048327-46.2026.8.26.0114",
      esaj: null,
      area: "Cível | Insolvência",
      datajud: { achou: true, erro: null, sistema: "Projudi", ajuizamento: "20261020120000", assuntos: ["Habilitação de Crédito"], classe: null },
    });
    expect(valorDe(campos, "departamento")?.valor).toBe("Insolvência");
    expect(valorDe(campos, "dataAcao")).toMatchObject({ valor: "20/10/2026", fonte: "datajud" });
    expect(valorDe(campos, "sistema")).toMatchObject({ valor: "E-PROC", fonte: "datajud", conferir: false });
    expect(valorDe(campos, "jurisdicao")?.valor).toBe("PRIMEIRO GRAU");
  });
});

describe("a Área acompanha o Departamento escolhido (pedido de 14/12/2026)", () => {
  const dados = {
    numero: "4048327-46.2026.8.26.0114",
    djen: null,
    esaj: null,
    datajud: null,
    area: "Cível | Insolvência" as string | null,
    grupo: null,
    cliente: null,
    par: null,
  };
  const edicao = (valor: string | null, em = "2026-12-14T12:00:00.000Z") => ({ valor, por: "u1", porNome: "Giovanna", em });
  const area = (ajustes: AjustesDaCapa, daTriagem: string | null = dados.area) => valorDe(montarCapa({ ...dados, area: daTriagem }, { ajustes }), "area");

  it.each(["Cível", "Recuperação de Crédito", "Contratos", "Tributário", "Trabalhista"])("%s preenche a mesma área", (departamento) => {
    expect(area({ departamento: edicao(departamento) })).toMatchObject({ valor: departamento, fonte: "regra", conferir: false, nota: "igual ao Departamento escolhido" });
    expect(area({ departamento: edicao(departamento) }, null)?.valor).toBe(departamento);
  });

  it("Insolvência e os outros departamentos não mexem na área", () => {
    expect(area({ departamento: edicao("Insolvência") })).toMatchObject({ valor: "Cível | Insolvência", fonte: "triagem" });
    expect(area({ departamento: edicao("Insolvência") }, null)).toMatchObject({ valor: null, conferir: true });
    expect(area({ departamento: edicao("Insolvência"), area: edicao("Insolvência", "2026-12-14T11:00:00.000Z") })?.valor).toBe("Insolvência");
    expect(area({ departamento: edicao("Operações Legais") })?.valor).toBe("Cível | Insolvência");
  });

  it("a área trocada à mão depois do departamento vale; a de antes dá lugar à do departamento", () => {
    const depois = area({ departamento: edicao("Cível"), area: edicao("Trabalhista", "2026-12-14T12:05:00.000Z") });
    expect(depois).toMatchObject({ valor: "Trabalhista", fonte: "editado", original: { valor: "Cível", fonte: "regra" } });
    expect(area({ departamento: edicao("Cível"), area: edicao("Recuperação de Crédito", "2026-12-14T11:55:00.000Z") })).toMatchObject({ valor: "Cível", fonte: "regra" });
  });

  it("desfazer o departamento devolve a área de antes; sem edição, nada muda", () => {
    expect(area({ area: edicao("Contratos") })).toMatchObject({ valor: "Contratos", fonte: "editado" });
    expect(area({})).toMatchObject({ valor: "Cível | Insolvência", fonte: "triagem" });
  });

  it("o robô recebe a área do departamento", () => {
    expect(capaParaOVios(montarCapa(dados, { ajustes: { departamento: edicao("Cível") } }))).toMatchObject({ departamento: "Cível", area: "Cível" });
  });
});

describe("capa para o robô", () => {
  const base = {
    numero: "2266041-23.2026.8.26.0000",
    djen: capaDoDjen(DJEN_AGRAVO),
    esaj: lerCapaDoEsaj(ESAJ_2G),
    datajud: null,
    area: "Insolvência",
    grupo: "Lira",
    cliente: "Lira Alimentos Industria e Comercio Ltda",
    par: { responsavel: "Manuela Lutke", auxiliar: "Pedro Vittale Rossi", pastas: 4 },
    demandaRisco: true,
  };
  const listas = { materias: ["RECUPERACAO JUDICIAL E FALENCIA"], sistemas: ["E-saj"], usuarios: [] };

  it("vai como texto por campo, com etiquetas e matérias em lista", () => {
    const capa = capaParaOVios(montarCapa(base, { listas }));
    expect(capa).toMatchObject({
      cnj: "2266041-23.2026.8.26.0000",
      jurisdicao: "SEGUNDO GRAU",
      orgao: "Tribunal de Justiça do Estado de São Paulo",
      valor: "729.764,00",
      polo: "Passivo",
      responsavel: "Manuela Lutke",
      etiquetas: ["Carteira Lira", "Demanda de risco"],
      materias: ["RECUPERACAO JUDICIAL E FALENCIA"],
    });
    expect(capa).not.toHaveProperty("etiqueta");
    expect(problemasParaOVios(capa)).toEqual([]);
  });

  it("formato que o VIOS não aceita não vai para o robô", () => {
    const capa = capaParaOVios(montarCapa(base, { listas }));
    expect(problemasParaOVios({ ...capa, valor: "729764" })).toEqual(["Valor da ação: escreva como 1.234,56"]);
    expect(problemasParaOVios({ ...capa, dataAcao: "2026-11-06" })).toEqual(["Data da ação: escreva como DD/MM/AAAA"]);
  });

  it("o rótulo do campo que o robô devolve é o da capa", () => {
    expect(rotuloDoCampoDoRobo("etiquetas")).toBe("Etiquetas");
    expect(rotuloDoCampoDoRobo("fase")).toBe("Fase");
    expect(rotuloDoCampoDoRobo("outro")).toBe("outro");
  });
});

describe("valores de outro cadastro na lista do VIOS (Entrada de clientes, 16/12/2026)", () => {
  const listas = { usuarios: [], materias: ["Cobrança", "Duplicata"], sistemas: ["E-saj", "E-PROC"] };

  it("a UF pela sigla, mesmo escrita por extenso", () => {
    expect([ufDoVios("SP"), ufDoVios("sp"), ufDoVios("São Paulo"), ufDoVios("Distrito Federal"), ufDoVios("Rio Grande do Sul"), ufDoVios("Paraíba")]).toEqual(["SP", "SP", "SP", "DF", "RS", "PB"]);
    expect(ufDoVios("Cível")).toBeNull();
    expect(ufDoVios(null)).toBeNull();
  });

  it("o que não está na lista fica de fora, para a pessoa escolher", () => {
    expect(valorNaListaDoVios("uf", "São Paulo", listas)).toBe("SP");
    expect(valorNaListaDoVios("materias", "Cível", listas)).toBeNull();
    expect(valorNaListaDoVios("materias", "cobrança; Cível", listas)).toBe("Cobrança");
    expect(valorNaListaDoVios("sistema", "TJSP", listas)).toBeNull();
    expect(valorNaListaDoVios("sistema", "E-SAJ", listas)).toBe("E-saj");
  });

  it("a capa diz os campos que o robô não acharia", () => {
    const em = { por: null, porNome: null, em: "2026-12-16T12:00:00Z" };
    const campos = montarCapa(
      { numero: "1113394-22.2024.8.26.0100", area: "Cível", grupo: null, cliente: "CLIENTE X", demandaRisco: false, par: null, djen: null, esaj: null, datajud: null },
      { listas, ajustes: { uf: { valor: "São Paulo", ...em }, materias: { valor: "Cível", ...em }, sistema: { valor: "E-saj", ...em } } }
    );
    expect(foraDasListasDoVios(campos).map(({ chave, valor }) => [chave, valor])).toEqual([["uf", "São Paulo"], ["materias", "Cível"]]);
  });
});
