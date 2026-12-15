import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx-js-style";
import { nomeDoArquivo, planilhaDoMes } from "./planilha";
import { cumpridoAntes, emOrdem, paraPrazo } from "./tipos";

const linha = (dados: Record<string, unknown>) =>
  paraPrazo({ id: "1", dia: "2026-12-14", quadro: "d1", ci: "945882", data_tarefa: "2026-12-14", responsaveis_protocolo: ["Pessoa Um", "Pessoa Dois"], carteira: "Grupo Teste", tarefa: "MEMORIAIS", ...dados });

describe("emOrdem", () => {
  it("alfabética por quem protocola, com acento, e depois pela carteira; sem responsável no fim", () => {
    const de = (ci: string, nomes: string[], carteira: string) => linha({ ci, responsaveis_protocolo: nomes, carteira });
    const ordem = emOrdem([de("1", [], "A"), de("2", ["Vinícius"], "A"), de("3", ["Ágata"], "B"), de("4", ["Daniela"], "Grupo Z"), de("5", ["Daniela"], "Grupo É"), de("6", ["Beatriz"], "C")]);
    expect(ordem.map((p) => p.ci)).toEqual(["3", "6", "5", "4", "2", "1"]);
  });
});

describe("cumpridoAntes", () => {
  it("só o D-1 com baixa de um dia anterior", () => {
    expect(cumpridoAntes(linha({ vios_protocolado_em: "2026-12-11" }))).toBe(true);
    expect(cumpridoAntes(linha({ vios_protocolado_em: "2026-12-14" }))).toBe(false);
    expect(cumpridoAntes(linha({}))).toBe(false);
    expect(cumpridoAntes(linha({ quadro: "fatal", data_tarefa: "2026-12-11", vios_protocolado_em: "2026-12-11" }))).toBe(false);
  });
});

describe("planilhaDoMes", () => {
  it("uma aba por dia, FATAIS em cima do D-1, com as colunas da planilha", () => {
    const livro = planilhaDoMes([
      linha({ protocolado: true, reagendado: "nao" }),
      linha({ ci: "900000", quadro: "fatal", data_tarefa: "2026-12-11", computavel_fatal: false, computavel_motivo: "aguardando cliente", reagendado: "reagendado", observacao: "nova data 18/12" }),
      linha({ dia: "2026-12-11", data_tarefa: "2026-12-11" }),
    ]);
    expect(livro.SheetNames).toEqual(["11", "14"]);
    const matriz = XLSX.utils.sheet_to_json<string[]>(livro.Sheets["14"], { header: 1, raw: false, defval: "" });
    expect(matriz[0][0]).toBe("FATAIS");
    expect(matriz[1].slice(0, 6)).toEqual(["Enviado", "Revisado", "Protocolado", "Reagendado / Cancelado", "Responsável pela Revisão", "COMPUTÁVEL COMO FATAL?"]);
    expect(matriz[2].slice(3, 9)).toEqual(["SIM (REAGENDADO) (nova data 18/12)", "", "NÃO (aguardando cliente)", "11/12/2026", "900000", "Pessoa Um, Pessoa Dois"]);
    const d1 = matriz.findIndex((l) => l[0] === "D-1");
    expect(d1).toBe(4);
    expect(matriz[d1 + 1][5]).toBe("");
    expect(matriz[d1 + 2][2]).toBe("SIM");
    // A linha protocolada sai verde-clara, como na planilha.
    expect(livro.Sheets["14"][XLSX.utils.encode_cell({ r: d1 + 2, c: 0 })].s.fill.fgColor.rgb).toBe("DAF2D0");
  });

  it("nome do arquivo do mês", () => {
    expect(nomeDoArquivo("2026-12")).toBe("FATAIS e D-1 - DEZEMBRO 2026.xlsx");
  });
});
