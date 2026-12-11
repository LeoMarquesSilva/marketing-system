import { describe, expect, it } from "vitest";
import { cadastroDaPasta, camposDaPastaAberta, dataIso, pastaAberta, type LinhaPastaAberta, type PublicacaoDaPastaAberta } from "./pastas-abertas";

/** A abertura do 4169469-68 (18/11/2026), como a fila do SAMA devolve. */
const linha: LinhaPastaAberta = {
  id: "e0568c64-b571-4748-b571-cfec57306b7c",
  pasta: "4169469-68.2026.8.26.0000",
  responsavel: "Giovanna Pereira de Souza",
  criado_em: "2026-11-18T16:04:36.463024+00:00",
  atualizado_em: "2026-11-18T16:38:55.849544+00:00",
  ci: "61594",
  cnj: "4169469-68.2026.8.26.0000",
  tarefas: [{ data: "19/11/2026", tarefa: "ATUALIZAÇÃO DE CADASTRO", ci_vios: "944361", responsaveis: ["Isadora Godoy Conte"] }],
  publicacao: "7fc4c5bf-6424-421d-8101-57aa51ff1832",
  cliente: "Vinicius de Albuquerque Maranhão",
};

const publicacao: PublicacaoDaPastaAberta = {
  id: "7fc4c5bf-6424-421d-8101-57aa51ff1832",
  status: "checado",
  pastaCi: "61594",
  escritorio: "Recuperação de Crédito",
  tribunal: "TJSP",
  dataPublicacao: "2026-11-17",
};

describe("aba Pastas abertas da Triagem Manual", () => {
  it("mostra a pasta, quem pediu, a ATUALIZAÇÃO DE CADASTRO com a situação no VIOS e a publicação", () => {
    const pasta = pastaAberta(linha, publicacao, new Map([["944361", "Aberta"]]));
    expect(pasta).toEqual({
      id: linha.id,
      processo: "4169469-68.2026.8.26.0000",
      ci: "61594",
      cliente: "Vinicius de Albuquerque Maranhão",
      pedidaPor: "Giovanna Pereira de Souza",
      pedidaEm: "2026-11-18T16:04:36.463024+00:00",
      abertaEm: "2026-11-18T16:38:55.849544+00:00",
      cadastro: { ci: "944361", data: "2026-11-19", situacao: "Aberta", erro: null },
      publicacao,
      semAPasta: false,
    });
  });

  it("avisa quando a publicação seguiu sem a pasta (liberada antes de o robô terminar)", () => {
    expect(pastaAberta(linha, { ...publicacao, status: "abertura_pasta", pastaCi: null }, new Map())?.semAPasta).toBe(true);
    expect(pastaAberta(linha, { ...publicacao, status: "descartada", pastaCi: null }, new Map())?.semAPasta).toBe(false);
    expect(pastaAberta(linha, null, new Map())?.semAPasta).toBe(false);
  });

  it("sem a CI da pasta ou sem a publicação não entra", () => {
    expect(pastaAberta({ ...linha, ci: null }, publicacao, new Map())).toBeNull();
    expect(pastaAberta({ ...linha, publicacao: null }, publicacao, new Map())).toBeNull();
  });

  it("ATUALIZAÇÃO DE CADASTRO: CI com o nome antigo, erro ou nenhuma", () => {
    expect(cadastroDaPasta([{ tarefa: "ATUALIZAÇÃO DE CADASTRO", ci: "944361", data: "2026-11-19" }])).toEqual({ ci: "944361", data: "2026-11-19", erro: null });
    expect(cadastroDaPasta([{ tarefa: "ATUALIZAÇÃO DE CADASTRO", erro: "VIOS fora do ar" }])).toEqual({ ci: null, data: null, erro: "VIOS fora do ar" });
    expect(cadastroDaPasta([])).toBeNull();
    expect(cadastroDaPasta(null)).toBeNull();
    expect(pastaAberta({ ...linha, tarefas: [] }, publicacao, new Map())?.cadastro).toBeNull();
  });

  it("a busca olha processo, CI, cliente, quem pediu, tarefa, área e tribunal", () => {
    const pasta = pastaAberta(linha, publicacao, new Map())!;
    expect(camposDaPastaAberta(pasta)).toEqual([
      "4169469-68.2026.8.26.0000",
      "61594",
      "Vinicius de Albuquerque Maranhão",
      "Giovanna Pereira de Souza",
      "944361",
      "Recuperação de Crédito",
      "TJSP",
    ]);
  });

  it("data do robô em dd/mm/aaaa ou ISO", () => {
    expect(dataIso("19/11/2026")).toBe("2026-11-19");
    expect(dataIso("2026-11-19T10:00:00Z")).toBe("2026-11-19");
    expect(dataIso("")).toBeNull();
  });
});
