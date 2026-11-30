import { describe, expect, it } from "vitest";
import {
  audienceError,
  audienceLabel,
  bodyToPlain,
  canRemind,
  contentChanged,
  ctaError,
  excerpt,
  normalizeCtaUrl,
  hasRead,
  isSafeHref,
  leaderAudienceError,
  parseBody,
  resolveAudience,
  scheduleError,
  sortFeed,
  stateOf,
  type AudienceCandidate,
} from "./rules";

const now = new Date("2026-11-24T15:00:00.000Z");

describe("stateOf", () => {
  it("separa no ar de expirado pela data", () => {
    expect(stateOf({ status: "publicado", expires_at: null }, now)).toBe("no_ar");
    expect(stateOf({ status: "publicado", expires_at: "2026-11-24T14:59:00.000Z" }, now)).toBe("expirado");
    expect(stateOf({ status: "publicado", expires_at: "2026-11-25T00:00:00.000Z" }, now)).toBe("no_ar");
    expect(stateOf({ status: "agendado", expires_at: null }, now)).toBe("agendado");
  });
});

describe("parseBody", () => {
  it("monta parágrafos, listas, negrito e links sem HTML", () => {
    const blocks = parseBody("Olá, **equipe**!\nVeja [o manual](https://x.com/m).\n\n- um\n- dois\n\n1. primeiro\n2. segundo\n<b>não</b>");
    expect(blocks).toHaveLength(4);
    expect(blocks[0]).toEqual({
      type: "p",
      inline: [
        { type: "text", text: "Olá, ", bold: false },
        { type: "text", text: "equipe", bold: true },
        { type: "text", text: "!", bold: false },
        { type: "br" },
        { type: "text", text: "Veja ", bold: false },
        { type: "link", text: "o manual", href: "https://x.com/m", bold: false },
        { type: "text", text: ".", bold: false },
      ],
    });
    expect(blocks[1]).toMatchObject({ type: "ul", items: [[{ text: "um" }], [{ text: "dois" }]] });
    expect(blocks[2]).toMatchObject({ type: "ol", items: [[{ text: "primeiro" }], [{ text: "segundo" }]] });
    // HTML vira texto: quem renderiza escapa.
    expect(blocks[3]).toEqual({ type: "p", inline: [{ type: "text", text: "<b>não</b>", bold: false }] });
  });

  it("reconhece link solto e recusa link perigoso", () => {
    const [p] = parseBody("Acesse https://www.orqestrai.com.br/comunicados. E [isto](javascript:alert(1))");
    expect(p).toMatchObject({ type: "p" });
    const inline = (p as { inline: Array<{ type: string; href?: string; text?: string }> }).inline;
    expect(inline.find((item) => item.type === "link")?.href).toBe("https://www.orqestrai.com.br/comunicados");
    expect(inline.some((item) => item.href?.startsWith("javascript"))).toBe(false);
  });

  it("aceita só links seguros", () => {
    expect(isSafeHref("https://a.com")).toBe(true);
    expect(isSafeHref("/bp-awards")).toBe(true);
    expect(isSafeHref("mailto:rh@x.com")).toBe(true);
    expect(isSafeHref("//evil.com")).toBe(false);
    expect(isSafeHref("javascript:alert(1)")).toBe(false);
  });
});

describe("texto corrido", () => {
  it("tira as marcações e corta no espaço", () => {
    expect(bodyToPlain("**Oi** [aqui](https://a.com)\n- item")).toBe("Oi aqui item");
    expect(excerpt("palavra ".repeat(60), 40)).toMatch(/…$/);
    expect(excerpt("curto")).toBe("curto");
  });
});

describe("botão de ação", () => {
  it("transforma link do ORQESTRAI em caminho e aceita link externo", () => {
    expect(normalizeCtaUrl("https://www.orqestrai.com.br/bp-awards")).toBe("/bp-awards");
    expect(normalizeCtaUrl("http://orqestrai.com.br")).toBe("/");
    expect(normalizeCtaUrl("/pdi")).toBe("/pdi");
    expect(normalizeCtaUrl("https://forms.office.com/r/abc")).toBe("https://forms.office.com/r/abc");
    expect(normalizeCtaUrl("//evil.com")).toBeNull();
    expect(normalizeCtaUrl("javascript:alert(1)")).toBeNull();
  });

  it("exige texto e destino juntos", () => {
    expect(ctaError("", "")).toBeNull();
    expect(ctaError("Votar", "")).toBeTruthy();
    expect(ctaError("", "/bp-awards")).toBeTruthy();
    expect(ctaError("Votar", "ftp://x")).toBeTruthy();
    expect(ctaError("Votar", "/bp-awards")).toBeNull();
  });
});

describe("nova ciência", () => {
  const base = { subject: "Férias", body: "Pedir até 30 dias antes.", image_path: "arte/a.webp" };
  it("assunto, texto e arte mudam o conteúdo", () => {
    expect(contentChanged(base, { ...base, body: "Pedir até 45 dias antes." })).toBe(true);
    expect(contentChanged(base, { ...base, subject: "Férias 2027" })).toBe(true);
    expect(contentChanged(base, { ...base, image_path: null })).toBe(true);
  });
  it("espaço sobrando não conta como mudança", () => {
    expect(contentChanged(base, { ...base, body: "  Pedir até 30 dias antes.\n" })).toBe(false);
  });
});

describe("resolveAudience", () => {
  const people: AudienceCandidate[] = [
    { id: "a", department: "Trabalhista", position: "Advogado(a) Pleno", is_leader: false },
    { id: "b", department: "Trabalhista", position: "Coordenador(a)", is_leader: true },
    { id: "c", department: "Cível", position: "Sócio de Área", is_leader: true },
    { id: "d", department: "Sócio", position: "Sócio Patrimonial", is_leader: false },
    { id: "e", department: "Operações Legais", position: "Analista", is_leader: false },
  ];
  it("calcula cada público", () => {
    expect(resolveAudience({ type: "todos" }, people)).toEqual(["a", "b", "c", "d", "e"]);
    expect(resolveAudience({ type: "areas", areas: ["trabalhista", "Operacoes Legais"] }, people)).toEqual(["a", "b", "e"]);
    expect(resolveAudience({ type: "gestores" }, people)).toEqual(["b", "c"]);
    expect(resolveAudience({ type: "socios" }, people)).toEqual(["c", "d"]);
    expect(resolveAudience({ type: "pessoas", people: ["e", "x"] }, people)).toEqual(["e"]);
    expect(resolveAudience({ type: "equipe" }, people, new Set(["a", "b"]))).toEqual(["a", "b"]);
  });

  it("descreve e valida o público", () => {
    expect(audienceLabel({ type: "areas", areas: ["Cível", "Trabalhista", "Tributário"] })).toBe("Cível, Trabalhista e mais 1");
    expect(audienceLabel({ type: "pessoas", people: ["a"] })).toBe("1 pessoa");
    expect(audienceError({ type: "areas", areas: [] })).toBeTruthy();
    expect(leaderAudienceError({ type: "todos" }, new Set(["a"]))).toBeTruthy();
    expect(leaderAudienceError({ type: "pessoas", people: ["a", "z"] }, new Set(["a"]))).toBeTruthy();
    expect(leaderAudienceError({ type: "equipe" }, new Set(["a"]))).toBeNull();
  });
});

describe("datas e lembretes", () => {
  it("confere agendamento e expiração", () => {
    expect(scheduleError({ action: "agendar", publish_at: null, expires_at: null }, now)).toBeTruthy();
    expect(scheduleError({ action: "agendar", publish_at: "2026-11-24T14:00:00.000Z", expires_at: null }, now)).toBeTruthy();
    expect(scheduleError({ action: "agendar", publish_at: "2026-11-25T12:00:00.000Z", expires_at: "2026-11-25T11:00:00.000Z" }, now)).toBeTruthy();
    expect(scheduleError({ action: "agora", publish_at: null, expires_at: "2026-11-30T23:59:00.000Z" }, now)).toBeNull();
  });

  it("segura o lembrete por 20 horas", () => {
    expect(canRemind(null, now)).toBe(true);
    expect(canRemind("2026-11-24T00:00:00.000Z", now)).toBe(false);
    expect(canRemind("2026-11-23T18:00:00.000Z", now)).toBe(true);
  });

  it("leitura obrigatória só conta com ciência", () => {
    expect(hasRead("obrigatorio", { seen_at: "x", acknowledged_at: null })).toBe(false);
    expect(hasRead("informativo", { seen_at: "x", acknowledged_at: null })).toBe(true);
  });

  it("põe a leitura obrigatória pendente na frente", () => {
    const items = [
      { id: "1", kind: "informativo" as const, acknowledged_at: null, expired: false, published_at: "2026-11-23", is_recipient: true },
      { id: "2", kind: "obrigatorio" as const, acknowledged_at: null, expired: false, published_at: "2026-11-01", is_recipient: true },
      { id: "3", kind: "obrigatorio" as const, acknowledged_at: "2026-11-02", expired: false, published_at: "2026-11-20", is_recipient: true },
      // Quem publicou não fica "pendente" no próprio comunicado.
      { id: "4", kind: "obrigatorio" as const, acknowledged_at: null, expired: false, published_at: "2026-11-10", is_recipient: false },
    ];
    expect(sortFeed(items).map((item) => item.id)).toEqual(["2", "1", "3", "4"]);
  });
});
