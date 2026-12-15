import { describe, expect, it } from "vitest";
import type { AgendamentoResumo } from "@/lib/vistagem/types";
import {
  chamadoDaConferencia,
  conferirAbertura,
  conferirLancamento,
  destinoDoLink,
  mensagemDaConferencia,
  semRepetir,
  type ContextoDaConferencia,
  type Inconsistencia,
  type LancamentoParaConferir,
  type TarefaNoViosAgora,
} from "./conferencia";

const PROCESSO = "1000000-11.2026.8.26.0100";
const COPIA = "2026-12-15T05:00:00Z";

const tarefa = (campos: Partial<AgendamentoResumo> = {}): AgendamentoResumo => ({
  id: "t1",
  ordem: 1,
  etiqueta: "PRAZO",
  tarefa: "CONTESTAÇÃO",
  tarefaId: "10",
  data: "2026-12-16",
  dataFatal: "2026-12-18",
  diasPrazo: 15,
  contagemPrazo: "uteis",
  origemPrazo: null,
  hora: null,
  horaFim: null,
  dataLimite: null,
  responsavel: "Ana Souza",
  revisor: "Bruno Lima",
  observacao: null,
  viosTarefas: [
    { ci: "100", tipo: "CONTESTAÇÃO", principal: true, data: "2026-12-16", dataLimite: null, hora: null, responsaveis: "Ana Souza" },
    { ci: "101", tipo: "2. REVISAR", principal: false, data: "2026-12-17", dataLimite: null, hora: null, responsaveis: "Bruno Lima" },
    { ci: "102", tipo: "3. PROTOCOLAR", principal: false, data: "2026-12-18", dataLimite: null, hora: null, responsaveis: "Ana Souza" },
  ],
  fluxoDatas: [],
  envioStatus: "concluido",
  envioSimulado: false,
  viosTarefaId: "100",
  envioErro: null,
  enviadoEm: "2026-12-10T12:00:00Z",
  ...campos,
});

const lancamento = (campos: Partial<LancamentoParaConferir> = {}): LancamentoParaConferir => ({
  id: "p1",
  processo: PROCESSO,
  pasta: "500",
  area: "Cível",
  encerrado: true,
  devolvido: false,
  tarefas: [tarefa()],
  gravadaEm: { t1: "2026-12-10T12:05:00Z" },
  avisosDoRobo: [],
  ...campos,
});

const agora = (ci: string, nome: string, data: string, campos: Partial<TarefaNoViosAgora> = {}): TarefaNoViosAgora => ({
  ci, tarefa: nome, pasta: "500", cnj: PROCESSO, data, responsaveis: ["Ana Souza"], situacao: "Aberta", lidaEm: COPIA, ...campos,
});

const CERTAS = () => [agora("100", "CONTESTAÇÃO", "2026-12-16"), agora("101", "2. REVISAR", "2026-12-17", { responsaveis: ["Bruno Lima"] }), agora("102", "3. PROTOCOLAR", "2026-12-18")];

function contexto(tarefas: TarefaNoViosAgora[]): ContextoDaConferencia {
  const naPasta = new Map<string, TarefaNoViosAgora[]>();
  for (const t of tarefas) naPasta.set(t.pasta!, [...(naPasta.get(t.pasta!) ?? []), t]);
  return {
    noVios: new Map(tarefas.map((t) => [t.ci, t])),
    naPasta,
    hoje: "2026-12-15",
    copiaAte: COPIA,
    ehDiaUtil: (iso) => ![0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay()),
  };
}
const regras = (itens: Inconsistencia[]) => itens.map((item) => item.regra);

describe("conferência dos agendamentos no VIOS", () => {
  it("agendada como pedido: nada a dizer", () => {
    expect(conferirLancamento(lancamento(), contexto(CERTAS()))).toEqual([]);
  });

  it("o robô disse que agendou e não está no VIOS", () => {
    const [achada] = conferirLancamento(lancamento(), contexto(CERTAS().slice(0, 2)));
    expect(achada).toMatchObject({ regra: "fora_do_vios", cis: ["102"], texto: "O robô disse que agendou 3. PROTOCOLAR (CI 102), mas não está no VIOS." });
  });

  it("gravada depois da última leitura do VIOS: ainda não dá para cobrar", () => {
    expect(conferirLancamento(lancamento({ gravadaEm: { t1: "2026-12-15T12:00:00Z" } }), contexto([]))).toEqual([]);
  });

  it("encerrada sem tarefa, ou com tarefa que o robô não confirmou", () => {
    expect(regras(conferirLancamento(lancamento({ tarefas: [] }), contexto([])))).toEqual(["sem_agendamento"]);
    const semCi = tarefa({ viosTarefaId: null, viosTarefas: null, envioStatus: "erro", envioErro: "Tempo limite de 180s excedido\nlog" });
    const [achada] = conferirLancamento(lancamento({ tarefas: [semCi] }), contexto([]));
    expect(achada.texto).toBe("CONTESTAÇÃO: a publicação foi encerrada, mas o robô não confirmou esta tarefa no VIOS (Tempo limite de 180s excedido).");
    // Marcada à mão: a tarefa está na pasta, só sem o CI.
    expect(conferirLancamento(lancamento({ tarefas: [semCi] }), contexto(CERTAS()))).toEqual([]);
  });

  it("em aberto para depois da fatal; concluída ou cancelada não conta", () => {
    const [, revisar, protocolar] = CERTAS();
    const tarde = [agora("100", "CONTESTAÇÃO", "2026-12-16"), revisar, { ...protocolar, data: "2026-12-21" }];
    const [achada] = conferirLancamento(lancamento(), contexto(tarde));
    expect(achada).toMatchObject({ regra: "depois_da_fatal", cis: ["102"], texto: "3. PROTOCOLAR em 21/12/2026 (CI 102): em aberto no VIOS, e a fatal da vistagem era 18/12/2026." });
    expect(conferirLancamento(lancamento(), contexto([tarde[0], revisar, { ...tarde[2], situacao: "Concluída" }]))).toEqual([]);
  });

  it("data antecipada ou responsável trocado depois por uma pessoa não é erro do agendamento", () => {
    const mudadas = [agora("100", "CONTESTAÇÃO", "2026-12-15", { responsaveis: ["Outra Pessoa"] }), ...CERTAS().slice(1)];
    expect(conferirLancamento(lancamento(), contexto(mudadas))).toEqual([]);
  });

  it("o robô gravou outra data e ela continua assim; mexida depois por uma pessoa, não é mais", () => {
    const errada = tarefa({ viosTarefas: tarefa().viosTarefas!.map((t) => (t.ci === "100" ? { ...t, data: "2026-12-14" } : t)) });
    const [achada] = conferirLancamento(lancamento({ tarefas: [errada] }), contexto([agora("100", "CONTESTAÇÃO", "2026-12-14"), ...CERTAS().slice(1)]));
    expect(achada).toMatchObject({ regra: "diferente_do_pedido", cis: ["100"], texto: "CONTESTAÇÃO (CI 100) ficou diferente do pedido: data pedida 16/12/2026, no VIOS 14/12/2026." });
    expect(conferirLancamento(lancamento({ tarefas: [errada] }), contexto([agora("100", "CONTESTAÇÃO", "2026-12-15"), ...CERTAS().slice(1)]))).toEqual([]);
    expect(conferirLancamento(lancamento({ tarefas: [errada] }), contexto(CERTAS()))).toEqual([]);
  });

  it("o robô avisou que não conferiu o responsável do fluxo, e ele continua outro", () => {
    const avisosDoRobo = ["Nem toda tarefa do fluxo ficou com o responsável certo: 2. REVISAR (CI 101)."];
    expect(conferirLancamento(lancamento({ avisosDoRobo }), contexto(CERTAS()))).toEqual([]);
    const [achada] = conferirLancamento(lancamento({ avisosDoRobo }), contexto([CERTAS()[0], agora("101", "2. REVISAR", "2026-12-17", { responsaveis: ["Carla Dias"] }), CERTAS()[2]]));
    expect(achada.regra).toBe("responsavel_do_fluxo");
    expect(achada.texto).toContain("2. REVISAR (CI 101) está com Carla Dias, e o pedido era Bruno Lima");
  });

  it("sem responsável, ou só com o usuário do robô", () => {
    for (const responsaveis of [[], ["Fênix Rpa - Agendador de Tarefas"]]) {
      expect(regras(conferirLancamento(lancamento(), contexto([{ ...CERTAS()[0], responsaveis }, ...CERTAS().slice(1)])))).toEqual(["sem_responsavel"]);
    }
  });

  it("na pasta de outro processo; outra pasta do mesmo processo é normal", () => {
    const naOutra = (cnj: string) => contexto(CERTAS().map((t) => ({ ...t, pasta: "900", cnj })));
    expect(regras(conferirLancamento(lancamento(), naOutra("2000000-22.2026.8.26.0100")))).toEqual(["pasta_errada"]);
    expect(conferirLancamento(lancamento(), naOutra(PROCESSO))).toEqual([]);
  });

  it("repetida na mesma pasta para o mesmo dia: uma vez só, mesmo achada pelas duas publicações", () => {
    const noVios = contexto([...CERTAS(), agora("200", "CONTESTAÇÃO", "2026-12-16")]);
    const itens = conferirLancamento(lancamento(), noVios);
    expect(itens).toMatchObject([{ regra: "repetida", chave: "repetida:100+200", cis: ["100", "200"] }]);
    expect(semRepetir([...itens, ...itens])).toHaveLength(1);
  });

  it("todas canceladas e nada em aberto na pasta; a devolução do Check cancela de propósito", () => {
    const canceladas = contexto(CERTAS().map((t) => ({ ...t, situacao: "Cancelada" })));
    expect(regras(conferirLancamento(lancamento(), canceladas))).toEqual(["tudo_cancelado"]);
    expect(conferirLancamento(lancamento({ devolvido: true }), canceladas)).toEqual([]);
  });

  it("pedido da Central do SharePoint: o link pode ser da pasta ou da tarefa", () => {
    expect(destinoDoLink("https://x/?a=1&pxe_id=944575")).toEqual({ tarefa: "944575" });
    expect(destinoDoLink("https://x/?a=1&processos_id=61340")).toEqual({ pasta: "61340" });
    const abertura = { id: "p2", processo: PROCESSO, area: null, situacao: "cumprido", linkVios: "https://x/?a=1&processos_id=500", feitoEm: "2026-12-10T12:00:00Z" };
    expect(conferirAbertura(abertura, contexto(CERTAS()))).toEqual([]);
    expect(regras(conferirAbertura(abertura, contexto([])))).toEqual(["sem_agendamento"]);
    expect(conferirAbertura({ ...abertura, situacao: "pendente" }, contexto([]))).toEqual([]);
    expect(regras(conferirAbertura({ ...abertura, situacao: "cancelado" }, contexto([])))).toEqual(["sem_agendamento"]);
  });
});

describe("chamado e mensagem da conferência", () => {
  const quando = new Date("2026-12-15T11:00:00Z");
  const totais = { publicacoes: 2835, tarefas: 9157, copiaAte: COPIA };
  const item = (n: number, regra: Inconsistencia["regra"] = "depois_da_fatal"): Inconsistencia => ({ chave: `${regra}:${n}`, regra, processo: `000000${n}-00.2026.8.26.0100`, pasta: "500", area: "Cível", cis: [], texto: `texto ${n}.` });

  it("o chamado conta o que aconteceu em cada processo, por tipo", () => {
    const { titulo, descricao } = chamadoDaConferencia([item(1), item(2, "fora_do_vios")], totais, quando);
    expect(titulo).toBe("ORQUESTRAI: 2 inconsistências nos agendamentos (15/12/2026)");
    expect(descricao).toContain("O que aconteceu: 2 inconsistências em 2 processos");
    expect(descricao.indexOf("NÃO ESTÁ NO VIOS (1)")).toBeLessThan(descricao.indexOf("DEPOIS DA FATAL (1)"));
    expect(descricao).toContain("- 0000001-00.2026.8.26.0100 · pasta 500 · Cível: texto 1.");
  });

  it("sem novidade, avisa que conferiu; com poucas, o detalhe vai na mensagem", () => {
    expect(mensagemDaConferencia([], totais, null, quando)).toBe("🔎 *Conferência dos agendamentos* (15/12)\n\n✅ Conferi 2.835 publicações e 9.157 tarefas no VIOS. Nenhuma inconsistência nova.");
    const texto = mensagemDaConferencia([item(1)], totais, { url: "https://r/tickets/1" }, quando);
    expect(texto).toContain("1 inconsistência.");
    expect(texto).toContain("• 0000001-00.2026.8.26.0100: texto 1.");
    expect(texto).toContain("https://r/tickets/1");
  });

  it("com muitas, só os processos por tipo; sem chamado, diz que vai tentar de novo", () => {
    const texto = mensagemDaConferencia(Array.from({ length: 7 }, (_, i) => item(i)), totais, { erro: "x" }, quando);
    expect(texto).toContain("*Em aberto para depois da fatal*: 7");
    expect(texto).toContain("• … e mais 2");
    expect(texto).not.toContain("texto 1.");
    expect(texto).toContain("Não consegui abrir o chamado no Responsum");
  });
});
