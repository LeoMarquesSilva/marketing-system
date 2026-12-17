import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({ prazos: new Map<string, Record<string, unknown>>(), historico: [] as string[] }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/vistagem/feriados", () => ({ carregarFeriados: async () => ["2030-04-19"], carregarNomesDosFeriados: async () => ({ "2030-04-19": "Sexta-feira Santa" }) }));
vi.mock("@/lib/vistagem/configuracoes-server", async () => ({ lerConfiguracoes: async () => (await import("@/lib/vistagem/configuracoes")).CONFIGURACOES_PADRAO }));
vi.mock("@/lib/vistagem/sama", async (original) => ({
  ...(await original<typeof import("@/lib/vistagem/sama")>()),
  carregarArvoreVios: async () => new Map(),
  // Etiquetas do VIOS: 1 Prazo, 204 Providência, 205 Compromisso.
  carregarCatalogoProcessos: async () => [
    {
      area: "Trabalhista",
      atualizadoEm: "",
      usuarios: ["Ana Souza", "Bruno Lima"].map((nome, i) => ({ id: String(i), nome })),
      etapas: [
        { id: "1", nome: "CONTESTAÇÃO", etiquetas: [1] },
        { id: "10", nome: "JUNTAR DOCUMENTO", etiquetas: [204], responsaveis: ["ANA SOUZA", "Fora do VIOS"] },
        { id: "11", nome: "CIÊNCIA NF", etiquetas: [204] },
        { id: "20", nome: "AUDIÊNCIA UNA", etiquetas: [205] },
      ],
    },
  ],
}));
vi.mock("./processos-server", () => ({ registrarNoHistorico: async (_: string, __: string, ___: string | null, novo: string) => void banco.historico.push(novo) }));
vi.mock("./server", () => ({
  falhou: (contexto: string) => {
    throw new Error(contexto);
  },
  db: () => ({
    from: (tabela: string) => {
      if (tabela === "proc_processos") {
        const linha = { data: { id: "p", cnj: "0010001-11.2027.5.15.0001", area: "Trabalhista", orgao_julgador: null, cidade: null }, error: null };
        return { select: () => ({ eq: () => ({ maybeSingle: async () => linha }) }) };
      }
      return {
        insert: (linha: Record<string, unknown>) => {
          const id = `t${banco.prazos.size + 1}`;
          banco.prazos.set(id, { id, ...linha });
          return { select: () => ({ single: async () => ({ data: banco.prazos.get(id), error: null }) }) };
        },
        select: () => ({ eq: (_: string, id: string) => ({ maybeSingle: async () => ({ data: banco.prazos.get(id) ?? null, error: null }) }) }),
        update: (campos: Record<string, unknown>) => ({
          eq: async (_: string, id: string) => {
            banco.prazos.set(id, { ...banco.prazos.get(id), ...campos });
            return { error: null };
          },
        }),
      };
    },
  }),
}));

import { alterarPrazo, decidirPrazo, incluirPrazo, opcoesDePrazo } from "./prazos-server";
import type { Ator } from "./server";

const ator = { authUserId: "u", nome: "Equipe" } as Ator;

describe("tarefas do processo nas três classes", () => {
  beforeEach(() => {
    banco.prazos.clear();
    banco.historico = [];
  });

  it("as listas são as da área em cada classe, com o responsável fixo do tipo", async () => {
    const { listas, tarefas } = await opcoesDePrazo("p");
    // As abas abertas antes do deploy continuam lendo a lista de Prazo em `tarefas`.
    expect(tarefas.map((tarefa) => tarefa.nome)).toEqual(["CONTESTAÇÃO"]);
    expect(listas.PRAZO.map((tarefa) => tarefa.nome)).toEqual(["CONTESTAÇÃO"]);
    expect(listas.PROVIDENCIA.map((tarefa) => tarefa.nome)).toEqual(["CIÊNCIA NF", "JUNTAR DOCUMENTO"]);
    expect(listas.COMPROMISSO.map((tarefa) => tarefa.nome)).toEqual(["AUDIÊNCIA UNA"]);
    expect(listas.PROVIDENCIA[1].responsaveis).toEqual(["Ana Souza"]);
  });

  it("Prazo: a fatal e o fluxo, como sempre, sem data própria", async () => {
    const prazo = await incluirPrazo("p", { ato: "Contestar", tarefaId: "1", dataIntimacao: "2030-03-04", dias: 15, data: "2030-03-05", hora: "10:00" }, ator);
    expect(prazo).toMatchObject({ etiqueta: "PRAZO", situacao: "aceito", tarefaNome: "CONTESTAÇÃO", dataFatal: "2030-03-25", dias: 15, contagem: "uteis", data: null, hora: null });
    expect(prazo.dataEnviar).toBeTruthy();
  });

  it("Providência: só a data; sem texto, o ato é o nome da tarefa", async () => {
    const tarefa = await incluirPrazo("p", { etiqueta: "PROVIDENCIA", tarefaId: "10", data: "2030-03-12", hora: "10:00", dias: 5, dataIntimacao: "2030-03-04" }, ator);
    expect(tarefa).toMatchObject({ etiqueta: "PROVIDENCIA", ato: "JUNTAR DOCUMENTO", tarefaNome: "JUNTAR DOCUMENTO", data: "2030-03-12", hora: null, horaFim: null, dataFatal: null, dias: null, contagem: null, calculo: null });
    expect(banco.historico).toEqual(["JUNTAR DOCUMENTO — em 12/03/2030"]);
  });

  it("Compromisso: horário, e a hora final 1 hora depois quando não vem", async () => {
    const tarefa = await incluirPrazo("p", { etiqueta: "COMPROMISSO", tarefaId: "20", data: "2030-04-15", hora: "14:00" }, ator);
    expect(tarefa).toMatchObject({ etiqueta: "COMPROMISSO", data: "2030-04-15", hora: "14:00", horaFim: "15:00" });
  });

  it("à mão, a incompleta não entra; a sugestão da IA entra e só é aceita completa", async () => {
    await expect(incluirPrazo("p", { ato: "Contestar", tarefaId: "1" }, ator)).rejects.toThrow(/data da intimação e os dias/);
    await expect(incluirPrazo("p", { etiqueta: "COMPROMISSO", tarefaId: "20", data: "2030-04-15" }, ator)).rejects.toThrow(/horário/);
    await expect(incluirPrazo("p", { etiqueta: "PROVIDENCIA", tarefaId: "11", data: "2030-03-12" }, ator)).rejects.toThrow(/justificativa/);
    // A tarefa de uma classe não vale na outra.
    await expect(incluirPrazo("p", { etiqueta: "PROVIDENCIA", tarefaId: "20", data: "2030-03-12", ato: "x" }, ator)).rejects.toThrow(/Escolha a tarefa/);
    expect(banco.prazos.size).toBe(0);

    const daIa = await incluirPrazo("p", { ato: "Contestar", tarefaId: "1", dias: 15 }, ator, { origem: "ia" });
    expect(daIa.situacao).toBe("sugerido");
    await expect(decidirPrazo(daIa.id, "aceitar", null, ator)).rejects.toThrow(/data da intimação/);
    expect((await decidirPrazo(daIa.id, "aceitar", { dataIntimacao: "2030-03-04", tarefaId: "1" }, ator)).situacao).toBe("aceito");
  });

  it("trocar a classe limpa o que era da outra, e a aceita não fica incompleta", async () => {
    const prazo = await incluirPrazo("p", { ato: "Contestar", tarefaId: "1", dataIntimacao: "2030-03-04", dias: 15 }, ator);
    const compromisso = await alterarPrazo(prazo.id, { etiqueta: "COMPROMISSO", ato: null, tarefaId: "20", data: "2030-04-15", hora: "09:30", horaFim: "11:00" }, ator);
    expect(compromisso).toMatchObject({ etiqueta: "COMPROMISSO", ato: "AUDIÊNCIA UNA", dataFatal: null, dataEnviar: null, dias: null, horaFim: "11:00" });
    await expect(alterarPrazo(prazo.id, { hora: null }, ator)).rejects.toThrow(/horário/);
    const deVolta = await alterarPrazo(prazo.id, { etiqueta: "PRAZO", tarefaId: "1", dataIntimacao: "2030-03-04", dias: 15 }, ator);
    expect(deVolta).toMatchObject({ etiqueta: "PRAZO", dataFatal: "2030-03-25", data: null, hora: null, horaFim: null });
  });
});
