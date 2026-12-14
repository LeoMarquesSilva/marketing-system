import { describe, expect, it } from "vitest";
import { AJUSTE_AUTOMATICO, ajusteDoTipo, tipoAtualNoVios } from "./tipo-atual";

describe("número da tarefa que saiu da lista do VIOS", () => {
  const insolvencia = [
    { id: "487", nome: "EMBARGOS DE DECLARAÇÃO" },
    { id: "619", nome: "1. CIÊNCIA DOS AGENDAMENTOS" },
    { id: "36", nome: "APELAÇÃO" },
    { id: "486", nome: "APELAÇÃO" },
  ];

  it("2166876-03 (14/12/2026): o EMBARGOS DE DECLARAÇÃO 19 vira o 487", () => {
    expect(tipoAtualNoVios({ tarefa: "EMBARGOS DE DECLARAÇÃO", tarefaId: "19" }, insolvencia)).toBe("487");
    expect(tipoAtualNoVios({ tarefa: "Embargos de declaracao", tarefaId: "19" }, insolvencia)).toBe("487");
  });

  it("o número que continua na lista não muda, mesmo com outro de mesmo nome", () => {
    expect(tipoAtualNoVios({ tarefa: "EMBARGOS DE DECLARAÇÃO", tarefaId: "487" }, insolvencia)).toBeNull();
    expect(tipoAtualNoVios({ tarefa: "APELAÇÃO", tarefaId: "36" }, insolvencia)).toBeNull();
  });

  it("sem um único tipo com o mesmo nome, fica como está (o robô avisa)", () => {
    expect(tipoAtualNoVios({ tarefa: "APELAÇÃO", tarefaId: "40" }, insolvencia)).toBeNull();
    expect(tipoAtualNoVios({ tarefa: "INDICAR ROL DE TESTEMUNHAS", tarefaId: "116" }, insolvencia)).toBeNull();
  });

  it("sem número, sem nome ou sem a lista, fica como está", () => {
    expect(tipoAtualNoVios({ tarefa: "EMBARGOS DE DECLARAÇÃO", tarefaId: null }, insolvencia)).toBeNull();
    expect(tipoAtualNoVios({ tarefa: "", tarefaId: "19" }, insolvencia)).toBeNull();
    expect(tipoAtualNoVios({ tarefa: "EMBARGOS DE DECLARAÇÃO", tarefaId: "19" }, [])).toBeNull();
  });

  it("a troca fica registrada na tarefa", () => {
    expect(ajusteDoTipo("19", "487", "2026-12-14T20:00:00.000Z")).toEqual({
      por: AJUSTE_AUTOMATICO,
      em: "2026-12-14T20:00:00.000Z",
      mudancas: [{ campo: "Número da tarefa no VIOS", de: "19", para: "487" }],
    });
  });
});
