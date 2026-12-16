import { describe, expect, it } from "vitest";
import { montarCapa, type CampoDaCapa, type ListasDoVios } from "@/lib/vistagem/capa-abertura";
import {
  ESPERA_DO_ENVIO_MS,
  SEM_VALOR_NA_CAPA,
  aberturaDaEntrada,
  envioAchadoNaFila,
  envioDepoisDoRobo,
  envioPerdido,
  enviosDosPrazos,
  foraDaListaDoCampo,
  impedimentoDoEnvio,
  impedimentosDaCapa,
  opcoesDoCampo,
  podeTerGravado,
  type EnvioDaLinha,
} from "./entrada-robo";

const ENVIADO = "2026-12-16T13:00:00.000Z";
const naFila = (mais: Partial<EnvioDaLinha> = {}): EnvioDaLinha => ({
  situacao: "fila",
  enviadoEm: ENVIADO,
  grupo: "entrada:linha-1:1",
  prazos: [],
  robo: { situacao: "fila", aberturaId: "ab", tarefasIds: [] },
  ...mais,
});
const linha = (mais: Record<string, unknown>) => ({ id: "x", status: "concluido", erro: null, simular: false, resultado: null, ...mais });

describe("a linha da Entrada de clientes no robô", () => {
  it("a pasta abre: a CI e a ATUALIZAÇÃO DE CADASTRO ficam no envio", () => {
    const depois = envioDepoisDoRobo(naFila(), { abertura: linha({ resultado: { ci_pasta: 61900, tarefas: [{ tarefa: "ATUALIZAÇÃO DE CADASTRO", ci_vios: 960001, data: "17/12/2026" }] } }), tarefas: null });
    expect(depois).toMatchObject({ situacao: "feito", pastaCi: "61900", erro: null });
    expect(depois?.robo?.abertura?.tarefas).toMatchObject([{ ci: "960001" }]);
  });

  it("com prazos, só termina depois das tarefas", () => {
    const envio = naFila({ prazos: ["p1"], robo: { situacao: "fila", aberturaId: "ab", tarefasIds: ["ta"] } });
    const abertura = linha({ resultado: { ci_pasta: 61900 } });
    expect(envioDepoisDoRobo(envio, { abertura, tarefas: linha({ status: "processando" }) })).toBeNull();
    expect(envioDepoisDoRobo(envio, { abertura, tarefas: linha({ resultado: { tarefas: [{ chave: "linha-1:1", tarefa: "CONTESTAÇÃO", ci_vios: 960002 }] } }) })).toMatchObject({
      situacao: "feito",
      robo: { tarefas: [{ ci: "960002" }] },
    });
  });

  it("o erro da abertura volta para a linha, com a mensagem do robô", () => {
    expect(envioDepoisDoRobo(naFila(), { abertura: linha({ status: "erro", erro: "não achou nas listas do VIOS: Matéria" }), tarefas: null })).toMatchObject({
      situacao: "erro",
      erro: "Abertura da pasta: não achou nas listas do VIOS: Matéria",
    });
  });

  it("a pasta abriu e os prazos não tinham entrado na fila: volta com erro e a CI, para mandar só eles", () => {
    const depois = envioDepoisDoRobo(naFila({ prazos: ["p1"], prazosForaDaFila: true }), { abertura: linha({ resultado: { ci_pasta: 61900 } }), tarefas: null });
    expect(depois).toMatchObject({ situacao: "erro", pastaCi: "61900" });
    expect(depois?.erro).toContain("os prazos não entraram na fila");
  });

  it("um prazo criado e outro não: o criado fica feito e não vai de novo", () => {
    const envio = envioDepoisDoRobo(naFila({ prazos: ["p1", "p2"], robo: { situacao: "fila", aberturaId: "ab", tarefasIds: ["ta"] } }), {
      abertura: linha({ resultado: { ci_pasta: 61900 } }),
      tarefas: linha({ status: "erro", erro: "responsável não achado", resultado: { tarefas: [{ chave: "linha-1:1", tarefa: "A", ci_vios: 1 }, { chave: "linha-1:2", tarefa: "B", erro: "responsável não achado" }] } }),
    }) as EnvioDaLinha;
    expect(enviosDosPrazos(envio).map(({ prazoId, envio: doPrazo }) => [prazoId, doPrazo.situacao])).toEqual([
      ["p1", "feito"],
      ["p2", "erro"],
    ]);
  });

  it("o envio sem os ids é achado pela chave do grupo; só a abertura na fila, com prazos na linha, marca os prazos de fora", () => {
    const semIds = naFila({ prazos: ["p1"], robo: null });
    expect(envioAchadoNaFila(semIds, [{ id: "ab", operacao: "abrir_pasta" }, { id: "ta", operacao: "criar" }])).toMatchObject({ robo: { aberturaId: "ab", tarefasIds: ["ta"] } });
    expect(envioAchadoNaFila(semIds, [{ id: "ab", operacao: "abrir_pasta" }])).toMatchObject({ prazosForaDaFila: true });
    expect(envioAchadoNaFila(naFila({ robo: null }), [{ id: "ab", operacao: "abrir_pasta" }]).prazosForaDaFila).toBeUndefined();
  });

  it("sem os ids por mais de 10 minutos, o envio não chegou à fila", () => {
    const semIds = naFila({ robo: null });
    const inicio = Date.parse(ENVIADO);
    expect(envioPerdido(semIds, inicio + ESPERA_DO_ENVIO_MS - 1)).toBe(false);
    expect(envioPerdido(semIds, inicio + ESPERA_DO_ENVIO_MS + 1)).toBe(true);
    expect(envioPerdido(naFila(), inicio + 24 * 60 * 60_000)).toBe(false);
  });

  it("não manda duas vezes: na fila, feita ou com gravação em dúvida sem a conferência no VIOS", () => {
    expect(impedimentoDoEnvio(null, { conferidoNoVios: false })).toBeNull();
    expect(impedimentoDoEnvio(naFila(), { conferidoNoVios: true })).toContain("já está na fila");
    expect(impedimentoDoEnvio(naFila({ situacao: "feito", pastaCi: "61900" }), { conferidoNoVios: true })).toContain("CI 61900");
    const semAchar = naFila({ situacao: "erro", robo: { situacao: "erro", erro: "Abertura da pasta: não achou nas listas do VIOS" } });
    expect(podeTerGravado(semAchar)).toBe(false);
    expect(impedimentoDoEnvio(semAchar, { conferidoNoVios: false })).toBeNull();
    const emDuvida = naFila({ situacao: "erro", robo: { situacao: "erro", erro: "Abertura da pasta: Execução interrompida antes do fim" } });
    expect(impedimentoDoEnvio(emDuvida, { conferidoNoVios: false })).toContain("pode ter gravado");
    expect(impedimentoDoEnvio(emDuvida, { conferidoNoVios: true })).toBeNull();
  });
});

describe("a capa antes do robô: só o que está nas listas do VIOS", () => {
  const listas: ListasDoVios = {
    usuarios: ["Fulana Souza"],
    materias: ["Indenização por Dano Moral", "Cobrança"],
    sistemas: ["E-saj", "E-PROC", "pje"],
    tiposVara: ["Vara Cível", "Vara da Fazenda Pública"],
  };
  const em = { por: null, porNome: "Teste", em: ENVIADO };
  const capa = (ajustes: Record<string, string | null>): CampoDaCapa[] =>
    montarCapa(
      { numero: "1113394-22.2024.8.26.0100", area: "Cível", grupo: null, cliente: "CLIENTE X", demandaRisco: false, par: null, djen: null, esaj: null, datajud: null },
      { listas, ajustes: Object.fromEntries(Object.entries(ajustes).map(([chave, valor]) => [chave, { valor, ...em }])) }
    );

  it("diz o que falta e o que está fora da lista, pelo nome do campo", () => {
    const impedimento = impedimentosDaCapa(capa({ materias: "Cível", sistema: "TJSP" })) ?? "";
    expect(impedimento).toContain("Falta preencher:");
    expect(impedimento).toContain("(Cível)");
    expect(impedimento).toContain("(TJSP)");
  });

  it("a tela oferece a lista nos campos de lista e marca o que não está nela", () => {
    const daTela = { materias: listas.materias, sistemas: listas.sistemas, etiquetas: ["Carteira X"], tiposVara: ["Vara Cível"], varas: ["1ª", "2ª"] };
    expect(opcoesDoCampo("materias", daTela)).toEqual(listas.materias);
    expect(opcoesDoCampo("uf", daTela)).toContain("SP");
    expect(opcoesDoCampo("valor", daTela)).toBeNull();
    expect(foraDaListaDoCampo("uf", "São Paulo", daTela)).toEqual(["São Paulo"]);
    expect(foraDaListaDoCampo("materias", "Cobrança; Cível", daTela)).toEqual(["Cível"]);
    expect(foraDaListaDoCampo("sistema", "e-saj", daTela)).toEqual([]);
    expect(foraDaListaDoCampo("tipoVara", SEM_VALOR_NA_CAPA, daTela)).toEqual([]);
    expect(foraDaListaDoCampo("etiqueta", "Carteira nova", daTela)).toEqual([]);
  });
});

describe("a linha da Entrada em Conferência › Abertura de pasta", () => {
  const base = { id: "linha-1", linha: 12, cnj: "1113394-22.2024.8.26.0100", area: "Cível", cliente: "CLIENTE X", entrada: { id: "e1", nome: "Carteira 2026" } };

  it("a que nunca foi ao robô não aparece", () => {
    expect(aberturaDaEntrada({ ...base, envio: null })).toBeNull();
  });

  it("o envio antigo, que ficou na Central, aparece como erro para mandar de novo", () => {
    expect(aberturaDaEntrada({ ...base, envio: { situacao: "pendente", enviadoEm: ENVIADO, pedidoId: "p", erro: "faltou a Matéria" } })).toMatchObject({ situacao: "erro", erro: "faltou a Matéria", ci: null });
  });

  it("junta os prazos agendados e as tarefas da pasta nova", () => {
    const envio = naFila({
      situacao: "feito",
      pastaCi: "61900",
      robo: { situacao: "feito", tarefas: [{ tarefa: "CONTESTAÇÃO", ci: "2", data: null }], abertura: { tarefas: [{ tarefa: "ATUALIZAÇÃO DE CADASTRO", ci: "1", data: null }], avisos: ["Pasta aberta no VIOS: CI 61900.", "Confira os responsáveis."] } },
    });
    expect(aberturaDaEntrada({ ...base, envio })).toMatchObject({ situacao: "feito", ci: "61900", entrada: { nome: "Carteira 2026", linha: 12 }, tarefas: [{ ci: "2" }, { ci: "1" }], avisos: ["Confira os responsáveis."] });
  });
});
