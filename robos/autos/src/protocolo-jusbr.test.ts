import { describe, expect, it } from "vitest";
import { listaDoCatalogo } from "./peticoes-jusbr.ts";
import {
  cnjComMascara,
  contagemDosTiposDoTribunal,
  dataDoFiltro,
  descricaoDoArquivo,
  distribuidoEm,
  escolherTipo,
  faseDaPeticao,
  mensagemDoPortal,
  parteDoPortal,
  pedidoDeUpload,
  peticaoNova,
  peticoesDaPagina,
  nomesDosTipos,
  preferenciasDaPeca,
  preferenciasDaPeticao,
  reciboDaResposta,
  tipoDoAnexo,
  tiposDoCatalogo,
  tiposDoTribunal,
  type DocumentoDaPeticao,
} from "./protocolo-jusbr.ts";

const CATALOGO = [
  { id: 50, codigo: "57", descricao: "Petição (Outras)" },
  { id: 61, codigo: "401", descricao: "Documento de Comprovação" },
  { id: 70, codigo: "58", descricao: "Substabelecimento" },
  { id: 71, codigo: "59", descricao: "Renúncia de Mandato" },
];

const PROCESSO = {
  numeroProcesso: "00102363220215030142",
  nivelSigilo: 0,
  tramitacaoAtual: {
    tribunal: { sigla: "TRT3", jtr: "503" },
    grau: { sigla: "G1", numero: 1 },
    classe: [{ codigo: 985, descricao: "ATOrd" }],
    assunto: [{ codigo: 1, descricao: "Verbas rescisórias" }],
    outrosAssuntos: [{ codigo: 2, descricao: "FGTS" }],
    valorAcao: 1000,
    idFonteDadosCodex: 1234,
    idOrigem: "orig-1",
    partes: [
      {
        polo: "ATIVO",
        nome: "Fulano",
        documentosPrincipais: [{ numero: "123", tipo: "CPF" }],
        representantes: [
          { nome: "Dra. A", tipoRepresentacao: "ADVOGADO" },
          { nome: "Curador", tipoRepresentacao: "CURADOR" },
        ],
      },
      { polo: "PASSIVO", nome: "Empresa", assistenciaJudiciariaGratuita: false },
    ],
    distribuicao: [{ dataHora: "2021-03-04T09:08:07.000Z", orgaoJulgador: [{ id: 99, nome: "Vara de Ouro Preto" }] }],
  },
  tramitacoes: [{ grau: { sigla: "G2", numero: 2 }, distribuicoes: [{ dataHora: "2023-05-06T01:02:03Z", orgaoJulgador: [{ id: 5, nome: "Turma" }] }], partes: [] }],
};

function documento(extra: Partial<DocumentoDaPeticao> = {}): DocumentoDaPeticao {
  return {
    id: null,
    hash: "abc",
    base64: null,
    file: {},
    descricao: "Renúncia de poderes",
    idTipoDocumento: 50,
    nomeTipoDocumento: "Petição (Outras)",
    idOrigemTipoDocumento: "3",
    mimeType: "application/pdf",
    nome: "peca.pdf",
    ordem: 0,
    principal: true,
    sigiloso: false,
    tamanho: 1234,
    url: null,
    ...extra,
  };
}

describe("datas do portal", () => {
  it("formata a distribuição como a tela", () => {
    expect(distribuidoEm(20210304090807)).toBe("2021-03-04 09:08:07");
    expect(dataDoFiltro(20210304090807)).toBe("2021-03-04T09:08:07");
    expect(distribuidoEm(null)).toBeNull();
    expect(distribuidoEm(2021)).toBeNull();
  });
});

describe("faseDaPeticao", () => {
  it("acha a fase pela data de distribuição (atual ou outra)", () => {
    expect(faseDaPeticao(PROCESSO, 20210304090807)?.atual).toBe(true);
    const outra = faseDaPeticao(PROCESSO, 20230506010203);
    expect(outra?.atual).toBe(false);
    expect((outra?.bruta.grau as { sigla: string }).sigla).toBe("G2");
  });
  it("sem a data, fica com a atual", () => {
    expect(faseDaPeticao(PROCESSO, 19990101000000)?.atual).toBe(true);
  });
});

describe("parteDoPortal", () => {
  it("converte como o fromV2 do portal (polo de 2 letras, só advogados e procuradores)", () => {
    const parte = parteDoPortal(PROCESSO.tramitacaoAtual.partes[0]);
    expect(parte.modalidadePolo).toBe("AT");
    expect(parte.pessoa).toEqual({ nome: "Fulano", outrosNomes: undefined, numeroDocumentoPrincipal: "123", modalidadeDocumentoIdentificador: "CPF" });
    expect(parte.advogados).toEqual([{ pessoa: { nome: "Dra. A" }, modalidadeParticipacao: "ADVOGADO", representante: { nome: "Dra. A", tipoRepresentacao: "ADVOGADO" } }]);
    expect(parteDoPortal(PROCESSO.tramitacaoAtual.partes[1]).advogados).toEqual([]);
  });
});

describe("peticaoNova", () => {
  it("monta o objeto como a tela (intercorrente, tipo A, documentos com o principal primeiro)", () => {
    const fase = faseDaPeticao(PROCESSO, 20210304090807)!;
    const anexo = documento({ hash: "def", nome: "DOC01_SUBS.pdf", descricao: "DOC01_SUBS", principal: false, ordem: 1, idTipoDocumento: 70, nomeTipoDocumento: "Substabelecimento" });
    const peticao = peticaoNova({ processo: PROCESSO, fase, idTipoDocumento: 71, documentos: [documento(), anexo], formularios: [] });
    expect(peticao).toMatchObject({
      id: null,
      numeroProcesso: "00102363220215030142",
      distribuidoEm: "2021-03-04 09:08:07",
      codigoClasseProcessual: 985,
      codOrgaoJulgadorCorporativo: 99,
      nomeOrgaoJulgadorCorporativo: "Vara de Ouro Preto",
      sigiloso: "nao",
      siglaGrau: "G1",
      numeroGrau: "1",
      siglaTribunal: "TRT3",
      jtrTribunal: "503",
      tipo: "A",
      valorCausa: 1000,
      idTipoDocumento: 71,
      idFonteDadosCodex: 1234,
      idOrigemTramitacao: "orig-1",
      peticaoDadosComplementares: [],
    });
    expect(peticao.peticaoAssuntos).toEqual([{ codigo: 1, descricao: "Verbas rescisórias", nome: "Verbas rescisórias" }, { codigo: 2, descricao: "FGTS" }]);
    expect((peticao.peticaoDocumentos as { documento: DocumentoDaPeticao }[]).map((d) => [d.documento.ordem, d.documento.principal])).toEqual([
      [0, true],
      [1, false],
    ]);
    expect((peticao.peticaoPartes as unknown[]).length).toBe(2);
  });
  it("processo com sigilo: sigiloso 'sim' e todos os documentos sigilosos", () => {
    const comSigilo = { ...PROCESSO, nivelSigilo: 2 };
    const peticao = peticaoNova({ processo: comSigilo, fase: faseDaPeticao(comSigilo, 20210304090807)!, idTipoDocumento: 50, documentos: [documento()], formularios: [{ estrutura: "[]" }] });
    expect(peticao.sigiloso).toBe("sim");
    expect((peticao.peticaoDocumentos as { documento: DocumentoDaPeticao }[])[0].documento.sigiloso).toBe(true);
    expect(peticao.peticaoDadosComplementares).toEqual([{ id: null, jsonEstrutura: "[]", jsonValores: "{}" }]);
  });
});

describe("tipos de documento", () => {
  it("origem 3 (complemento): catálogo do portal, anexo padrão é o código 401", () => {
    const tipos = tiposDoTribunal({ origemTipoDocumento: { id: 3 } }, CATALOGO, null);
    expect(tipos.anexoPadrao?.id).toBe(61);
    const peticao = escolherTipo(tiposDoCatalogo(CATALOGO), preferenciasDaPeticao("renuncia Renúncia de poderes"))!;
    expect(peticao.id).toBe(71);
    expect(escolherTipo(tipos.principal, preferenciasDaPeca(3, peticao))?.id).toBe(71);
    expect(tipoDoAnexo("DOC01_SUBS.pdf", tipos)?.id).toBe(70);
    expect(tipoDoAnexo("RG.pdf", tipos)?.id).toBe(61);
  });
  it("sem o tipo específico, a petição fica com o 50 (outras)", () => {
    expect(escolherTipo(tiposDoCatalogo(CATALOGO.slice(0, 2)), preferenciasDaPeticao("subs"))?.id).toBe(50);
    expect(escolherTipo(tiposDoCatalogo(CATALOGO), preferenciasDaPeticao("habilitacao"))?.id).toBe(50);
  });
  it("origem 2 (tribunal): principal tipos 1 e 3, anexos 2 e 3, só da petição intercorrente", () => {
    const tribunal = {
      origemTipoDocumento: { id: 2 },
      tribunalTipoDocumentos: [
        { id: 1, codigo: "1", nomeDocumento: "Petição", tipo: 1 },
        { id: 2, codigo: "2", nomeDocumento: "Documento Diverso", tipo: 2 },
        { id: 3, codigo: "3", nomeDocumento: "Procuração", tipo: 3 },
        { id: 4, codigo: "4", nomeDocumento: "Inicial", tipo: 1, funcionalidade: { codigo: "PETICAO_INICIAL" } },
      ],
      tribunalFuncionalidade: [
        { funcionalidades: { codigo: "PETICAO_INTERCORRENTE" }, tribunalFormularioFuncionalidades: [{ formularioDinamico: { descricao: "Dados do pagamento", estrutura: "[]" } }] },
      ],
    };
    const tipos = tiposDoTribunal(tribunal, CATALOGO, null);
    expect(tipos.principal.map((t) => t.id)).toEqual([1, 3]);
    expect(tipos.anexos.map((t) => t.id)).toEqual([2, 3]);
    expect(tipos.formularios).toEqual([{ descricao: "Dados do pagamento", estrutura: "[]" }]);
    const peticao = escolherTipo(tiposDoCatalogo(CATALOGO), preferenciasDaPeticao("renuncia"))!;
    expect(escolherTipo(tipos.principal, preferenciasDaPeca(2, peticao))?.descricao).toBe("Petição");
    expect(tipoDoAnexo("PROCURAÇÃO.pdf", tipos)?.id).toBe(3);
    expect(tipoDoAnexo("DOC01.pdf", tipos)?.id).toBe(2);
  });
  it("origem 2 sem 'Petição' (Justiça do Trabalho): o tipo do ato, senão Manifestação; nunca o id 50 do catálogo", () => {
    const lista = (nomes: [number, string][]) =>
      tiposDoTribunal({ origemTipoDocumento: { id: 2 }, tribunalTipoDocumentos: nomes.map(([id, nome]) => ({ id, codigo: String(id), nomeDocumento: nome, tipo: 1 })) }, CATALOGO, null).principal;
    const trt = lista([
      [50, "Ata de Audiência"],
      [10, "Manifestação"],
      [11, "Renúncia de Mandato"],
      [12, "Substabelecimento com Reserva de Poderes"],
      [13, "Substabelecimento"],
    ]);
    const outras = { id: 50, descricao: "Petição (Outras)" };
    expect(escolherTipo(trt, preferenciasDaPeca(2, outras, "renuncia Renúncia de poderes"))?.id).toBe(11);
    expect(escolherTipo(trt, preferenciasDaPeca(2, outras, "subs Substabelecimento"))?.id).toBe(13);
    expect(escolherTipo(trt, preferenciasDaPeca(2, outras, "habilitacao"))?.id).toBe(10);
    // Sem o tipo do ato nem "Petição": Manifestação; e o 50 da lista (outro tipo no tribunal) nunca é escolhido pelo id.
    expect(escolherTipo(lista([[50, "Ata de Audiência"], [10, "Manifestação"]]), preferenciasDaPeca(2, outras, "renuncia"))?.id).toBe(10);
    expect(escolherTipo(lista([[50, "Ata de Audiência"]]), preferenciasDaPeca(2, outras, "renuncia"))).toBeNull();
    // Com o mesmo nome do tipo da petição, ele vem primeiro.
    expect(escolherTipo(lista([[10, "Manifestação"], [20, "Petição (Outras)"]]), preferenciasDaPeca(2, outras, "habilitacao"))?.id).toBe(20);
    expect(nomesDosTipos([...trt, { id: 99, codigo: null, descricao: "Manifestação" }])).toEqual([
      "Ata de Audiência",
      "Manifestação",
      "Renúncia de Mandato",
      "Substabelecimento",
      "Substabelecimento com Reserva de Poderes",
    ]);
  });
  it("origem 2 com tudo tipo 1 e os de anexo como 'ANEXO …' (TRT3): eles saem da peça e viram os anexos", () => {
    const nomes = ["Manifestação", "Apresentação de Renúncia de Procuração/Substabelecimento", "Apresentação de Substabelecimento com Reserva de Poderes", "Apresentação de Substabelecimento sem Reserva de Poderes", "ANEXO Documento Diverso", "ANEXO Procuração", "ANEXO Substabelecimento com Reserva de Poderes", "ANEXO Substabelecimento sem Reserva de Poderes"];
    const tribunal = { origemTipoDocumento: { id: 2 }, tribunalTipoDocumentos: nomes.map((nomeDocumento, id) => ({ id, codigo: String(id), nomeDocumento, tipo: 1 })) };
    const tipos = tiposDoTribunal(tribunal, CATALOGO, null);
    expect(tipos.principal.map((t) => t.id)).toEqual([0, 1, 2, 3]);
    expect(tipos.anexos.map((t) => t.id)).toEqual([4, 5, 6, 7]);
    const renuncia = { id: 69, descricao: "Renúncia de mandato" };
    expect(escolherTipo(tipos.principal, preferenciasDaPeca(2, renuncia, "renuncia Renúncia de poderes"))?.id).toBe(1);
    const subs = { id: 70, descricao: "Substabelecimento" };
    expect(escolherTipo(tipos.principal, preferenciasDaPeca(2, subs, "subs Substabelecimento sem reserva de poderes"))?.id).toBe(3);
    expect(escolherTipo(tipos.principal, preferenciasDaPeca(2, subs, "subs Substabelecimento com reserva de poderes"))?.id).toBe(2);
    // Sem dizer com ou sem reserva, nunca chuta: vai para o genérico (Manifestação).
    expect(escolherTipo(tipos.principal, preferenciasDaPeca(2, subs, "subs Substabelecimento"))?.id).toBe(0);
    expect(tipoDoAnexo("DOC01_SUBS.pdf", tipos)?.id).toBe(4);
    expect(tipoDoAnexo("subs_sem_reserva.pdf", tipos)?.id).toBe(7);
    expect(tipoDoAnexo("SUBS COM RESERVA.pdf", tipos)?.id).toBe(6);
    expect(tipoDoAnexo("Procuração Latasa.pdf", tipos)?.id).toBe(5);
    expect(contagemDosTiposDoTribunal(tribunal)).toEqual({ "tipo 1 · sem funcionalidade": 8 });
  });
  it("origem 1 (TPU): a mesma lista para peça e anexos", () => {
    const tipos = tiposDoTribunal({ origemTipoDocumento: { id: 1 } }, CATALOGO, [
      { cod_item: 57, nome: " Petição " },
      { cod_item: 60, nome: "Documento de Comprovação" },
    ]);
    expect(tipos.principal).toEqual(tipos.anexos);
    expect(escolherTipo(tipos.principal, preferenciasDaPeca(1, { id: 50, descricao: "Petição (Outras)" }))?.id).toBe(57);
    expect(tipoDoAnexo("x.pdf", tipos)?.id).toBe(60);
  });
});

describe("documentos", () => {
  it("descrição vem do nome do arquivo, com 3 letras ou mais", () => {
    expect(descricaoDoArquivo("DOC01_SUBS.pdf")).toBe("DOC01_SUBS");
    expect(descricaoDoArquivo("a.pdf")).toBe("a - anexo");
  });
  it("o pedido de upload leva o tipo como texto e o arquivo vazio", () => {
    expect(pedidoDeUpload(documento())).toMatchObject({ id: null, idTipoDocumento: "50", hash: "abc", file: {}, principal: true, ordem: 0 });
  });
});

describe("respostas do portal", () => {
  it("lê a lista de petições em qualquer envelope", () => {
    const item = { id: 7, situacao: { codigo: "AJ" }, numeroReciboCnj: "2025-1-000000000001", mensagemTribunal: "" };
    expect(peticoesDaPagina({ content: [item] })).toEqual([{ id: "7", situacao: "AJ", numeroRecibo: "2025-1-000000000001", mensagemTribunal: null }]);
    expect(peticoesDaPagina({ dadosResposta: { content: [item] } })[0].id).toBe("7");
    expect(peticoesDaPagina(null)).toEqual([]);
  });
  it("recibo em base64 ou link", () => {
    const base64 = "A".repeat(200);
    expect(reciboDaResposta({ base64, nroProtocolo: 123 })).toEqual({ base64, url: null, numero: "123" });
    expect(reciboDaResposta({ url: "https://s3/x.pdf" })).toEqual({ base64: null, url: "https://s3/x.pdf", numero: null });
    expect(reciboDaResposta({ base64: `data:application/pdf;base64,${base64}` }).base64).toBe(base64);
  });
  it("mensagem de erro curta", () => {
    expect(mensagemDoPortal({ message: "Peticionamento não\nhabilitado" }, 400)).toBe("400: Peticionamento não habilitado");
    expect(mensagemDoPortal(null, 502)).toBe("502");
  });
  it("catálogo dentro de dadosResposta.content", () => {
    expect(listaDoCatalogo({ dadosResposta: { content: CATALOGO } })).toEqual(CATALOGO);
  });
  it("CNJ com máscara", () => {
    expect(cnjComMascara("00102363220215030142")).toBe("0010236-32.2021.5.03.0142");
    expect(cnjComMascara("0010236-32.2021.5.03.0142")).toBe("0010236-32.2021.5.03.0142");
  });
});

describe("mapa dos tribunais (04/12): o que as listas reais mostraram", () => {
  const catalogo = [
    { id: 50, codigo: "50", descricao: "Petição (outras)" },
    { id: 69, codigo: "111", descricao: "Renúncia de mandato" },
    { id: 70, codigo: "268", descricao: "Renúncia de Prazo" },
  ];
  const lista = (nomes: string[]) => ({
    origemTipoDocumento: { id: 2 },
    tribunalTipoDocumentos: nomes.map((nomeDocumento, i) => ({ id: 100 + i, nomeDocumento, tipo: 1, funcionalidade: { codigo: "PETICAO_INTERCORRENTE" } })),
  });
  const renuncia = escolherTipo(tiposDoCatalogo(catalogo), preferenciasDaPeticao("renuncia Renúncia de mandato"))!;

  it("TJES: a renúncia nunca é a 'Renúncia de prazo'; os anexos usam a lista da peça (não há lista de anexos)", () => {
    const tipos = tiposDoTribunal(
      lista(["Renúncia de prazo", "Petição (outras)", "Desistência/Renúncia de Mandato", "Procuração/Substabelecimento com reserva de poderes", "Procuração/Substabelecimento sem reserva de poderes", "Documento de comprovação"]),
      catalogo,
      null
    );
    expect(renuncia.descricao).toBe("Renúncia de mandato");
    expect(escolherTipo(tipos.principal, preferenciasDaPeca(2, renuncia, "renuncia Renúncia de mandato"))?.descricao).toBe("Desistência/Renúncia de Mandato");
    expect(tipos.anexos).toHaveLength(6);
    expect(tipoDoAnexo("DOC01_SUBS.pdf", tipos)?.descricao).toBe("Documento de comprovação");
    expect(tipoDoAnexo("SUBS SEM RESERVA.pdf", tipos)?.descricao).toBe("Procuração/Substabelecimento sem reserva de poderes");
    expect(tipoDoAnexo("RENÚNCIA.pdf", tipos)?.descricao).toBe("Desistência/Renúncia de Mandato");
  });

  it("TJPA: procuração como 'Instrumento de Procuração'; sem renúncia na lista, a peça vai como 'Petição'", () => {
    const tipos = tiposDoTribunal(lista(["Petição", "Documento de Comprovação", "Instrumento de Procuração", "Outros Documentos"]), catalogo, null);
    expect(escolherTipo(tipos.principal, preferenciasDaPeca(2, renuncia, "renuncia Renúncia de mandato"))?.descricao).toBe("Petição");
    expect(tipoDoAnexo("PROCURAÇÃO.pdf", tipos)?.descricao).toBe("Instrumento de Procuração");
    expect(tipoDoAnexo("DOC01_SUBS.pdf", tipos)?.descricao).toBe("Documento de Comprovação");
  });

  it("TPU: 'Substabelecimento do Réu/Recorrido sem Reserva' não é escolhido só pelo nome (falta saber o lado)", () => {
    const tpu = [
      { cod_item: 383, nome: "Substabelecimento do Autor/Recorrente sem Reserva" },
      { cod_item: 385, nome: "Substabelecimento do Réu/Recorrido sem Reserva" },
      { cod_item: 14519, nome: "Documento de Comprovação" },
    ];
    const tipos = tiposDoTribunal({ origemTipoDocumento: { id: 1 } }, catalogo, tpu);
    expect(tipoDoAnexo("SUBS SEM RESERVA.pdf", tipos)?.descricao).toBe("Documento de Comprovação");
  });

  it("contrato social não vira 'Estatuto'; procuração de um lado só (RÉU/AUTOR) não é escolhida pelo nome do arquivo", () => {
    const tipos = tiposDoTribunal(lista(["PETIÇÃO", "ESTATUTO", "CONTRATO SOCIAL", "PROCURAÇÃO AUTOR", "PROCURAÇÃO RÉU", "OUTROS DOCUMENTOS"]), catalogo, null);
    expect(tipoDoAnexo("CONTRATO SOCIAL.pdf", tipos)?.descricao).toBe("CONTRATO SOCIAL");
    expect(tipoDoAnexo("ESTATUTO.pdf", tipos)?.descricao).toBe("ESTATUTO");
    expect(tipoDoAnexo("PROCURAÇÃO.pdf", tipos)?.descricao).toBe("OUTROS DOCUMENTOS");
    const comAmbos = tiposDoTribunal(lista(["Procuração Autor", "Procuração", "Outros documentos"]), catalogo, null);
    expect(tipoDoAnexo("PROCURAÇÃO.pdf", comAmbos)?.descricao).toBe("Procuração");
  });
});
