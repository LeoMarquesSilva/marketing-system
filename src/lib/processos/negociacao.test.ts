import { describe, expect, it } from "vitest";
import {
  agruparPorAdvogado,
  assuntoDeResposta,
  chaveDoAdvogado,
  assinaturaDaImagem,
  CID_DA_ASSINATURA,
  comCopiaObrigatoria,
  conferirDestinatarios,
  conferirImagemDaAssinatura,
  contatosUsados,
  conversaDosEventos,
  copiasDaMesmaMensagem,
  destinatariosDaResposta,
  etapaDoAcordo,
  extrairAssinaturaDoHtml,
  gerarEml,
  htmlDoEmail,
  juntarAdvogados,
  lerPlanilhaDeValores,
  listaPorExtenso,
  montarEmailDeAcordo,
  negociacaoNova,
  nomeDaEmpresa,
  saudacaoPelaHora,
  statusAposEnvio,
  textoParaHtml,
  textoSemImagens,
  valorDaCelula,
  type Advogado,
  type EventoNegociacao,
  type LinhaNegociacao,
} from "./negociacao";

const CNJ_A = "0000001-11.2024.5.15.0001";
const CNJ_B = "0000002-22.2024.5.15.0002";
const CNJ_C = "0000003-33.2024.5.15.0003";

function linha(id: string, cnj: string, advogados: Advogado[], cliente = "Empresa Exemplo Comércio Ltda"): LinhaNegociacao {
  return {
    processoId: id,
    ci: null,
    cnj,
    cliente,
    grupoCliente: null,
    reclamante: null,
    advogadoResponsavel: null,
    fase: null,
    advogados,
    riscoValor: null,
    riscoReflexos: null,
    riscoTotal: null,
    negociacao: negociacaoNova(),
  };
}

const ANA: Advogado = { nome: "Ana Exemplo", oab: "SP 100.001", emails: ["ana@exemplo.adv.br"] };
const BIA: Advogado = { nome: "Bia Exemplo", oab: "SP 100.002", emails: ["bia@exemplo.adv.br"] };
const CAIO: Advogado = { nome: "Caio Exemplo", oab: null, emails: [] };

describe("e-mail padrão", () => {
  it("o nome da empresa vem do cliente, em maiúsculas e com o ponto do tipo societário", () => {
    expect(nomeDaEmpresa("Empresa Exemplo Comércio Ltda")).toBe("EMPRESA EXEMPLO COMÉRCIO LTDA.");
    expect(nomeDaEmpresa("EMPRESA EXEMPLO S/A")).toBe("EMPRESA EXEMPLO S/A.");
    expect(nomeDaEmpresa("Empresa Exemplo LTDA.")).toBe("EMPRESA EXEMPLO LTDA.");
    expect(nomeDaEmpresa(null)).toBe("");
  });

  it("um processo: título e texto da equipe", () => {
    const email = montarEmailDeAcordo({ empresa: "Empresa Exemplo Comércio Ltda", processos: [CNJ_A], saudacao: "boa tarde" });
    expect(email.assunto).toBe(`Pretensão para acordo - Proc. nº ${CNJ_A} - EMPRESA EXEMPLO COMÉRCIO LTDA.`);
    expect(email.texto).toBe(
      [
        "Prezados, boa tarde.",
        "",
        `Na qualidade de advogada da empresa EMPRESA EXEMPLO COMÉRCIO LTDA., entro em contato para verificar eventual interesse na composição amigável no processo nº ${CNJ_A}.`,
        "",
        "Em caso positivo, solicito, por gentileza, o encaminhamento da pretensão de acordo, indicando o valor e as condições de pagamento pretendidas, para que possamos submetê-la à análise da empresa.",
        "",
        "Aguardo retorno.",
        "",
        "Atenciosamente,",
      ].join("\n")
    );
  });

  it("vários processos do mesmo advogado: um e-mail com a lista", () => {
    const email = montarEmailDeAcordo({ empresa: "Empresa Exemplo Ltda", processos: [CNJ_A, CNJ_B, CNJ_C, CNJ_A], assinatura: "Fulana Exemplo" });
    expect(email.assunto).toBe(`Pretensão para acordo - Procs. nº ${CNJ_A}, ${CNJ_B} e ${CNJ_C} - EMPRESA EXEMPLO LTDA.`);
    expect(email.texto).toContain(`nos processos nº ${CNJ_A}, ${CNJ_B} e ${CNJ_C}.`);
    expect(email.texto).toContain("pretensão de acordo de cada processo");
    expect(email.texto.endsWith("Atenciosamente,\nFulana Exemplo")).toBe(true);
  });

  it("sem cliente ou sem processo não monta", () => {
    expect(() => montarEmailDeAcordo({ empresa: "", processos: [CNJ_A] })).toThrow(/cliente/);
    expect(() => montarEmailDeAcordo({ empresa: "X", processos: [] })).toThrow(/processo/);
  });

  it("lista por extenso e saudação pela hora de Brasília", () => {
    expect(listaPorExtenso(["a"])).toBe("a");
    expect(listaPorExtenso(["a", "b", "c"])).toBe("a, b e c");
    expect(saudacaoPelaHora(new Date("2026-11-27T12:00:00Z"))).toBe("bom dia");
    expect(saudacaoPelaHora(new Date("2026-11-27T17:00:00Z"))).toBe("boa tarde");
    expect(saudacaoPelaHora(new Date("2026-11-27T23:00:00Z"))).toBe("boa noite");
  });

  it("HTML escapa o texto e mantém parágrafos", () => {
    expect(textoParaHtml("Prezados, <b>oi</b>.\n\nLinha 1\nLinha 2")).toBe(
      '<div style="font-family: Calibri, Arial, sans-serif; font-size: 11pt;"><p>Prezados, &lt;b&gt;oi&lt;/b&gt;.</p><p>Linha 1<br>Linha 2</p></div>'
    );
  });

  it("confere destinatários", () => {
    expect(conferirDestinatarios(["Ana@Exemplo.adv.br", "ana@exemplo.adv.br", "bia@exemplo.adv.br"])).toEqual(["ana@exemplo.adv.br", "bia@exemplo.adv.br"]);
    expect(conferirDestinatarios("ana@exemplo.adv.br; bia@exemplo.adv.br")).toHaveLength(2);
    expect(() => conferirDestinatarios(["sem-arroba"])).toThrow(/inválido/);
    expect(() => conferirDestinatarios([])).toThrow(/destinatário/);
  });

  it("a cópia (Cc) pode vir vazia e entra no .eml", () => {
    expect(conferirDestinatarios("", { opcional: true })).toEqual([]);
    expect(() => conferirDestinatarios("x", { opcional: true, rotulo: "Cc" })).toThrow(/em Cc/);
    const eml = gerarEml({ para: ["ana@exemplo.adv.br"], cc: ["equipe@exemplo.com.br"], assunto: "A", texto: "B", de: "caixa@exemplo.com.br" });
    expect(eml).toContain("From: caixa@exemplo.com.br\r\n");
    expect(eml).toContain("Cc: equipe@exemplo.com.br\r\n");
    expect(gerarEml({ para: ["ana@exemplo.adv.br"], assunto: "A", texto: "B" })).not.toContain("Cc:");
  });

  it("o .eml abre como rascunho, com o título codificado", () => {
    const eml = gerarEml({ para: ["ana@exemplo.adv.br"], assunto: "Pretensão para acordo", texto: "Olá" });
    expect(eml).toContain("To: ana@exemplo.adv.br\r\n");
    expect(eml).toContain("X-Unsent: 1\r\n");
    expect(eml).toContain(`Subject: =?UTF-8?B?${Buffer.from("Pretensão para acordo").toString("base64")}?=`);
    expect(eml).toContain(Buffer.from("Olá").toString("base64"));
  });
});

describe("agrupamento por advogado", () => {
  it("a OAB identifica o advogado, com qualquer grafia", () => {
    expect(chaveDoAdvogado({ nome: "x", oab: "OAB/SP 100.001" })).toBe(chaveDoAdvogado({ nome: "y", oab: "SP100001" }));
    expect(chaveDoAdvogado({ nome: "Caio  Exemplo", oab: null })).toBe("nome:caio exemplo");
  });

  it("junta os processos que compartilham advogado, também por tabela", () => {
    const grupos = agruparPorAdvogado([linha("1", CNJ_A, [ANA]), linha("2", CNJ_B, [ANA, BIA]), linha("3", CNJ_C, [CAIO]), linha("4", "0000004-44.2024.5.15.0004", [])]);
    expect(grupos.map((grupo) => grupo.linhas.map((item) => item.processoId))).toEqual([["1", "2"], ["3"], ["4"]]);
    expect(grupos[0].emails).toEqual(["ana@exemplo.adv.br", "bia@exemplo.adv.br"]);
    expect(grupos[0].advogados.map((item) => item.nome)).toEqual(["Ana Exemplo", "Bia Exemplo"]);
    expect(grupos[2].advogados).toEqual([]);
  });

  it("o advogado sugerido pela leitura entra no grupo e leva as sugestões para confirmar", () => {
    const anaSugerida: Advogado = { ...ANA, emails: ["ana.outra@exemplo.adv.br"], sugestaoIds: ["s1"] };
    const grupos = agruparPorAdvogado([linha("1", CNJ_A, [ANA]), linha("2", CNJ_B, [anaSugerida]), linha("3", CNJ_C, [{ ...BIA, sugestaoIds: ["s2"] }])]);
    expect(grupos.map((grupo) => grupo.linhas.map((item) => item.processoId))).toEqual([["1", "2"], ["3"]]);
    expect(grupos[0].advogados[0].sugestaoIds).toEqual(["s1"]);
    expect(grupos[0].emails).toEqual(["ana@exemplo.adv.br", "ana.outra@exemplo.adv.br"]);
    expect(grupos[1].advogados[0].sugestaoIds).toEqual(["s2"]);
  });

  it("junta o cadastro com o que a leitura sugeriu, só do polo do reclamante e sem repetir", () => {
    const juntos = juntarAdvogados(
      [{ ...ANA }],
      [
        { sugestaoId: "s1", polo: "ativo", advogado: { nome: "Ana Exemplo", oab: "OAB/SP 100001", emails: ["ana@exemplo.adv.br"] } },
        { sugestaoId: "s2", polo: "ativo", advogado: BIA },
        { sugestaoId: "s3", polo: "passivo", advogado: CAIO },
        { sugestaoId: "s4", polo: "ativo", advogado: { ...BIA, emails: ["bia2@exemplo.adv.br"] } },
      ],
      "ativo"
    );
    expect(juntos.map((item) => item.nome)).toEqual(["Ana Exemplo", "Bia Exemplo"]);
    // Ana já está no cadastro: a sugestão repetida não volta para confirmar.
    expect(juntos[0].sugestaoIds).toBeUndefined();
    expect(juntos[1]).toMatchObject({ sugestaoIds: ["s2", "s4"], emails: ["bia@exemplo.adv.br", "bia2@exemplo.adv.br"] });
  });

  it("o mesmo advogado com empresas diferentes sai em e-mails separados", () => {
    const grupos = agruparPorAdvogado([linha("1", CNJ_A, [ANA], "Empresa Um Ltda"), linha("2", CNJ_B, [ANA], "Empresa Dois Ltda")]);
    expect(grupos).toHaveLength(2);
  });
});

describe("status", () => {
  it("o envio só tira do \"a enviar\"", () => {
    expect(statusAposEnvio("a_enviar")).toBe("enviado");
    expect(statusAposEnvio("proposta_recebida")).toBe("proposta_recebida");
  });
});

describe("planilha devolvida", () => {
  it("acha as colunas pelo cabeçalho e lê o valor máximo", () => {
    const { itens, avisos } = lerPlanilhaDeValores([
      ["Acordos trabalhistas"],
      [],
      ["Processo", "CI", "Valor máximo para acordo", "Observações"],
      [CNJ_A, "1", 15000, "pagamento em 3x"],
      [CNJ_B, "2", "R$ 8.500,50", null],
      [CNJ_C, "3", null, null],
      ["123", "4", 10, null],
      ["0000005-55.2024.5.15.0005", "5", "abc", null],
    ]);
    expect(itens).toEqual([
      { cnj: "00000011120245150001", valorMaximo: 15000, observacao: "pagamento em 3x" },
      { cnj: "00000022220245150002", valorMaximo: 8500.5, observacao: null },
    ]);
    expect(avisos).toHaveLength(2);
  });

  it("sem as colunas, explica o que precisa", () => {
    expect(() => lerPlanilhaDeValores([["A", "B"]])).toThrow(/Valor máximo/);
  });

  it("valor de célula", () => {
    expect(valorDaCelula(1234.567)).toBe(1234.57);
    expect(valorDaCelula("1.234,56")).toBe(1234.56);
    expect(valorDaCelula("")).toBeNull();
    expect(valorDaCelula("x")).toBeNaN();
  });
});

describe("conversa por e-mail", () => {
  const evento = (dados: Partial<EventoNegociacao>): EventoNegociacao => ({
    id: "e",
    tipo: "email_enviado",
    descricao: "",
    valor: null,
    para: [],
    cc: [],
    remetente: null,
    assunto: null,
    corpo: null,
    autor: null,
    quando: "2026-11-01T10:00:00Z",
    caixa: "caixa@exemplo.com.br",
    mensagemId: null,
    mensagemEm: null,
    ...dados,
  });

  it("só os e-mails, do mais antigo ao mais novo", () => {
    const conversa = conversaDosEventos([
      evento({ id: "3", tipo: "email_recebido", mensagemEm: "2026-11-03T10:00:00Z" }),
      evento({ id: "s", tipo: "status" }),
      evento({ id: "1", mensagemEm: "2026-11-01T10:00:00Z" }),
      evento({ id: "2", quando: "2026-11-02T10:00:00Z" }),
    ]);
    expect(conversa.map((item) => item.id)).toEqual(["1", "2", "3"]);
  });

  it("responder: o autor e o Para, sem a própria caixa; a cópia padrão entra no Cc", () => {
    const recebido = evento({ tipo: "email_recebido", remetente: "Ana@Exemplo.adv.br", para: ["caixa@exemplo.com.br", "bia@exemplo.adv.br"], cc: ["equipe@exemplo.com.br"] });
    expect(destinatariosDaResposta(recebido, "caixa@exemplo.com.br", ["equipe@exemplo.com.br", "bia@exemplo.adv.br"])).toEqual({
      para: ["ana@exemplo.adv.br", "bia@exemplo.adv.br"],
      cc: ["equipe@exemplo.com.br"],
    });
    const enviado = evento({ remetente: "caixa@exemplo.com.br", para: ["ana@exemplo.adv.br"] });
    expect(destinatariosDaResposta(enviado, "caixa@exemplo.com.br").para).toEqual(["ana@exemplo.adv.br"]);
  });

  it("assunto da resposta", () => {
    expect(assuntoDeResposta("Pretensão para acordo")).toBe("RE: Pretensão para acordo");
    expect(assuntoDeResposta("RES: Pretensão")).toBe("RES: Pretensão");
    expect(assuntoDeResposta("re: Pretensão")).toBe("re: Pretensão");
  });
});

describe("cópias do mesmo e-mail na conversa", () => {
  it("junta as cópias de Enviados e Caixa de Entrada pelo Message-ID", () => {
    const grupos = copiasDaMesmaMensagem([
      { id: "enviado-1", internetId: "<a@exemplo>" },
      { id: "entrada-1", internetId: "<a@exemplo>" },
      { id: "enviado-2", internetId: "<b@exemplo>" },
      { id: "sem-id", internetId: null },
    ]);
    expect(grupos.map((grupo) => grupo.map((item) => item.id))).toEqual([["enviado-1", "entrada-1"], ["enviado-2"], ["sem-id"]]);
  });
});

describe("imagem da assinatura", () => {
  const png = { nome: "assinatura.png", tipo: "image/png", base64: "iVBORw0KGgo=" };

  it("vai no fim do HTML, referida pelo Content-ID", () => {
    expect(htmlDoEmail("Olá", assinaturaDaImagem(png))).toContain(`src="cid:${CID_DA_ASSINATURA}"`);
    expect(htmlDoEmail("Olá", null)).not.toContain("cid:");
  });

  it("confere tipo e tamanho; null tira a imagem", () => {
    expect(conferirImagemDaAssinatura(null)).toBeNull();
    expect(conferirImagemDaAssinatura({ ...png, base64: `data:image/png;base64,${png.base64}` })).toEqual(png);
    expect(() => conferirImagemDaAssinatura({ ...png, tipo: "image/svg+xml" })).toThrow(/PNG, JPG ou GIF/);
    expect(() => conferirImagemDaAssinatura({ ...png, base64: "A".repeat(500_000) })).toThrow(/300 KB/);
  });

  it("o rascunho .eml leva a imagem junto do HTML (multipart/related)", () => {
    const eml = gerarEml({ para: ["advogado@exemplo.adv.br"], assunto: "Teste", texto: "Olá", assinatura: assinaturaDaImagem(png) });
    expect(eml).toContain("multipart/related");
    expect(eml).toContain(`Content-ID: <${CID_DA_ASSINATURA}>`);
    expect(eml).toContain(png.base64);
    expect(gerarEml({ para: ["advogado@exemplo.adv.br"], assunto: "Teste", texto: "Olá" })).not.toContain("multipart/related");
  });
});

describe("assinatura do Outlook", () => {
  it("tira o bloco id=Signature com as divs de dentro e os cids das imagens", () => {
    const html = `<html><body><div>Oi, teste</div><div id="Signature"><div><p>Fulana de Tal</p><img src="cid:signature_123@exemplo" onclick="x()"></div></div><div>fim</div></body></html>`;
    const achada = extrairAssinaturaDoHtml(html);
    expect(achada?.html).toBe('<div id="Signature"><div><p>Fulana de Tal</p><img src="cid:signature_123@exemplo"></div></div>');
    expect(achada?.cids).toEqual(["signature_123@exemplo"]);
  });

  it("sem o bloco, usa as imagens de assinatura (cid:signature_…)", () => {
    const achada = extrairAssinaturaDoHtml(`<p>Att,</p><p><img src="cid:signature_999" width="400"></p>`);
    expect(achada?.cids).toEqual(["signature_999"]);
    expect(extrairAssinaturaDoHtml("<p>Sem assinatura</p>")).toBeNull();
  });

  it("tira scripts do bloco", () => {
    const achada = extrairAssinaturaDoHtml(`<div id="Signature"><script>alert(1)</script><p>Nome</p></div>`);
    expect(achada?.html).toBe('<div id="Signature"><p>Nome</p></div>');
  });

  it("o texto da conversa sai sem os marcadores das imagens", () => {
    expect(textoSemImagens("Att,\n\n[signature_1234567890]\n\nDe: Fulana")).toBe("Att,\n\nDe: Fulana");
    expect(textoSemImagens("Logo [cid:image001.png@01DA] aqui")).toBe("Logo  aqui");
  });
});

describe("endereços sugeridos em Para e Cc", () => {
  it("os mais recentes primeiro, com o nome do advogado, sem a caixa que envia", () => {
    const contatos = contatosUsados(
      [
        { para: ["velho@exemplo.adv.br"], cc: ["equipe@exemplo.com.br"], remetente: "caixa@exemplo.com.br", quando: "2026-11-01T10:00:00Z" },
        { para: ["Novo@Exemplo.adv.br"], cc: [], remetente: "caixa@exemplo.com.br", quando: "2026-11-20T10:00:00Z" },
      ],
      [{ nome: "Ana Exemplo", emails: ["novo@exemplo.adv.br"] }, { nome: "Bia Exemplo", emails: ["bia@exemplo.adv.br"] }],
      ["caixa@exemplo.com.br"]
    );
    expect(contatos).toEqual([
      { email: "novo@exemplo.adv.br", nome: "Ana Exemplo" },
      { email: "velho@exemplo.adv.br", nome: null },
      { email: "equipe@exemplo.com.br", nome: null },
      { email: "bia@exemplo.adv.br", nome: "Bia Exemplo" },
    ]);
  });
});

describe("equipe sempre em cópia", () => {
  it("junta a equipe ao Cc, sem repetir e sem quem já está em Para", () => {
    expect(comCopiaObrigatoria(["advogado@exemplo.adv.br"], ["Outro@exemplo.adv.br", "equipe@exemplo.com.br"], ["equipe@exemplo.com.br"])).toEqual([
      "equipe@exemplo.com.br",
      "outro@exemplo.adv.br",
    ]);
    expect(comCopiaObrigatoria(["equipe@exemplo.com.br"], [], ["equipe@exemplo.com.br"])).toEqual([]);
    expect(comCopiaObrigatoria(["advogado@exemplo.adv.br"], [], [])).toEqual([]);
  });
});

describe("assinatura do Outlook em outros formatos", () => {
  it("Outlook do Mac: a imagem com \"signature\" no alt, só do que foi escrito (não da citação)", () => {
    const html = `<div>Oi, teste</div><div><img src="cid:A1B2@exemplo" alt="signature_1234567890"></div><div id="mail-editor-reference-message-container"><img src="cid:antiga@exemplo" alt="signature_000"></div>`;
    expect(extrairAssinaturaDoHtml(html)?.cids).toEqual(["A1B2@exemplo"]);
  });

  it("Outlook clássico: do marcador _MailAutoSig até a citação", () => {
    const html = `<p>Att,</p><p class="x"><a name="_MailAutoSig"><b>Fulana de Tal</b></a></p><p><img src="cid:image001.png@01DA"></p><div style="border:none;border-top:solid #E1E1E1 1.0pt">De: alguém</div>`;
    const achada = extrairAssinaturaDoHtml(html);
    expect(achada?.html).toContain("Fulana de Tal");
    expect(achada?.cids).toEqual(["image001.png@01DA"]);
  });

  it("sem marcação: as imagens depois do fecho; imagem antes do fecho não é assinatura", () => {
    expect(extrairAssinaturaDoHtml(`<p>Segue.</p><p>Atenciosamente,</p><p><img src="cid:image002.png@x"></p>`)?.cids).toEqual(["image002.png@x"]);
    expect(extrairAssinaturaDoHtml(`<p><img src="cid:print@x"></p><p>Obrigado</p>`)).toBeNull();
  });
});

describe("esteira de acordos", () => {
  it("cada status cai numa etapa", () => {
    expect(etapaDoAcordo("a_enviar")).toBe("preparar");
    expect(etapaDoAcordo("enviado")).toBe("aguardando");
    expect(["respondido", "proposta_recebida", "contraproposta"].map((status) => etapaDoAcordo(status as "respondido"))).toEqual(["negociando", "negociando", "negociando"]);
    expect(etapaDoAcordo("acordo_fechado")).toBe("encerrado");
    expect(etapaDoAcordo("sem_interesse")).toBe("encerrado");
  });

  it("negociação nova não está em acordos", () => {
    expect(negociacaoNova().emAcordos).toBe(false);
  });
});

describe("planilha devolvida pelo cliente", () => {
  it("a legenda do topo, que cita as duas colunas numa frase, não vira o cabeçalho", () => {
    const linhas = [
      ["Acordos trabalhistas — Bismarchi | Pires"],
      ['Gerada em 01/12/2026 · Preencha "Valor máximo para acordo" e devolva: a planilha volta ao sistema pelo número do processo.'],
      ["Processo", "CI", "Cliente", "Pedidos", "Valor máximo para acordo", "Observações"],
      [CNJ_A, "1", "Empresa", 3, "8.000,00", "ok"],
      [CNJ_B, "2", "Empresa", 1, "", ""],
    ];
    const { itens, avisos } = lerPlanilhaDeValores(linhas);
    expect(avisos).toEqual([]);
    expect(itens).toEqual([{ cnj: CNJ_A.replace(/\D/g, ""), valorMaximo: 8000, observacao: "ok" }]);
  });
});
