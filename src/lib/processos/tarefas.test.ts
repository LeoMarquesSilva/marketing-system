import { describe, expect, it } from "vitest";
import { validarAgendamentos, type EtiquetaAgendamento, type OpcaoTarefa } from "@/lib/vistagem/agendamento";
import { criarCalendario } from "@/lib/vistagem/dias-uteis";
import { agendamentoComDataPropria, dataDaTarefa, faltaNaTarefa, pessoasDaTarefa, quandoDaTarefa, regraDoRevisor, type TarefaDoProcesso } from "./tarefas";

const HOJE = "2027-03-01";
const daPasta = { responsavel: "Ana Souza", revisor: "Bruno Lima" };

const tarefa = (parcial: Partial<TarefaDoProcesso>): TarefaDoProcesso => ({
  etiqueta: "PROVIDENCIA",
  ato: "Juntar a procuração",
  tarefaId: "10",
  tarefaNome: "JUNTAR DOCUMENTO",
  area: "Cível",
  dataFatal: null,
  data: "2027-03-05",
  hora: null,
  horaFim: null,
  dataLimite: null,
  ...parcial,
});
const compromisso = (parcial: Partial<TarefaDoProcesso> = {}) =>
  tarefa({ etiqueta: "COMPROMISSO", ato: "Audiência una", tarefaNome: "AUDIÊNCIA UNA", hora: "14:00", horaFim: "15:00", ...parcial });

describe("o que falta na tarefa", () => {
  it("pede a tarefa da lista em qualquer classe", () => {
    for (const etiqueta of ["PRAZO", "PROVIDENCIA", "COMPROMISSO"] as const) expect(faltaNaTarefa(tarefa({ etiqueta, tarefaId: null }), HOJE)).toMatch(/Escolha a tarefa/);
  });

  it("no Prazo, pede a fatal, e não a data nem o horário", () => {
    expect(faltaNaTarefa(tarefa({ etiqueta: "PRAZO", data: null }), HOJE)).toMatch(/data da intimação e os dias/);
    expect(faltaNaTarefa(tarefa({ etiqueta: "PRAZO", data: null, dataFatal: "2027-03-22" }), HOJE)).toBeNull();
  });

  it("na Providência, pede só a data, a partir de hoje", () => {
    expect(faltaNaTarefa(tarefa({}), HOJE)).toBeNull();
    expect(faltaNaTarefa(tarefa({ data: HOJE }), HOJE)).toBeNull();
    expect(faltaNaTarefa(tarefa({ data: null }), HOJE)).toMatch(/Escolha a data/);
    expect(faltaNaTarefa(tarefa({ data: "2027-02-26" }), HOJE)).toBe("A data 26/02/2027 já passou: escolha outra.");
  });

  it("no Compromisso, pede o horário e a hora final depois dele", () => {
    expect(faltaNaTarefa(compromisso(), HOJE)).toBeNull();
    expect(faltaNaTarefa(compromisso({ horaFim: null }), HOJE)).toBeNull();
    expect(faltaNaTarefa(compromisso({ hora: null }), HOJE)).toMatch(/horário/);
    expect(faltaNaTarefa(compromisso({ horaFim: "14:00" }), HOJE)).toMatch(/hora final/);
  });

  it("na SESSÃO DE JULGAMENTO, a data limite não fica antes da sessão", () => {
    const sessao = { tarefaNome: "SESSÃO DE JULGAMENTO", ato: "Sessão" };
    expect(faltaNaTarefa(compromisso({ ...sessao, dataLimite: "2027-03-04" }), HOJE)).toMatch(/data limite/);
    expect(faltaNaTarefa(compromisso({ ...sessao, dataLimite: "2027-03-09" }), HOJE)).toBeNull();
  });

  it("na CIÊNCIA NF, o nome da tarefa não serve de justificativa", () => {
    expect(faltaNaTarefa(tarefa({ tarefaNome: "CIÊNCIA NF", ato: "Ciência NF" }), HOJE)).toMatch(/justificativa/);
    expect(faltaNaTarefa(tarefa({ tarefaNome: "CIÊNCIA NF", ato: "Processo já arquivado" }), HOJE)).toBeNull();
  });
});

describe("quem vai na tarefa", () => {
  it("a Providência não tem revisor, nem o da pasta", () => {
    expect(regraDoRevisor(tarefa({}))).toBe("nao_tem");
    expect(pessoasDaTarefa({ ...tarefa({}), responsavel: null, revisor: null }, daPasta)).toEqual({ responsavel: "Ana Souza", revisor: null, falta: null });
  });

  it("no Prazo, o vazio leva os da pasta, e sem eles falta", () => {
    const prazo = { ...tarefa({ etiqueta: "PRAZO" }), responsavel: null, revisor: "Carla Dias" };
    expect(pessoasDaTarefa(prazo, daPasta)).toEqual({ responsavel: "Ana Souza", revisor: "Carla Dias", falta: null });
    expect(pessoasDaTarefa({ ...prazo, revisor: null }, { responsavel: null, revisor: null }).falta).toBe("Escolha o responsável e o revisor.");
  });

  it("no Compromisso o revisor é opcional, menos na audiência da Trabalhista", () => {
    const semRevisor = { responsavel: null, revisor: null };
    expect(pessoasDaTarefa({ ...compromisso({ tarefaNome: "REUNIÃO" }), ...semRevisor }, daPasta)).toEqual({ responsavel: "Ana Souza", revisor: null, falta: null });
    const trabalhista = compromisso({ area: "Trabalhista" });
    expect(regraDoRevisor(trabalhista)).toBe("obrigatorio");
    expect(pessoasDaTarefa({ ...trabalhista, ...semRevisor }, daPasta).revisor).toBe("Bruno Lima");
  });

  it("a VERIFICAR RENÚNCIA da Operações Legais vai sem responsável: o VIOS distribui", () => {
    const renuncia = tarefa({ tarefaNome: "VERIFICAR RENÚNCIA", area: "Operações Legais" });
    expect(pessoasDaTarefa({ ...renuncia, responsavel: "Ana Souza", revisor: null }, daPasta)).toEqual({ responsavel: null, revisor: null, falta: null });
  });
});

describe("a data da tarefa, por extenso e para ordenar", () => {
  it("fatal no Prazo, data na Providência, horário no Compromisso", () => {
    expect(quandoDaTarefa(tarefa({ etiqueta: "PRAZO", dataFatal: "2027-03-22" }))).toBe("fatal 22/03/2027");
    expect(quandoDaTarefa(tarefa({}))).toBe("em 05/03/2027");
    expect(quandoDaTarefa(compromisso())).toBe("em 05/03/2027, das 14:00 às 15:00");
    expect(dataDaTarefa(tarefa({ etiqueta: "PRAZO", dataFatal: "2027-03-22" }))).toBe("2027-03-22");
    expect(dataDaTarefa(compromisso())).toBe("2027-03-05");
  });
});

describe("o que vai ao robô passa na validação da Vistagem", () => {
  const opcao = (id: string, nome: string): OpcaoTarefa => ({ id, nome });
  const tarefas: Record<EtiquetaAgendamento, OpcaoTarefa[]> = {
    PRAZO: [],
    PROVIDENCIA: [opcao("10", "JUNTAR DOCUMENTO"), opcao("11", "CIÊNCIA NF")],
    COMPROMISSO: [opcao("20", "AUDIÊNCIA UNA")],
  };
  const contexto = {
    tarefas,
    usuarios: [{ id: "1", nome: "Ana Souza" }, { id: "2", nome: "Bruno Lima" }],
    ehDiaUtil: criarCalendario([]),
    cadeiaDaTarefa: () => null,
    hoje: HOJE,
    area: "Trabalhista",
  };
  const semAutos = { dataIntimacao: null, formaIntimacao: null, pagina: null, trecho: null };

  it("Providência à mão: data, responsável e o que fazer na descrição", () => {
    const pronta = { ...tarefa({}), ...semAutos, responsavel: "Ana Souza", revisor: null };
    const validado = validarAgendamentos([agendamentoComDataPropria(pronta)], contexto);
    expect(validado).toMatchObject({ ok: true, itens: [{ etiqueta: "PROVIDENCIA", data: "2027-03-05", responsavel: "Ana Souza", revisor: null, observacao: "Juntar a procuração" }] });
  });

  it("Compromisso: horário, hora final e revisor", () => {
    const pronta = { ...compromisso({ tarefaId: "20", area: "Trabalhista" }), ...semAutos, responsavel: "Ana Souza", revisor: "Bruno Lima" };
    const validado = validarAgendamentos([agendamentoComDataPropria(pronta)], contexto);
    // O texto igual ao nome da tarefa não se repete na descrição.
    expect(validado).toMatchObject({ ok: true, itens: [{ etiqueta: "COMPROMISSO", hora: "14:00", horaFim: "15:00", revisor: "Bruno Lima", observacao: null }] });
  });

  it("achada nos autos, a descrição diz de onde veio; na CIÊNCIA NF, só a justificativa", () => {
    const dosAutos = { dataIntimacao: "2027-02-10", formaIntimacao: "DJEN", pagina: 12, trecho: "Junte-se a procuração." };
    expect(agendamentoComDataPropria({ ...tarefa({}), ...dosAutos, responsavel: "Ana Souza", revisor: null }).observacao).toBe(
      'DJEN em 10/02/2027 (p. 12) para: Juntar a procuração.\nTrecho: "Junte-se a procuração."'
    );
    const nf = tarefa({ tarefaId: "11", tarefaNome: "CIÊNCIA NF", ato: "Processo já arquivado" });
    expect(agendamentoComDataPropria({ ...nf, ...dosAutos, responsavel: "Ana Souza", revisor: null }).observacao).toBe("Processo já arquivado");
  });
});
