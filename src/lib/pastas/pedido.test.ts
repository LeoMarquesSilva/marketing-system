import { describe, expect, it } from "vitest";
import { andamentoNoRobo, cnjDoPedido, departamentoDoPedido, descricaoDasTarefas, lerPedido, linhaDasTarefas, type LinhaDoRobo } from "./pedido";
import type { RoboDoPedido, TarefaDoPedido } from "./tipos";

const tarefa = (base: Partial<TarefaDoPedido> = {}): TarefaDoPedido => ({
  etiqueta: "PRAZO",
  tarefa: "CONTESTAÇÃO",
  tarefaId: "418",
  data: "2026-12-10",
  dataFatal: "2026-12-15",
  diasPrazo: 15,
  contagemPrazo: "uteis",
  origemPrazo: "atalho",
  hora: null,
  horaFim: null,
  dataLimite: null,
  responsavel: "Pamela Klava Senna Patricio",
  responsavelId: "301",
  revisor: "Caroline Simel Abdalla",
  revisorId: "120",
  observacao: "Defesa com base na audiência UNA",
  fluxoDatas: [{ caminho: ["CONTESTAÇÃO", "2. REVISAR"], data: "2026-12-11" }],
  ...base,
});

describe("lerPedido", () => {
  it("aceita o pedido com CNJ, área, cliente e ação", () => {
    const { dados, erros } = lerPedido({
      processo: " 00125599820265150045 ",
      escritorio: "Trabalhista",
      cliente: "ABITI COMERCIO DE VESTUARIO LTDA",
      tipoAcao: "Reclamação Trabalhista",
      dataReferencia: "2026-11-30",
      observacao: "Audiência UNA em 27/01/2027",
    });
    expect(erros).toEqual({});
    expect(dados.dataReferencia).toBe("2026-11-30");
    expect(cnjDoPedido(dados.processo)).toBe("0012559-98.2026.5.15.0045");
  });

  it("recusa o pedido sem CNJ válido e aponta os obrigatórios", () => {
    const { erros } = lerPedido({ processo: "CI 61651", escritorio: "Marketing", dataReferencia: "31/12" });
    expect(Object.keys(erros).sort()).toEqual(["cliente", "dataReferencia", "escritorio", "processo", "tipoAcao"]);
    expect(erros.processo).toMatch(/20 dígitos/);
  });
});

describe("descrição e departamento", () => {
  it("lista as tarefas pedidas, ou diz que é só abrir", () => {
    expect(descricaoDasTarefas([tarefa(), tarefa({ tarefa: "AUDIÊNCIA UNA" }), tarefa()])).toBe("CONTESTAÇÃO · AUDIÊNCIA UNA");
    expect(descricaoDasTarefas([])).toBe("Só abrir a pasta");
  });

  it("a Cível | Insolvência é do departamento da Insolvência", () => {
    expect(departamentoDoPedido("Cível | Insolvência")).toBe("INSOLVÊNCIA");
    expect(departamentoDoPedido("Trabalhista")).toBe("TRABALHISTA");
  });
});

describe("linhaDasTarefas", () => {
  const pedido = { id: "p1", cnj: "0012559-98.2026.5.15.0045", pastaCi: null, escritorio: "Trabalhista", solicitante: "Caroline Simel Abdalla" };

  it("lança tudo direto na pasta, sem falar em publicação", () => {
    const linha = linhaDasTarefas(pedido, [tarefa(), tarefa({ etiqueta: "COMPROMISSO", tarefa: "AUDIÊNCIA UNA", tarefaId: "77", data: "2027-01-27", dataFatal: null, hora: "09:00", horaFim: "10:00", revisor: "Caroline Simel Abdalla" })], { simular: false });
    expect(linha).toMatchObject({ pasta: pedido.cnj, ci_pasta: null, simular: false, etiqueta_id: "1", data: "10/12/2026" });
    const lancamento = linha!.lancamento as { agendar_na_pasta: boolean; pedido_pasta: boolean; texto_publicacao: null; tarefas: Record<string, unknown>[] };
    expect(lancamento.agendar_na_pasta).toBe(true);
    expect(lancamento.pedido_pasta).toBe(true);
    expect(lancamento.texto_publicacao).toBeNull();
    expect(lancamento.tarefas[0]).toMatchObject({
      chave: "p1:1",
      tarefa_id: "418",
      observacao: "Pedido de abertura de pasta de Caroline Simel Abdalla (ORQESTRAI)\nDefesa com base na audiência UNA",
      fluxo_datas: [{ caminho: ["CONTESTAÇÃO", "2. REVISAR"], data: "11/12/2026" }],
    });
    // Audiência do Trabalhista: o revisor vai na tarefa, com a hora.
    expect(lancamento.tarefas[1]).toMatchObject({ chave: "p1:2", etiqueta_id: "205", hora: "09:00", hora_fim: "10:00", revisor_na_tarefa: true });
  });

  it("sem tarefas, nenhuma linha", () => {
    expect(linhaDasTarefas(pedido, [], { simular: false })).toBeNull();
  });
});

describe("andamentoNoRobo", () => {
  const robo: RoboDoPedido = { situacao: "fila", aberturaId: "a1", tarefasIds: ["t1"] };
  const linha = (base: Partial<LinhaDoRobo>): LinhaDoRobo => ({ id: "x", status: "pendente", erro: null, simular: false, resultado: null, ...base });

  it("na fila, nada muda", () => {
    expect(andamentoNoRobo(robo, { abertura: linha({ status: "processando" }), tarefas: linha({}) }, null)).toBeNull();
    expect(andamentoNoRobo(robo, { abertura: linha({ status: "concluido", resultado: { ci_pasta: "61700" } }), tarefas: linha({ status: "enviado" }) }, null)).toBeNull();
  });

  it("abriu e lançou: vai ao Check, com a pasta, os CIs, como ficou no VIOS e os avisos da abertura", () => {
    const fim = andamentoNoRobo(
      robo,
      {
        abertura: linha({
          status: "concluido",
          resultado: {
            ci_pasta: "61700",
            processos_id: "61700",
            tarefas: [{ tarefa: "ATUALIZAÇÃO DE CADASTRO", ci_vios: "950000", data: "03/12/2026" }],
            avisos: ["Pasta aberta no VIOS: CI 61700.", "As partes ativas e passivas (pessoas do VIOS) não foram incluídas: inclua à mão.", 7],
          },
        }),
        tarefas: linha({
          status: "concluido",
          resultado: {
            tarefas: [{ chave: "p1:1", tarefa: "CONTESTAÇÃO", ci_vios: 950001, data: "10/12/2026" }],
            tarefas_vios: [{ chave: "p1:1", ci: 950001, tipo: "CONTESTAÇÃO", principal: true, data: "10/12/2026", hora: null, responsaveis: "Ana Souza" }],
          },
        }),
      },
      null
    );
    expect(fim).toMatchObject({
      status: "conferir",
      pastaCi: "61700",
      robo: {
        situacao: "feito",
        tarefas: [{ tarefa: "CONTESTAÇÃO", ci: "950001" }],
        tarefasVios: { "p1:1": [{ ci: "950001", data: "2026-12-10", responsaveis: "Ana Souza", principal: true }] },
        abertura: {
          tarefas: [{ tarefa: "ATUALIZAÇÃO DE CADASTRO", ci: "950000" }],
          avisos: ["Pasta aberta no VIOS: CI 61700.", "As partes ativas e passivas (pessoas do VIOS) não foram incluídas: inclua à mão."],
        },
      },
    });
    expect(fim?.linkVios).toContain("processos_id=61700");
  });

  it("só as tarefas, na pasta que já existia: sem a parte da abertura", () => {
    const fim = andamentoNoRobo(
      { situacao: "fila", tarefasIds: ["t1"], pastaJaExistia: true },
      { abertura: null, tarefas: linha({ status: "concluido", resultado: { tarefas: [{ chave: "p1:1", tarefa: "CONTESTAÇÃO", ci_vios: 950001 }] } }) },
      "61200"
    );
    expect(fim).toMatchObject({ status: "conferir", pastaCi: "61200", robo: { situacao: "feito", abertura: null } });
    expect(fim?.robo.tarefasVios).toBeUndefined();
  });

  it("erro na abertura ou nas tarefas volta ao cadastro com a mensagem do robô", () => {
    expect(andamentoNoRobo(robo, { abertura: linha({ status: "erro", erro: "já tem pasta no VIOS (CI 61200)" }), tarefas: linha({}) }, null)).toMatchObject({
      status: "pendente",
      robo: { situacao: "erro", erro: "Abertura da pasta: já tem pasta no VIOS (CI 61200)" },
    });
    expect(
      andamentoNoRobo({ situacao: "fila", tarefasIds: ["t1"], pastaJaExistia: true }, { abertura: null, tarefas: linha({ status: "erro", erro: "Timeout" }) }, "61200")
    ).toMatchObject({ status: "pendente", pastaCi: "61200", robo: { situacao: "erro", erro: "Tarefas: Timeout" } });
  });

  it("simulação não conta como feito", () => {
    expect(andamentoNoRobo({ situacao: "fila", tarefasIds: ["t1"] }, { abertura: null, tarefas: linha({ status: "concluido", simular: true }) }, "61200")).toMatchObject({
      status: "pendente",
      robo: { situacao: "erro" },
    });
  });
});
