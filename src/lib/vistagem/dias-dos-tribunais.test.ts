import { describe, expect, it } from "vitest";
import {
  avisoDaFatal,
  calendarioDoPrazoNoTribunal,
  descricaoDoDiaDoTribunal,
  expedienteDoTribunal,
  fatalComExpediente,
  normalizarDiasDosTribunais,
  publicacaoComExpediente,
  DIAS_DOS_TRIBUNAIS,
} from "./dias-dos-tribunais";
import { criarCalendario, criarCalendarioDePrazo, fatalPorContagem, somarDiasUteis } from "./dias-uteis";

// Dia útil fora do recesso forense, sem outros feriados.
const ehDiaDePrazo = criarCalendarioDePrazo([]);
const semExpediente = (tribunal: string, djen_orgao: string | null = null) => expedienteDoTribunal({ tribunal, djen_orgao }).semExpediente;
const fatal = (iso: string, tribunal: string, orgao: string | null = null) => fatalComExpediente(iso, semExpediente(tribunal, orgao), ehDiaDePrazo);
const noTribunal = (tribunal: string, orgao: string | null = null) => calendarioDoPrazoNoTribunal([], semExpediente(tribunal, orgao));

describe("data de publicação no dia sem expediente do tribunal (pedido de 07/12/2026)", () => {
  const publicacao = (data: string, tribunal: string, djen_orgao: string | null = null) =>
    publicacaoComExpediente(data, { tribunal, djen_orgao }, DIAS_DOS_TRIBUNAIS, criarCalendario([]));

  it("a Kurier pôs 07/12 em tudo o que saiu em 04/12: vai para o próximo dia com expediente do tribunal", () => {
    expect(publicacao("2026-12-07", "TJSP")).toBe("2026-12-09");
    expect(publicacao("2026-12-07", "TRT15")).toBe("2026-12-09");
    expect(publicacao("2026-12-07", "TST")).toBe("2026-12-09");
    // TRT-2 fecha só em 07/12, menos em Guarulhos e outras 4 cidades (feriado municipal em 08/12).
    expect(publicacao("2026-12-07", "TRT2", "21ª Vara do Trabalho de São Paulo")).toBe("2026-12-08");
    expect(publicacao("2026-12-07", "TRT2", "5ª Vara do Trabalho de Guarulhos")).toBe("2026-12-09");
  });

  it("tribunal com expediente no dia fica como veio", () => {
    expect(publicacao("2026-12-07", "TJPR")).toBe("2026-12-07");
    expect(publicacao("2026-12-07", "TRF3")).toBe("2026-12-07");
    expect(publicacao("2026-12-08", "TRT9")).toBe("2026-12-08");
    expect(publicacao("2026-12-09", "TJSP")).toBe("2026-12-09");
    // TRT-3: 07/12 com expediente, 08/12 sem.
    expect(publicacao("2026-12-08", "TRT3")).toBe("2026-12-09");
  });

  describe("no recesso (regra da Maria, 18/12/2026)", () => {
    const divulgada = (data_divulgacao: string | null, data: string, tribunal: string) =>
      publicacaoComExpediente(data, { tribunal, djen_orgao: null, data_divulgacao }, DIAS_DOS_TRIBUNAIS, criarCalendario(["2027-01-01"]));

    it("divulgada em 18/12: a Kurier põe 07/01, e a publicação é 21/01", () => {
      for (const tribunal of ["TRT2", "TRT3", "TST", "TJSP", "STJ"]) expect(divulgada("2026-12-18", "2027-01-07", tribunal)).toBe("2027-01-21");
      // O resto de dezembro também, e sem a regra dos dias dos tribunais.
      expect(divulgada("2026-12-22", "2027-01-07", "TJSP")).toBe("2027-01-21");
      expect(publicacaoComExpediente("2027-01-07", { tribunal: "TJSP", data_divulgacao: "2026-12-18" }, [], criarCalendario([]))).toBe("2027-01-21");
    });

    it("divulgada em 17/12: 18/12 onde houve expediente, 21/01 onde o tribunal fechou", () => {
      expect(divulgada("2026-12-17", "2026-12-18", "TJSP")).toBe("2026-12-18");
      for (const tribunal of ["TJPR", "TJTO", "TRT9"]) expect(divulgada("2026-12-17", "2026-12-18", tribunal)).toBe("2027-01-21");
      // Sem a data da divulgação (texto colado), a de dezembro também passa.
      expect(divulgada(null, "2026-12-18", "TJPR")).toBe("2027-01-21");
    });

    it("publicada em janeiro fica no dia em que saiu", () => {
      expect(divulgada("2027-01-07", "2027-01-08", "TJSP")).toBe("2027-01-08");
      expect(divulgada("2027-01-05", "2027-01-07", "TRT2")).toBe("2027-01-07");
      expect(divulgada(null, "2027-01-08", "TJSP")).toBe("2027-01-08");
      expect(divulgada("2027-01-20", "2027-01-21", "TJSP")).toBe("2027-01-21");
    });

    it("21/01 sem expediente no tribunal: o próximo dia útil", () => {
      const dias = [{ dia: "2027-01-21", tribunais: ["TJXX"], expediente: false, motivo: "Ponto facultativo" }];
      expect(publicacaoComExpediente("2027-01-07", { tribunal: "TJXX", data_divulgacao: "2026-12-18" }, dias, criarCalendario([]))).toBe("2027-01-22");
    });
  });
});

describe("contagem do prazo sem os dias sem expediente do tribunal (regra de 03/12/2026)", () => {
  it("1011015-19 (TJSP, Vila Prudente): 15 dias úteis da publicação de 03/12/2026 vencem em 28/01/2027, não 26/01", () => {
    expect(fatalPorContagem("2026-12-03", 15, "uteis", ehDiaDePrazo)).toBe("2027-01-26");
    expect(fatalPorContagem("2026-12-03", 15, "uteis", noTribunal("TJSP", "UPJ da 1ª a 4ª Varas Cíveis - Regional IX - Vila Prudente"))).toBe(
      "2027-01-28"
    );
  });

  it("TRF-3 e TRT-2 pulam 1 dia; TJPR não pula nenhum em dezembro (07 e 08/12 com expediente)", () => {
    // 5 dias úteis da publicação de 03/12: 04, 07, 08, 09, 10 → 10/12 sem pular nada.
    expect(fatalPorContagem("2026-12-03", 5, "uteis", noTribunal("TJPR"))).toBe("2026-12-10");
    expect(fatalPorContagem("2026-12-03", 5, "uteis", noTribunal("TRF3"))).toBe("2026-12-11");
    expect(fatalPorContagem("2026-12-03", 5, "uteis", noTribunal("TRT2", "3ª Vara do Trabalho de Santo André"))).toBe("2026-12-11");
    expect(fatalPorContagem("2026-12-03", 5, "uteis", noTribunal("TRT2", "5ª Vara do Trabalho de Guarulhos"))).toBe("2026-12-14");
    expect(fatalPorContagem("2026-12-03", 5, "uteis", noTribunal("TJSP"))).toBe("2026-12-14");
  });

  it("dias corridos: contam todos os dias; o vencimento num dia sem expediente vai para o próximo com expediente", () => {
    // 4 dias corridos da publicação de 03/12: começa em 04/12 (1º dia útil) e vence em 07/12.
    expect(fatalPorContagem("2026-12-03", 4, "corridos", ehDiaDePrazo)).toBe("2026-12-07");
    expect(fatalPorContagem("2026-12-03", 4, "corridos", noTribunal("TJSP"))).toBe("2026-12-09");
    expect(fatalPorContagem("2026-12-03", 4, "corridos", noTribunal("TRF3"))).toBe("2026-12-07");
  });

  it("o início do prazo (1º dia útil após a publicação) também pula: publicação em 04/12 no TJSP começa a contar em 09/12", () => {
    expect(somarDiasUteis("2026-12-04", 1, noTribunal("TJSP"))).toBe("2026-12-09");
    expect(somarDiasUteis("2026-12-04", 1, noTribunal("TRF3"))).toBe("2026-12-07");
  });
});

describe("expediente do tribunal (Dia da Justiça 2026, planilha do Samuel)", () => {
  it("TJSP e TRT-15 fecham em 07 e 08/12", () => {
    for (const tribunal of ["TJSP", "TRT15"]) expect(Object.keys(semExpediente(tribunal)).sort()).toEqual(["2026-12-07", "2026-12-08"]);
  });

  it("TRF-3 fecha só em 08/12; TRT-2 só em 07/12, e em 08/12 nas 5 cidades com feriado municipal", () => {
    expect(Object.keys(semExpediente("TRF3"))).toEqual(["2026-12-08"]);
    expect(Object.keys(semExpediente("TRT2", "1ª Vara do Trabalho de Santo André"))).toEqual(["2026-12-07"]);
    expect(Object.keys(semExpediente("TRT2", "15ª Turma"))).toEqual(["2026-12-07"]);
    for (const orgao of ["6ª Vara do Trabalho de Guarulhos", "1ª Vara do Trabalho de Mauá", "Vara do Trabalho de Franco da Rocha"]) {
      expect(Object.keys(semExpediente("TRT2", orgao)).sort()).toEqual(["2026-12-07", "2026-12-08"]);
    }
  });

  it("TJRO: 08/12 só fecha em Guajará-Mirim e Candeias do Jamari", () => {
    expect(expedienteDoTribunal({ tribunal: "TJRO", djen_orgao: "1ª Vara Cível de Porto Velho" }).comExpediente).toEqual(["2026-12-08"]);
    expect(Object.keys(semExpediente("TJRO", "Vara Única de Guajara Mirim")).sort()).toEqual(["2026-12-07", "2026-12-08"]);
  });

  it("TJPR, TJTO e TRT-9: 07 e 08/12 com expediente; o feriado é 18/12", () => {
    for (const tribunal of ["TJPR", "TJTO", "TRT9"]) {
      const { semExpediente: sem, comExpediente } = expedienteDoTribunal({ tribunal });
      expect(comExpediente).toEqual(["2026-12-07", "2026-12-08"]);
      expect(Object.keys(sem)).toEqual(["2026-12-18"]);
    }
  });

  it("aceita o tribunal escrito de outro jeito (TRT-02, trt2, TJDF); sem tribunal ou fora da lista (STM), nada", () => {
    expect(expedienteDoTribunal({ tribunal: "TRT-02" }).comExpediente).toEqual(["2026-12-08"]);
    expect(expedienteDoTribunal({ tribunal: "trt2" }).comExpediente).toEqual(["2026-12-08"]);
    expect(Object.keys(semExpediente("TJDF")).sort()).toEqual(["2026-12-07", "2026-12-08"]);
    expect(semExpediente("STM")).toEqual({});
    expect(expedienteDoTribunal({ tribunal: null }).semExpediente).toEqual({});
  });
});

describe("data fatal em dia sem expediente (regra de 27/11/2026)", () => {
  it("TJSP: fatal em 07 ou 08/12 vai para 09/12; 09/12 e outros dias ficam", () => {
    expect(fatal("2026-12-07", "TJSP")).toBe("2026-12-09");
    expect(fatal("2026-12-08", "TJSP")).toBe("2026-12-09");
    expect(fatal("2026-12-09", "TJSP")).toBe("2026-12-09");
    expect(fatal("2026-12-04", "TJSP")).toBe("2026-12-04");
  });

  it("TRT-2: 07/12 vai para 08/12, menos em Guarulhos (vai para 09/12); TRF-3: 07/12 fica, 08/12 vai para 09/12", () => {
    expect(fatal("2026-12-07", "TRT2", "3ª Vara do Trabalho de Santo André")).toBe("2026-12-08");
    expect(fatal("2026-12-07", "TRT2", "5ª Vara do Trabalho de Guarulhos")).toBe("2026-12-09");
    expect(fatal("2026-12-07", "TRF3")).toBe("2026-12-07");
    expect(fatal("2026-12-08", "TRF3")).toBe("2026-12-09");
  });

  it("TJPR: 07 e 08/12 ficam; 18/12 (sexta) cai no recesso e vai para 21/01/2027", () => {
    expect(fatal("2026-12-07", "TJPR")).toBe("2026-12-07");
    expect(fatal("2026-12-08", "TJPR")).toBe("2026-12-08");
    expect(fatal("2026-12-18", "TJPR")).toBe("2027-01-21");
  });

  it("data vazia ou inválida volta como veio", () => {
    expect(fatal("", "TJSP")).toBe("");
    expect(fatal("07/12/2026", "TJSP")).toBe("07/12/2026");
  });

  it("aviso: bloqueia a fatal gravada num dia sem expediente e explica a de 09/12", () => {
    const sem = semExpediente("TJSP");
    expect(avisoDaFatal("2026-12-07", sem, ehDiaDePrazo)).toEqual({
      bloqueia: true,
      texto: "A data fatal 07/12/2026 não pode ficar nesse dia (Dia da Justiça: sem expediente no TJSP). Use 09/12/2026.",
    });
    expect(avisoDaFatal("2026-12-09", sem, ehDiaDePrazo)).toEqual({
      bloqueia: false,
      texto: "Em 07/12/2026 e 08/12/2026, Dia da Justiça: sem expediente no TJSP. A fatal desses dias passa para 09/12/2026.",
    });
    expect(avisoDaFatal("2026-12-10", sem, ehDiaDePrazo)).toBeNull();
    expect(avisoDaFatal(null, sem, ehDiaDePrazo)).toBeNull();
    expect(avisoDaFatal("2026-12-07", semExpediente("TRF3"), ehDiaDePrazo)).toBeNull();
  });
});

describe("lista editável nas Configurações (regra diasDosTribunais)", () => {
  const linha = (dia: string, tribunais: string[], expediente: boolean, cidades?: string[]) => ({ dia, tribunais, expediente, motivo: "Feriado", ...(cidades ? { cidades } : {}) });

  it("linha de todos os tribunais vale para quem não tem linha própria no dia, até sem tribunal na publicação", () => {
    const lista = [linha("2027-01-25", ["TODOS"], false), linha("2027-01-25", ["TJPR"], true)];
    expect(Object.keys(expedienteDoTribunal({ tribunal: "TJSP" }, lista).semExpediente)).toEqual(["2027-01-25"]);
    expect(Object.keys(expedienteDoTribunal({ tribunal: null }, lista).semExpediente)).toEqual(["2027-01-25"]);
    expect(expedienteDoTribunal({ tribunal: "TJPR" }, lista)).toEqual({ semExpediente: {}, comExpediente: ["2027-01-25"] });
  });

  it("a cidade ganha do tribunal, que ganha de todos; no mesmo nível, vale com expediente", () => {
    const lista = [linha("2027-01-25", ["TJSP"], true), linha("2027-01-25", ["TJSP"], false, ["São Paulo"]), linha("2027-01-26", ["TJSP"], false), linha("2027-01-26", ["TJSP"], true)];
    expect(Object.keys(expedienteDoTribunal({ tribunal: "TJSP", djen_orgao: "Foro Central Cível - São Paulo" }, lista).semExpediente)).toEqual(["2027-01-25"]);
    expect(expedienteDoTribunal({ tribunal: "TJSP", djen_orgao: "Foro de Campinas" }, lista).comExpediente).toEqual(["2027-01-25", "2027-01-26"]);
  });

  it("normaliza: tribunal no formato da publicação, sem repetir; todos sozinho; cidades limpas; em ordem de dia", () => {
    expect(
      normalizarDiasDosTribunais([
        { dia: "2027-02-01", tribunais: ["trt-02", "TRT2", "tjsp"], expediente: false, motivo: " Ponte ", cidades: [" Guarulhos ", ""] },
        { dia: "2027-01-25", tribunais: ["TJSP", "todos"], expediente: false, motivo: "Aniversário", cidades: [] },
      ])
    ).toEqual([
      { dia: "2027-01-25", tribunais: ["TODOS"], expediente: false, motivo: "Aniversário" },
      { dia: "2027-02-01", tribunais: ["TRT2", "TJSP"], expediente: false, motivo: "Ponte", cidades: ["Guarulhos"] },
    ]);
  });

  it("descreve a linha para o histórico", () => {
    expect(descricaoDoDiaDoTribunal(linha("2026-12-08", ["TRT2"], false, ["Guarulhos"]))).toBe("08/12/2026 · Feriado · sem expediente · TRT2 · só em Guarulhos");
    expect(descricaoDoDiaDoTribunal(linha("2027-01-25", ["TODOS"], false))).toBe("25/01/2027 · Feriado · sem expediente · todos os tribunais");
  });
});
