import { describe, expect, it } from "vitest";
import {
  REGRAS_PADRAO,
  alertasDaRescisao,
  combinarRescisao,
  completarPelaInicial,
  demaisPedidos,
  enquadramentoDoParagrafo3,
  escopoDoProcesso,
  lerRegrasTriagem,
  numPjeDaPagina,
  proximoAtoDoProcesso,
  referenciaDaOrigem,
  rescisaoVazia,
  triarRescisao,
  type DadosRescisao,
  type EntradaTriagem,
  type OrigemRescisao,
} from "./rescisao-indireta";

const origem = (confianca: OrigemRescisao["confianca"] = "alta", pagina = 3): OrigemRescisao => ({ documentoId: "doc-1", numPje: null, pagina, trecho: "trecho", confianca });
const dados = (parcial: Partial<DadosRescisao>): DadosRescisao => ({ ...rescisaoVazia(), ...parcial });
const entrada = (parcial: Partial<DadosRescisao> | null, extra: Partial<EntradaTriagem> = {}): EntradaTriagem => ({
  dados: parcial ? dados(parcial) : null,
  origens: {},
  pedidosDaFicha: [],
  resultadoRiDaFicha: null,
  afastamentoEmCursoNaFicha: false,
  ...extra,
});

describe("enquadramento no §3º", () => {
  it("só d e g; alínea diversa; nenhuma", () => {
    expect(enquadramentoDoParagrafo3(["d"])).toBe("somente_dg");
    expect(enquadramentoDoParagrafo3(["d", "g"])).toBe("somente_dg");
    expect(enquadramentoDoParagrafo3(["b", "d"])).toBe("contem_diversa");
    expect(enquadramentoDoParagrafo3([])).toBe("nao_identificado");
  });
});

describe("Num. do PJe no rodapé", () => {
  it("acha o número do documento", () => {
    expect(numPjeDaPagina("Assinado eletronicamente por: Fulano\nNum. 123456789 - Pág. 2")).toBe("123456789");
    expect(numPjeDaPagina("Página 2 de 10")).toBeNull();
    expect(numPjeDaPagina(null)).toBeNull();
  });
});

describe("triagem", () => {
  const riDg = { pedidoRi: true, alineas: ["d" as const], situacaoDeclarada: "continua_trabalhando" as const, assedio: false, danoMoral: false, discriminacao: false, estabilidadeAlegada: false };

  it("verde: RI só em d/g e demais pedidos patrimoniais", () => {
    const t = triarRescisao(entrada(riDg, { pedidosDaFicha: ["Horas extras", "FGTS e multa de 40%", "Rescisão indireta"] }));
    expect(t.cor).toBe("verde");
    expect(t.enquadramento).toBe("somente_dg");
    expect(t.revisao).toEqual([]);
  });

  it("vermelho: estabilidade alegada, mesmo com RI em d/g", () => {
    const t = triarRescisao(entrada({ ...riDg, estabilidadeAlegada: true, estabilidadeTipos: ["cipa"] }));
    expect(t.cor).toBe("vermelho");
    expect(t.motivos[0]).toContain("CIPA");
  });

  it("vermelho: alegação de gestação sem pedido de estabilidade", () => {
    expect(triarRescisao(entrada({ ...riDg, alegacoesSaude: ["gestacao"] })).cor).toBe("vermelho");
  });

  it("vermelho: afastamento INSS em curso lançado na ficha", () => {
    expect(triarRescisao(entrada(riDg, { afastamentoEmCursoNaFicha: true })).cor).toBe("vermelho");
  });

  it("vermelho: RI procedente (a ficha prevalece) e tutela de RI deferida", () => {
    expect(triarRescisao(entrada(riDg, { resultadoRiDaFicha: "procedente" })).cor).toBe("vermelho");
    expect(triarRescisao(entrada({ ...riDg, tutelaDecisao: "deferida" })).cor).toBe("vermelho");
  });

  it("amarelo: assédio, dano moral ou discriminação (lido ou nos pedidos)", () => {
    expect(triarRescisao(entrada({ ...riDg, assedio: true })).cor).toBe("amarelo");
    expect(triarRescisao(entrada(riDg, { pedidosDaFicha: ["Danos morais"] })).cor).toBe("amarelo");
  });

  it("amarelo: alínea diversa de d/g e continua trabalhando", () => {
    const t = triarRescisao(entrada({ ...riDg, alineas: ["b", "d"] }));
    expect(t.cor).toBe("amarelo");
    expect(t.enquadramento).toBe("contem_diversa");
  });

  it("alínea diversa sem continuar trabalhando: sem cor, para revisar", () => {
    const t = triarRescisao(entrada({ ...riDg, alineas: ["b"], situacaoDeclarada: "afastou_se" }));
    expect(t.cor).toBe("sem_cor");
    expect(t.revisao.length).toBeGreaterThan(0);
  });

  it("sem pedido de RI e nada mais: sem cor", () => {
    const t = triarRescisao(entrada({ pedidoRi: false, assedio: false, danoMoral: false, discriminacao: false }));
    expect(t.cor).toBe("sem_cor");
    expect(t.revisao).toContain("Sem pedido de RI");
  });

  it("pedido não patrimonial tira do verde", () => {
    const t = triarRescisao(entrada(riDg, { pedidosDaFicha: ["Reintegração"] }));
    expect(t.cor).toBe("sem_cor");
    expect(t.revisao.join(" ")).toContain("Reintegração");
  });

  it("sem leitura nem ficha: não triado", () => {
    expect(triarRescisao(entrada(null)).cor).toBeNull();
  });

  it("regras desligadas na configuração", () => {
    const regras = lerRegrasTriagem({ vermelho: { tutelaDeferida: false }, amarelo: { assedioDanoMoralDiscriminacao: false } });
    expect(triarRescisao(entrada({ ...riDg, tutelaDecisao: "deferida" }), regras).cor).toBe("verde");
    expect(triarRescisao(entrada({ ...riDg, assedio: true }), regras).cor).toBe("verde");
    // Só gestante conta como estabilidade que dá vermelho.
    const soGestante = lerRegrasTriagem({ vermelho: { estabilidade: ["gestante"] } });
    expect(triarRescisao(entrada({ ...riDg, estabilidadeAlegada: true, estabilidadeTipos: ["cipa"] }), soGestante).cor).toBe("verde");
  });

  it("confiança e revisão: a menor confiança dos dados que decidiram; alínea inferida pede revisão", () => {
    const t = triarRescisao({ ...entrada({ ...riDg, alineasInferidas: true }), origens: { pedidoRi: origem("alta"), alineas: origem("baixa") } });
    expect(t.cor).toBe("verde");
    expect(t.confianca).toBe("baixa");
    expect(t.revisao).toEqual(expect.arrayContaining(["Confiança baixa na extração", "Alíneas inferidas pelos fatos (a inicial não indica)"]));
  });
});

describe("combinar leituras", () => {
  it("documento novo não apaga o que já se sabia; sim prevalece; listas somam", () => {
    const atual = { dados: dados({ pedidoRi: true, alineas: ["d"], assedio: false }), origens: { pedidoRi: origem() } };
    const nova = { dados: dados({ assedio: true, alineas: ["g"] }), origens: { assedio: origem("media", 40) } };
    const { dados: d, origens } = combinarRescisao(atual, nova);
    expect(d.pedidoRi).toBe(true);
    expect(d.alineas).toEqual(["d", "g"]);
    expect(d.assedio).toBe(true);
    expect(origens.assedio?.pagina).toBe(40);
  });

  it("campo corrigido à mão não muda", () => {
    const atual = { dados: dados({ assedio: false }), origens: {} };
    const { dados: d } = combinarRescisao(atual, { dados: dados({ assedio: true }), origens: {} }, ["assedio"]);
    expect(d.assedio).toBe(false);
  });

  it("RI julgada e tutela decidida viram mudança; a decisão mais alta prevalece", () => {
    const atual = { dados: dados({ resultadoRi: "nao_julgada", tutelaDecisao: "pendente" }), origens: {} };
    const { dados: d, mudancas } = combinarRescisao(atual, { dados: dados({ resultadoRi: "procedente", resultadoRiDecisao: "sentenca", tutelaDecisao: "indeferida" }), origens: {} });
    expect(d.resultadoRi).toBe("procedente");
    expect(mudancas.map((item) => item.campo).sort()).toEqual(["resultadoRi", "tutelaDecisao"]);
    // Reler a sentença depois do acórdão não volta o resultado.
    const depois = combinarRescisao(
      { dados: dados({ resultadoRi: "improcedente", resultadoRiDecisao: "acordao" }), origens: {} },
      { dados: dados({ resultadoRi: "procedente", resultadoRiDecisao: "sentenca" }), origens: {} }
    );
    expect(depois.dados.resultadoRi).toBe("improcedente");
    expect(depois.mudancas).toEqual([]);
  });

  it("primeira leitura não gera alerta; a fase só avança; pendente não desfaz a decisão", () => {
    expect(combinarRescisao(null, { dados: dados({ resultadoRi: "procedente" }), origens: {} }).mudancas).toEqual([]);
    const { dados: d } = combinarRescisao(
      { dados: dados({ fase: "recurso", tutelaDecisao: "deferida" }), origens: {} },
      { dados: dados({ fase: "instrucao", tutelaDecisao: "pendente" }), origens: {} }
    );
    expect(d.fase).toBe("recurso");
    expect(d.tutelaDecisao).toBe("deferida");
  });

  it("a inicial lida permite afirmar o \"não\"", () => {
    const { dados: d, origens } = completarPelaInicial(dados({ pedidoRi: true }), origem("alta", 1));
    expect(d.assedio).toBe(false);
    expect(d.situacaoDeclarada).toBe("nao_informa");
    expect(origens.assedio?.confianca).toBe("media");
    expect(completarPelaInicial(dados({}), null).dados.assedio).toBeNull();
  });
});

describe("alertas", () => {
  const hoje = "2026-12-01";
  it("RI julgada nos últimos 7 dias e audiência nos próximos 7", () => {
    const eventos = [
      { campo: "resultadoRi", de: null, para: "procedente", em: "2026-11-28T10:00:00Z" },
      { campo: "tutelaDecisao", de: "pendente", para: "deferida", em: "2026-11-01T10:00:00Z" },
    ];
    const proximo = proximoAtoDoProcesso({ data: "2026-12-05", descricao: "Audiência de instrução" }, null, hoje);
    const alertas = alertasDaRescisao(eventos, proximo, hoje, REGRAS_PADRAO);
    expect(alertas.map((item) => item.tipo)).toEqual(["ri_julgada", "audiencia"]);
    expect(alertas[1].texto).toContain("05/12/2026");
  });

  it("a Pauta prevalece; ato lido nos autos que já passou não conta", () => {
    expect(proximoAtoDoProcesso(null, dados({ proximoAtoData: "2026-11-20" }), hoje)).toBeNull();
    expect(proximoAtoDoProcesso(null, dados({ proximoAtoData: "2027-01-20", proximoAtoDescricao: "Perícia" }), hoje)?.origem).toBe("autos");
    expect(alertasDaRescisao([], proximoAtoDoProcesso(null, dados({ proximoAtoData: "2027-01-20" }), hoje), hoje)).toEqual([]);
  });
});

describe("relatório", () => {
  it("G e H: lista padronizada e quantidade além da RI", () => {
    const { lista, quantidade } = demaisPedidos(
      ["Rescisão indireta", "Horas extras", "Intervalo intrajornada", "Intervalo interjornada", "Multa do art. 477 da CLT", "Justiça gratuita", "PLR", "Doença ocupacional ou acidente de trabalho"],
      ["acidente"]
    );
    expect(lista).toBe("horas extras; intervalo; multa 467/477; outros: plr; acidente de trabalho");
    expect(quantidade).toBe(6);
    expect(demaisPedidos([]).lista).toBeNull();
  });

  it("escopo: ativo, ação trabalhista, sem demissão, cargo fora da lista e admissão preenchida", () => {
    const base = { encerrado: false, acao: "AÇÃO TRABALHISTA - RITO ORDINÁRIO", dataTermino: null, cargo: "Atendente", dataAdmissao: "2020-01-02" };
    expect(escopoDoProcesso(base)).toEqual({ noEscopo: true, motivo: null });
    const fora = escopoDoProcesso({ ...base, cargo: "TERCEIRO", dataAdmissao: null });
    expect(fora.noEscopo).toBe(false);
    expect(fora.motivo).toContain("Cargo fora do escopo");
    expect(fora.motivo).toContain("admissão vazia");
    expect(escopoDoProcesso({ ...base, acao: "Carta precatória" }).noEscopo).toBe(false);
  });

  it("Q: Num. do PJe, ou o documento e a página", () => {
    expect(referenciaDaOrigem({ ...origem(), numPje: "123456789", pagina: 4 }, null)).toBe("Num. 123456789, p. 4");
    expect(referenciaDaOrigem(origem("alta", 7), { nome: "Autos completos", data: "2026-10-01T12:00:00Z" })).toBe("Autos completos de 01/10/2026, p. 7");
    expect(referenciaDaOrigem(undefined, null)).toBeNull();
  });
});
