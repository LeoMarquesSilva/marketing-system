import { describe, expect, it } from "vitest";
import { cadastroDaPasta, camposDaAbertura, camposDaPastaAberta, combinaComOFiltro, dataIso, pastaAberta, unirAberturas, type LinhaPastaAberta, type PublicacaoDaPastaAberta } from "./pastas-abertas";
import type { AberturaDaEntrada } from "@/lib/processos/entrada-robo";
import type { ConferenciaItem } from "./types";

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

describe("pastas que o robô abriu", () => {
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

  it("não avisa enquanto a publicação espera a vistagem ou a conferência sem pasta: a CI entra sozinha", () => {
    expect(pastaAberta(linha, { ...publicacao, status: "juridico_vistar", pastaCi: null }, new Map())?.semAPasta).toBe(false);
    expect(pastaAberta(linha, { ...publicacao, status: "controladoria_vistar", pastaCi: null }, new Map())?.semAPasta).toBe(false);
    expect(pastaAberta(linha, { ...publicacao, status: "juridico_vistar", pastaCi: "99999" }, new Map())?.semAPasta).toBe(true);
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

describe("aba Abertura de pasta: a Central e as pastas do robô numa lista só (14/12/2026)", () => {
  const item = (id: string, publicacao: Partial<ConferenciaItem["publicacao"]> = {}): ConferenciaItem =>
    ({
      publicacao: { id, numeroProcesso: `processo ${id}`, status: "abertura_pasta", centralEnviadaEm: null, vistadoEm: null, teor: "", pastasCandidatas: [], djenIntimados: [], ...publicacao },
      areaProcesso: null,
      agendamentos: [{ tarefa: "CONTESTAÇÃO", responsavel: "Maria Exemplo" }],
      inconsistencias: [],
      vistadoPor: "Ana Souza",
    }) as unknown as ConferenciaItem;
  const pasta = pastaAberta(linha, publicacao, new Map())!;

  it("a publicação que foi à Central e teve a pasta aberta pelo robô vira uma linha só", () => {
    const unidas = unirAberturas([item(publicacao.id, { centralEnviadaEm: "2026-11-18T12:00:00Z" })], [pasta]);
    expect(unidas).toHaveLength(1);
    expect(unidas[0]).toMatchObject({ id: publicacao.id, em: pasta.abertaEm, pasta: { ci: "61594" } });
    expect(unidas[0].item?.publicacao.id).toBe(publicacao.id);
  });

  it("junta as que só estão de um lado, a mais nova primeiro", () => {
    const unidas = unirAberturas([item("antiga", { centralEnviadaEm: "2026-11-10T12:00:00Z" }), item("nova", { vistadoEm: "2026-12-14T12:00:00Z" })], [pasta]);
    expect(unidas.map((unida) => unida.id)).toEqual(["nova", publicacao.id, "antiga"]);
    expect(unidas.map((unida) => Boolean(unida.pasta))).toEqual([false, true, false]);
    expect(unidas.map((unida) => Boolean(unida.item))).toEqual([true, false, true]);
  });

  it("duas pastas na mesma publicação: fica a última aberta", () => {
    const antes = { ...pasta, id: "outra", ci: "61000", abertaEm: "2026-11-17T10:00:00Z" };
    expect(unirAberturas([], [pasta, antes]).map((unida) => unida.pasta?.ci)).toEqual(["61594"]);
  });

  it("pasta de publicação que não existe mais continua na lista", () => {
    const orfa = { ...pasta, publicacao: null };
    expect(unirAberturas([], [orfa])[0]).toMatchObject({ id: orfa.id, item: null });
  });

  it("a busca olha os dois lados", () => {
    const campos = camposDaAbertura(unirAberturas([item(publicacao.id)], [pasta])[0]);
    expect(campos).toEqual(expect.arrayContaining(["Ana Souza", "CONTESTAÇÃO", "61594", "Giovanna Pereira de Souza"]));
  });

  it("a linha da Entrada de clientes entra na lista, com o filtro dela (16/12/2026)", () => {
    const daEntrada = (id: string, mais: Partial<AberturaDaEntrada> = {}): AberturaDaEntrada => ({
      id,
      processo: "1113394-22.2024.8.26.0100",
      area: "Cível",
      cliente: "CLIENTE X",
      entrada: { id: "e1", nome: "Carteira 2026", linha: 12 },
      situacao: "feito",
      erro: null,
      ci: "61900",
      pastaJaExistia: false,
      pedidaPor: "Pessoa Exemplo",
      enviadaEm: "2026-12-16T13:00:00Z",
      tarefas: [],
      avisos: [],
      ...mais,
    });
    const unidas = unirAberturas([item("central", { centralEnviadaEm: "2026-11-10T12:00:00Z" })], [pasta], [
      daEntrada("aberta"),
      daEntrada("parada", { situacao: "erro", erro: "faltou a Matéria", ci: null, enviadaEm: "2026-12-15T13:00:00Z" }),
      daEntrada("ja-tinha", { pastaJaExistia: true, enviadaEm: "2026-12-14T13:00:00Z" }),
    ]);
    const noFiltro = (filtro: Parameters<typeof combinaComOFiltro>[1]) => unidas.filter((unida) => combinaComOFiltro(unida, filtro)).map((unida) => unida.id);
    expect(noFiltro("")).toEqual(["aberta", "parada", "ja-tinha", publicacao.id, "central"]);
    expect(noFiltro("entrada")).toEqual(["aberta", "parada", "ja-tinha"]);
    expect(noFiltro("aberta")).toEqual(["aberta", publicacao.id]);
    expect(noFiltro("central")).toEqual(["central"]);
    expect(noFiltro("erro")).toEqual(["parada"]);
    expect(camposDaAbertura(unidas[0])).toEqual(expect.arrayContaining(["61900", "Carteira 2026", "Pessoa Exemplo"]));
  });
});
