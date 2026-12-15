import { describe, expect, it } from "vitest";
import { herdar, linhaDoVios, montarListas, mudouNoVios, precisaConferir, type TarefaVios } from "./montar";

const base: TarefaVios = {
  ci: "0",
  ci_do_processo: "32222",
  data_para_conclusao: "2026-12-14",
  nro_cnj: "0000000-00.2026.8.26.0100",
  area_do_processo: "Insolvência",
  tarefa: "3. PROTOCOLAR",
  tarefa_pai: "EMBARGOS DE DECLARAÇÃO",
  grupo_cliente: "Grupo Teste",
  responsaveis: ["Samuel Willian Silva", "Pessoa Um"],
  vios_status: "Aberta",
  data_conclusao: null,
  sincronizado_em: null,
};
const t = (dados: Partial<TarefaVios>): TarefaVios => ({ ...base, ...dados });
const mapa = (...tarefas: TarefaVios[]) => new Map(tarefas.map((x) => [x.ci, x]));

describe("montarListas", () => {
  it("separa D-1 (data de hoje) de FATAIS (data passada e aberta)", () => {
    const { linhas } = montarListas("2026-12-14", [t({ ci: "10" }), t({ ci: "20", data_para_conclusao: "2026-12-11" })], mapa());
    expect(linhas.map((l) => [l.ci, l.quadro])).toEqual([["10", "d1"], ["20", "fatal"]]);
  });

  it("D-1 protocolado hoje entra; protocolado antes, cancelado, concluído atrasado e data futura não", () => {
    const { linhas } = montarListas(
      "2026-12-14",
      [
        t({ ci: "10", vios_status: "Concluída", data_conclusao: "2026-12-14" }),
        t({ ci: "9", vios_status: "Concluída", data_conclusao: "2026-12-11" }),
        t({ ci: "11", vios_status: "Cancelada" }),
        t({ ci: "12", data_para_conclusao: "2026-12-11", vios_status: "Concluída" }),
        t({ ci: "13", data_para_conclusao: "2026-12-15" }),
      ],
      mapa()
    );
    expect(linhas.map((l) => l.ci)).toEqual(["10"]);
    expect(linhas[0].vios_protocolado_em).toBe("2026-12-14");
  });

  it("aberto há mais de 30 dias vai para o aviso, não para a lista", () => {
    const { linhas, antigos } = montarListas("2026-12-14", [t({ ci: "1000", data_para_conclusao: "2026-10-21" }), t({ ci: "1001", data_para_conclusao: "2026-11-14" })], mapa());
    expect(antigos.map((a) => a.ci)).toEqual(["1000"]);
    expect(linhas.map((l) => l.ci)).toEqual(["1001"]);
  });

  it("acha Enviar e Revisar do mesmo fluxo pelas CIs anteriores e tira o Samuel dos responsáveis", () => {
    const enviar = t({ ci: "945880", tarefa: "EMBARGOS DE DECLARAÇÃO", tarefa_pai: null, vios_status: "Concluída", data_conclusao: "2026-12-10" });
    const revisar = t({ ci: "945881", tarefa: "2. REVISAR", responsaveis: ["Pessoa Dois"] });
    const { linhas } = montarListas("2026-12-14", [t({ ci: "945882" })], mapa(enviar, revisar));
    expect(linhas[0]).toMatchObject({ vios_enviado_em: "2026-12-10", vios_revisado_em: null, revisor_vios: "Pessoa Dois", responsaveis_protocolo: ["Pessoa Um"] });
  });

  it("não usa as etapas de outra pasta nem de outra peça", () => {
    const outraPasta = t({ ci: "945881", tarefa: "2. REVISAR", ci_do_processo: "1", responsaveis: ["Pessoa Dois"] });
    const outraPeca = t({ ci: "945880", tarefa: "2. REVISAR", tarefa_pai: "MEMORIAIS", responsaveis: ["Pessoa Três"] });
    const { linhas } = montarListas("2026-12-14", [t({ ci: "945882" })], mapa(outraPasta, outraPeca));
    expect(linhas[0].revisor_vios).toBeNull();
  });

  it("mantém o Samuel quando ele é o único responsável", () => {
    const { linhas } = montarListas("2026-12-14", [t({ ci: "10", responsaveis: ["Samuel Willian Silva"] })], mapa());
    expect(linhas[0].responsaveis_protocolo).toEqual(["Samuel Willian Silva"]);
  });
});

describe("herdar", () => {
  it("leva o revisor e os Sim, deixa o Não em branco", () => {
    expect(herdar({ ci: "1", enviado: true, revisado: false, protocolado: null, responsavel_revisao: "Pessoa Dois" })).toEqual({ enviado: true, responsavel_revisao: "Pessoa Dois" });
    expect(herdar(undefined)).toEqual({});
  });
});

describe("mudouNoVios", () => {
  const vios = linhaDoVios(t({ ci: "10" }), mapa());
  it("só acusa quando algum dado do VIOS é diferente", () => {
    expect(mudouNoVios({ ...vios, enviado: true }, vios)).toBe(false);
    expect(mudouNoVios({ ...vios, vios_data: "2026-12-18" }, vios)).toBe(true);
  });
});

describe("precisaConferir", () => {
  // Horários em UTC: 2h15 e 12h15 de Brasília são 5h15 e 15h15.
  it("confere de novo depois de cada leitura do VIOS, e só uma vez", () => {
    expect(precisaConferir(null, new Date("2026-12-14T11:00:00Z"))).toBe(true);
    expect(precisaConferir("2026-12-14T09:15:00Z", new Date("2026-12-14T14:00:00Z"))).toBe(false);
    expect(precisaConferir("2026-12-14T09:15:00Z", new Date("2026-12-14T15:20:00Z"))).toBe(true);
    expect(precisaConferir("2026-12-14T15:20:00Z", new Date("2026-12-14T20:00:00Z"))).toBe(false);
  });
});
