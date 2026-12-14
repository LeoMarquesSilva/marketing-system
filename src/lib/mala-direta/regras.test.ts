import { describe, expect, it } from "vitest";
import {
  alertasDoItem,
  avisosDoModelo,
  modeloExigeAnexo,
  cnjConfere,
  cnjsDoTexto,
  cnjsRepetidos,
  ehDoResponsavel,
  juntarPorProcesso,
  listaPorExtenso,
  separarNomes,
  hojeEmBrasilia,
  linhasDaBase,
  nomeDaPastaDoLote,
  nomeDaPeca,
  nomeDaSubpasta,
  nomeDoComprovante,
  nomeSeguro,
  progressoPorResponsavel,
  rotaDoSistema,
  textoDosAnexos,
  valoresDoItem,
  chaveDeNome,
  motivoDeNaoIrAoRobo,
  ehEprocDoTjsp,
  type ProcessoParaORobo,
} from "./regras";
import type { Item } from "./tipos";

// CNJ válido (módulo 97) e um com o dígito trocado.
const CNJ = "1000658-92.2024.5.02.0613";
const CNJ_ERRADO = "1000658-14.2024.5.02.0613";

function item(campos: Partial<Item> = {}): Item {
  return {
    id: "i1",
    loteId: "l1",
    ci: "123",
    cnj: CNJ,
    cliente: "Empresa X Ltda",
    clientePeca: "Empresa X Ltda",
    area: "Trabalhista",
    advogadoResponsavel: "Fulana de Tal",
    situacao: "Ativo",
    acao: "Reclamação Trabalhista",
    faseProcessual: "Conhecimento",
    sistemaTribunal: "PJe",
    incluidoManual: false,
    decisao: "recebe",
    motivo: null,
    decididoPor: "Fulana de Tal",
    decididoEm: "2026-12-02T15:00:00Z",
    rota: "jusbr",
    pecaGeradaEm: null,
    pecaErro: null,
    sharepoint: null,
    sharepointErro: null,
    protocoloStatus: "aguardando",
    protocoloNumero: null,
    protocoloEm: null,
    protocoloPor: null,
    protocoloErro: null,
    protocoloModo: null,
    peticaoIdJusbr: null,
    temRecibo: false,
    jusbr: null,
    referencia: null,
    ...campos,
  };
}

describe("CNJ", () => {
  it("confere o dígito verificador", () => {
    expect(cnjConfere(CNJ.replace(/\D/g, ""))).toBe(true);
    expect(cnjConfere(CNJ_ERRADO.replace(/\D/g, ""))).toBe(false);
  });
});

describe("cnjsDoTexto", () => {
  it("acha os CNJs com ou sem máscara no meio do texto, sem repetir", () => {
    const texto = `0010236-32.2021.5.03.0142 - Grupo Recicla
10006589220245020613; 1000658-92.2024.5.02.0613, CI 123`;
    expect(cnjsDoTexto(texto)).toEqual(["0010236-32.2021.5.03.0142", CNJ]);
    expect(cnjsDoTexto("sem número")).toEqual([]);
  });
});

describe("rotaDoSistema", () => {
  it("PJe e e-SAJ pelo Jus.br, eproc pelo Jus.br até o tribunal, o resto à mão", () => {
    expect(rotaDoSistema("PJe", CNJ)).toBe("jusbr");
    expect(rotaDoSistema("e-SAJ", CNJ)).toBe("jusbr");
    expect(rotaDoSistema("E-Proc", CNJ)).toBe("eproc");
    expect(rotaDoSistema("Projudi", CNJ)).toBe("manual");
    expect(rotaDoSistema(null, CNJ)).toBe("jusbr");
    expect(rotaDoSistema("PJe", "sem número")).toBe("manual");
  });
});

describe("nomes no SharePoint", () => {
  it("pasta do lote com o grupo em maiúsculas e a data com pontos", () => {
    expect(nomeDaPastaDoLote("Grupo Pague Menos", "2026-12-02")).toBe("GRUPO PAGUE MENOS - 02.12.2026");
  });
  it("tira os caracteres que o SharePoint não aceita", () => {
    expect(nomeSeguro('A/B: "C" #1.')).toBe("A B C 1");
  });
  it("subpasta e peça com o CNJ; sem CNJ, a CI", () => {
    expect(nomeDaSubpasta({ cnj: "10006589220245020613", ci: "1" })).toBe(CNJ);
    expect(nomeDaPeca({ cnj: CNJ, ci: "1" })).toBe(`${CNJ}.pdf`);
    expect(nomeDaSubpasta({ cnj: null, ci: "77" })).toBe("CI 77");
    expect(nomeDoComprovante("2026120212345")).toBe("COMPROVANTE - 2026120212345.pdf");
  });
});

describe("valoresDoItem", () => {
  it("monta os campos da peça", () => {
    const valores = valoresDoItem({ grupoCliente: "Grupo Pague Menos", anexos: [{ path: "", nome: "", tamanho: 0 }, { path: "", nome: "", tamanho: 0 }] }, item({ clientePeca: "Outro Nome" }), "2026-12-02");
    expect(valores).toMatchObject({ N_CNJ: CNJ, CLIENTE: "Outro Nome", GRUPO: "Pague Menos", ANEXOS: "DOC1, DOC2", DATA: "2 de dezembro de 2026" });
    expect(textoDosAnexos(0)).toBe("");
  });
});

describe("alertas", () => {
  it("avisa CNJ repetido, dígito errado, pasta suspensa e protocolo à mão", () => {
    const itens = [item({ id: "a" }), item({ id: "b" }), item({ id: "c", cnj: CNJ_ERRADO, situacao: "Suspenso", rota: "manual" })];
    const repetidos = cnjsRepetidos(itens);
    expect(alertasDoItem(itens[0]!, repetidos)).toContain("CNJ repetido no lote");
    expect(alertasDoItem(itens[2]!, repetidos)).toEqual(["Dígito do CNJ não confere", "Situação no VIOS: Suspenso", "Protocolo à mão (fora do Jus.br)"]);
  });

  it("avisa o que o Jus.br disse do processo (só o que impede o protocolo pelo portal)", () => {
    const sondagem = { tribunal: "TJSP", grau: "G1", orgao: null, sigilo: 0, mensagem: null, sondadoEm: "2026-12-02T12:00:00Z" };
    const vazio = new Set<string>();
    expect(alertasDoItem(item({ jusbr: { ...sondagem, situacao: "nao_permite" } }), vazio)).toContain("O Jus.br não deixa peticionar neste processo");
    expect(alertasDoItem(item({ jusbr: { ...sondagem, situacao: "nao_encontrado" } }), vazio)).toContain("O Jus.br não achou o processo");
    expect(alertasDoItem(item({ jusbr: { ...sondagem, situacao: "stj" } }), vazio)).toContain("No Jus.br a petição termina no STJ");
    expect(alertasDoItem(item({ jusbr: { ...sondagem, situacao: "pode" } }), vazio)).toEqual([]);
    expect(alertasDoItem(item({ jusbr: { ...sondagem, situacao: "eproc" } }), vazio)).toEqual([]);
  });
});

describe("responsáveis", () => {
  it("casa o nome sem acento nem maiúscula", () => {
    expect(ehDoResponsavel({ advogadoResponsavel: "JOSÉ  da Silva" }, new Set([chaveDeNome("José da Silva")]))).toBe(true);
  });
  it("progresso com quem falta mais primeiro", () => {
    const p = progressoPorResponsavel([item({ advogadoResponsavel: "A" }), item({ advogadoResponsavel: "B", decisao: "pendente" }), item({ advogadoResponsavel: "B", decisao: "pendente" })]);
    expect(p.map((x) => x.responsavel)).toEqual(["B", "A"]);
    expect(p[1]).toMatchObject({ total: 1, respondidos: 1, recebe: 1 });
  });
  it("processo de dois advogados (pastas do mesmo CNJ): é dos dois e conta para os dois", () => {
    const dosDois = item({ advogadoResponsavel: "Renato Rossetti / Fernanda Voltarelli", decisao: "pendente" });
    expect(separarNomes(dosDois.advogadoResponsavel)).toEqual(["Renato Rossetti", "Fernanda Voltarelli"]);
    expect(ehDoResponsavel(dosDois, new Set([chaveDeNome("FERNANDA VOLTARELLI")]))).toBe(true);
    expect(ehDoResponsavel(dosDois, new Set([chaveDeNome("Renato Rossetti")]))).toBe(true);
    expect(ehDoResponsavel(dosDois, new Set([chaveDeNome("Renato")]))).toBe(false);
    const p = progressoPorResponsavel([dosDois, item({ advogadoResponsavel: "Renato Rossetti" }), item({ advogadoResponsavel: null })]);
    expect(p.find((x) => x.responsavel === "Renato Rossetti")).toMatchObject({ total: 2, respondidos: 1 });
    expect(p.find((x) => x.responsavel === "Fernanda Voltarelli")).toMatchObject({ total: 1, respondidos: 0 });
    expect(p.find((x) => x.responsavel === "Sem responsável no VIOS")).toMatchObject({ total: 1 });
  });
});

describe("um processo por CNJ (as pastas do mesmo número juntas)", () => {
  const pasta = (ci: string, campos: Record<string, string | null> = {}) => ({
    ci,
    cnj: "0010236-32.2021.5.03.0142",
    cliente: "LATASA DISTRIBUIDORA LTDA",
    area: "Trabalhista",
    advogadoResponsavel: "Renato Rossetti Vallim de Castro",
    situacao: "Encerrado - Ex-Cliente",
    acao: "Reclamação Trabalhista",
    faseProcessual: "Arquivado Definitivamente",
    sistemaTribunal: "pje",
    ...campos,
  });
  it("o caso da Recicla: 2 CIs do mesmo CNJ viram um processo, com os 2 clientes e os 2 advogados", () => {
    const processos = juntarPorProcesso([
      pasta("32668", { cliente: "Latasa Garimpeiro Urbano Minas Comercio de Metais Ltda", advogadoResponsavel: "Fernanda Voltarelli Arnoni", acao: "Recurso ordinário", sistemaTribunal: null }),
      pasta("32667"),
    ]);
    expect(processos).toHaveLength(1);
    expect(processos[0]).toMatchObject({
      ci: "32667, 32668",
      cnj: "0010236-32.2021.5.03.0142",
      cliente: "LATASA DISTRIBUIDORA LTDA / Latasa Garimpeiro Urbano Minas Comercio de Metais Ltda",
      clientePeca: "LATASA DISTRIBUIDORA LTDA e Latasa Garimpeiro Urbano Minas Comercio de Metais Ltda",
      advogadoResponsavel: "Renato Rossetti Vallim de Castro / Fernanda Voltarelli Arnoni",
      situacao: "Encerrado - Ex-Cliente",
      acao: "Reclamação Trabalhista / Recurso ordinário",
      sistemaTribunal: "pje",
      pastas: 2,
    });
  });
  it("mesmo cliente e advogado nas 2 pastas: não repete; CNJ com e sem máscara é o mesmo processo", () => {
    const [p] = juntarPorProcesso([pasta("10"), pasta("9", { cnj: "00102363220215030142", cliente: "Latasa Distribuidora Ltda" })]);
    expect(p).toMatchObject({ ci: "9, 10", cliente: "Latasa Distribuidora Ltda", clientePeca: "Latasa Distribuidora Ltda", advogadoResponsavel: "Renato Rossetti Vallim de Castro", pastas: 2 });
  });
  it("sem CNJ completo, cada pasta é um processo; CNJs diferentes não se juntam", () => {
    const processos = juntarPorProcesso([pasta("1", { cnj: null }), pasta("2", { cnj: "123" }), pasta("3"), pasta("4", { cnj: CNJ })]);
    expect(processos.map((p) => p.ci)).toEqual(["1", "2", "3", "4"]);
    expect(processos.every((p) => p.pastas === 1)).toBe(true);
  });
  it("clientes por extenso na peça", () => {
    expect(listaPorExtenso([])).toBe("");
    expect(listaPorExtenso(["A"])).toBe("A");
    expect(listaPorExtenso(["A", "B"])).toBe("A e B");
    expect(listaPorExtenso(["A", "B", "C"])).toBe("A, B e C");
  });
});

describe("base validada", () => {
  it("separa quem recebe e quem não recebe", () => {
    const { recebem, naoRecebem } = linhasDaBase({ grupoCliente: "Grupo X", modeloNome: "Renúncia" }, [item(), item({ id: "n", decisao: "nao_recebe", motivo: "Já foi feito" })]);
    expect(recebem).toHaveLength(1);
    expect(recebem[0]).toMatchObject({ N_CNJ: CNJ, "HABILITAR/RENUNCIAR PELA MALA DIRETA?": "SIM", PROTOCOLO: "Jus.br", "CONFERIDO EM": "02/12/2026" });
    expect(naoRecebem[0]).toMatchObject({ MOTIVO: "Já foi feito" });
  });
});

describe("hojeEmBrasilia", () => {
  it("vira o dia às 3h UTC", () => {
    expect(hojeEmBrasilia(Date.parse("2026-12-03T02:59:00Z"))).toBe("2026-12-02");
    expect(hojeEmBrasilia(Date.parse("2026-12-03T03:00:00Z"))).toBe("2026-12-03");
  });
});

describe("motivoDeNaoIrAoRobo", () => {
  const pronto: ProcessoParaORobo = { decisao: "recebe", cnj: "0010236-32.2021.5.03.0142", rota: "jusbr", temPeca: true, protocoloStatus: "aguardando", jusbrSituacao: "pode" };
  it("processo pronto pode ir; erro e rascunho também voltam ao robô", () => {
    expect(motivoDeNaoIrAoRobo(pronto)).toBeNull();
    expect(motivoDeNaoIrAoRobo({ ...pronto, protocoloStatus: "erro" })).toBeNull();
    expect(motivoDeNaoIrAoRobo({ ...pronto, protocoloStatus: "rascunho" })).toBeNull();
    expect(motivoDeNaoIrAoRobo({ ...pronto, jusbrSituacao: null })).toBeNull();
  });
  it("não vai: não recebe, sem peça, rota manual, já com o robô ou protocolado", () => {
    expect(motivoDeNaoIrAoRobo({ ...pronto, decisao: "nao_recebe" })).toMatch(/não recebe/);
    expect(motivoDeNaoIrAoRobo({ ...pronto, temPeca: false })).toMatch(/peça/);
    expect(motivoDeNaoIrAoRobo({ ...pronto, rota: "manual" })).toMatch(/manual/);
    expect(motivoDeNaoIrAoRobo({ ...pronto, rota: "eproc" })).toMatch(/eproc/);
    expect(motivoDeNaoIrAoRobo({ ...pronto, protocoloStatus: "fila" })).toMatch(/fila/);
    expect(motivoDeNaoIrAoRobo({ ...pronto, protocoloStatus: "protocolada" })).toMatch(/protocolada/);
  });
  it("eproc de outro tribunal, STJ e processo sem Peticionar ficam à mão", () => {
    expect(motivoDeNaoIrAoRobo({ ...pronto, jusbrSituacao: "eproc" })).toMatch(/eproc de outro tribunal/);
    expect(motivoDeNaoIrAoRobo({ ...pronto, jusbrSituacao: "eproc", jusbrTribunal: "TRF4" })).toMatch(/eproc de outro tribunal/);
    expect(motivoDeNaoIrAoRobo({ ...pronto, jusbrSituacao: "stj" })).toMatch(/STJ/);
    expect(motivoDeNaoIrAoRobo({ ...pronto, jusbrSituacao: "nao_permite" })).toMatch(/não deixa/);
  });
  it("eproc do TJSP vai ao robô do eproc, pela rota do SIOE ou pela consulta ao Jus.br", () => {
    const eproc = { ...pronto, cnj: "1008167-98.2024.8.26.0405", jusbrSituacao: "eproc" as const, jusbrTribunal: "TJSP" };
    expect(motivoDeNaoIrAoRobo(eproc)).toBeNull();
    expect(motivoDeNaoIrAoRobo({ ...eproc, rota: "eproc" })).toBeNull();
    expect(motivoDeNaoIrAoRobo({ ...eproc, protocoloStatus: "erro" })).toBeNull();
    expect(motivoDeNaoIrAoRobo({ ...eproc, temPeca: false })).toMatch(/peça/);
    // A rota do SIOE diz eproc, mas a consulta ao Jus.br ainda não saiu: espera.
    expect(motivoDeNaoIrAoRobo({ ...pronto, rota: "eproc", jusbrSituacao: null })).toMatch(/espere a consulta/);
    expect(motivoDeNaoIrAoRobo({ ...pronto, rota: "eproc", jusbrSituacao: "pode" })).toMatch(/protocole à mão/);
  });
  it("ehEprocDoTjsp: só a situação eproc com o TJSP", () => {
    expect(ehEprocDoTjsp("eproc", "TJSP")).toBe(true);
    expect(ehEprocDoTjsp("eproc", " tjsp ")).toBe(true);
    expect(ehEprocDoTjsp("eproc", "TRF4")).toBe(false);
    expect(ehEprocDoTjsp("eproc", null)).toBe(false);
    expect(ehEprocDoTjsp("pode", "TJSP")).toBe(false);
  });
});

describe("conferência do texto do modelo", () => {
  // O texto da Reiteração de Renúncia cadastrada em 04/12 (o cliente e os anexos de outra petição, escritos à mão).
  const REITERACAO_04_12 =
    "Processo nº.\nGustavo Bismarchi Motta e Ricardo Viscardi Pires, na qualidade de ex procurador de Anselmo Rogerio Sacramento e Everel Do Brasil Ltda, nos autos do processo em epígrafe, vêm, respeitosamente, à presença de Vossa Excelência, requerer a Renúncia de Poderes, devidamente comunicada conforme descrito em documentos anexos (DOC1, DOC2, DOC3).";

  it("a Reiteração de 04/12: sem CLIENTE, empresa e DOC1–3 escritos à mão", () => {
    const avisos = avisosDoModelo({ campos: ["N_CNJ"], anexoObrigatorio: false }, REITERACAO_04_12);
    expect(avisos).toHaveLength(3);
    expect(avisos[0]).toMatch(/não usa o campo CLIENTE/i);
    expect(avisos[1]).toContain('"…de Anselmo Rogerio Sacramento e Everel Do Brasil Ltda"');
    expect(avisos[2]).toContain("DOC1, DOC2, DOC3");
  });

  it("os modelos certos (Substabelecimento e Renúncia) não têm aviso", () => {
    const subs = "Gustavo Bismarchi Motta e Ricardo Viscardi Pires, patronos constituídos por «CLIENTE», nos autos do processo em epígrafe…\nOAB/SP 275.477";
    expect(avisosDoModelo({ campos: ["N_CNJ", "CLIENTE"], anexoObrigatorio: true }, subs)).toEqual([]);
    const renuncia = "na qualidade de ex procurador de «CLIENTE», … conforme descrito em documentos anexos («ANEXOS»).";
    expect(avisosDoModelo({ campos: ["N_CNJ", "CLIENTE", "ANEXOS"], anexoObrigatorio: true }, renuncia)).toEqual([]);
  });

  it("processo escrito à mão e ANEXOS num modelo de anexo opcional", () => {
    const avisos = avisosDoModelo({ campos: ["N_CNJ", "CLIENTE", "ANEXOS"], anexoObrigatorio: false }, "nos autos 0010236-32.2021.5.03.0142 («ANEXOS»)");
    expect(avisos).toEqual([expect.stringContaining("0010236-32.2021.5.03.0142"), expect.stringMatching(/vai pedir anexo/)]);
  });

  it("não confunde palavras comuns com empresa ou anexo", () => {
    expect(avisosDoModelo({ campos: ["N_CNJ", "CLIENTE"], anexoObrigatorio: true }, "requer-me a juntada do documento; Sociedade de Advogados; OAB/SP")).toEqual([]);
  });

  it("o texto que cita {{ANEXOS}} sempre precisa de anexo", () => {
    expect(modeloExigeAnexo({ campos: ["N_CNJ"], anexoObrigatorio: false })).toBe(false);
    expect(modeloExigeAnexo({ campos: ["N_CNJ", "ANEXOS"], anexoObrigatorio: false })).toBe(true);
    expect(modeloExigeAnexo({ campos: ["N_CNJ"], anexoObrigatorio: true })).toBe(true);
  });
});
