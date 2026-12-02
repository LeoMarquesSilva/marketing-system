import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { capaNoDataJud, dataJudParaORobo, SEM_PROCESSO_NO_DATAJUD, validadeDoDataJud } from "./capa-abertura-server";
import { padraoSemAcento } from "./sioe";

const achado = {
  hits: {
    hits: [{ _source: { grau: "G1", sistema: { nome: "PJe" }, dataAjuizamento: "2024-03-01", classe: { nome: "Procedimento Comum" }, assuntos: [{ nome: "Rescisão" }] } }],
  },
};

function respondeCom(status: number, corpo: unknown) {
  const fetchFalso = vi.fn(async () => new Response(JSON.stringify(corpo), { status }));
  vi.stubGlobal("fetch", fetchFalso);
  return fetchFalso;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("DataJud guardado", () => {
  it("achado vale 12 h: a segunda consulta do mesmo processo não vai ao DataJud", async () => {
    const fetchFalso = respondeCom(200, achado);
    const primeira = await capaNoDataJud("1000001-56.2024.8.26.0100");
    const segunda = await capaNoDataJud("1000001-56.2024.8.26.0100");
    expect(primeira.achou).toBe(true);
    expect(segunda).toEqual(primeira);
    expect(fetchFalso).toHaveBeenCalledTimes(1);
    expect(validadeDoDataJud(primeira)).toBe(12 * 60 * 60);
  });

  it("'Buscar de novo' (fresco) consulta mesmo guardado", async () => {
    const fetchFalso = respondeCom(200, achado);
    await capaNoDataJud("1000002-56.2024.8.26.0100");
    await capaNoDataJud("1000002-56.2024.8.26.0100", { fresco: true });
    expect(fetchFalso).toHaveBeenCalledTimes(2);
  });

  it("sobrecarga (429) não fica guardada: a próxima abertura tenta de novo", async () => {
    const fetchFalso = respondeCom(429, {});
    const primeira = await capaNoDataJud("1000003-56.2024.8.26.0100");
    await capaNoDataJud("1000003-56.2024.8.26.0100");
    expect(primeira.achou).toBe(false);
    expect(validadeDoDataJud(primeira)).toBe(0);
    expect(fetchFalso).toHaveBeenCalledTimes(2);
  });

  it("processo ainda não indexado vale 2 h", async () => {
    respondeCom(200, { hits: { hits: [] } });
    const resultado = await capaNoDataJud("1000004-56.2024.8.26.0100");
    expect(resultado.erro).toBe(SEM_PROCESSO_NO_DATAJUD);
    expect(validadeDoDataJud(resultado)).toBe(2 * 60 * 60);
  });
});

describe("DataJud na capa que vai ao robô", () => {
  it("achado: entra na capa (assuntos para a Matéria, sistema, ajuizamento)", async () => {
    respondeCom(200, achado);
    const resultado = await dataJudParaORobo("1000011-56.2024.5.02.0001", 1_000);
    expect(resultado).toMatchObject({ achou: true, assuntos: ["Rescisão"] });
  });

  it("guardado: volta na hora, sem ir ao DataJud de novo", async () => {
    const fetchFalso = respondeCom(200, achado);
    await capaNoDataJud("1000012-56.2024.5.02.0001");
    const resultado = await dataJudParaORobo("1000012-56.2024.5.02.0001", 1_000);
    expect(resultado?.achou).toBe(true);
    expect(fetchFalso).toHaveBeenCalledTimes(1);
  });

  it("demora além da espera: segue sem o DataJud", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((responde) => setTimeout(() => responde(new Response(JSON.stringify(achado), { status: 200 })), 500)))
    );
    const inicio = Date.now();
    expect(await dataJudParaORobo("1000013-56.2024.5.02.0001", 50)).toBeNull();
    expect(Date.now() - inicio).toBeLessThan(400);
  });

  it("não achado ou sobrecarregado: segue sem o DataJud", async () => {
    respondeCom(200, { hits: { hits: [] } });
    expect(await dataJudParaORobo("1000014-56.2024.5.02.0001", 1_000)).toBeNull();
    respondeCom(429, {});
    expect(await dataJudParaORobo("1000015-56.2024.5.02.0001", 1_000)).toBeNull();
  });
});

describe("padraoSemAcento", () => {
  it("troca vogal, c e letra acentuada por um caractere qualquer e os espaços por %", () => {
    expect(padraoSemAcento("Grupo São Paulo")).toBe("%Gr_p_%S__%P__l_%");
    expect(padraoSemAcento("GRUPO SAO PAULO")).toBe("%GR_P_%S__%P__L_%");
  });

  it("junta espaços repetidos, ignora caractere invisível e não deixa % ou _ do texto virar curinga a mais", () => {
    expect(padraoSemAcento("  Grupo​   Ômega  ")).toBe("%Gr_p_%_m_g_%");
    expect(padraoSemAcento("A_B%C")).toBe("%__B__%");
  });
});
