import { describe, expect, it } from "vitest";
import { tipoDaPericiaPeloTexto } from "./pericias";

describe("perícia médica ou técnica pelo texto da tarefa do VIOS (01/12/2026)", () => {
  it("acha o tipo escrito ou pelas pistas", () => {
    expect(tipoDaPericiaPeloTexto("PERICIA MEDICA")).toBe("medica");
    expect(tipoDaPericiaPeloTexto("perícia médica, na Clínica Exemplo (Av. Exemplo, 100, Campinas).")).toBe("medica");
    expect(tipoDaPericiaPeloTexto("Data: 09.12.2026 Local: AV. EXEMPLO, LOCAL DA PERÍCIATÉCNICA: 1611, Galpão 01")).toBe("tecnica");
    expect(tipoDaPericiaPeloTexto("Perícia de insalubridade no estabelecimento da reclamada")).toBe("tecnica");
  });

  it("sem pista ou com as duas, não decide", () => {
    expect(tipoDaPericiaPeloTexto("PERÍCIA - COMUNICAR CLIENTE E ASSISTENTE + VERIFICAR DOCUMENTOS")).toBeNull();
    expect(tipoDaPericiaPeloTexto("perícia médica e perícia técnica no mesmo dia")).toBeNull();
    expect(tipoDaPericiaPeloTexto(null)).toBeNull();
  });
});
