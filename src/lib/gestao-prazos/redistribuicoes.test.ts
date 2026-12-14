import { describe, expect, it } from "vitest";
import type { TarefaVios } from "./montar";
import {
  candidatas,
  herdarOrientacao,
  linhaDaOrientacao,
  opcoesDoQuadro,
  problemaDoPedido,
  prontasParaRevisao,
  resolvida,
  rotuloDoStatus,
  tarefasDoRobo,
  trocaJaNoVios,
} from "./redistribuicoes";

const base: TarefaVios = {
  ci: "0",
  ci_do_processo: "32222",
  data_para_conclusao: "2026-12-16",
  nro_cnj: "0000000-00.2026.8.26.0100",
  area_do_processo: "Insolvência",
  tarefa: "3. PROTOCOLAR",
  tarefa_pai: "EMBARGOS DE DECLARAÇÃO",
  grupo_cliente: "Grupo Teste",
  responsaveis: ["Pessoa Um"],
  vios_status: "Aberta",
  data_conclusao: null,
  sincronizado_em: null,
};
const t = (dados: Partial<TarefaVios>): TarefaVios => ({ ...base, ...dados });
const mapa = (...tarefas: TarefaVios[]) => new Map(tarefas.map((x) => [x.ci, x]));
const enviar = t({ ci: "100", tarefa: "EMBARGOS DE DECLARAÇÃO", tarefa_pai: null, data_para_conclusao: "2026-12-14" });
const revisar = t({ ci: "101", tarefa: "2. REVISAR", data_para_conclusao: "2026-12-15", responsaveis: ["Pessoa Dois"] });
const protocolar = t({ ci: "102" });

describe("revisões e tarefas que dá para redistribuir", () => {
  it("está pronta para revisão quando o Enviar tem baixa e o Revisar continua aberto", () => {
    const prontas = (e: Partial<TarefaVios>, r: Partial<TarefaVios>) => prontasParaRevisao([protocolar], mapa({ ...enviar, ...e }, { ...revisar, ...r })).map((x) => x.ci);
    expect(prontas({ vios_status: "Concluída" }, {})).toEqual(["101"]);
    expect(prontas({}, {})).toEqual([]);
    expect(prontas({ vios_status: "Concluída" }, { vios_status: "Concluída" })).toEqual([]);
  });

  it("lista o Enviar e o Revisar abertos com o nome da peça e o Protocolar do fluxo", () => {
    const lista = candidatas([protocolar], mapa(enviar, revisar));
    expect(lista.map((c) => [c.ci, c.tipo, c.tarefa, c.data, c.protocolarCi, c.protocolarEm])).toEqual([
      ["100", "ENVIAR", "EMBARGOS DE DECLARAÇÃO", "2026-12-14", "102", "2026-12-16"],
      ["101", "REVISAR", "EMBARGOS DE DECLARAÇÃO", "2026-12-15", "102", "2026-12-16"],
    ]);
    expect(candidatas([protocolar], mapa({ ...enviar, vios_status: "Concluída" }, { ...revisar, responsaveis: [] }))).toEqual([]);
  });

  it("a linha do Revisar mostra a peça e o D-1; tarefa avulsa fica sem etapa", () => {
    expect(linhaDaOrientacao(revisar, mapa(protocolar))).toMatchObject({ tarefa: "EMBARGOS DE DECLARAÇÃO", etapa: "Revisar", protocolar_em: "2026-12-16" });
    expect(linhaDaOrientacao(t({ ci: "500", tarefa: "SUBSÍDIOS / PROCURAÇÃO", tarefa_pai: null }), mapa())).toMatchObject({ tarefa: "SUBSÍDIOS / PROCURAÇÃO", etapa: null, protocolar_em: null });
  });
});

describe("troca de responsável e data", () => {
  const regras = { hoje: "2026-12-14", ehDiaUtil: (iso: string) => iso !== "2026-12-19" };
  const tarefa = { data: "2026-12-15", protocolarEm: "2026-12-21", responsaveis: ["Pessoa Um"] };
  const pedido = (dados: { novoResponsavel?: string; novaData?: string; responsavel?: string }) =>
    problemaDoPedido({ ci: "101", responsavel: "Pessoa Um", novoResponsavel: null, novaData: null, ...dados }, tarefa, regras);

  it("aceita pessoa, data ou os dois", () => {
    expect(pedido({ novoResponsavel: "Pessoa Dois" })).toBeNull();
    expect(pedido({ novaData: "2026-12-21" })).toBeNull();
    expect(pedido({ novoResponsavel: "Pessoa Dois", novaData: "2026-12-16" })).toBeNull();
  });

  it("recusa o que não muda nada ou quebraria o prazo", () => {
    expect(pedido({})).toMatch(/Escolha/);
    expect(pedido({ novoResponsavel: "pessoa um" })).toMatch(/já é responsável/);
    expect(pedido({ responsavel: "Pessoa Três", novoResponsavel: "Pessoa Dois" })).toMatch(/mudou no VIOS/);
    expect(pedido({ novaData: "2026-12-15" })).toMatch(/igual/);
    expect(pedido({ novaData: "2026-12-11" })).toMatch(/já passou/);
    expect(pedido({ novaData: "2026-12-19" })).toMatch(/dia útil/);
    expect(pedido({ novaData: "2026-12-22" })).toMatch(/Protocolar/);
    expect(pedido({ novaData: "amanhã" })).toMatch(/inválida/);
  });

  it("no Enviar o Protocolar vai junto; no Revisar, e quando só a data muda, não", () => {
    const r = { ci: "100", tipo: "ENVIAR" as const, responsavel: "Pessoa Um", novoResponsavel: "Pessoa Dois", novaData: "2026-12-15", dataTarefa: "2026-12-14", protocolarCi: "102" };
    expect(tarefasDoRobo(r)).toEqual([
      { ci: "100", sai: "Pessoa Um", entra: "Pessoa Dois", data: "15/12/2026", data_anterior: "14/12/2026" },
      { ci: "102", sai: "Pessoa Um", entra: "Pessoa Dois", se_tiver: true },
    ]);
    expect(tarefasDoRobo({ ...r, tipo: "REVISAR", novaData: null })).toEqual([{ ci: "100", sai: "Pessoa Um", entra: "Pessoa Dois" }]);
    expect(tarefasDoRobo({ ...r, novoResponsavel: null })).toEqual([{ ci: "100", data: "15/12/2026", data_anterior: "14/12/2026" }]);
  });

  it("só vira OK quando o VIOS mostra quem entrou, sem quem saiu, e a data nova", () => {
    const troca = { responsavel: "Pessoa Um", novoResponsavel: "Pessoa Dois", novaData: "2026-12-16" };
    const no = (responsaveis: string[], data = "2026-12-16") => trocaJaNoVios(troca, { responsaveis, data_para_conclusao: data });
    expect(no(["PESSOA DOIS", "Pessoa Três"])).toBe(true);
    expect(no(["Pessoa Um", "Pessoa Dois"])).toBe(false);
    expect(no(["Pessoa Um"])).toBe(false);
    expect(no(["Pessoa Dois"], "2026-12-15")).toBe(false);
  });
});

describe("status", () => {
  const o = (dados: { quadro?: "24h" | "revisao"; status?: string | null; viosSituacao?: string }) => ({ quadro: "24h" as const, status: null, viosSituacao: "Aberta", ...dados });

  it("a baixa no VIOS resolve a linha; em branco, o quadro de revisão diz que está disponível", () => {
    expect(resolvida(o({ viosSituacao: "Concluída" }))).toBe(true);
    expect(resolvida(o({ status: "pendente_cliente" }))).toBe(false);
    expect(resolvida(o({ status: "reagendado" }))).toBe(true);
    expect(rotuloDoStatus(o({ quadro: "revisao" }))).toBe("Disponível para revisão");
    expect(rotuloDoStatus(o({ quadro: "revisao", viosSituacao: "Concluída" }))).toBe("Revisado");
    expect(rotuloDoStatus(o({ status: "pendente_baixa" }))).toBe("Pendente dar baixa");
  });

  it("no dia seguinte, a feita que continua aberta volta como pendente de baixa e a observação segue", () => {
    expect(herdarOrientacao(undefined)).toEqual({ status: null, observacao: null });
    expect(herdarOrientacao({ quadro: "24h", status: "feito", observacao: "e-mail enviado" })).toEqual({ status: "pendente_baixa", observacao: "e-mail enviado" });
    expect(herdarOrientacao({ quadro: "24h", status: "pendente_cliente", observacao: null })).toEqual({ status: "pendente_cliente", observacao: null });
    expect(herdarOrientacao({ quadro: "revisao", status: "revisado", observacao: "ok" })).toEqual({ status: null, observacao: "ok" });
  });

  it("cada opção tem um valor só", () => {
    for (const quadro of ["24h", "revisao"] as const) {
      const valores = opcoesDoQuadro(quadro).map((x) => x.valor);
      expect(new Set(valores).size).toBe(valores.length);
    }
  });
});
