import { afterEach, describe, expect, it, vi } from "vitest";
import { OPENAI_KEY_ENV, OPENAI_KEY_SANEAMENTO_ENV, openAIKey, openAIKeyDoSaneamento } from "./openai-keys";

afterEach(() => vi.unstubAllEnvs());

function clearKeys() {
  for (const name of [...Object.values(OPENAI_KEY_ENV), "NEXT_OPENAI_API_KEY", "OPENAI_API_KEY"]) {
    vi.stubEnv(name, "");
  }
}

describe("chave da OpenAI por categoria", () => {
  it("usa a chave da categoria quando existe", () => {
    clearKeys();
    vi.stubEnv("NEXT_OPENAI_API_KEY", "geral");
    vi.stubEnv("OPENAI_API_KEY_ATENDIMENTO", " atendimento ");
    expect(openAIKey("atendimento")).toBe("atendimento");
    expect(openAIKey("conteudo")).toBe("geral");
  });

  it("cai na chave geral e depois na OPENAI_API_KEY", () => {
    clearKeys();
    vi.stubEnv("OPENAI_API_KEY", "padrao");
    expect(openAIKey("facilities")).toBe("padrao");
    vi.stubEnv("NEXT_OPENAI_API_KEY", "geral");
    expect(openAIKey("facilities")).toBe("geral");
  });

  it("devolve null sem nenhuma chave", () => {
    clearKeys();
    expect(openAIKey("pessoas")).toBeNull();
  });
});

describe("chave do saneamento pela área do processo", () => {
  function limparSaneamento() {
    clearKeys();
    for (const nome of new Set(Object.values(OPENAI_KEY_SANEAMENTO_ENV))) vi.stubEnv(nome, "");
  }

  it("cada área cai na sua variável, sem diferença de acento ou caixa", () => {
    limparSaneamento();
    vi.stubEnv("OPENAI_API_KEY_SANEAMENTO_RECUPERACAO_CREDITO", "rc");
    vi.stubEnv("OPENAI_API_KEY_SANEAMENTO_TRABALHISTA", "trab");
    vi.stubEnv("OPENAI_API_KEY_SANEAMENTO_CIVEL", "civel");
    vi.stubEnv("OPENAI_API_KEY_SANEAMENTO_TRIBUTARIO", "trib");
    vi.stubEnv("OPENAI_API_KEY_SANEAMENTO_CONTRATOS", "contr");
    vi.stubEnv("OPENAI_API_KEY_SANEAMENTO_INSOLVENCIA", "insolv");
    for (const area of ["Recuperação de Crédito", "recuperacao de credito", "RECUPERAÇÃO DE CRÉDITO"]) expect(openAIKeyDoSaneamento(area)).toBe("rc");
    expect(openAIKeyDoSaneamento("Trabalhista")).toBe("trab");
    expect(openAIKeyDoSaneamento("Cível")).toBe("civel");
    expect(openAIKeyDoSaneamento("Tributário")).toBe("trib");
    expect(openAIKeyDoSaneamento("Contratos")).toBe("contr");
    expect(openAIKeyDoSaneamento("Insolvência")).toBe("insolv");
  });

  it("Cível | Insolvência paga pelo projeto da Insolvência", () => {
    limparSaneamento();
    vi.stubEnv("OPENAI_API_KEY_SANEAMENTO_INSOLVENCIA", "insolv");
    vi.stubEnv("OPENAI_API_KEY_SANEAMENTO_CIVEL", "civel");
    expect(openAIKeyDoSaneamento("Cível | Insolvência")).toBe("insolv");
    expect(openAIKeyDoSaneamento("Cível|Insolvência")).toBe("insolv");
  });

  it("área vazia, sem projeto ou com a variável vazia cai na reserva e depois na geral", () => {
    limparSaneamento();
    vi.stubEnv("OPENAI_API_KEY_PROCESSOS", "reserva");
    expect(openAIKeyDoSaneamento(null)).toBe("reserva");
    expect(openAIKeyDoSaneamento("Distressed Deals")).toBe("reserva");
    expect(openAIKeyDoSaneamento("Cível")).toBe("reserva");
    vi.stubEnv("OPENAI_API_KEY_PROCESSOS", "");
    vi.stubEnv("OPENAI_API_KEY", "geral");
    expect(openAIKeyDoSaneamento("Operações Legais")).toBe("geral");
  });
});
