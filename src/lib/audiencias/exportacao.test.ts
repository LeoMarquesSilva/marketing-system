import { describe, expect, it } from "vitest";
import { audienciasDaExportacao, doModelo, entraNoTotal, nomeDoCliente } from "./exportacao";
import type { Audiencia } from "./tipos";

let seq = 0;
const aud = (p: Partial<Audiencia>): Audiencia =>
  ({
    id: `x${++seq}`, tipo: "instrucao", situacao: "designada", exCliente: false, cliente: "Empresa Exemplo Ltda", grupoCliente: "Grupo Empresa Exemplo",
    titularId: "a", backupId: "b", inicio: "2026-12-01T13:00:00.000Z", ...p,
  }) as Audiencia;

describe("Exportar Excel com escolha (30/11/2026)", () => {
  const auds = [
    aud({}),
    aud({ tipo: "previa" }),
    aud({ grupoCliente: "Grupo Outra", cliente: "Outra SA", titularId: "c", backupId: null }),
    aud({ situacao: "cancelada" }),
    aud({ exCliente: true }),
  ];

  it("sem escolha: só as designadas, sem Ex-Cliente", () => {
    expect(audienciasDaExportacao(auds, { cliente: "", tipos: new Set(), pessoa: "" })).toHaveLength(3);
  });

  it("cliente, tipos e pessoa", () => {
    expect(audienciasDaExportacao(auds, { cliente: "Empresa Exemplo", tipos: new Set(), pessoa: "" })).toHaveLength(2);
    expect(audienciasDaExportacao(auds, { cliente: "", tipos: new Set(["previa"]), pessoa: "" })).toHaveLength(1);
    expect(audienciasDaExportacao(auds, { cliente: "", tipos: new Set(["previa", "instrucao"]), pessoa: "" })).toHaveLength(3);
    expect(audienciasDaExportacao(auds, { cliente: "", tipos: new Set(), pessoa: "b" })).toHaveLength(2);
    expect(audienciasDaExportacao(auds, { cliente: "Outra", tipos: new Set(), pessoa: "c" })).toHaveLength(1);
  });

  it("modelo do cliente sem prévia; aba Total sem sessão e julgamento (08/12/2026)", () => {
    expect(doModelo(auds, "cliente").some((a) => a.tipo === "previa")).toBe(false);
    expect(doModelo(auds, "interno")).toHaveLength(auds.length);
    expect(["pericia", "una", "instrucao", "sessao", "julgamento"].map((tipo) => entraNoTotal({ tipo } as Audiencia))).toEqual([true, true, true, false, false]);
  });

  it("o nome do cliente é o do grupo, sem o 'Grupo'", () => {
    expect(nomeDoCliente({ grupoCliente: "Grupo Empresa Exemplo", cliente: "Empresa Exemplo Ltda" })).toBe("Empresa Exemplo");
    expect(nomeDoCliente({ grupoCliente: null, cliente: "Empresa Exemplo Ltda" })).toBe("Empresa Exemplo Ltda");
  });
});
