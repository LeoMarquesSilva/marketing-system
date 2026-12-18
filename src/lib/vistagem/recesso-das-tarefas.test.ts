import { describe, expect, it } from "vitest";
import { comInformarAntesDoEnviar, dataPadraoDaTarefa } from "./agendamento";
import { tarefasDaAbertura } from "./capa-abertura";
import { dataDaCienciaNaVistagem, dataDaCienciaNoEnvio } from "./ciencia-agendamentos";
import { criarCalendario, dataDaTarefaSemPrazo, datasDoPrazo, depoisDoRecesso } from "./dias-uteis";
import { esperadasDoFluxo } from "./fluxo-no-check";
import { dataSePassarDaFatal, fluxoParaOVios, fluxoPrevisto, prazoApertado } from "./fluxo-previsto";
import { montarFluxo, type BaseDaData, type RegraDePrazo, type TipoNaArvore } from "./fluxo-vios";
import type { DataDoFluxo, TarefaPrevista } from "./types";

/**
 * Regra geral do recesso (pedido de 16/12/2026, 0014458-18): de 20/12 a 04/01 conta como feriado em toda data de tarefa
 * que o Orquestra calcula (o escritório volta em 05/01; até 18/12/2026 ia a 06/01). A escolhida à mão vale como está.
 */
const util = criarCalendario(["2026-12-25", "2027-01-01"]);
const uteis = (dias: number, negativo = false): RegraDePrazo => ({ dias, negativo, corridos: false });
const corridos = (dias: number, negativo = false): RegraDePrazo => ({ dias, negativo, corridos: true });
const tipo = (nome: string, regraPrazo: RegraDePrazo | null, criacao: [number, BaseDaData][] = []): TipoNaArvore => ({
  nome,
  prazo: null,
  criacao: criacao.map(([id]) => id),
  conclusao: [],
  regraPrazo,
  baseDasFilhas: new Map(criacao),
});
const ARVORE = new Map<number, TipoNaArvore>([
  [202, tipo("AUDIÊNCIA UNA/INICIAL", uteis(0), [[417, "atual"], [418, "pai"], [414, "atual"], [321, "atual"], [260, "pai"]])],
  [417, tipo("HABILITAÇÃO PROCESSUAL", uteis(1), [[314, "pai"], [313, "pai"]])],
  [314, tipo("2. REVISAR", uteis(1))],
  [313, tipo("3. PROTOCOLAR", uteis(2))],
  [418, tipo("CONTESTAÇÃO", uteis(15, true), [[419, "pai"], [420, "pai"]])],
  [419, tipo("2. REVISAR", uteis(6))],
  [420, tipo("3. PROTOCOLAR", uteis(13))],
  [414, tipo("INFORMAR CLIENTE", uteis(1))],
  [321, tipo("1. CIÊNCIA DOS AGENDAMENTOS", uteis(0))],
  [260, tipo("CIÊNCIA ATA + ENVIAR RELATÓRIO", uteis(1))],
  [83, tipo("PREPARO", null, [[84, "pai"], [85, "atual"]])],
  [84, tipo("ENVIAR CUSTAS", corridos(5, true))],
  [85, tipo("COBRAR RETORNO", corridos(5))],
]);
const lancada = (hoje: string, data = "2027-05-24", datas: DataDoFluxo[] = [], id = "202") =>
  fluxoPrevisto({ data, responsavel: "Isadora", revisor: "Lorena" }, montarFluxo(id, ARVORE), util, { hoje, datas });
const dia = (previstas: TarefaPrevista[], ...caminho: string[]) => previstas.find((tarefa) => tarefa.caminho.join() === caminho.join())?.data;
const HAB = "HABILITAÇÃO PROCESSUAL";

describe("regra geral do recesso nas tarefas do fluxo", () => {
  it.each([
    ["2026-12-15", ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-16", "2026-12-15"]],
    ["2026-12-16", ["2026-12-17", "2026-12-18", "2027-01-05", "2026-12-17", "2026-12-16"]],
    ["2026-12-17", ["2026-12-18", "2027-01-05", "2027-01-06", "2026-12-18", "2026-12-17"]],
    ["2026-12-18", ["2027-01-05", "2027-01-06", "2027-01-07", "2027-01-05", "2026-12-18"]],
    ["2026-12-22", ["2027-01-05", "2027-01-06", "2027-01-07", "2027-01-05", "2027-01-05"]],
    ["2027-01-05", ["2027-01-06", "2027-01-07", "2027-01-08", "2027-01-06", "2027-01-05"]],
    ["2027-01-07", ["2027-01-08", "2027-01-11", "2027-01-12", "2027-01-08", "2027-01-07"]],
  ])("audiência lançada em %s", (hoje, esperadas) => {
    const previstas = lancada(hoje);
    expect([dia(previstas, HAB), dia(previstas, HAB, "2. REVISAR"), dia(previstas, HAB, "3. PROTOCOLAR"), dia(previstas, "INFORMAR CLIENTE"), dia(previstas, "1. CIÊNCIA DOS AGENDAMENTOS")]).toEqual(esperadas);
    // Toda data vai ao robô, mesmo sem o jurídico mudar nada no fluxo; a da Ciência, só quando não é a do lançamento.
    const doRobo = new Map(fluxoParaOVios(previstas).map((item) => [item.caminho.join(), item.data]));
    for (const { nome, caminho, data, dataVios } of previstas) expect(doRobo.get(caminho.join())).toBe(nome.includes("CIÊNCIA DOS") && data === dataVios ? undefined : data);
  });

  it("0014458-18: o VIOS daria 21/12 e o robô grava 05/01; nada mais muda", () => {
    const previstas = lancada("2026-12-16");
    expect(previstas.find((t) => t.caminho.join() === `${HAB},3. PROTOCOLAR`)).toMatchObject({ dataVios: "2026-12-21", data: "2027-01-05", ajustada: "recesso" });
    expect(fluxoParaOVios(previstas.filter((t) => t.data !== t.dataVios))).toEqual([{ caminho: [HAB, "3. PROTOCOLAR"], data: "2027-01-05" }]);
  });

  it("a conta para trás sai antes do recesso, e as filhas não passam da audiência", () => {
    const previstas = lancada("2026-12-16", "2027-01-21");
    // 15 dias úteis antes de 21/01: 16/12. O VIOS daria 30/12.
    expect(previstas.find((t) => t.caminho.join() === "CONTESTAÇÃO")).toMatchObject({ dataVios: "2026-12-30", data: "2026-12-16", ajustada: "recesso" });
    expect(dia(previstas, "CONTESTAÇÃO", "2. REVISAR")).toBe("2027-01-08");
    expect(dia(previstas, "CONTESTAÇÃO", "3. PROTOCOLAR")).toBe("2027-01-19");
    // 15 dias úteis antes de 20/01 dariam 15/12, já passado: vai para hoje.
    expect(dia(lancada("2026-12-16", "2027-01-20"), "CONTESTAÇÃO")).toBe("2026-12-16");
    expect(dia(lancada("2026-12-10", "2027-01-22"), "CONTESTAÇÃO")).toBe("2026-12-17");
    expect(dia(lancada("2026-12-10", "2027-01-27"), "CONTESTAÇÃO")).toBe("2027-01-06");
  });

  it("dias corridos: para trás, antes de 20/12; para a frente, 05/01", () => {
    const previstas = lancada("2026-12-16", "2027-01-08", [], "83");
    expect(dia(previstas, "ENVIAR CUSTAS")).toBe("2026-12-18");
    expect(dia(previstas, "COBRAR RETORNO")).toBe("2027-01-05");
  });

  it("a data escolhida à mão vale, mesmo no recesso", () => {
    const caminho = [HAB, "3. PROTOCOLAR"];
    const protocolar = lancada("2026-12-16", undefined, [{ caminho, data: "2026-12-22" }]).find((t) => t.caminho.join() === caminho.join());
    expect(protocolar).toMatchObject({ data: "2026-12-22", editada: true });
    expect(protocolar?.ajustada).toBeUndefined();
  });

  it("Check: o que foi lançado antes da regra é conferido com a data do VIOS; depois, com a que foi ao robô", () => {
    const previstas = lancada("2026-12-16");
    const doProtocolar = (enviadas: DataDoFluxo[]) => esperadasDoFluxo(previstas, enviadas).find((t) => t.caminho.join() === `${HAB},3. PROTOCOLAR`);
    expect(doProtocolar([])).toMatchObject({ data: "2026-12-21", dataPedida: false });
    expect(doProtocolar(fluxoParaOVios(previstas))).toMatchObject({ data: "2027-01-05", dataPedida: true });
  });
});

describe("regra geral do recesso no Enviar, Revisar e Protocolar", () => {
  it("a fatal logo depois do recesso conta para antes dele", () => {
    expect(datasDoPrazo("2027-01-05", util)).toEqual({ fatal: "2027-01-05", enviar: "2026-12-16", revisar: "2026-12-17", protocolar: "2026-12-18" });
    expect(datasDoPrazo("2027-01-07", util)).toEqual({ fatal: "2027-01-07", enviar: "2026-12-18", revisar: "2027-01-05", protocolar: "2027-01-06" });
    expect(datasDoPrazo("2027-01-21", util)).toEqual({ fatal: "2027-01-21", enviar: "2027-01-18", revisar: "2027-01-19", protocolar: "2027-01-20" });
    expect(datasDoPrazo("2027-01-21", util, { revisar: 5, protocolar: 10 })).toEqual({ fatal: "2027-01-21", enviar: "2027-01-06", revisar: "2027-01-13", protocolar: "2027-01-20" });
  });

  it("vistada no recesso: o Enviar vai para a volta, se couber antes da fatal", () => {
    expect(datasDoPrazo("2027-01-21", util, { revisar: 5, protocolar: 13 }, "2026-12-22")).toMatchObject({ enviar: "2027-01-05", protocolar: "2027-01-20", ajustada: true });
    expect(datasDoPrazo("2027-01-07", util, undefined, "2026-12-22")).toMatchObject({ enviar: "2027-01-05", protocolar: "2027-01-06", ajustada: true });
    // Prazo que vence dentro do recesso: não há volta, fica no recesso e antes da fatal.
    expect(datasDoPrazo("2026-12-29", util, undefined, "2026-12-22")).toMatchObject({ enviar: "2026-12-22", protocolar: "2026-12-22", ajustada: true });
    expect(datasDoPrazo("2027-01-05", util, undefined, "2026-12-22")).toMatchObject({ enviar: "2026-12-22", ajustada: true });
  });

  it("a trava da fatal não empurra o Protocolar para dentro do recesso", () => {
    expect(dataSePassarDaFatal("2027-01-05", "2026-12-16", util)).toBe("2026-12-18");
    expect(dataSePassarDaFatal("2026-12-29", "2026-12-22", util)).toBe("2026-12-28");
    expect(dataSePassarDaFatal("2026-12-22", "2026-12-22", util)).toBe("2026-12-22");
    expect(prazoApertado({ etiqueta: "PRAZO", dataFatal: "2027-01-05", data: "2026-12-16" }, null, util, "2026-12-01")).toBeNull();
  });
});

describe("regra geral do recesso nas datas que o tipo já traz", () => {
  it("Ciência NF, Verificar Renúncia, tarefa sem prazo, cadastro da pasta nova e Ciência dos Agendamentos", () => {
    expect(dataPadraoDaTarefa("CIÊNCIA NF", "2026-12-18", util)).toBe("2027-01-05");
    expect(dataPadraoDaTarefa("VERIFICAR RENÚNCIA", "2026-12-17", util, "Operações Legais")).toBe("2027-01-05");
    expect(dataPadraoDaTarefa("VERIFICAR RENÚNCIA", "2026-12-16", util, "Operações Legais")).toBe("2026-12-18");
    expect(dataDaTarefaSemPrazo("2026-12-21", "2026-12-18", util)).toBe("2027-01-05");
    expect(tarefasDaAbertura(null, "2026-12-18", util)[0].data).toBe("05/01/2027");
    expect(dataDaCienciaNaVistagem("2026-12-18", 10, util)).toBe("2026-12-18");
    expect(dataDaCienciaNaVistagem("2026-12-18", 19, util)).toBe("2027-01-05");
    expect(dataDaCienciaNoEnvio("1. CIÊNCIA DOS AGENDAMENTOS", "2026-12-18", "2026-12-21", util)).toBe("2027-01-05");
    expect(depoisDoRecesso("2026-12-18", util)).toBe("2026-12-18");
  });

  it("parcela: o Informar 5 dias úteis antes do Enviar, fora do recesso", () => {
    const fluxo = comInformarAntesDoEnviar([], "452", "2027-01-11", { ehDiaUtil: util, hoje: "2026-12-01" });
    expect(fluxo[0]?.data).toBe("2026-12-18");
  });
});
