import { describe, expect, it } from "vitest";
import {
  comunicacaoDaApi,
  compararDjenKurier,
  diaAnterior,
  diasDesdeOInicio,
  detalhesDosDias,
  diasDoPeriodo,
  partesDaKurier,
  periodoDoBkp,
  proximoDiaDaSemana,
  resumoDoDia,
  totaisDaConferencia,
  tribunalDoProcesso,
  type ComunicacaoDjenGuardada,
  type PublicacaoKurier,
} from "./djen-kurier";

const djen = (id: number, data: string, processo: string, extra: Partial<ComunicacaoDjenGuardada> = {}): ComunicacaoDjenGuardada => ({
  id,
  data,
  processo,
  tribunal: "TJSP",
  tipo: "Intimação",
  orgao: null,
  classe: null,
  advogados: ["275477/SP"],
  ativo: true,
  link: null,
  ...extra,
});
const kurier = (id: string, djenId: number | null, data: string, processo: string): PublicacaoKurier => ({
  id,
  djenId,
  data,
  processo,
  tribunal: "TJSP",
  nomeLocalizado: "GUSTAVO BISMARCHI MOTTA",
  status: "juridico_vistar",
  fonte: "orquestra",
  arquivo: "2026-11-11",
  publicacao: null,
});
const bkp = (spId: number, data: string, processo: string, status = "CIÊNCIA NF"): PublicacaoKurier => ({
  id: `bkp:${spId}`,
  djenId: null,
  data,
  processo,
  tribunal: null,
  nomeLocalizado: null,
  status,
  fonte: "bkp",
  arquivo: "2026-11-06",
  publicacao: null,
});

describe("dias do período", () => {
  it("do mais novo ao mais antigo, atravessando o mês", () => {
    expect(diasDoPeriodo("2026-11-02", 3)).toEqual(["2026-11-02", "2026-11-01", "2026-10-31"]);
    expect(diaAnterior("2026-11-01")).toBe("2026-10-31");
  });

  it("todo o estudo: de 01/10/2026 até hoje, contando os dois", () => {
    expect(diasDesdeOInicio("2026-10-01")).toBe(1);
    expect(diasDesdeOInicio("2026-11-11")).toBe(42);
    const dias = diasDoPeriodo("2026-11-11", diasDesdeOInicio("2026-11-11"));
    expect(dias.at(-1)).toBe("2026-10-01");
  });
});

describe("periodoDoBkp", () => {
  it("só lê o SIOE nos dias até 08/11/2026", () => {
    expect(periodoDoBkp("2026-09-29", "2026-11-12")).toEqual({ de: "2026-09-29", ate: "2026-11-08" });
    expect(periodoDoBkp("2026-10-01", "2026-10-20")).toEqual({ de: "2026-10-01", ate: "2026-10-20" });
    expect(periodoDoBkp("2026-11-03", "2026-11-12")).toEqual({ de: "2026-11-03", ate: "2026-11-08" });
    expect(periodoDoBkp("2026-11-09", "2026-11-12")).toBeNull();
  });
});

describe("tribunalDoProcesso", () => {
  it("pelo número CNJ", () => {
    expect(tribunalDoProcesso("1234567-89.2026.8.26.0100")).toBe("TJSP");
    expect(tribunalDoProcesso("12345678920268130672")).toBe("TJMG");
    expect(tribunalDoProcesso("0000001-00.2026.8.07.0001")).toBe("TJDFT");
    expect(tribunalDoProcesso("0010988-43.2026.5.15.0126")).toBe("TRT15");
    expect(tribunalDoProcesso("0000001-00.2026.5.00.0000")).toBe("TST");
    expect(tribunalDoProcesso("0000001-00.2026.4.03.6100")).toBe("TRF3");
    expect(tribunalDoProcesso("123")).toBeNull();
    expect(tribunalDoProcesso(null)).toBeNull();
  });
});

describe("compararDjenKurier", () => {
  const DIAS = ["2026-11-11", "2026-11-10"];
  const BUSCADOS = new Set(DIAS);

  it("casa pelo ID de comunicação e conta a Kurier repetida uma vez só", () => {
    const [dia11, dia10] = compararDjenKurier(
      [djen(1, "2026-11-10", "0001"), djen(2, "2026-11-10", "0002"), djen(3, "2026-11-11", "0003")],
      [kurier("k1", 1, "2026-11-10", "0001"), kurier("k1-repetida", 1, "2026-11-10", "0001"), kurier("k2", 2, "2026-11-10", "0002")],
      DIAS,
      BUSCADOS
    );
    expect(dia10).toMatchObject({ djen: 2, kurier: 2, nosDois: 2, cobertura: 1 });
    expect(dia10.soDjen).toEqual([]);
    expect(dia10.soKurier).toEqual([]);
    // 11/11: sem nenhuma publicação da Kurier no dia, não se compara.
    expect(dia11).toMatchObject({ comKurier: false, djen: 1, kurier: 0, nosDois: 0, soDjen: [], cobertura: null });
  });

  it("sem o ID, casa pelo processo no mesmo dia; o que sobra fica só de um lado", () => {
    const [, dia10] = compararDjenKurier(
      [djen(10, "2026-11-10", "1234567-89.2026.8.26.0100"), djen(11, "2026-11-10", "9999999-99.2026.8.26.0100")],
      [kurier("k10", null, "2026-11-10", "12345678920268260100"), kurier("k-so", 555, "2026-11-10", "5555555-55.2026.5.02.0001")],
      DIAS,
      BUSCADOS
    );
    expect(dia10).toMatchObject({ djen: 2, kurier: 2, nosDois: 1, cobertura: 0.5 });
    expect(dia10.soKurier.map((item) => item.id)).toEqual(["k-so"]);
    expect(dia10.soDjen.map((item) => item.id)).toEqual([11]);
  });

  it("o par pelo ID vale mesmo com o dia diferente nos dois lados", () => {
    const [, dia10] = compararDjenKurier([djen(20, "2026-11-09", "0020")], [kurier("k20", 20, "2026-11-10", "0020")], DIAS, BUSCADOS);
    expect(dia10).toMatchObject({ kurier: 1, nosDois: 1, soKurier: [] });
  });

  it("dia sem busca no DJEN: não acusa nada da Kurier e fica fora dos totais", () => {
    const dias = compararDjenKurier([], [kurier("k1", 1, "2026-11-10", "0001")], DIAS, new Set(["2026-11-11"]));
    expect(dias[1]).toMatchObject({ buscado: false, kurier: 1, nosDois: 0, soKurier: [], cobertura: null });
    expect(totaisDaConferencia(dias.map(resumoDoDia))).toEqual({ djen: 0, kurier: 0, nosDois: 0, soDjen: 0, soKurier: 0, cobertura: null });
  });

  it("dia sem nenhuma publicação da Kurier não se compara: nada fica só no DJEN e o dia sai dos totais", () => {
    const dias = compararDjenKurier([djen(1, "2026-11-10", "0001"), djen(2, "2026-11-11", "0002")], [kurier("k2", 2, "2026-11-11", "0002")], DIAS, BUSCADOS);
    expect(dias[1]).toMatchObject({ comKurier: false, djen: 1, kurier: 0, soDjen: [], cobertura: null });
    expect(totaisDaConferencia(dias.map(resumoDoDia))).toMatchObject({ djen: 1, kurier: 1, nosDois: 1, soDjen: 0 });
  });

  it("totais: somam os dias buscados e dão a cobertura da Kurier pelo DJEN", () => {
    const dias = compararDjenKurier(
      [djen(1, "2026-11-10", "0001"), djen(2, "2026-11-11", "0002"), djen(3, "2026-11-11", "0003")],
      [kurier("k1", 1, "2026-11-10", "0001"), kurier("k2", 2, "2026-11-11", "0002"), kurier("k9", 9, "2026-11-11", "0009")],
      DIAS,
      BUSCADOS
    );
    expect(totaisDaConferencia(dias.map(resumoDoDia))).toEqual({ djen: 3, kurier: 3, nosDois: 2, soDjen: 1, soKurier: 1, cobertura: 2 / 3 });
  });

  it("BKP: uma vez por processo e dia, casando com todas as comunicações do processo no dia", () => {
    const [, dia10] = compararDjenKurier(
      [djen(1, "2026-11-10", "0001-1"), djen(2, "2026-11-10", "0001-1"), djen(3, "2026-11-10", "0003-3")],
      [bkp(10, "2026-11-10", "00011"), bkp(11, "2026-11-10", "0001-1", "DUPLICIDADE"), bkp(12, "2026-11-10", "0009-9")],
      DIAS,
      BUSCADOS
    );
    expect(dia10).toMatchObject({ djen: 3, kurier: 2, doBkp: 2, nosDois: 1, cobertura: 0.5 });
    expect(dia10.soDjen.map((item) => item.id)).toEqual([3]);
    expect(dia10.soKurier.map((item) => item.id)).toEqual(["bkp:12"]);
  });

  it("BKP só completa: o processo que a Kurier do ORQESTRAI já tem no dia não entra de novo", () => {
    const [, dia10] = compararDjenKurier(
      [djen(1, "2026-11-10", "0001"), djen(2, "2026-11-10", "0002")],
      [kurier("k1", 1, "2026-11-10", "0001"), bkp(10, "2026-11-10", "0001"), bkp(20, "2026-11-10", "0002"), bkp(30, "2026-11-09", "0001")],
      DIAS,
      BUSCADOS
    );
    expect(dia10).toMatchObject({ kurier: 2, doBkp: 1, nosDois: 2, soDjen: [], soKurier: [] });
  });

  it("dia em aberto (do último arquivo da Kurier em diante): mostra os números e fica fora dos totais", () => {
    const dias = compararDjenKurier(
      [djen(1, "2026-11-10", "0001"), djen(2, "2026-11-11", "0002"), djen(3, "2026-11-11", "0003")],
      [kurier("k1", 1, "2026-11-10", "0001"), kurier("k2", 2, "2026-11-11", "0002")],
      DIAS,
      BUSCADOS,
      { ultimoArquivoKurier: "2026-11-11" }
    );
    expect(dias[0]).toMatchObject({ data: "2026-11-11", emAberto: true, djen: 2, kurier: 1, nosDois: 1 });
    expect(dias[0].soDjen.map((item) => item.id)).toEqual([3]);
    expect(dias[1]).toMatchObject({ data: "2026-11-10", emAberto: false });
    expect(totaisDaConferencia(dias.map(resumoDoDia))).toEqual({ djen: 1, kurier: 1, nosDois: 1, soDjen: 0, soKurier: 0, cobertura: 1 });
  });

  it("os pares dizem como casaram: pelo ID, pelo processo ou pelo BKP", () => {
    const [, dia10] = compararDjenKurier(
      [djen(1, "2026-11-10", "0001"), djen(2, "2026-11-10", "0002"), djen(3, "2026-11-10", "0003"), djen(4, "2026-11-10", "0003")],
      [kurier("k1", 1, "2026-11-10", "0001"), kurier("k2", null, "2026-11-10", "0002"), bkp(3, "2026-11-10", "0003")],
      DIAS,
      BUSCADOS
    );
    expect(dia10.pares.map((par) => [par.kurier.id, par.como, par.djen.map((item) => item.id)])).toEqual([
      ["k1", "id", [1]],
      ["k2", "processo", [2]],
      ["bkp:3", "bkp", [3, 4]],
    ]);
    expect(resumoDoDia(dia10)).toMatchObject({ nosDois: 3, soDjen: 0, soKurier: 0 });
  });

  it("conta a Kurier do dia por arquivo: o dia costuma vir em duas partes", () => {
    const [, dia10] = compararDjenKurier(
      [],
      [
        kurier("k1", 1, "2026-11-10", "0001"),
        { ...kurier("k2", 2, "2026-11-10", "0002"), arquivo: "2026-11-10" },
        { ...kurier("k3", 3, "2026-11-10", "0003"), arquivo: "2026-11-10" },
        // A mesma comunicação de novo no arquivo seguinte conta uma vez só.
        { ...kurier("k1-de-novo", 1, "2026-11-10", "0001"), arquivo: "2026-11-11" },
        bkp(9, "2026-11-10", "0009"),
      ],
      DIAS,
      BUSCADOS
    );
    expect(dia10.kurier).toBe(4);
    expect(dia10.porArquivo).toEqual([
      { arquivo: "2026-11-10", quantas: 2 },
      { arquivo: "2026-11-11", quantas: 1 },
      { arquivo: "BKP", quantas: 1 },
    ]);
    expect(partesDaKurier(dia10.porArquivo)).toBe("arq. 10/11/2026: 2 + arq. 11/11/2026: 1 + BKP: 1");
  });
});

describe("data de publicação do dia", () => {
  it("é a que a Kurier diz; sem Kurier, o dia útil seguinte (por padrão, de segunda a sexta)", () => {
    const [dia12, dia11] = compararDjenKurier(
      [djen(1, "2026-11-11", "0001"), djen(2, "2026-11-12", "0002")],
      [{ ...kurier("k1", 1, "2026-11-11", "0001"), publicacao: "2026-11-12" }],
      ["2026-11-12", "2026-11-11"],
      new Set(["2026-11-11", "2026-11-12"])
    );
    expect(dia11.publicacao).toBe("2026-11-12");
    expect(dia12.publicacao).toBe("2026-11-13");
    const [sexta] = compararDjenKurier([], [], ["2026-11-13"], new Set(), { diaUtilSeguinte: () => "2026-11-17" });
    expect(sexta.publicacao).toBe("2026-11-17");
  });

  it("proximoDiaDaSemana pula o fim de semana", () => {
    expect(proximoDiaDaSemana("2026-11-12")).toBe("2026-11-13");
    expect(proximoDiaDaSemana("2026-11-13")).toBe("2026-11-16");
    expect(proximoDiaDaSemana("2026-11-14")).toBe("2026-11-16");
  });
});

describe("detalhesDosDias", () => {
  const BUSCADOS = new Set(["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12"]);

  it("separa o que é o quê e diz em que outro dia o outro lado trouxe o processo", () => {
    const [detalhe] = detalhesDosDias(
      [djen(1, "2026-11-10", "0001"), djen(2, "2026-11-10", "0002"), djen(9, "2026-11-09", "0005")],
      [kurier("k1", 1, "2026-11-10", "0001"), kurier("k5", 55, "2026-11-10", "0005"), kurier("k2-antes", 22, "2026-11-09", "0002")],
      ["2026-11-10"],
      BUSCADOS
    );
    expect(detalhe.resumo).toMatchObject({ data: "2026-11-10", djen: 2, kurier: 2, nosDois: 1, soDjen: 1, soKurier: 1 });
    expect(detalhe.pares.map((par) => par.kurier.id)).toEqual(["k1"]);
    expect(detalhe.soKurier).toEqual([{ kurier: expect.objectContaining({ id: "k5" }), djenEmOutrosDias: ["2026-11-09"] }]);
    expect(detalhe.soDjen).toEqual([{ djen: expect.objectContaining({ id: 2 }), kurierEmOutrosDias: ["2026-11-09"] }]);
  });

  it("dia ainda sem Kurier: lista o que o DJEN trouxe, para conferir quando a Kurier chegar", () => {
    const [dia12, dia11] = detalhesDosDias(
      [djen(1, "2026-11-12", "0001"), djen(2, "2026-11-12", "0002"), djen(7, "2026-11-11", "0001")],
      [kurier("k1", 7, "2026-11-11", "0001")],
      ["2026-11-12", "2026-11-11"],
      BUSCADOS,
      { ultimoArquivoKurier: "2026-11-12" }
    );
    expect(dia12.resumo).toMatchObject({ comKurier: false, emAberto: true, soDjen: 0 });
    expect(dia12.soDjen.map((item) => [item.djen.id, item.kurierEmOutrosDias])).toEqual([
      [1, ["2026-11-11"]],
      [2, []],
    ]);
    expect(dia11.pares.map((par) => par.kurier.id)).toEqual(["k1"]);
  });
});

describe("comunicacaoDaApi", () => {
  it("guarda o que a conferência usa, com o advogado que a achou", () => {
    expect(
      comunicacaoDaApi(
        {
          id: 780620758,
          data_disponibilizacao: "2026-11-10",
          numeroprocessocommascara: "0000379-29.2019.5.12.0029",
          siglaTribunal: "TRT12",
          tipoComunicacao: "Lista de distribuição",
          nomeOrgao: "Gab. Des. Marcos Vinicio Zanchetta",
          ativo: true,
          link: "https://comunica.pje.jus.br/x",
        },
        "275477/SP"
      )
    ).toEqual({
      id: 780620758,
      data: "2026-11-10",
      processo: "0000379-29.2019.5.12.0029",
      tribunal: "TRT12",
      tipo: "Lista de distribuição",
      orgao: "Gab. Des. Marcos Vinicio Zanchetta",
      classe: null,
      advogados: ["275477/SP"],
      ativo: true,
      link: "https://comunica.pje.jus.br/x",
    });
  });

  it("sem ID ou sem data, não vale", () => {
    expect(comunicacaoDaApi({ data_disponibilizacao: "2026-11-10" }, "275477/SP")).toBeNull();
    expect(comunicacaoDaApi({ id: 1, data_disponibilizacao: "10/11/2026" }, "275477/SP")).toBeNull();
  });
});
