import { describe, expect, it } from "vitest";
import type { Acordo } from "./acordos";
import type { Andamento } from "./andamentos";
import {
  cortarSecoes,
  cortarTexto,
  historicoParaModelo,
  instrucoesDaFenix,
  intervaloDePaginas,
  montarContexto,
  numerarDocumentos,
  resumirItem,
  secaoDoCadastro,
  secaoDosAndamentos,
  separarCitacoes,
  sugestoesDePergunta,
  tituloDaConversa,
  type DadosDoContexto,
  type DocumentoDaFenix,
} from "./fenix";
import type { Parte } from "./types";

// Dados inventados: nada de processo, pessoa ou empresa real.
function parte(dados: Partial<Parte> & Pick<Parte, "id" | "nome">): Parte {
  return { polo: "passivo", papel: "parte", vinculo: null, devedor: false, referenteA: null, origem: "vios", pessoaId: `p-${dados.id}`, documento: null, oab: null, observacao: null, enderecos: [], contatos: [], ...dados };
}

const DOCS: DocumentoDaFenix[] = [
  { id: "doc-a", numero: 1, nome: "autos-parte-1.pdf", paginas: 120, leitura: "lida", pesquisavel: true, arquivoRemovido: false },
  { id: "doc-b", numero: 2, nome: "autos-parte-2.pdf", paginas: 40, leitura: "sem_texto", pesquisavel: true, arquivoRemovido: false },
];

function dados(extra: Partial<DadosDoContexto> = {}): DadosDoContexto {
  return {
    valores: {
      cnj: "0000000-00.2000.5.00.0000",
      area: "Trabalhista",
      cliente: "Empresa Exemplo Ltda.",
      data_admissao: "2018-02-01",
      salario: 2500,
      valor_contrato_credito: null,
      contrato_credito: "Contrato que não deve aparecer no trabalhista",
      sintese: "Reclamação por adicional de insalubridade.",
    },
    partes: [parte({ id: "1", nome: "Fulano de Tal", polo: "ativo" }), parte({ id: "2", nome: "Beltrana Advogada", polo: "ativo", papel: "advogado", oab: "SP000000" })],
    andamentos: [],
    trabalhista: true,
    itensTrabalhistas: {
      afastamentos: [],
      pedidos: [
        {
          id: "ped-1",
          origem: "autos",
          documentoId: "doc-a",
          pagina: 12,
          criadoPorNome: null,
          pedido: "Adicional de insalubridade",
          valorPedido: 15000,
          resultadoSentenca: "em_parte",
          resultadoAcordao: null,
          resultadoRr: null,
          detalhe: null,
          prescricao: null,
          prescricaoMarco: null,
        },
      ],
    },
    recCredito: null,
    acordos: [],
    negociacao: null,
    documentos: DOCS,
    hoje: "2026-12-01",
    ...extra,
  };
}

describe("cortarTexto", () => {
  it("devolve o texto inteiro quando cabe", () => {
    expect(cortarTexto("curto", 100)).toBe("curto");
  });

  it("corta no fim de linha, respeita o máximo e avisa quanto ficou de fora", () => {
    const texto = Array.from({ length: 50 }, (_, i) => `linha ${i} com algum conteúdo`).join("\n");
    const cortado = cortarTexto(texto, 300);
    expect(cortado.length).toBeLessThanOrEqual(300);
    expect(cortado).toMatch(/\[… cortado: mais \d+ caracteres\]$/);
    expect(cortado.split("\n").slice(0, -1).every((linha) => /^linha \d+ com algum conteúdo$/.test(linha))).toBe(true);
  });
});

describe("cortarSecoes", () => {
  it("mantém a ordem e deixa as prioritárias inteiras", () => {
    const resultado = cortarSecoes(
      [
        { titulo: "A", texto: "x".repeat(2000), prioridade: 3 },
        { titulo: "B", texto: "importante", prioridade: 1 },
      ],
      1000
    );
    expect(resultado.indexOf("## A")).toBeLessThan(resultado.indexOf("## B"));
    expect(resultado).toContain("## B\nimportante");
    expect(resultado).toContain("cortado");
    expect(resultado.length).toBeLessThanOrEqual(1000);
  });

  it("seção sem espaço vira só o aviso; seção vazia não entra", () => {
    const resultado = cortarSecoes(
      [
        { titulo: "Grande", texto: "y".repeat(900), prioridade: 1 },
        { titulo: "Menor", texto: "z".repeat(500), prioridade: 2 },
        { titulo: "Vazia", texto: "   ", prioridade: 1 },
      ],
      1000
    );
    expect(resultado).toContain("## Menor\n[fora do contexto por tamanho]");
    expect(resultado).not.toContain("Vazia");
  });
});

describe("montarContexto", () => {
  it("traz cadastro, partes, síntese, pedidos com a página e os autos, sem os campos da Rec. Crédito", () => {
    const contexto = montarContexto(dados());
    expect(contexto).toContain("Empresa Exemplo Ltda.");
    expect(contexto).toContain("Data de admissão: 01/02/2018");
    expect(contexto).toContain("Fulano de Tal");
    expect(contexto).toContain("OAB SP000000");
    expect(contexto).toContain("Reclamação por adicional de insalubridade.");
    expect(contexto).toContain("Adicional de insalubridade: valor pedido R$");
    expect(contexto).toContain("sentença: Deferido em parte");
    expect(contexto).toContain("[doc 1, p. 12]");
    expect(contexto).toContain("doc 2: autos-parte-2.pdf");
    expect(contexto).not.toContain("Contrato que não deve aparecer");
  });

  it("na Rec. Crédito mostra os itens da carteira e não os campos trabalhistas", () => {
    const contexto = montarContexto(
      dados({
        trabalhista: false,
        valores: { area: "Recuperação de Crédito", data_admissao: "2018-02-01", contrato_credito: "Duplicatas de exemplo" },
        itensTrabalhistas: null,
        recCredito: {
          titulos: [],
          citacoes: [{ id: "c1", origem: "autos", documentoId: "doc-a", pagina: 30, criadoPorNome: null, endereco: "Rua Exemplo, 1", tentativaEm: "2025-05-10", meio: "ar", resultado: "negativa", observacao: null }],
          pedidos: [],
          lancamentos: [],
        },
      })
    );
    expect(contexto).toContain("Duplicatas de exemplo");
    expect(contexto).not.toContain("Data de admissão");
    expect(contexto).toContain("Tentativas de citação");
    expect(contexto).toContain("tentativa em: 10/05/2025; meio: ar; resultado: negativa [doc 1, p. 30]");
  });

  it("respeita o limite cortando a linha do tempo antes do cadastro", () => {
    const andamentos: Andamento[] = Array.from({ length: 60 }, (_, i) => ({
      id: `a${i}`,
      quando: `2025-01-${String((i % 28) + 1).padStart(2, "0")}T00:00:00Z`,
      fonte: "datajud",
      titulo: `Movimento de exemplo número ${i} com bastante texto para ocupar espaço`,
      detalhe: "detalhe ".repeat(30),
      grau: "G1",
    }));
    const contexto = montarContexto(dados({ andamentos }), 4000);
    expect(contexto.length).toBeLessThanOrEqual(4000);
    expect(contexto).toContain("Empresa Exemplo Ltda.");
    expect(contexto).toMatch(/Linha do tempo[\s\S]*(cortado|fora do contexto)/);
  });

  it("acordo e negociação entram com valores e parcelas", () => {
    const acordo: Acordo = {
      id: "ac1",
      processoId: "p1",
      posicao: "paga",
      celebradoEm: "2026-03-01",
      homologadoEm: null,
      valorTotal: 9000,
      multaPercentual: 50,
      situacao: "vigente",
      descumpridoEm: null,
      observacao: null,
      origem: "manual",
      documentoId: null,
      pagina: null,
      criadoPorNome: null,
      parcelas: [
        { id: "x1", numero: 1, vencimento: "2026-04-01", valor: 3000, pagoEm: "2026-04-01", valorPago: 3000, observacao: null, origem: "manual", documentoId: null, pagina: null },
        { id: "x2", numero: 2, vencimento: "2026-05-01", valor: 3000, pagoEm: null, valorPago: null, observacao: null, origem: "manual", documentoId: null, pagina: null },
        { id: "x3", numero: 3, vencimento: "2027-01-01", valor: 3000, pagoEm: null, valorPago: null, observacao: null, origem: "manual", documentoId: null, pagina: null },
      ],
    };
    const contexto = montarContexto(dados({ acordos: [acordo] }));
    expect(contexto).toContain("o cliente paga");
    expect(contexto).toContain("parcelas: 3 (1 pagas, 1 vencidas sem pagamento)");
  });
});

describe("secaoDoCadastro e secaoDosAndamentos", () => {
  it("cadastro só com o que está preenchido", () => {
    const texto = secaoDoCadastro({ cnj: "0000000-00.2000.8.26.0000", fase: null }, false);
    expect(texto).toContain("N.º CNJ: 0000000-00.2000.8.26.0000");
    expect(texto).not.toContain("Fase");
  });

  it("andamentos do mais recente para o mais antigo", () => {
    const texto = secaoDosAndamentos([
      { id: "1", quando: "2024-01-01T00:00:00Z", fonte: "vios", titulo: "Antigo", detalhe: null, grau: null },
      { id: "2", quando: "2025-06-10T00:00:00Z", fonte: "jusbr", titulo: "Recente", detalhe: null, grau: "G1" },
    ]);
    expect(texto.indexOf("Recente")).toBeLessThan(texto.indexOf("Antigo"));
    expect(texto).toContain("10/06/2025 · Tribunal (Jus.br) (G1) · Recente");
  });
});

describe("resumirItem", () => {
  it("ignora identificadores, formata valor e data e cita a página", () => {
    expect(resumirItem({ id: "t1", tipo: "Duplicata", numero: "123", valor: 1500.5, vencimento: "2024-03-15", documentoId: "doc-b", pagina: 4, origem: "autos" }, DOCS)).toBe(
      "tipo: Duplicata; número: 123; valor: R$ 1.500,50; vencimento: 15/03/2024 [doc 2, p. 4]"
    );
  });
});

describe("numerarDocumentos e intervaloDePaginas", () => {
  it("numera do mais antigo para o mais novo", () => {
    const numerados = numerarDocumentos([
      { id: "b", nome: "novo.pdf", paginas: 1, leitura: "lida", criadoEm: "2026-02-01T00:00:00Z", pesquisavel: true, arquivoRemovido: false },
      { id: "a", nome: "velho.pdf", paginas: 1, leitura: "lida", criadoEm: "2026-01-01T00:00:00Z", pesquisavel: true, arquivoRemovido: false },
    ]);
    expect(numerados.map((doc) => [doc.numero, doc.nome])).toEqual([
      [1, "velho.pdf"],
      [2, "novo.pdf"],
    ]);
  });

  it("limita a leitura a 8 páginas e ao fim do documento", () => {
    expect(intervaloDePaginas(10, 50, 100)).toEqual({ de: 10, ate: 17 });
    expect(intervaloDePaginas(98, 120, 100)).toEqual({ de: 98, ate: 100 });
    expect(intervaloDePaginas(5, null, 100)).toEqual({ de: 5, ate: 5 });
    expect(intervaloDePaginas(7, 3, null)).toEqual({ de: 7, ate: 7 });
    expect(intervaloDePaginas(0, 2, 10)).toEqual({ de: 1, ate: 2 });
  });
});

describe("historicoParaModelo", () => {
  it("fica com as últimas mensagens que cabem e começa numa pergunta", () => {
    const mensagens = [
      { papel: "user" as const, texto: "a".repeat(50) },
      { papel: "assistant" as const, texto: "b".repeat(50) },
      { papel: "user" as const, texto: "c".repeat(50) },
      { papel: "assistant" as const, texto: "d".repeat(50) },
      { papel: "user" as const, texto: "pergunta nova" },
    ];
    const historico = historicoParaModelo(mensagens, 130);
    expect(historico[0].role).toBe("user");
    expect(historico[historico.length - 1]).toEqual({ role: "user", content: "pergunta nova" });
    expect(historico.map((item) => item.content.length).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(130);
  });

  it("a pergunta atual sempre entra, cortada se for maior que o limite", () => {
    const historico = historicoParaModelo([{ papel: "user", texto: "x".repeat(500) }], 200);
    expect(historico).toHaveLength(1);
    expect(historico[0].content.length).toBeLessThanOrEqual(200);
  });

  it("respeita o máximo de mensagens", () => {
    const mensagens = Array.from({ length: 30 }, (_, i) => ({ papel: (i % 2 ? "assistant" : "user") as "user" | "assistant", texto: `m${i}` }));
    expect(historicoParaModelo(mensagens, 10_000, 6).length).toBeLessThanOrEqual(6);
  });
});

describe("separarCitacoes", () => {
  it("reconhece página, intervalo, várias referências e a ficha", () => {
    const trechos = separarCitacoes("A sentença deferiu em parte [doc 1, p. 15]. O laudo [doc 2, pp. 30-32; doc 1, p. 7] e a admissão [ficha].");
    const citacoes = trechos.filter((trecho) => trecho.tipo === "citacao");
    expect(citacoes).toHaveLength(3);
    expect(citacoes[0]).toMatchObject({ citacoes: [{ documento: 1, pagina: 15, ate: null }], ficha: false });
    expect(citacoes[1]).toMatchObject({
      citacoes: [
        { documento: 2, pagina: 30, ate: 32 },
        { documento: 1, pagina: 7, ate: null },
      ],
    });
    expect(citacoes[2]).toMatchObject({ citacoes: [], ficha: true });
    expect(trechos.map((trecho) => (trecho.tipo === "texto" ? trecho.texto : trecho.original)).join("")).toBe(
      "A sentença deferiu em parte [doc 1, p. 15]. O laudo [doc 2, pp. 30-32; doc 1, p. 7] e a admissão [ficha]."
    );
  });

  it("várias páginas do mesmo documento numa citação", () => {
    const [citacao] = separarCitacoes("A inicial [doc 1, p. 2, 6–7 e 9] pede rescisão.").filter((trecho) => trecho.tipo === "citacao");
    expect(citacao).toMatchObject({
      citacoes: [
        { documento: 1, pagina: 2, ate: null },
        { documento: 1, pagina: 6, ate: 7 },
        { documento: 1, pagina: 9, ate: null },
      ],
      ficha: false,
    });
    const [mista] = separarCitacoes("[ficha; doc 2, pág. 4]").filter((trecho) => trecho.tipo === "citacao");
    expect(mista).toMatchObject({ citacoes: [{ documento: 2, pagina: 4, ate: null }], ficha: true });
  });

  it("colchete que não é citação fica no texto", () => {
    const frase = "Valor [aproximado] e [doc 3] sem página, [2, 3] sem documento e [doc 1, p. 2 e outros].";
    expect(separarCitacoes(frase)).toEqual([{ tipo: "texto", texto: frase }]);
  });
});

describe("instruções, sugestões e título", () => {
  it("exige citação e não inventar, com a área certa", () => {
    const trabalhista = instrucoesDaFenix({ trabalhista: true, hoje: "2026-12-01" });
    expect(trabalhista).toContain("[doc N, p. X]");
    expect(trabalhista).toContain("Não encontrei nos autos");
    expect(trabalhista).toContain("reclamada");
    expect(trabalhista).toContain("01/12/2026");
    expect(instrucoesDaFenix({ trabalhista: false, hoje: "2026-12-01" })).toContain("credor");
  });

  it("sugestões por área", () => {
    expect(sugestoesDePergunta(true)).toContain("Há prescrição a alegar?");
    expect(sugestoesDePergunta(false)).toContain("Bens localizados?");
  });

  it("título numa linha e curto", () => {
    expect(tituloDaConversa("  Qual o risco\n real?  ")).toBe("Qual o risco real?");
    expect(tituloDaConversa("x".repeat(200))).toHaveLength(80);
    expect(tituloDaConversa("   ")).toBe("Conversa");
  });
});
