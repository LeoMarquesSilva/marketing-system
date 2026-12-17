import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({ respostas: new Map<string, { data: unknown; error: { message: string } | null }>(), enviarAviso: vi.fn(), fecharErros: vi.fn(), jaAvisados: vi.fn(), reservarErros: vi.fn() }));
vi.mock("./registro-server", () => ({
  enviarAviso: mocks.enviarAviso,
  entregue: (envio: { enviado: boolean }) => envio.enviado,
  fecharErros: mocks.fecharErros,
  jaAvisados: mocks.jaAvisados,
  reservarErros: mocks.reservarErros,
}));
/** As linhas da tabela, com os filtros de status e de tentativas (a fila do VIOS é lida por mais de uma fonte). */
const banco = () => ({
  from: (tabela: string) => {
    const { data, error } = mocks.respostas.get(tabela) ?? { data: [], error: null };
    let linhas = data as Record<string, unknown>[] | null;
    const consulta: object = new Proxy(
      {},
      {
        get: (_, nome) => {
          if (nome === "then") return (pronto: (r: unknown) => void) => pronto({ data: linhas, error });
          return (coluna: string, valor: unknown, lista?: string) => {
            if (nome === "eq" && coluna === "status") linhas = linhas?.filter((linha) => linha.status === undefined || linha.status === valor) ?? null;
            if (nome === "not" && coluna === "status") linhas = linhas?.filter((linha) => !lista?.includes(String(linha.status))) ?? null;
            if (nome === "gte" && coluna === "tentativas") linhas = linhas?.filter((linha) => Number(linha.tentativas) >= Number(valor)) ?? null;
            return consulta;
          };
        },
      }
    );
    return consulta;
  },
});
vi.mock("@/lib/vistagem/server", () => ({ admin: banco }));
vi.mock("@/lib/vistagem/sama", () => ({ sama: banco }));

const { avisarErrosDosRobos, coletarErros } = await import("./erros-server");
const { impressao } = await import("./impressao");

const AGORA = new Date("2026-12-15T15:00:00Z");
const doVios = (id: string, campos = {}) => ({ id, status: "erro", operacao: "criar", pasta: "1000000-11.2026.8.26.0100", erro: "Tempo limite de 180s excedido", tentativas: 1, atualizado_em: "2026-12-15T14:55:00Z", ...campos });
const dosAutos = { id: "a1", cnj: "1000000-11.2026.8.26.0100", erro: "fora do ar", tentativas: 1, atualizado_em: "2026-12-15T14:50:00Z" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.respostas.clear();
  mocks.enviarAviso.mockResolvedValue({ enviado: true });
  mocks.jaAvisados.mockResolvedValue({ avisados: new Set(), ultimoAviso: "2026-12-15T14:58:00Z" });
  mocks.reservarErros.mockImplementation(async (itens: { chave: string }[], _agora: Date, antigos: Set<string>) => new Set(itens.map((item) => item.chave).filter((chave) => !antigos.has(chave))));
});

describe("aviso de erro dos robôs", () => {
  it("cada tentativa que falha é um erro; o cancelado antes de começar não é", async () => {
    mocks.respostas.set("vios_agendamentos", { data: [doVios("1"), doVios("2", { tentativas: 3 }), doVios("3", { erro: "Cancelado antes de o robô começar." })], error: null });
    expect((await coletarErros(AGORA)).erros.map((erro) => erro.chave)).toEqual(["vios:1:1", "vios:2:3"]);
  });

  it("o pedido que o robô não aceita fica preso na fila e é avisado uma vez só", async () => {
    mocks.respostas.set("vios_agendamentos", { data: [doVios("1", { status: "pendente", erro: "RPA respondeu 503", tentativas: 40 }), doVios("2", { status: "pendente", erro: "RPA indisponível", tentativas: 1 })], error: null });
    expect((await coletarErros(AGORA)).erros.map((erro) => erro.chave)).toEqual(["fila-presa:1"]);
  });

  it("terminou com falha: sai o aviso do robô, e não as notas de sempre", async () => {
    mocks.respostas.set("vios_agendamentos", { data: [doVios("1", { status: "concluido", operacao: "abrir_pasta", erro: null, avisos: ["Pasta aberta no VIOS: CI 1", "O robô teve um erro depois do Gravar: confira a capa no VIOS."] })], error: null });
    expect((await coletarErros(AGORA)).erros).toEqual([expect.objectContaining({ robo: "Abertura de pasta no VIOS: terminou com falha", erro: "O robô teve um erro depois do Gravar: confira a capa no VIOS." })]);
  });

  it("pasta aberta sem todas as partes: um aviso só, com a chave do primeiro", async () => {
    const avisos = ["Pasta aberta no VIOS: CI 61907.", "Sem tempo para incluir a parte A: inclua à mão.", "Sem tempo para incluir a parte B: inclua à mão."];
    mocks.respostas.set("vios_agendamentos", { data: [doVios("1", { status: "concluido", operacao: "abrir_pasta", erro: null, ci: "61907", avisos })], error: null });
    const { erros } = await coletarErros(AGORA);
    expect(erros).toEqual([expect.objectContaining({ chave: `vios-aviso:1:${impressao(avisos[1])}`, robo: "Abertura de pasta no VIOS: pasta aberta, faltaram partes", erro: "Faltam 2 partes na pasta CI 61907: A, B. Inclua no VIOS." })]);
  });

  it("Fênix: a falha sai; a peça sem link, que a pessoa já sabe, não", async () => {
    const revisao = (id: string, erro: string, campos = {}) => ({ id, processo: "1000000-11.2026.8.26.0100", erro, tentativas: 1, atualizado_em: "2026-12-15T14:50:00Z", ...campos });
    mocks.respostas.set("vios_revisoes_envio", {
      data: [revisao("1", "⚠️ A Fênix IA não conseguiu concluir a análise."), revisao("2", "Sem o link da pasta da peça na observação da baixa."), revisao("3", "Não achei uma tarefa REVISAR aberta criada a partir da CI 1.", { aviso: { ok: false, erro: "n8n respondeu 500" } })],
      error: null,
    });
    expect((await coletarErros(AGORA)).erros.map((erro) => erro.chave)).toEqual(["fenix:1:1", "fenix-aviso:3"]);
  });

  it("Entrada de clientes: só a linha que não chegou à fila do robô", async () => {
    const item = (id: string, envio: object) => ({ id, cnj: "1000000-11.2026.8.26.0100", envio: { situacao: "erro", enviadoEm: "2026-12-15T14:50:00Z", erro: "x", ...envio } });
    mocks.respostas.set("proc_entrada_itens", { data: [item("1", {}), item("2", { robo: { aberturaId: "a" } }), item("3", { robo: { aberturaId: "a" }, prazosForaDaFila: true }), item("4", { pedidoId: "p" })], error: null });
    expect((await coletarErros(AGORA)).erros.map((erro) => erro.chave)).toEqual(["entrada:1:2026-12-15T14:50:00Z", "entrada:3:2026-12-15T14:50:00Z"]);
  });

  it("Mala Direta: cada falha do histórico; o protocolo com recibo e o rascunho pedido, não", async () => {
    const evento = (id: string, acao: string, detalhe: string) => ({ id, acao, detalhe: `1000000-11.2026.8.26.0100: ${detalhe}`, em: "2026-12-15T14:50:00Z" });
    mocks.respostas.set("mala_direta_historico", {
      data: [
        evento("1", "Protocolo com erro", "O Jus.br recusou o rascunho (403)."),
        evento("2", "Protocolo pelo robô", "2026400000"),
        evento("3", "Protocolo pelo robô", "2026400000 (sem o recibo)"),
        evento("4", "Rascunho montado no Jus.br", "petição 1, pronta para conferir e protocolar no portal."),
        evento("5", "Rascunho montado no Jus.br", "petição 1, pronta para conferir e protocolar no portal. Não achei o tipo."),
      ],
      error: null,
    });
    const { erros } = await coletarErros(AGORA);
    expect(erros.map((erro) => erro.chave)).toEqual(["mala:1", "mala:3", "mala:5"]);
    expect(erros[0].processo).toBe("1000000-11.2026.8.26.0100");
  });

  it("a falha registrada por uma rotina do Orquestra sai com o nome dela", async () => {
    mocks.respostas.set("vigia_ocorrencias", { data: [{ chave: "rotina:a:b:2026-12-15", robo: "Gestão de Prazos, lista do dia", detalhe: "tempo esgotado", ocorrido_em: "2026-12-15T14:50:00Z" }], error: null });
    expect((await coletarErros(AGORA)).erros).toEqual([{ chave: "rotina:a:b:2026-12-15", robo: "Gestão de Prazos, lista do dia", processo: null, erro: "tempo esgotado", em: "2026-12-15T14:50:00Z" }]);
  });

  it("uma fonte que não responde não segura as outras", async () => {
    mocks.respostas.set("vios_agendamentos", { data: [doVios("1")], error: null });
    mocks.respostas.set("proc_autos_pedidos", { data: null, error: { message: "x" } });
    const silencio = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { erros, semResposta } = await coletarErros(AGORA);
    silencio.mockRestore();
    expect(erros).toHaveLength(1);
    expect(semResposta).toEqual(["download dos autos"]);
  });

  it("erro do VIOS sai na hora; o já avisado não sai de novo", async () => {
    mocks.respostas.set("vios_agendamentos", { data: [doVios("1"), doVios("2")], error: null });
    mocks.jaAvisados.mockResolvedValue({ avisados: new Set(["vios:2:1"]), ultimoAviso: "2026-12-15T14:58:00Z" });
    expect(await avisarErrosDosRobos(AGORA)).toMatchObject({ lidos: 2, avisados: 1, enviado: true });
    expect(mocks.fecharErros).toHaveBeenCalledWith(new Set(["vios:1:1"]), true);
  });

  it("os outros robôs esperam meia hora do último aviso, para sair num só", async () => {
    mocks.respostas.set("proc_autos_pedidos", { data: [dosAutos], error: null });
    expect(await avisarErrosDosRobos(AGORA)).toMatchObject({ avisados: 0, enviado: false });
    mocks.jaAvisados.mockResolvedValue({ avisados: new Set(), ultimoAviso: "2026-12-15T14:20:00Z" });
    expect(await avisarErrosDosRobos(AGORA)).toMatchObject({ avisados: 1, enviado: true });
  });

  it("na primeira rodada da vida, o que é de ontem para trás não sai", async () => {
    mocks.respostas.set("vios_agendamentos", { data: [doVios("1"), doVios("2", { atualizado_em: "2026-12-12T14:00:00Z" })], error: null });
    mocks.jaAvisados.mockResolvedValue({ avisados: new Set(), ultimoAviso: null });
    expect(await avisarErrosDosRobos(AGORA)).toMatchObject({ avisados: 1 });
  });

  it("WhatsApp fora do ar: solta para a próxima rodada tentar", async () => {
    mocks.respostas.set("vios_agendamentos", { data: [doVios("1")], error: null });
    mocks.enviarAviso.mockResolvedValue({ enviado: false, motivo: "sem rede" });
    await avisarErrosDosRobos(AGORA);
    expect(mocks.fecharErros).toHaveBeenCalledWith(new Set(["vios:1:1"]), false);
  });
});
