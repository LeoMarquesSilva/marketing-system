import { describe, expect, it } from "vitest";
import { adjustmentText, artReviewBadge, filesKeyOf, isShortenedSameAuthor, openErrors, type ArtIssue, type ArtReview } from "./art-review";

function issue(overrides: Partial<ArtIssue>): ArtIssue {
  return {
    id: "i1",
    slide: 3,
    gravidade: "corrigir",
    tipo: "cortado",
    esta: "O STJ reduziu o valor da indenização, sem afastar",
    deveria: "O STJ reduziu o valor da indenização, sem afastar a responsabilidade reconhecida.",
    explicacao: "A última frase está cortada.",
    estado: "aberto",
    ...overrides,
  };
}

function review(issues: ArtIssue[], status: ArtReview["status"] = "com_erros"): ArtReview {
  return {
    requestId: "r1",
    status,
    reference: "word",
    filesKey: "a,b",
    slides: 5,
    issues,
    summary: null,
    error: null,
    reviewedAt: null,
    adjustmentRequestedAt: null,
    updatedByName: null,
    updatedAt: "2026-11-30T12:00:00Z",
  };
}

describe("revisor de arte", () => {
  it("conta só os erros de corrigir ainda abertos no selo", () => {
    const r = review([issue({}), issue({ id: "i2", gravidade: "sugestao" }), issue({ id: "i3", estado: "ignorado" })]);
    expect(openErrors(r)).toHaveLength(1);
    expect(artReviewBadge(r)).toEqual({ label: "1 erro na arte", tone: "erro" });
  });

  it("mostra arte conferida quando não sobra erro e ajuste pedido quando virou pedido", () => {
    expect(artReviewBadge(review([], "ok"))?.label).toBe("Arte conferida");
    expect(artReviewBadge(review([issue({ estado: "pedido" })]))?.label).toBe("Ajuste pedido à designer");
  });

  it("escreve o pedido de ajuste com slide, como está e como deve ficar", () => {
    const text = adjustmentText([issue({})]);
    expect(text).toContain("Slide 3 (Frase cortada)");
    expect(text).toContain('Está: "O STJ reduziu o valor da indenização, sem afastar"');
    expect(text).toContain('Deve ficar: "O STJ reduziu o valor da indenização, sem afastar a responsabilidade reconhecida."');
  });

  it("nome encurtado do mesmo autor não é erro; tratamento errado é", () => {
    const credit = "Por: Caio Augusto de Alcântara César Silva | BP - Societário e Contratos";
    expect(isShortenedSameAuthor("Por: Caio Augusto de Alcântara", credit)).toBe(true);
    expect(isShortenedSameAuthor("Por: Dr. Caio Augusto de Alcântara", credit)).toBe(false);
    expect(isShortenedSameAuthor("Por: Pedro Rossi", credit)).toBe(false);
    expect(isShortenedSameAuthor("Por: Dr. Giovani Freitas", "Por: Dr. Giovani Pina de Freitas | BP - Cível")).toBe(true);
  });

  it("assinatura dos arquivos não depende da ordem", () => {
    expect(filesKeyOf([{ id: "b" }, { id: "a" }])).toBe(filesKeyOf([{ id: "a" }, { id: "b" }]));
  });
});
