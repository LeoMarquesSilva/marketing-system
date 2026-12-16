import { describe, expect, it } from "vitest";
import { primeiroDiaNaVistagem } from "./agendamento";
import { calendarioDoPrazoNoTribunal } from "./dias-dos-tribunais";
import { criarCalendario } from "./dias-uteis";
import { fluxoParaOVios, fluxoPrevisto, prazoDosEmbargos } from "./fluxo-previsto";
import { montarFluxo, type BaseDaData, type RegraDePrazo, type TipoNaArvore } from "./fluxo-vios";

/**
 * Vale a data da vistagem (pedido de 16/12/2026, 1170657-12): a pessoa lê a publicação, escolhe os prazos e vista; a
 * Conferência revisa e manda ao robô. Todas as datas vão, tenha alguém mudado alguma ou não.
 */
const util = criarCalendario(["2026-12-25", "2027-01-01", "2027-01-25"]);
const uteis = (dias: number, negativo = false): RegraDePrazo => ({ dias, negativo, corridos: false });
const tipo = (nome: string, regraPrazo: RegraDePrazo | null, criacao: [number, BaseDaData][] = []): TipoNaArvore => ({
  nome,
  prazo: null,
  criacao: criacao.map(([id]) => id),
  conclusao: [],
  regraPrazo,
  baseDasFilhas: new Map(criacao),
});
// AGRAVO DE INSTRUMENTO e EMBARGOS DE DECLARAÇÃO da Cível, como lidos do VIOS em 14/12/2026.
const ARVORE = new Map<number, TipoNaArvore>([
  [291, tipo("AGRAVO DE INSTRUMENTO", uteis(12), [[321, "atual"], [314, "pai"], [313, "pai"], [19, "pai"], [414, "atual"], [83, "pai"]])],
  [19, tipo("EMBARGOS DE DECLARAÇÃO", uteis(2), [[321, "atual"], [314, "pai"], [313, "pai"], [739, "pai_base"], [412, "atual"]])],
  [739, tipo("ATUALIZAÇÃO DA SÍNTESE DO PROCESSO", uteis(0))],
  [321, tipo("1. CIÊNCIA DOS AGENDAMENTOS", uteis(0))],
  [314, tipo("2. REVISAR", uteis(1))],
  [313, tipo("3. PROTOCOLAR", uteis(2))],
  [414, tipo("INFORMAR CLIENTE + INTERESSE RECURSAL + GUIA", uteis(1))],
  [412, tipo("INFORMAR CLIENTE", uteis(1))],
  [83, tipo("PREPARO APELAÇÃO/RE/RESP/AI/REXT/RI", uteis(2, true))],
]);
const embargos = prazoDosEmbargos({ dataPublicacao: "2026-12-15", contagem: "uteis", ehDiaDePrazo: calendarioDoPrazoNoTribunal([], {}) }, "Cível");
const AGRAVO = { data: "2027-02-02", responsavel: "Raíssa Alni Minari", revisor: "Midian Barbosa da Silva" };
const prever = (hoje: string, diaDaVistagem: string | null = null) => fluxoPrevisto(AGRAVO, montarFluxo("291", ARVORE), util, { hoje, diaDaVistagem, embargos });
const SINTESE = ["EMBARGOS DE DECLARAÇÃO", "ATUALIZAÇÃO DA SÍNTESE DO PROCESSO"];

describe("todas as datas da vistagem vão ao robô", () => {
  it("1170657-12: ninguém mudou nada no fluxo, e a síntese vai com a data do Embargos (19/01), não com a do Agravo", () => {
    const doRobo = fluxoParaOVios(prever("2026-12-16", "2026-12-15"));
    expect(doRobo).toContainEqual({ caminho: SINTESE, data: "2027-01-19" });
    expect(doRobo).toContainEqual({ caminho: ["EMBARGOS DE DECLARAÇÃO"], data: "2027-01-19" });
    expect(doRobo).toContainEqual({ caminho: ["EMBARGOS DE DECLARAÇÃO", "3. PROTOCOLAR"], data: "2027-01-21" });
    // As do próprio Agravo, que o VIOS criaria iguais, também vão.
    expect(doRobo).toContainEqual({ caminho: ["2. REVISAR"], data: "2027-02-03" });
    expect(doRobo).toContainEqual({ caminho: ["3. PROTOCOLAR"], data: "2027-02-04" });
  });

  it("nenhuma data mostrada fica de fora, só a da Ciência do dia do lançamento", () => {
    const previstas = prever("2026-12-15");
    const enviadas = new Set(fluxoParaOVios(previstas).map((item) => item.caminho.join(" > ")));
    expect(previstas.filter((tarefa) => tarefa.data && !enviadas.has(tarefa.caminho.join(" > "))).map((tarefa) => tarefa.nome)).toEqual([
      "1. CIÊNCIA DOS AGENDAMENTOS",
      "1. CIÊNCIA DOS AGENDAMENTOS",
    ]);
  });
});

describe("a Conferência mandou noutro dia: fica a data vista na vistagem", () => {
  const informar = (hoje: string, dia: string | null) => prever(hoje, dia).find((tarefa) => tarefa.nome.startsWith("INFORMAR CLIENTE + INTERESSE"));

  it("vistada em 09/12 e enviada em 10/12: o INFORMAR CLIENTE fica em 10/12; o VIOS daria 11/12", () => {
    expect(informar("2026-12-09", "2026-12-09")).toMatchObject({ data: "2026-12-10", dataVios: "2026-12-10" });
    expect(informar("2026-12-09", "2026-12-09")?.ajustada).toBeUndefined();
    expect(informar("2026-12-10", "2026-12-09")).toMatchObject({ data: "2026-12-10", dataVios: "2026-12-11", ajustada: "vistagem" });
    expect(fluxoParaOVios(prever("2026-12-10", "2026-12-09"))).toContainEqual({ caminho: ["INFORMAR CLIENTE + INTERESSE RECURSAL + GUIA"], data: "2026-12-10" });
  });

  it("a data da vistagem que já passou vai hoje, nunca no passado", () => {
    expect(informar("2026-12-14", "2026-12-09")).toMatchObject({ data: "2026-12-14", ajustada: "hoje" });
  });

  it("a Ciência dos Agendamentos continua no dia do lançamento", () => {
    const ciencia = prever("2026-12-10", "2026-12-09").find((tarefa) => tarefa.nome === "1. CIÊNCIA DOS AGENDAMENTOS");
    expect(ciencia).toMatchObject({ data: "2026-12-10", dataVios: "2026-12-10" });
  });

  it("as que contam da tarefa, e não do lançamento, não mudam com o dia do envio", () => {
    const fixas = (hoje: string) => prever(hoje, "2026-12-15").filter((tarefa) => tarefa.data && tarefa.data > "2027-01-01").map((tarefa) => [tarefa.caminho.join(" > "), tarefa.data]);
    expect(fixas("2026-12-17")).toEqual(fixas("2026-12-15"));
  });
});

describe("o dia da vistagem", () => {
  it("às 18h ou depois, o dia útil seguinte; vistada de novo, a última", () => {
    expect(primeiroDiaNaVistagem({ vistadoEm: "2026-12-15T20:52:24Z" }, util)).toBe("2026-12-15");
    expect(primeiroDiaNaVistagem({ vistadoEm: "2026-12-15T21:30:00Z" }, util)).toBe("2026-12-16");
    expect(primeiroDiaNaVistagem({ vistadoEm: "2026-12-11T15:00:00Z", revistadoEm: "2026-12-14T15:00:00Z" }, util)).toBe("2026-12-14");
    expect(primeiroDiaNaVistagem({ vistadoEm: null, revistadoEm: null }, util)).toBeNull();
  });
});
