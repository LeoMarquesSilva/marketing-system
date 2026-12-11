import { describe, expect, it } from "vitest";
import { briefingAsText } from "./answers-text";
import { BRIEFING_TEMPLATES, briefingTemplateSections } from "./briefing-templates";
import {
  attachmentKey,
  briefingProgress,
  collectFiles,
  isAnswered,
  keepOwnFiles,
  questionDone,
  roleOptions,
  safeFileName,
  sanitizeAnswers,
  type BriefingAnswers,
} from "./types";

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
      respondente: { nome: "Marcela", cargo: "Sócia", campo_fantasma: "x" },
      equipe: { values: { design: 3, inexistente: 9, atendimento: null }, other: "" },
      servicos: { choices: ["redes", "nao-existe"], other: "" },
      "aprovacao-forma": { choice: "nao-existe", other: "" },
      modulos: { planner: { rating: "essencial", note: "" }, fantasma: { rating: "essencial", note: "" } },
    });
    expect(clean).not.toHaveProperty("inventada");
    expect(clean.respondente).toEqual({ nome: "Marcela", cargo: "Sócia" });
    expect(clean.equipe).toEqual({ values: { design: 3, atendimento: null }, extras: [], other: "" });
    expect(clean.servicos).toEqual({ choices: ["redes"], other: "" });
    expect(clean["aprovacao-forma"]).toEqual({ choice: null, other: "" });
    expect(Object.keys(clean.modulos as object)).toEqual(["planner"]);
  });

  it("recusa tipo errado sem quebrar o resto", () => {
    const clean = sanitizeAnswers(sections, { respondente: "Marcela, sócia", diferencial: "Atendimento próximo", equipe: { values: { design: -2 }, other: "" } });
    expect(clean).not.toHaveProperty("respondente");
    expect(clean).not.toHaveProperty("equipe");
    expect(clean.diferencial).toBe("Atendimento próximo");
  });
});

describe("progresso", () => {
  it("conta processo preenchido, 'não fazemos' e módulos só com todos avaliados", () => {
    const mapa = question("mapa");
    const modulos = question("modulos");
    const empty = { id: "onboarding", name: "x", suggested: true, skipped: false, who: "", people: [], trigger: "", steps: [""], tools: "", time: "", pain: "", ideal: "", files: [] };
    expect(isAnswered(mapa, { items: [empty] })).toBe(false);
    expect(isAnswered(mapa, { items: [{ ...empty, skipped: true }] })).toBe(true);
    expect(isAnswered(mapa, { items: [{ ...empty, steps: ["Cliente manda no WhatsApp"] }] })).toBe(true);

    if (modulos.type !== "modulos") throw new Error("tipo");
    const some = { planner: { rating: "essencial" as const, note: "" } };
    expect(isAnswered(modulos, some)).toBe(false);
    const all = Object.fromEntries(modulos.modules.map((m) => [m.id, { rating: "seria_bom" as const, note: "" }]));
    expect(isAnswered(modulos, all)).toBe(true);
  });

  it("campos e quantidades contam quando têm algo preenchido", () => {
    const respondente = question("respondente");
    const equipe = question("equipe");
    expect(isAnswered(respondente, { nome: " ", cargo: "" })).toBe(false);
    expect(isAnswered(respondente, { nome: "Marcela" })).toBe(true);
    expect(isAnswered(equipe, { values: { design: null }, other: "" })).toBe(false);
    expect(isAnswered(equipe, { values: { design: 0 }, other: "" })).toBe(true);
  });

  it("soma por seção", () => {
    const answers: BriefingAnswers = { respondente: { nome: "Marcela" }, diferencial: "  ", servicos: { choices: [], other: "eventos" } };
    const progress = briefingProgress(sections, answers);
    const agencia = progress.sections.find((s) => s.id === "agencia")!;
    expect(agencia.answered).toBe(2);
    expect(progress.total).toBe(sections.reduce((n, s) => n + s.questions.length, 0));
  });
});

describe("texto das respostas", () => {
  it("lista passos numerados e módulos por avaliação", () => {
    const text = briefingAsText("Briefing", "Versa Publicidade", sections, {
      respondente: { nome: "Marcela", cargo: "Sócia" },
      equipe: { values: { design: 3, video: 1 }, other: "" },
      uso: { gasto: "1890.5" },
      mapa: {
        items: [
          { id: "pedido", name: "Pedido de peça ou post", suggested: true, skipped: false, who: "", people: [{ name: "Bia", role: "Atendimento" }], trigger: "", steps: ["Cliente pede no WhatsApp", "Atendimento anota no Trello"], tools: "", time: "", pain: "Pedido se perde", ideal: "", files: [] },
        ],
      },
      modulos: { planner: { rating: "essencial", note: "Com cronômetro" } },
    });
    expect(text).toContain("1. Cliente pede no WhatsApp");
    expect(text).toContain("2. Atendimento anota no Trello");
    expect(text).toContain("- Onde trava: Pedido se perde");
    expect(text).toContain("**Essencial**\n- Planner de solicitações: Com cronômetro");
    expect(text).toContain("- Nome: Marcela");
    expect(text).toContain("- E-mail: não informado");
    expect(text).toContain("- Design: 3 pessoas");
    expect(text).toMatch(/Gasto mensal com as ferramentas que ele substituiria: R\$\s1\.890,50/);
  });
});

describe("safeFileName", () => {
  it("tira acento, espaço e caracteres estranhos", () => {
    expect(safeFileName("Relatório Março (final).PDF")).toBe("relatorio-marco-final.pdf");
    expect(safeFileName("...")).toBe("arquivo");
  });
});

describe("cargos, pessoas e anexos", () => {
  it("cargos do Quem faz vêm das funções com número e das linhas acrescentadas", () => {
    const antes = roleOptions(sections, {}, "equipe");
    expect(antes).toContain("Design");
    expect(antes.length).toBe(9);
    const depois = roleOptions(
      sections,
      { equipe: { values: { design: 2, video: 0, atendimento: 1 }, extras: [{ label: "Fotografia", value: 1 }, { label: " ", value: 2 }], other: "" } },
      "equipe"
    );
    expect(depois).toEqual(["Atendimento", "Design", "Fotografia"]);
  });

  it("pergunta com anexo conta como respondida só com o arquivo", () => {
    const relatorio = sections.flatMap((s) => s.questions).find((q) => q.id === "portal-relatorio")!;
    const file = { path: "briefings/x/a.pdf", name: "a.pdf", size: 1, uploaded_at: "" };
    expect(questionDone(relatorio, {})).toBe(false);
    expect(questionDone(relatorio, { [attachmentKey("portal-relatorio")]: { files: [file] } })).toBe(true);
    const clean = sanitizeAnswers(sections, { [attachmentKey("portal-relatorio")]: { files: [file] }, [attachmentKey("respondente")]: { files: [file] } });
    expect(Object.keys(clean)).toEqual([attachmentKey("portal-relatorio")]);
  });

  it("guarda só anexos da pasta do briefing, inclusive os de cada processo", () => {
    const mine = { path: "briefings/b1/ok.pdf", name: "ok.pdf", size: 1, uploaded_at: "" };
    const other = { path: "propostas/x.pdf", name: "x.pdf", size: 1, uploaded_at: "" };
    const kept = keepOwnFiles(
      {
        "doc-outros": { files: [mine, other] },
        mapa: { items: [{ id: "p", name: "P", suggested: false, skipped: false, who: "", people: [], trigger: "", steps: [], tools: "", time: "", pain: "", ideal: "", files: [other, mine] }] },
      },
      "briefings/b1/"
    );
    expect(collectFiles(kept).map((f) => f.path)).toEqual(["briefings/b1/ok.pdf", "briefings/b1/ok.pdf"]);
  });

  it("pessoas e linhas extras contam como resposta e aparecem no texto", () => {
    const aprovador = question("aprovador-interno");
    expect(isAnswered(aprovador, { people: [{ name: "", role: "" }] })).toBe(false);
    expect(isAnswered(aprovador, { people: [{ name: "Ana", role: "" }] })).toBe(true);
    const text = briefingAsText("B", "Versa", sections, {
      "aprovador-interno": { people: [{ name: "Ana", role: "Design" }] },
      equipe: { values: {}, extras: [{ label: "Fotografia", value: 1 }], other: "" },
    });
    expect(text).toContain("Ana (Design)");
    expect(text).toContain("- Fotografia: 1 pessoa");
  });
});
