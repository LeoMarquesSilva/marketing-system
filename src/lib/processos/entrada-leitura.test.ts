import { describe, expect, it } from "vitest";
import { blocosDaEntrada, chaveDoPrazo, chavesDoPrazo, prazosDaEntrada, sugestoesDaEntrada, type LeituraDeEntrada } from "./entrada-leitura";
import { criarConferidor } from "./sugestoes";

// Autos fictícios.
const PAGINAS = [
  "Petição inicial. EMPRESA FICTÍCIA LTDA. move ação de cobrança contra FULANO DE TAL.",
  "Decisão: Manifeste-se a ré sobre o laudo pericial no prazo de 15 dias. Intime-se.",
  "Certidão de publicação no DJEN em 10/11/2026.",
];

const VAZIA: LeituraDeEntrada = {
  classe: null,
  acao: { valor: null, pagina: null, trecho: null },
  objeto: { valor: null, pagina: null, trecho: null },
  contrario_principal: { valor: null, pagina: null, trecho: null },
  polo_cliente: null,
  pedido_bloqueio: { houve: null, detalhe: null, pagina: null, trecho: null },
  bens_penhorados: { valor: null, pagina: null, trecho: null },
  defesas_adotadas: { valor: null, pagina: null, trecho: null },
  ultima_movimentacao: { data: null, texto: null, pagina: null },
  renuncia: { comunicada: null, data: null, pagina: null, trecho: null },
  prazos: [],
};

describe("entrada-leitura", () => {
  it("lê o começo e o fim", () => {
    const blocos = [1, 2, 3, 4, 5].map((n) => ({ inicio: n, fim: n, paginas: 1, texto: `p${n}` }));
    expect(blocosDaEntrada(blocos).map((bloco) => bloco.inicio)).toEqual([1, 4, 5]);
    expect(blocosDaEntrada(blocos.slice(0, 3))).toHaveLength(3);
  });

  it("campos viram sugestões só quando mudam, com o trecho conferido", () => {
    const leitura: LeituraDeEntrada = {
      ...VAZIA,
      contrario_principal: { valor: "FULANO DE TAL", pagina: 1, trecho: "contra FULANO DE TAL" },
      renuncia: { comunicada: "nao", data: null, pagina: null, trecho: null },
    };
    const sugestoes = sugestoesDaEntrada(leitura, { contrario_principal: null }, criarConferidor(PAGINAS));
    expect(sugestoes.map((item) => item.campo)).toEqual(["contrario_principal", "renuncia_comunicada"]);
    expect(sugestoes[0]).toMatchObject({ trechoConferido: true, pagina: 1, chave: "entrada:contrario_principal:FULANO DE TAL" });
    expect(sugestoesDaEntrada(leitura, { contrario_principal: "FULANO DE TAL", renuncia_comunicada: "nao" }, criarConferidor(PAGINAS))).toHaveLength(0);
  });

  it("prazos: confere o trecho, tira repetidos e os que já existem", () => {
    const prazo = {
      ato: "Manifestar-se sobre o laudo",
      tarefa_vios: "MANIFESTAÇÃO",
      data_intimacao: "2026-11-10",
      forma_intimacao: "Publicação no DJEN",
      dias: 15,
      origem_dias: "decisao" as const,
      fundamento: "fixado na decisão",
      contagem: "uteis" as const,
      pagina: 3,
      trecho: "Manifeste-se a ré sobre o laudo pericial no prazo de 15 dias",
      sem_manifestacao: "Nada da ré depois da publicação.",
      confianca: "alta" as const,
    };
    const leitura: LeituraDeEntrada = { ...VAZIA, prazos: [prazo, { ...prazo }, { ...prazo, ato: "Pagar", data_intimacao: null }, { ...prazo, ato: "Juntar documentos", trecho: "texto que não existe nos autos" }] };
    const lidos = prazosDaEntrada(leitura, criarConferidor(PAGINAS), new Set());
    expect(lidos).toHaveLength(2);
    expect(lidos[0]).toMatchObject({ pagina: 2, trechoConferido: true, confianca: "alta", dias: 15, origemDias: "decisao" });
    expect(lidos[1]).toMatchObject({ trechoConferido: false, confianca: "baixa" });
    expect(prazosDaEntrada(leitura, criarConferidor(PAGINAS), new Set([chaveDoPrazo("2026-11-10", "Manifestar-se sobre o laudo")]))).toHaveLength(1);
  });

  it("uma intimação, um prazo: a mesma data e página com outras palavras não repete", () => {
    const prazo = {
      ato: "Constituir novo advogado",
      tarefa_vios: null,
      data_intimacao: "2026-11-10",
      forma_intimacao: "DJEN",
      dias: 5,
      contagem: "uteis" as const,
      origem_dias: "legal" as const,
      fundamento: null,
      pagina: 2,
      trecho: "Manifeste-se a ré sobre o laudo pericial no prazo de 15 dias",
      sem_manifestacao: "Nada depois.",
      confianca: "media" as const,
    };
    const leitura: LeituraDeEntrada = { ...VAZIA, prazos: [prazo, { ...prazo, ato: "Regularizar a representação processual", dias: 15 }] };
    expect(prazosDaEntrada(leitura, criarConferidor(PAGINAS), new Set())).toHaveLength(1);
    // Já sugerido (ou decidido) numa leitura anterior, com outro texto: não volta.
    expect(prazosDaEntrada(leitura, criarConferidor(PAGINAS), new Set(chavesDoPrazo("2026-11-10", "Outro texto qualquer", 2)))).toHaveLength(0);
  });
});
