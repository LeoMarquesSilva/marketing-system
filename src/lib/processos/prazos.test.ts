import { describe, expect, it } from "vitest";
import { calendarioDoPrazoNoTribunal } from "@/lib/vistagem/dias-dos-tribunais";
import { criarCalendario } from "@/lib/vistagem/dias-uteis";
import { CADEIA_PADRAO } from "@/lib/vistagem/fluxo-vios";
import { calcularPrazo, faixaDoPrazo, observacaoDaTarefa, textoDoMotivo } from "./prazos";
import { MAX_OBSERVACAO } from "@/lib/vistagem/agendamento";

const FERIADOS = ["2026-11-02", "2026-11-15", "2026-11-20", "2026-12-25", "2027-01-01"];
const NOMES = { "2026-11-20": "Dia da Consciência Negra", "2026-11-02": "Finados" };
const ehDiaUtil = criarCalendario(FERIADOS);

describe("calcularPrazo", () => {
  it("15 dias úteis pulando o feriado, com o fluxo padrão do VIOS", () => {
    const prazo = calcularPrazo({
      dataIntimacao: "2026-11-10",
      dias: 15,
      contagem: "uteis",
      ehDiaDePrazo: calendarioDoPrazoNoTribunal(FERIADOS, {}),
      ehDiaUtil,
      nomesDosFeriados: NOMES,
      cadeia: CADEIA_PADRAO,
      tarefa: "MANIFESTAÇÃO",
      hoje: "2026-11-12",
    });
    expect(prazo).toMatchObject({ inicio: "2026-11-11", fatal: "2026-12-02", enviar: "2026-11-27", revisar: "2026-11-30", protocolar: "2026-12-01", ajustada: false, faixa: "em_curso" });
    expect(prazo.naoContaram).toEqual([{ data: "2026-11-20", motivo: "Dia da Consciência Negra" }]);
    expect(prazo.explicacao.join(" ")).toMatch(/Fluxo do VIOS \(MANIFESTAÇÃO\): Enviar 27\/11\/2026, Revisar 30\/11\/2026, Protocolar 01\/12\/2026/);
  });

  it("dia sem expediente do tribunal não conta", () => {
    const semExpediente = { "2026-11-16": "Ponto facultativo: sem expediente no TJXX" };
    const prazo = calcularPrazo({
      dataIntimacao: "2026-11-10",
      dias: 15,
      contagem: "uteis",
      ehDiaDePrazo: calendarioDoPrazoNoTribunal(FERIADOS, semExpediente),
      ehDiaUtil,
      semExpediente,
      cadeia: CADEIA_PADRAO,
      hoje: "2026-11-12",
    });
    expect(prazo.fatal).toBe("2026-12-03");
    expect(prazo.naoContaram.map((dia) => dia.data)).toEqual(["2026-11-16", "2026-11-20"]);
  });

  it("dias corridos que vencem no recesso passam para 21/01", () => {
    const prazo = calcularPrazo({
      dataIntimacao: "2026-12-04",
      dias: 15,
      contagem: "corridos",
      ehDiaDePrazo: calendarioDoPrazoNoTribunal(FERIADOS, {}),
      ehDiaUtil,
      cadeia: CADEIA_PADRAO,
      hoje: "2026-12-04",
    });
    expect(prazo.fatal).toBe("2027-01-21");
    expect(prazo.vencimentoAdiadoDe).toBe("2026-12-21");
    expect(prazo.explicacao.join(" ")).toMatch(/próximo dia útil/);
  });

  it("prazo curto: Enviar hoje e o resto apertado; fatal passada: vencido", () => {
    const curto = calcularPrazo({ dataIntimacao: "2026-11-10", dias: 5, contagem: "uteis", ehDiaDePrazo: calendarioDoPrazoNoTribunal(FERIADOS, {}), ehDiaUtil, cadeia: CADEIA_PADRAO, hoje: "2026-11-16" });
    expect(curto).toMatchObject({ fatal: "2026-11-17", enviar: "2026-11-16", ajustada: true, faixa: "ate_5_dias" });
    const vencido = calcularPrazo({ dataIntimacao: "2026-10-01", dias: 5, contagem: "uteis", ehDiaDePrazo: calendarioDoPrazoNoTribunal(FERIADOS, {}), ehDiaUtil, cadeia: null, hoje: "2026-11-16" });
    expect(vencido.faixa).toBe("vencido");
    expect(vencido.explicacao.at(-1)).toMatch(/já passou/);
  });

  it("faixa", () => {
    expect(faixaDoPrazo("2026-11-20", "2026-11-16", ehDiaUtil)).toBe("ate_5_dias");
    expect(faixaDoPrazo("2026-12-20", "2026-11-16", ehDiaUtil)).toBe("em_curso");
  });
});

describe("motivo", () => {
  it("explica de onde veio o prazo", () => {
    const motivo = {
      ato: "manifestar-se sobre o laudo",
      dataIntimacao: "2026-11-10",
      formaIntimacao: "Intimação pelo DJEN",
      documento: "Decisão",
      pagina: 120,
      trecho: "Manifestem-se as partes sobre o laudo em 15 dias.",
      semManifestacao: "não há petição do cliente depois da intimação.",
      dias: 15,
      origemDias: "decisao" as const,
    };
    expect(textoDoMotivo(motivo)).toEqual([
      "Intimação pelo DJEN em 10/11/2026 (Decisão, p. 120) para: manifestar-se sobre o laudo.",
      'Trecho: "Manifestem-se as partes sobre o laudo em 15 dias."',
      "Em curso porque: não há petição do cliente depois da intimação.",
      "Dias: 15, fixado na decisão.",
    ]);
    expect(observacaoDaTarefa("Entrada do cliente (ORQESTRAI)", motivo, { explicacao: ["Data fatal: 02/12/2026."] }).split("\n")).toHaveLength(6);
  });

  it("a observação não passa do limite da vistagem, que recusaria a tarefa no envio", () => {
    const longo = observacaoDaTarefa(null, { ato: "Contestar", dataIntimacao: "2026-11-10", trecho: "palavra ".repeat(600) }, { explicacao: ["Data fatal: 02/12/2026."] });
    expect(longo.length).toBeLessThanOrEqual(MAX_OBSERVACAO);
    expect(longo).toMatch(/^Intimação em 10\/11\/2026 para: Contestar\./);
  });

  it("sem data da intimação, diz que foi lido nos autos", () => {
    expect(textoDoMotivo({ ato: "Juntar a procuração", dataIntimacao: null, pagina: 4 })).toEqual(["Lido nos autos (p. 4): Juntar a procuração."]);
  });
});
