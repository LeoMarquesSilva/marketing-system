import { describe, expect, it } from "vitest";
import { mensagemDosParados, paradoComPessoas, paradoNoRobo, tempoUtil } from "./parados";
import { rotinasDaHora } from "./rotinas";

const HORA = 60 * 60_000;
const ehDiaUtil = (iso: string) => iso !== "2026-12-25" && ![0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay());
const em = (texto: string) => new Date(`${texto}:00-03:00`);
const iso = (texto: string) => em(texto).toISOString();

describe("parado há mais de 1 dia", () => {
  it("no robô, 24 horas corridas; com as pessoas, 1 dia útil", () => {
    // 11/12 é sexta; 14/12, segunda.
    expect(paradoNoRobo(iso("2026-12-11T17:00"), em("2026-12-12T18:00"))).toBe(true);
    expect(paradoNoRobo(iso("2026-12-14T17:00"), em("2026-12-15T12:10"))).toBe(false);
    expect(paradoComPessoas(iso("2026-12-11T17:00"), em("2026-12-14T12:10"), ehDiaUtil)).toBe(false);
    expect(paradoComPessoas(iso("2026-12-14T07:00"), em("2026-12-15T12:10"), ehDiaUtil)).toBe(true);
    expect(tempoUtil(iso("2026-12-11T17:00"), em("2026-12-14T12:10"), ehDiaUtil)).toBe(19 * HORA + 10 * 60_000);
    expect(tempoUtil(iso("2026-12-24T12:00"), em("2026-12-28T12:00"), ehDiaUtil)).toBe(24 * HORA);
  });

  it("do mais antigo para o mais novo, com há quanto tempo, e o mesmo processo uma vez só", () => {
    const agora = em("2026-12-15T12:10");
    const texto = mensagemDosParados(
      [
        { titulo: "Vistagem", itens: [{ rotulo: "B", desde: iso("2026-12-14T07:10") }, { rotulo: "A", desde: iso("2026-12-12T12:10") }, { rotulo: "B", desde: iso("2026-12-14T07:20") }] },
        { titulo: "Vazio", itens: [] },
      ],
      agora
    )!;
    expect(texto).toBe("⏰ *Parado há mais de 1 dia* (15/12 às 12:10)\n\n3 itens parados.\n\n*Vistagem*: 3\n• A: há 3 dias\n• B, 2 vezes: há 1 dia e 5h");
  });

  it("nada parado, sem mensagem; fila que não respondeu é dita", () => {
    const agora = em("2026-12-15T12:10");
    expect(mensagemDosParados([], agora)).toBeNull();
    expect(mensagemDosParados([], agora, ["Fênix"])).toContain("Não consegui ler hoje: Fênix.");
  });

  it("a rodada de 5 minutos só faz o que já devia ter saído", () => {
    expect(rotinasDaHora(em("2026-12-15T08:00"))).toEqual([]);
    expect(rotinasDaHora(em("2026-12-15T09:15"))).toEqual(["conferencia"]);
    expect(rotinasDaHora(em("2026-12-15T12:05"))).toEqual(["conferencia", "parados"]);
  });
});
