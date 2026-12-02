import { describe, expect, it } from "vitest";
import {
  compararTarefa,
  descricaoSugerida,
  foiCheckAutomatico,
  notaDoCheckAutomatico,
  revisorEstaNaTarefa,
  situacaoDoCheck,
  soATarefaNoViosPeloRobo,
  subtipoSugerido,
  tiposDoItem,
} from "./check";
import type { TarefaNoVios } from "./fila-vios";
import type { AgendamentoResumo } from "./types";

function gravada(campos: Partial<TarefaNoVios>): TarefaNoVios {
  return {
    ci: "934633",
    tipo: "IMPUGNAÇÃO AO LAUDO",
    principal: true,
    data: "2026-11-09",
    dataLimite: "2026-11-09",
    hora: null,
    responsaveis: "Letícia Zamarion Julio",
    ...campos,
  };
}

function agendamento(campos: Partial<AgendamentoResumo>): AgendamentoResumo {
  return {
    id: "a1",
    ordem: 1,
    etiqueta: "PRAZO",
    tarefa: "IMPUGNAÇÃO AO LAUDO",
    tarefaId: "10",
    data: "2026-11-09",
    dataFatal: "2026-11-12",
    diasPrazo: 8,
    contagemPrazo: "uteis",
    origemPrazo: null,
    hora: null,
    horaFim: null,
    dataLimite: null,
    responsavel: "Letícia Zamarion Julio",
    revisor: "Pamela Klava Senna Patricio",
    observacao: null,
    viosTarefas: [gravada({})],
    fluxoDatas: [],
    envioStatus: "concluido",
    envioSimulado: false,
    viosTarefaId: "934633",
    envioErro: null,
    enviadoEm: null,
    ...campos,
  };
}

describe("revisorEstaNaTarefa", () => {
  const sessao = (campos: Partial<AgendamentoResumo>) =>
    agendamento({ etiqueta: "COMPROMISSO", tarefa: "SESSÃO DE JULGAMENTO", responsavel: "Lorena Lourenço Miranda", revisor: "Vanessa Lanza Sellani", ...campos });

  it("Sessão de Julgamento: acha o revisor entre os responsáveis da tarefa no VIOS", () => {
    expect(revisorEstaNaTarefa(sessao({ viosTarefas: [gravada({ responsaveis: "Lorena Lourenço Miranda, Vanessa Lanza Sellani" })] }))).toBe(true);
    // O VIOS não garante a ordem (como no 3. PROTOCOLAR: "Samuel Willian Silva, Lorena Lourenço Miranda").
    expect(revisorEstaNaTarefa(sessao({ viosTarefas: [gravada({ responsaveis: "Vanessa Lanza Sellani, Lorena Lourenço Miranda" })] }))).toBe(true);
    expect(revisorEstaNaTarefa(sessao({ viosTarefas: [gravada({ responsaveis: "Lorena Lourenço Miranda" })] }))).toBe(false);
  });

  it("audiência do Trabalhista: também procura o revisor (adv. auxiliar) na tarefa; em outra área, não", () => {
    // 0012645-71 (12/11/2026): a AUDIÊNCIA UNA/INICIAL ficou só com a Pamela, sem a Lorena.
    const audiencia = agendamento({
      etiqueta: "COMPROMISSO",
      tarefa: "AUDIÊNCIA UNA/INICIAL",
      responsavel: "Pamela Klava Senna Patricio",
      revisor: "Lorena Lourenço Miranda",
      viosTarefas: [gravada({ responsaveis: "Pamela Klava Senna Patricio" })],
    });
    expect(revisorEstaNaTarefa(audiencia, "Trabalhista")).toBe(false);
    expect(
      revisorEstaNaTarefa({ ...audiencia, viosTarefas: [gravada({ responsaveis: "Pamela Klava Senna Patricio, Lorena Lourenço Miranda" })] }, "Trabalhista")
    ).toBe(true);
    expect(revisorEstaNaTarefa(audiencia, "Cível")).toBeNull();
    expect(revisorEstaNaTarefa(audiencia)).toBeNull();
  });

  it("não responde quando não se aplica ou quando o robô não devolveu os responsáveis", () => {
    expect(revisorEstaNaTarefa(sessao({ viosTarefas: null }))).toBeNull();
    expect(revisorEstaNaTarefa(sessao({ viosTarefas: [gravada({ responsaveis: null })] }))).toBeNull();
    expect(revisorEstaNaTarefa(sessao({ revisor: null }))).toBeNull();
    expect(revisorEstaNaTarefa(agendamento({}))).toBeNull();
  });

  it("o revisor na tarefa não muda o resultado da conferência", () => {
    const comparacao = compararTarefa(sessao({ viosTarefas: [gravada({ responsaveis: "Lorena Lourenço Miranda, Vanessa Lanza Sellani" })] }));
    expect(comparacao.responsavel.situacao).toBe("confere");
    expect(comparacao.responsavel.aMais).toEqual(["Vanessa Lanza Sellani"]);
    expect(comparacao.divergencias).toEqual([]);
  });
});

describe("compararTarefa", () => {
  it("confere quando data e responsável batem", () => {
    const comparacao = compararTarefa(agendamento({}));
    expect(comparacao.situacao).toBe("confere");
    expect(comparacao.ci).toBe("934633");
    expect(comparacao.divergencias).toEqual([]);
  });

  it("aponta a data diferente da pedida", () => {
    const comparacao = compararTarefa(agendamento({ viosTarefas: [gravada({ data: "2026-11-10" })] }));
    expect(comparacao.situacao).toBe("diverge");
    expect(comparacao.divergencias).toEqual([{ campo: "data", texto: "data pedida 09/11/2026, no VIOS 10/11/2026" }]);
  });

  it("não deduz o horário que o robô não devolveu: fica conferir no VIOS", () => {
    const comparacao = compararTarefa(agendamento({ etiqueta: "COMPROMISSO", hora: "13:15", viosTarefas: [gravada({ hora: null })] }));
    expect(comparacao.hora).toEqual({ pedido: "13:15", noVios: null, situacao: "sem_dado" });
    expect(comparacao.situacao).toBe("conferir");
  });

  it("compara o horário quando o robô devolve", () => {
    expect(compararTarefa(agendamento({ hora: "13:15", viosTarefas: [gravada({ hora: "13:15:00" })] })).hora?.situacao).toBe("confere");
    expect(compararTarefa(agendamento({ hora: "13:15", viosTarefas: [gravada({ hora: "14:00" })] })).situacao).toBe("diverge");
  });

  it("responsável pedido fora do VIOS diverge; a mais no VIOS só informa", () => {
    const faltando = compararTarefa(agendamento({ viosTarefas: [gravada({ responsaveis: "Vanessa Lanza Sellani" })] }));
    expect(faltando.responsavel.faltando).toEqual(["Letícia Zamarion Julio"]);
    expect(faltando.situacao).toBe("diverge");
    const aMais = compararTarefa(agendamento({ viosTarefas: [gravada({ responsaveis: "leticia zamarion julio, Samuel Willian Silva" })] }));
    expect(aMais.responsavel.aMais).toEqual(["Samuel Willian Silva"]);
    expect(aMais.situacao).toBe("confere");
  });

  it("sem o retorno do robô, nada diverge: conferir no VIOS pelo CI", () => {
    const comparacao = compararTarefa(agendamento({ viosTarefas: null }));
    expect(comparacao.gravada).toBeNull();
    expect(comparacao.ci).toBe("934633");
    expect(comparacao.situacao).toBe("conferir");
  });

  it("confere a data do fluxo escolhida pelo jurídico nas tarefas gravadas com o mesmo nome", () => {
    const viosTarefas = [
      gravada({}),
      gravada({ ci: "934635", tipo: "2. REVISAR", principal: false, data: "2026-11-10" }),
      gravada({ ci: "934637", tipo: "2. REVISAR", principal: false, data: "2026-11-13" }),
    ];
    const confere = compararTarefa(agendamento({ viosTarefas, fluxoDatas: [{ caminho: ["EMBARGOS DE DECLARAÇÃO", "2. REVISAR"], data: "2026-11-13" }] }));
    expect(confere.datasDoFluxo[0]).toMatchObject({ nome: "2. REVISAR", situacao: "confere" });
    const diverge = compararTarefa(agendamento({ viosTarefas, fluxoDatas: [{ caminho: ["2. REVISAR"], data: "2026-11-11" }] }));
    expect(diverge.divergencias).toEqual([{ campo: "fluxo", texto: "2. REVISAR: data pedida 11/11/2026, no VIOS 10/11/2026 e 13/11/2026" }]);
    const semDado = compararTarefa(agendamento({ viosTarefas, fluxoDatas: [{ caminho: ["3. PROTOCOLAR"], data: "2026-11-11" }] }));
    expect(semDado.situacao).toBe("conferir");
  });
});

describe("situacaoDoCheck", () => {
  it("uma tarefa divergente basta; sem tarefas, conferir", () => {
    const ok = agendamento({});
    const errada = agendamento({ id: "a2", viosTarefas: [gravada({ data: "2026-11-10" })] });
    expect(situacaoDoCheck({ agendamentos: [ok, errada] })).toBe("diverge");
    expect(situacaoDoCheck({ agendamentos: [ok] })).toBe("confere");
    expect(situacaoDoCheck({ agendamentos: [] })).toBe("conferir");
  });
});

describe("sugestões da inconsistência", () => {
  it("subtipo pela divergência e texto com a tarefa e o CI", () => {
    expect(subtipoSugerido(["responsavel"])).toBe("RESPONSÁVEL - (P/A)");
    expect(subtipoSugerido(["responsavel", "data"])).toBe("DATA / HORÁRIO - (P/A)");
    expect(subtipoSugerido([])).toBeNull();
    const ok = agendamento({});
    const errada = agendamento({ id: "a2", tarefa: "INFORMAR CLIENTE", viosTarefas: [gravada({ ci: "934637", data: "2026-11-10" })], viosTarefaId: "934637" });
    expect(descricaoSugerida([ok, errada])).toBe("Tarefa 2 · INFORMAR CLIENTE (CI 934637): data pedida 09/11/2026, no VIOS 10/11/2026.");
    expect(descricaoSugerida([ok, errada], ["a1"])).toBe("");
  });
});

describe("tiposDoItem", () => {
  it("separa a Ciência NF e classifica o resto pela classe, sem a Ciência dos Agendamentos", () => {
    expect(
      tiposDoItem({
        agendamentos: [
          agendamento({ etiqueta: "PROVIDENCIA", tarefa: "CIÊNCIA NF" }),
          agendamento({ etiqueta: "PROVIDENCIA", tarefa: "1. CIÊNCIA DOS AGENDAMENTOS" }),
        ],
      })
    ).toEqual(["CIENCIA_NF"]);
    expect(
      tiposDoItem({
        agendamentos: [
          agendamento({ etiqueta: "COMPROMISSO", tarefa: "SESSÃO DE JULGAMENTO" }),
          agendamento({ etiqueta: "PRAZO", tarefa: "RECURSO ORDINÁRIO" }),
          agendamento({ etiqueta: "PROVIDENCIA", tarefa: "INFORMAR CLIENTE" }),
        ],
      })
    ).toEqual(["PRAZO", "PROVIDENCIA", "COMPROMISSO"]);
    expect(tiposDoItem({ agendamentos: [] })).toEqual([]);
  });
});

describe("notaDoCheckAutomatico", () => {
  const cienciaNf = (campos: Partial<AgendamentoResumo> = {}) =>
    agendamento({
      etiqueta: "PROVIDENCIA",
      tarefa: "CIÊNCIA NF",
      data: "2026-11-10",
      dataFatal: null,
      diasPrazo: null,
      contagemPrazo: null,
      responsavel: "Ligia Gilberti Lopes",
      revisor: null,
      viosTarefaId: "938042",
      viosTarefas: [gravada({ ci: "938042", tipo: "CIÊNCIA NF", data: "2026-11-10", dataLimite: "2026-11-10", responsaveis: "Ligia Gilberti Lopes" })],
      ...campos,
    });

  it("CIÊNCIA NF única, gravada no VIOS com o CI e conferindo: check automático", () => {
    const nota = notaDoCheckAutomatico([cienciaNf()]);
    expect(nota).toBe("Check automático: CIÊNCIA NF única agendada no VIOS (CI 938042), com a data e o responsável do pedido.");
    expect(foiCheckAutomatico(null, nota)).toBe(true);
    // Check de uma pessoa (ou nota escrita por ela) não é o automático.
    expect(foiCheckAutomatico("auth-id", nota)).toBe(false);
    expect(foiCheckAutomatico(null, "Ok, conferido.")).toBe(false);
  });

  it("fica para a Maria: com outra tarefa junto, outra tarefa sozinha, simulação ou robô sem terminar", () => {
    expect(notaDoCheckAutomatico([cienciaNf(), cienciaNf({ id: "a2" })])).toBeNull();
    expect(notaDoCheckAutomatico([cienciaNf(), agendamento({ id: "a2" })])).toBeNull();
    expect(notaDoCheckAutomatico([agendamento({})])).toBeNull();
    expect(notaDoCheckAutomatico([cienciaNf({ envioSimulado: true })])).toBeNull();
    expect(notaDoCheckAutomatico([cienciaNf({ envioStatus: "erro" })])).toBeNull();
    expect(notaDoCheckAutomatico([])).toBeNull();
  });

  it("fica para a Maria: sem o retorno do robô (CI ou dados) ou com divergência", () => {
    expect(notaDoCheckAutomatico([cienciaNf({ viosTarefas: null, viosTarefaId: null })])).toBeNull();
    // Plano B (direto na pasta) sem o que foi gravado: não dá para conferir sozinho.
    expect(notaDoCheckAutomatico([cienciaNf({ viosTarefas: null })])).toBeNull();
    expect(notaDoCheckAutomatico([cienciaNf({ viosTarefas: [gravada({ ci: "938042", tipo: "CIÊNCIA NF", data: "2026-11-11", responsaveis: "Ligia Gilberti Lopes" })] })])).toBeNull();
    expect(notaDoCheckAutomatico([cienciaNf({ viosTarefas: [gravada({ ci: "938042", tipo: "CIÊNCIA NF", data: "2026-11-10", responsaveis: "Outra Pessoa" })] })])).toBeNull();
  });

  it("VERIFICAR RENÚNCIA única segue a mesma regra da CIÊNCIA NF", () => {
    const verificarRenuncia = (campos: Partial<AgendamentoResumo> = {}) =>
      cienciaNf({
        tarefa: "VERIFICAR RENÚNCIA",
        responsavel: "Marina Silva Pinelli",
        viosTarefaId: "940100",
        viosTarefas: [gravada({ ci: "940100", tipo: "VERIFICAR RENÚNCIA", data: "2026-11-10", dataLimite: "2026-11-11", responsaveis: "Marina Silva Pinelli" })],
        ...campos,
      });
    expect(notaDoCheckAutomatico([verificarRenuncia()])).toBe(
      "Check automático: VERIFICAR RENÚNCIA única agendada no VIOS (CI 940100), com a data e a responsável que o VIOS distribuiu."
    );
    // Com a Ciência dos Agendamentos (as vistadas antes de 10/11) ou outra tarefa junto, fica para o check manual.
    expect(notaDoCheckAutomatico([verificarRenuncia(), agendamento({ id: "a2", tarefa: "1. CIÊNCIA DOS AGENDAMENTOS" })])).toBeNull();
    // O VIOS divide entre as estagiárias (pedido de 18/11/2026): outra responsável no VIOS não segura o check.
    expect(notaDoCheckAutomatico([verificarRenuncia({ responsavel: "Outra Pessoa" })])).not.toBeNull();
    // A data diferente segura.
    expect(
      notaDoCheckAutomatico([
        verificarRenuncia({ viosTarefas: [gravada({ ci: "940100", tipo: "VERIFICAR RENÚNCIA", data: "2026-11-12", responsaveis: "Marina Silva Pinelli" })] }),
      ])
    ).toBeNull();
    expect(notaDoCheckAutomatico([verificarRenuncia({ envioSimulado: true })])).toBeNull();
    // Os outros tipos de renúncia não entram.
    expect(notaDoCheckAutomatico([verificarRenuncia({ tarefa: "RENÚNCIA / SUBSTABELECIMENTO" })])).toBeNull();
  });
});

describe("VERIFICAR RENÚNCIA: o VIOS divide entre as estagiárias (pedido de 18/11/2026)", () => {
  // 0010529-70: vistada para a Marina; o VIOS pôs a Natalia (CI 943300) e a Maria checou à mão.
  const renuncia = agendamento({
    etiqueta: "PROVIDENCIA",
    tarefa: "VERIFICAR RENÚNCIA",
    data: "2026-11-19",
    dataFatal: null,
    diasPrazo: null,
    contagemPrazo: null,
    responsavel: "Marina Silva Pinelli",
    revisor: null,
    viosTarefaId: "943300",
    viosTarefas: [gravada({ ci: "943300", tipo: "VERIFICAR RENÚNCIA", data: "2026-11-19", dataLimite: "2026-11-19", responsaveis: "Natalia Borges Breve" })],
  });

  it("a responsável que o VIOS pôs vale: não é divergência, e o check é o automático", () => {
    const comparacao = compararTarefa(renuncia);
    expect(comparacao.responsavel).toMatchObject({ situacao: "confere", distribuidoPeloVios: true, noVios: ["Natalia Borges Breve"], faltando: [] });
    expect(comparacao.situacao).toBe("confere");
    expect(notaDoCheckAutomatico([renuncia])).toBe(
      "Check automático: VERIFICAR RENÚNCIA única agendada no VIOS (CI 943300), com a data e a responsável que o VIOS distribuiu."
    );
  });

  it("sem a responsável no retorno do robô, fica para conferir; nos outros tipos, outra pessoa continua divergência", () => {
    expect(compararTarefa({ ...renuncia, viosTarefas: [gravada({ ci: "943300", tipo: "VERIFICAR RENÚNCIA", data: "2026-11-19", responsaveis: null })] }).situacao).toBe("conferir");
    const outra = compararTarefa(agendamento({ viosTarefas: [gravada({ responsaveis: "Outra Pessoa" })] }));
    expect(outra.responsavel.situacao).toBe("diverge");
    expect(outra.responsavel.distribuidoPeloVios).toBeUndefined();
  });
});

describe("VERIFICAR RENÚNCIA da Operações Legais pedida sem responsável", () => {
  it("vale quem o VIOS definiu, e o check é o automático", () => {
    const renuncia = agendamento({
      etiqueta: "PROVIDENCIA",
      tarefa: "VERIFICAR RENÚNCIA",
      data: "2026-11-23",
      dataFatal: null,
      diasPrazo: null,
      contagemPrazo: null,
      responsavel: "",
      revisor: null,
      viosTarefaId: "945000",
      viosTarefas: [gravada({ ci: "945000", tipo: "VERIFICAR RENÚNCIA", data: "2026-11-23", dataLimite: "2026-11-23", responsaveis: "Maria Julia Pereira" })],
    });
    expect(compararTarefa(renuncia).responsavel).toMatchObject({ pedido: [], noVios: ["Maria Julia Pereira"], situacao: "confere", distribuidoPeloVios: true });
    expect(notaDoCheckAutomatico([renuncia])).toContain("a responsável que o VIOS distribuiu");
  });
});

describe("VERIFICAR RENÚNCIA que ficou só com o usuário do robô", () => {
  it("o VIOS não dividiu: é divergência e vai para o check manual", () => {
    const renuncia = agendamento({
      etiqueta: "PROVIDENCIA",
      tarefa: "VERIFICAR RENÚNCIA",
      data: "2026-11-23",
      dataFatal: null,
      diasPrazo: null,
      contagemPrazo: null,
      responsavel: "",
      revisor: null,
      viosTarefaId: "945001",
      viosTarefas: [gravada({ ci: "945001", tipo: "VERIFICAR RENÚNCIA", data: "2026-11-23", dataLimite: "2026-11-23", responsaveis: "Fênix Agendador" })],
    });
    const comparacao = compararTarefa(renuncia);
    expect(comparacao.situacao).toBe("diverge");
    expect(comparacao.divergencias.map((divergencia) => divergencia.texto)).toEqual(["o VIOS não dividiu entre as estagiárias: ficou com Fênix Agendador"]);
    expect(notaDoCheckAutomatico([renuncia])).toBeNull();
  });
});

describe("soATarefaNoViosPeloRobo", () => {
  // 1000332-10 (02/12/2026): INDICAR ROL DE TESTEMUNHAS com fatal; o VIOS criou só ela.
  const rol = (campos: Partial<AgendamentoResumo> = {}) =>
    agendamento({
      tarefa: "INDICAR ROL DE TESTEMUNHAS",
      tarefaId: "116",
      data: "2026-12-11",
      dataFatal: "2026-12-16",
      viosTarefas: [gravada({ ci: "947454", tipo: "INDICAR ROL DE TESTEMUNHAS", data: "2026-12-11", dataLimite: "2026-12-11" })],
      ...campos,
    });

  it("avisa o Prazo com fatal que ficou só com a tarefa pedida no VIOS", () => {
    expect(soATarefaNoViosPeloRobo(rol())).toBe(true);
  });

  it("não avisa quando o VIOS criou o Revisar e o Protocolar", () => {
    const comFluxo = rol({
      viosTarefas: [
        gravada({ ci: "947455", tipo: "MANIFESTAÇÃO - FLUXO D1" }),
        gravada({ ci: "947456", tipo: "1. CIÊNCIA DOS AGENDAMENTOS", principal: false }),
        gravada({ ci: "947457", tipo: "2. REVISAR", principal: false }),
        gravada({ ci: "947458", tipo: "3. PROTOCOLAR", principal: false }),
      ],
    });
    expect(soATarefaNoViosPeloRobo(comFluxo)).toBe(false);
  });

  it("não avisa sem fatal, fora do Prazo, simulada, não enviada ou sem a tarefa pedida no retorno do robô", () => {
    expect(soATarefaNoViosPeloRobo(rol({ dataFatal: null }))).toBe(false);
    expect(soATarefaNoViosPeloRobo(rol({ etiqueta: "PROVIDENCIA", tarefa: "CIÊNCIA NF" }))).toBe(false);
    expect(soATarefaNoViosPeloRobo(rol({ envioSimulado: true }))).toBe(false);
    expect(soATarefaNoViosPeloRobo(rol({ envioStatus: "enviado" }))).toBe(false);
    expect(soATarefaNoViosPeloRobo(rol({ viosTarefas: [gravada({ ci: "950988", tipo: "AGENDAMENTO PUBLICAÇÕES", principal: false })] }))).toBe(false);
    expect(soATarefaNoViosPeloRobo(rol({ viosTarefas: null }))).toBe(false);
  });
});
