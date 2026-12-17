import { describe, expect, it } from "vitest";
import {
  avisoDaDevolucao,
  esperaQuemVistou,
  horaDoLembrete,
  lembreteDaDevolucao,
  motivoCurto,
  quemRefaz,
  somarHorasUteis,
  type PublicacaoDevolvida,
} from "./devolucao-aviso";
import { criarCalendario } from "./dias-uteis";

const ehDiaUtil = criarCalendario(["2026-12-25"]);
/** Horário de Brasília. */
const em = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`);

const devolvida = (campos: Partial<PublicacaoDevolvida> = {}): PublicacaoDevolvida => ({
  id: "p1",
  numero_processo: "0007949-31.2024.8.26.0068",
  numero_processo_original: "00079493120248260068",
  status: "juridico_vistar",
  vistado_por: "mariana",
  revistado_por: null,
  revistado_em: null,
  reaberta_em: null,
  transferido_em: null,
  devolvido_por: "giovanna",
  devolvido_em: em("2026-12-16", "13:34").toISOString(),
  devolucao_motivo: "Data fatal errada: o prazo vence em 15/01",
  devolucao_origem: "conferencia",
  ...campos,
});

describe("quem recebe o aviso da devolução", () => {
  it("quem vistou; na segunda devolução, quem refez a primeira", () => {
    expect(quemRefaz(devolvida())).toBe("mariana");
    expect(quemRefaz(devolvida({ revistado_por: "ana" }))).toBe("ana");
  });

  it("para de esperar quando vista de novo, reabre ou transfere depois da devolução", () => {
    const depois = em("2026-12-16", "15:00").toISOString();
    const antes = em("2026-12-16", "09:00").toISOString();
    expect(esperaQuemVistou(devolvida())).toBe(true);
    expect(esperaQuemVistou(devolvida({ status: "controladoria_vistar" }))).toBe(false);
    expect(esperaQuemVistou(devolvida({ transferido_em: depois }))).toBe(false);
    expect(esperaQuemVistou(devolvida({ transferido_em: antes }))).toBe(true);
    expect(esperaQuemVistou(devolvida({ revistado_em: antes }))).toBe(true);
  });
});

describe("texto do aviso", () => {
  it("diz o processo, o motivo e quem devolveu, e abre a publicação", () => {
    expect(avisoDaDevolucao(devolvida(), "Giovanna Pereira")).toEqual({
      type: "vistagem-devolucao",
      title: "Vistagem devolvida para você",
      body: "0007949-31.2024.8.26.0068\nData fatal errada: o prazo vence em 15/01\nDevolvida por Giovanna Pereira na Conferência",
      url: "/operacoes-legais/vistagem/juridico?publicacao=p1",
      tag: "vistagem-p1",
    });
  });

  it("do Check, sem repetir a origem no motivo", () => {
    const aviso = avisoDaDevolucao(devolvida({ devolucao_origem: "check", devolucao_motivo: "Check da Operações Legais: Tarefa errada: era RÉPLICA" }), null);
    expect(aviso.body).toBe("0007949-31.2024.8.26.0068\nTarefa errada: era RÉPLICA\nDevolvida no Check");
  });

  it("o lembrete troca o primeiro aviso e diz desde quando espera", () => {
    const lembrete = lembreteDaDevolucao(devolvida(), "Giovanna Pereira", em("2026-12-17", "09:05"));
    expect(lembrete.tag).toBe("vistagem-p1");
    expect(lembrete.title).toBe("Lembrete: vistagem devolvida sem refazer");
    expect(lembrete.body).toContain("Devolvida em 16/12 às 13:34 por Giovanna Pereira");
    expect(lembreteDaDevolucao(devolvida(), null, em("2026-12-16", "15:40")).body).toContain("Devolvida às 13:34");
  });

  it("corta o motivo comprido e cobre o vazio", () => {
    expect(motivoCurto("x".repeat(300))).toHaveLength(160);
    expect(motivoCurto("  linha 1\n\nlinha 2 ")).toBe("linha 1 linha 2");
    expect(motivoCurto(null)).toBe("Sem motivo registrado");
  });
});

describe("2 horas úteis", () => {
  it.each([
    ["no meio do dia", "2026-12-16", "13:34", "2026-12-16", "15:34"],
    ["no fim do dia, o que falta fica para o próximo dia útil", "2026-12-16", "17:00", "2026-12-17", "10:00"],
    ["à noite, conta das 9h do dia seguinte", "2026-12-16", "21:15", "2026-12-17", "11:00"],
    ["antes do expediente", "2026-12-16", "07:30", "2026-12-16", "11:00"],
    ["na sexta à tarde, passa o fim de semana", "2026-12-18", "17:30", "2026-12-21", "10:30"],
    ["na véspera do feriado, pula o feriado e o fim de semana", "2026-12-24", "17:00", "2026-12-28", "10:00"],
    ["exatamente até o fim do expediente", "2026-12-16", "16:00", "2026-12-16", "18:00"],
  ])("%s", (_, dia, hora, diaFim, horaFim) => {
    expect(somarHorasUteis(em(dia, hora), 2, ehDiaUtil).toISOString()).toBe(em(diaFim, horaFim).toISOString());
  });

  it("um lembrete por devolução; a devolução nova vale de novo", () => {
    const publicacao = { ...devolvida(), devolucao_lembrete_em: null as string | null };
    expect(horaDoLembrete(publicacao, em("2026-12-16", "15:33"), ehDiaUtil)).toBe(false);
    expect(horaDoLembrete(publicacao, em("2026-12-16", "15:35"), ehDiaUtil)).toBe(true);
    const lembrada = { ...publicacao, devolucao_lembrete_em: em("2026-12-16", "15:35").toISOString() };
    expect(horaDoLembrete(lembrada, em("2026-12-17", "12:00"), ehDiaUtil)).toBe(false);
    const devolvidaDeNovo = { ...lembrada, devolvido_em: em("2026-12-17", "09:00").toISOString() };
    expect(horaDoLembrete(devolvidaDeNovo, em("2026-12-17", "11:00"), ehDiaUtil)).toBe(true);
    expect(horaDoLembrete({ ...publicacao, status: "controladoria_vistar" }, em("2026-12-17", "12:00"), ehDiaUtil)).toBe(false);
  });
});
