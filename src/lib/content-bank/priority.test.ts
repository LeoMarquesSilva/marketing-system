import { describe, expect, it } from "vitest";
import {
  rankContentBank,
  suggestPostingDays,
  validityOf,
  type BankRankContext,
  type BankRankInput,
  type BankPrioritySetting,
} from "./priority";

const TODAY = "2026-11-25"; // quarta-feira

function item(id: string, overrides: Partial<BankRankInput> = {}): BankRankInput {
  return {
    id,
    isReel: false,
    area: "Cível",
    bankSince: "2026-11-24T12:00:00.000Z",
    title: `Post ${id}`,
    setting: null,
    news: null,
    ...overrides,
  };
}

function setting(overrides: Partial<BankPrioritySetting>): BankPrioritySetting {
  return { validity: null, publishDate: null, publishDateMode: null, manual: null, manualAt: null, ...overrides };
}

function news(newsDate: string, extra: Partial<NonNullable<BankRankInput["news"]>> = {}): BankRankInput["news"] {
  return { newsDate, newsTitle: null, relevanceScore: null, relatedKind: null, relatedTitle: null, relatedDate: null, ...extra };
}

const context: BankRankContext = {
  today: TODAY,
  areaOrder: ["Cível", "Trabalhista", "Reestruturação"],
  lastPostedArea: null,
  recentPosts: [],
  performance: null,
};

describe("validade do item do banco", () => {
  it("notícia é fresca até 7 dias, vencendo até 21 e vencida depois", () => {
    expect(validityOf(item("a", { news: news("2026-11-20T10:00:00Z") }), TODAY).state).toBe("fresca");
    expect(validityOf(item("b", { news: news("2026-11-10T10:00:00Z") }), TODAY).state).toBe("vencendo");
    const old = validityOf(item("c", { news: news("2026-10-01T10:00:00Z") }), TODAY);
    expect(old.state).toBe("vencida");
    expect(old.outGroup).toBe("vencido");
  });

  it("sem notícia e sem marcação fica como não informada, sem adivinhar", () => {
    expect(validityOf(item("a"), TODAY).state).toBe("nao_informada");
  });

  it("marcação atemporal vence a data da notícia", () => {
    const result = validityOf(item("a", { news: news("2026-09-01T10:00:00Z"), setting: setting({ validity: "atemporal" }) }), TODAY);
    expect(result.state).toBe("atemporal");
    expect(result.outGroup).toBeNull();
  });
});

describe("fila do banco", () => {
  it("notícia fresca vem antes de conteúdo atemporal", () => {
    const ranked = rankContentBank(
      [
        item("atemporal", { setting: setting({ validity: "atemporal" }), bankSince: "2026-11-01T12:00:00Z" }),
        item("fresca", { news: news("2026-11-23T10:00:00Z") }),
      ],
      { ...context, areaOrder: ["Cível"] },
    );
    expect(ranked.map((r) => r.id)).toEqual(["fresca", "atemporal"]);
    expect(ranked[0].position).toBe(1);
  });

  it("notícia vencida sai da fila e vai para Vencidos", () => {
    const ranked = rankContentBank([item("velha", { news: news("2026-09-01T10:00:00Z") }), item("ok")], context);
    const velha = ranked.find((r) => r.id === "velha")!;
    expect(velha.group).toBe("vencido");
    expect(velha.position).toBeNull();
  });

  it("data marcada perto passa na frente da notícia fresca", () => {
    const ranked = rankContentBank(
      [
        item("fresca", { news: news("2026-11-24T10:00:00Z") }),
        item("evento", { setting: setting({ validity: "data", publishDate: "2026-11-27", publishDateMode: "ate" }) }),
      ],
      context,
    );
    expect(ranked[0].id).toBe("evento");
    expect(ranked[0].suggestedDay! <= "2026-11-27").toBe(true);
  });

  it("data marcada 'no dia' futura espera o dia e já sugere a própria data", () => {
    const ranked = rankContentBank(
      [item("comemorativa", { setting: setting({ validity: "data", publishDate: "2026-12-08", publishDateMode: "no_dia" }) })],
      context,
    );
    expect(ranked[0].group).toBe("agendar_no_dia");
    expect(ranked[0].suggestedDay).toBe("2026-12-08");
  });

  it("fixado vai para o topo mesmo vencido; segurado sai da fila", () => {
    const ranked = rankContentBank(
      [
        item("fresca", { news: news("2026-11-24T10:00:00Z") }),
        item("fixo", { news: news("2026-09-01T10:00:00Z"), setting: setting({ manual: "fixado" }) }),
        item("segura", { news: news("2026-11-24T10:00:00Z"), setting: setting({ manual: "segurado" }) }),
      ],
      context,
    );
    expect(ranked[0].id).toBe("fixo");
    expect(ranked.find((r) => r.id === "segura")!.group).toBe("segurado");
  });

  it("alterna as áreas na fila, como o rodízio", () => {
    const ranked = rankContentBank(
      [
        item("civel-1", { area: "Cível", bankSince: "2026-11-20T12:00:00Z" }),
        item("civel-2", { area: "Cível", bankSince: "2026-11-21T12:00:00Z" }),
        item("trab", { area: "Trabalhista", bankSince: "2026-11-22T12:00:00Z" }),
      ],
      context,
    );
    expect(ranked.map((r) => r.id)).toEqual(["civel-1", "trab", "civel-2"]);
  });

  it("evita a área do último post quando há outra opção", () => {
    const ranked = rankContentBank(
      [item("civel", { area: "Cível" }), item("trab", { area: "Trabalhista" })],
      { ...context, lastPostedArea: "Cível" },
    );
    expect(ranked[0].id).toBe("trab");
  });

  it("marca assunto parecido com post recente e dá prioridade à continuação de caso", () => {
    const ranked = rankContentBank(
      [
        item("repete", { area: "Reestruturação", title: "Notícia: Casas Bahia renegocia dívidas de R$ 4 bilhões com bancos credores" }),
        item("continua", {
          area: "Reestruturação",
          title: "Notícia: Casas Bahia tem plano aprovado",
          news: news("2026-11-24T10:00:00Z", { relatedKind: "desdobramento", relatedTitle: "Casas Bahia pede recuperação", relatedDate: "2026-08-20T10:00:00Z" }),
        }),
      ],
      {
        ...context,
        areaOrder: ["Reestruturação"],
        recentPosts: [{ title: "Casas Bahia renegocia dívidas de R$ 4 bilhões com bancos", day: "2026-11-20" }],
      },
    );
    const repete = ranked.find((r) => r.id === "repete")!;
    expect(repete.reasons.some((r) => r.key === "assunto-recente")).toBe(true);
    expect(ranked[0].id).toBe("continua");
    expect(ranked[0].reasons.some((r) => r.key === "continuacao")).toBe(true);
  });
});

describe("dias sugeridos", () => {
  it("pula fim de semana, dia ocupado e dia colado em outro post", () => {
    // 25/11 qua (livre), 26/11 qui ocupado, 27/11 sex, 30/11 seg...
    const days = suggestPostingDays(TODAY, ["2026-11-26"], 2);
    expect(days).not.toContain("2026-11-26");
    expect(days.every((day) => ![0, 6].includes(new Date(`${day}T12:00:00`).getDay()))).toBe(true);
    // 25 e 27 estão colados no dia 26 ocupado: o primeiro espaçado é 30/11.
    expect(days[0]).toBe("2026-11-30");
  });
});
