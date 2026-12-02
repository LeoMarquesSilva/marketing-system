import { describe, expect, it } from "vitest";
import { avisosDaAbertura, divergenciasDoPedido, situacaoNoCheck, tarefasParaOCheck } from "./check";
import type { RoboDoPedido, TarefaDoPedido } from "./tipos";

const contestacao: TarefaDoPedido = {
  etiqueta: "PRAZO",
  tarefa: "CONTESTAÇÃO",
  tarefaId: "123",
  data: "2026-12-10",
  dataFatal: "2026-12-15",
  diasPrazo: 15,
  contagemPrazo: "uteis",
  origemPrazo: null,
  hora: null,
  horaFim: null,
  dataLimite: null,
  responsavel: "Ana Souza",
  responsavelId: "9",
  revisor: null,
  revisorId: null,
  observacao: null,
  fluxoDatas: [],
};

const pedido = (robo: RoboDoPedido | null, tarefas: TarefaDoPedido[] | null = [contestacao]) => ({ id: "p1", tarefas, robo });

describe("Check da Central: pedido × VIOS", () => {
  it("o que o robô devolveu bate com o pedido: confere, com o CI da tarefa", () => {
    const s = pedido({
      situacao: "feito",
      tarefas: [{ chave: "p1:1", tarefa: "CONTESTAÇÃO", ci: "950001", data: "10/12/2026" }],
      tarefasVios: { "p1:1": [{ ci: "950001", tipo: "CONTESTAÇÃO", principal: true, data: "2026-12-10", dataLimite: null, hora: null, responsaveis: "Ana Souza" }] },
    });
    const [tarefa] = tarefasParaOCheck(s);
    expect(tarefa).toMatchObject({ viosTarefaId: "950001", envioStatus: "concluido" });
    expect(situacaoNoCheck(s)).toBe("confere");
    expect(divergenciasDoPedido(s)).toEqual([]);
  });

  it("data diferente no VIOS: diverge, com o texto para o Encontrei erro", () => {
    const s = pedido({
      situacao: "feito",
      tarefas: [{ chave: "p1:1", tarefa: "CONTESTAÇÃO", ci: "950001", data: "11/12/2026" }],
      tarefasVios: { "p1:1": [{ ci: "950001", tipo: "CONTESTAÇÃO", principal: true, data: "2026-12-11", dataLimite: null, hora: null, responsaveis: "Ana Souza" }] },
    });
    expect(situacaoNoCheck(s)).toBe("diverge");
    expect(divergenciasDoPedido(s)[0]).toMatch(/^CONTESTAÇÃO \(CI 950001\): data pedida 10\/12\/2026, no VIOS 11\/12\/2026/);
  });

  it("sem o que o robô devolveu, ou só a pasta: conferir no VIOS", () => {
    // Pedido de antes da chave guardada: o CI vem pelo nome da tarefa.
    const antigo = pedido({ situacao: "feito", tarefas: [{ tarefa: "CONTESTAÇÃO", ci: "950001", data: null }] });
    expect(tarefasParaOCheck(antigo)[0]?.viosTarefaId).toBe("950001");
    expect(situacaoNoCheck(antigo)).toBe("conferir");
    expect(situacaoNoCheck(pedido({ situacao: "feito" }, null))).toBe("conferir");
  });

  it("tarefa que o robô não criou: aparece com o erro", () => {
    const s = pedido({ situacao: "feito", tarefas: [{ chave: "p1:1", tarefa: "CONTESTAÇÃO", ci: null, data: null, erro: "sem tempo" }] });
    expect(tarefasParaOCheck(s)[0]).toMatchObject({ envioStatus: "erro", envioErro: "sem tempo", viosTarefaId: null });
  });

  it("avisos da abertura sem o 'Pasta aberta no VIOS', que a tela já mostra", () => {
    expect(
      avisosDaAbertura({
        situacao: "feito",
        abertura: { tarefas: [], avisos: ["Pasta aberta no VIOS: CI 61700.", "As partes ativas e passivas (pessoas do VIOS) não foram incluídas: inclua à mão."] },
      })
    ).toEqual(["As partes ativas e passivas (pessoas do VIOS) não foram incluídas: inclua à mão."]);
    expect(avisosDaAbertura(null)).toEqual([]);
  });
});
