import { describe, expect, it } from "vitest";
import { briefingAsText } from "./answers-text";
import { BRIEFING_TEMPLATES, briefingTemplateSections } from "./briefing-templates";
import { briefingProgress, isAnswered, safeFileName, sanitizeAnswers, type BriefingAnswers } from "./types";

const sections = briefingTemplateSections("sistema-marketing-agencia", "Versa Publicidade");
const question = (id: string) => sections.flatMap((s) => s.questions).find((q) => q.id === id)!;

describe("modelo de briefing", () => {
  it("troca {cliente} pelo nome do cliente e não deixa marcador sobrando", () => {
    const json = JSON.stringify(sections);
    expect(json).not.toContain("{cliente}");
    expect(json).toContain("Versa Publicidade");
  });

  it("tem ids únicos de seção, pergunta, opção e módulo", () => {
    for (const template of BRIEFING_TEMPLATES) {
      const list = briefingTemplateSections(template, "X");
      const questionIds = list.flatMap((s) => s.questions.map((q) => q.id));
      expect(new Set(questionIds).size).toBe(questionIds.length);
      expect(new Set(list.map((s) => s.id)).size).toBe(list.length);
      for (const q of list.flatMap((s) => s.questions)) {
        if (q.type === "escolha" || q.type === "multipla") {
          expect(new Set(q.options.map((o) => o.id)).size).toBe(q.options.length);
        }
        if (q.type === "modulos") expect(new Set(q.modules.map((m) => m.id)).size).toBe(q.modules.length);
      }
    }
  });
});

describe("sanitizeAnswers", () => {
  it("descarta pergunta desconhecida, opção que não existe e módulo que não existe", () => {
    const clean = sanitizeAnswers(sections, {
      inventada: "x",
      respondente: "Marcela",
      servicos: { choices: ["redes", "nao-existe"], other: "" },
      "aprovacao-forma": { choice: "nao-existe", other: "" },
      modulos: { planner: { rating: "essencial", note: "" }, fantasma: { rating: "essencial", note: "" } },
    });
    expect(clean).not.toHaveProperty("inventada");
    expect(clean.respondente).toBe("Marcela");
    expect(clean.servicos).toEqual({ choices: ["redes"], other: "" });
    expect(clean["aprovacao-forma"]).toEqual({ choice: null, other: "" });
    expect(Object.keys(clean.modulos as object)).toEqual(["planner"]);
  });

  it("recusa tipo errado sem quebrar o resto", () => {
    const clean = sanitizeAnswers(sections, { respondente: 42, historia: "Agência desde 2015" });
    expect(clean).not.toHaveProperty("respondente");
    expect(clean.historia).toBe("Agência desde 2015");
  });
});

describe("progresso", () => {
  it("conta processo preenchido, 'não fazemos' e módulos só com todos avaliados", () => {
    const mapa = question("mapa");
    const modulos = question("modulos");
    const empty = { id: "onboarding", name: "x", suggested: true, skipped: false, who: "", trigger: "", steps: [""], tools: "", time: "", pain: "", ideal: "" };
    expect(isAnswered(mapa, { items: [empty] })).toBe(false);
    expect(isAnswered(mapa, { items: [{ ...empty, skipped: true }] })).toBe(true);
    expect(isAnswered(mapa, { items: [{ ...empty, steps: ["Cliente manda no WhatsApp"] }] })).toBe(true);

    if (modulos.type !== "modulos") throw new Error("tipo");
    const some = { planner: { rating: "essencial" as const, note: "" } };
    expect(isAnswered(modulos, some)).toBe(false);
    const all = Object.fromEntries(modulos.modules.map((m) => [m.id, { rating: "seria_bom" as const, note: "" }]));
    expect(isAnswered(modulos, all)).toBe(true);
  });

  it("soma por seção", () => {
    const answers: BriefingAnswers = { respondente: "Marcela", historia: "  ", servicos: { choices: [], other: "eventos" } };
    const progress = briefingProgress(sections, answers);
    const agencia = progress.sections.find((s) => s.id === "agencia")!;
    expect(agencia.answered).toBe(2);
    expect(progress.total).toBe(sections.reduce((n, s) => n + s.questions.length, 0));
  });
});

describe("texto das respostas", () => {
  it("lista passos numerados e módulos por avaliação", () => {
    const text = briefingAsText("Briefing", "Versa Publicidade", sections, {
      mapa: {
        items: [
          { id: "pedido", name: "Pedido de peça ou post", suggested: true, skipped: false, who: "Atendimento", trigger: "", steps: ["Cliente pede no WhatsApp", "Atendimento anota no Trello"], tools: "", time: "", pain: "Pedido se perde", ideal: "" },
        ],
      },
      modulos: { planner: { rating: "essencial", note: "Com cronômetro" } },
    });
    expect(text).toContain("1. Cliente pede no WhatsApp");
    expect(text).toContain("2. Atendimento anota no Trello");
    expect(text).toContain("- Onde trava: Pedido se perde");
    expect(text).toContain("**Essencial**\n- Planner de solicitações: Com cronômetro");
  });
});

describe("safeFileName", () => {
  it("tira acento, espaço e caracteres estranhos", () => {
    expect(safeFileName("Relatório Março (final).PDF")).toBe("relatorio-marco-final.pdf");
    expect(safeFileName("...")).toBe("arquivo");
  });
});
