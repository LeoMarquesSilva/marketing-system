import { describe, expect, it } from "vitest";
import { compararTarefa, descricaoSugerida } from "./check";
import type { TarefaNoVios } from "./fila-vios";
import { avisosAMostrar, compararFluxo, dividirRetorno, esperadasDoFluxo, lerAvisosDoRobo, semPrevisaoVelha, type LinhaConferida, type TarefaEsperada } from "./fluxo-no-check";
import type { AgendamentoResumo, TarefaPrevista } from "./types";

const VANESSA = "Vanessa Lanza Sellani";
const FERNANDA = "Fernanda Voltarelli Arnoni";
const SAMUEL = "Samuel Willian Silva";

function prevista(caminho: string[], data: string | null, responsaveis: string, campos: Partial<TarefaPrevista> = {}): TarefaPrevista {
  return { nome: caminho[caminho.length - 1], caminho, nivel: caminho.length, data, dataVios: data, editada: false, responsaveis, quando: "criacao", ...campos };
}

function noVios(ci: string, tipo: string, data: string, responsaveis: string | null): TarefaNoVios {
  return { ci, tipo, principal: false, data, dataLimite: data, hora: null, responsaveis };
}

const ED = "EMBARGOS DE DECLARAÇÃO";
const RO = "RECURSO ORDINÁRIO";

// 1000820-93.2026.5.02.0362 (15/12/2026): a SENTENÇA, com o robô sem tempo de gravar 4 das 6 datas enviadas.
const PREVISTAS_SENTENCA = [
  prevista(["1. CIÊNCIA DOS AGENDAMENTOS"], "2026-12-15", VANESSA),
  prevista([ED], "2027-01-20", VANESSA),
  prevista([ED, "2. REVISAR"], "2027-01-21", FERNANDA),
  prevista([ED, "3. PROTOCOLAR"], "2027-01-22", `${VANESSA} + ${SAMUEL}`),
  prevista([RO], "2027-01-25", VANESSA),
  prevista([RO, "2. REVISAR"], "2027-01-26", FERNANDA),
  prevista([RO, "3. PROTOCOLAR"], "2027-01-27", `${VANESSA} + ${SAMUEL}`),
];
const ENVIADAS_SENTENCA = [
  { caminho: [ED], data: "2027-01-20" },
  { caminho: [ED, "2. REVISAR"], data: "2027-01-21" },
  { caminho: [ED, "3. PROTOCOLAR"], data: "2027-01-22" },
  { caminho: [RO], data: "2027-01-25" },
  { caminho: [RO, "2. REVISAR"], data: "2027-01-26" },
  { caminho: [RO, "3. PROTOCOLAR"], data: "2027-01-27" },
];
const VIOS_SENTENCA = [
  noVios("960438", "1. CIÊNCIA DOS AGENDAMENTOS", "2026-12-15", VANESSA),
  noVios("960441", "3. PROTOCOLAR", "2026-12-22", `${SAMUEL}, ${VANESSA}`),
  noVios("960443", RO, "2026-12-23", VANESSA),
  noVios("960444", "2. REVISAR", "2026-12-24", FERNANDA),
  noVios("960445", "3. PROTOCOLAR", "2026-12-28", `${SAMUEL}, ${VANESSA}`),
  noVios("960439", ED, "2027-01-20", VANESSA),
  noVios("960440", "2. REVISAR", "2027-01-21", FERNANDA),
];

const sentenca = (campos: Partial<AgendamentoResumo> = {}): AgendamentoResumo => ({
  id: "s1",
  ordem: 1,
  etiqueta: "PROVIDENCIA",
  tarefa: "SENTENÇA",
  tarefaId: "1",
  data: "2026-12-16",
  dataFatal: null,
  diasPrazo: null,
  contagemPrazo: null,
  origemPrazo: null,
  hora: null,
  horaFim: null,
  dataLimite: null,
  responsavel: VANESSA,
  revisor: FERNANDA,
  observacao: null,
  viosTarefas: [{ ...noVios("960437", "SENTENÇA", "2026-12-16", VANESSA), principal: true }, ...VIOS_SENTENCA],
  fluxoDatas: [],
  envioStatus: "concluido",
  envioSimulado: false,
  viosTarefaId: "960437",
  envioErro: null,
  enviadoEm: null,
  ...campos,
});

describe("compararFluxo", () => {
  const esperadas = esperadasDoFluxo(PREVISTAS_SENTENCA, ENVIADAS_SENTENCA);
  const porCi = (linhas: LinhaConferida[]): Record<string, LinhaConferida> => Object.fromEntries(linhas.map((linha) => [linha.ci ?? linha.nome, linha]));

  it("data enviada ao robô e não gravada diverge, na tarefa certa entre as de mesmo nome", () => {
    const linhas = porCi(compararFluxo(esperadas, VIOS_SENTENCA));
    expect(Object.entries(linhas).filter(([, linha]) => linha.situacao === "diverge").map(([ci]) => ci).sort()).toEqual(["960441", "960443", "960444", "960445"]);
    expect(linhas["960440"]).toMatchObject({ rotulo: `${ED} › 2. REVISAR`, situacao: "confere" });
    expect(linhas["960444"]).toMatchObject({ rotulo: `${RO} › 2. REVISAR`, data: { esperada: "2027-01-26", noVios: "2026-12-24", pedida: true } });
    expect(linhas["960441"].data?.esperada).toBe("2027-01-22");
    expect(linhas["960445"].data?.esperada).toBe("2027-01-27");
  });

  it("data só prevista (conta do VIOS) e diferente: conferir, sem acusar divergência", () => {
    const [linha] = compararFluxo(esperadasDoFluxo([prevista(["INFORMAR CLIENTE"], "2026-12-15", VANESSA)], []), [noVios("1", "INFORMAR CLIENTE", "2026-12-16", VANESSA)]);
    expect(linha).toMatchObject({ situacao: "conferir", data: { pedida: false, situacao: "conferir" }, responsavel: { situacao: "confere" } });
  });

  it("Revisar sem o revisor da vistagem diverge; a pessoa fixa de outro tipo fica para conferir", () => {
    const comOutro = compararFluxo(
      esperadasDoFluxo([prevista(["2. REVISAR"], "2027-01-29", FERNANDA), prevista(["VERIFICAR ATA"], "2027-01-29", "Larissa de Oliveira Pereira")], []),
      [noVios("1", "2. REVISAR", "2027-01-29", VANESSA), noVios("2", "VERIFICAR ATA", "2027-01-29", VANESSA)]
    );
    expect(comOutro[0]).toMatchObject({ situacao: "diverge", responsavel: { faltando: [FERNANDA] } });
    expect(comOutro[1]).toMatchObject({ situacao: "conferir", responsavel: { faltando: ["Larissa de Oliveira Pereira"] } });
  });

  it("não compara quem o Orquestra não sabe quem é (estagiário da pasta)", () => {
    const previstas = [
      prevista(["INSERIR PAUTA"], "2026-12-15", "Estagiário da pasta (sem estagiário, Vanessa Lanza Sellani)"),
      prevista(["INFORMAR"], "2026-12-15", "padrão do VIOS"),
    ];
    const linhas = compararFluxo(esperadasDoFluxo(previstas, []), [noVios("1", "INSERIR PAUTA", "2026-12-15", "Ana"), noVios("2", "INFORMAR", "2026-12-15", "Bia")]);
    expect(linhas.map((linha) => [linha.responsavel, linha.situacao])).toEqual([[null, "confere"], [null, "confere"]]);
  });

  it("tarefa que o fluxo previa e o VIOS não criou aparece para conferir; a repetida (cancelada) não", () => {
    // 2166876-03 (14/12/2026): o EMBARGOS trocado pelo robô não criou a INFORMAR CLIENTE.
    const linhas = compararFluxo(
      esperadasDoFluxo(
        [prevista(["2. REVISAR"], "2027-01-19", FERNANDA), prevista(["INFORMAR CLIENTE"], "2026-12-15", VANESSA), prevista(["1. CIÊNCIA DOS AGENDAMENTOS"], "2026-12-14", VANESSA, { repetida: true })],
        []
      ),
      [noVios("959482", "2. REVISAR", "2027-01-19", FERNANDA)]
    );
    expect(linhas.map((linha) => [linha.ci, linha.nome, linha.situacao])).toEqual([
      ["959482", "2. REVISAR", "confere"],
      [null, "INFORMAR CLIENTE", "conferir"],
    ]);
  });

  it("sem previsão para a tarefa, a linha fica sem marca", () => {
    expect(compararFluxo([], [noVios("1", "INFORMAR CLIENTE", "2026-12-16", VANESSA)])[0].situacao).toBeNull();
  });

  it("o que o robô não conseguiu reler fica para conferir, mesmo batendo", () => {
    const linhas = compararFluxo(
      esperadasDoFluxo([prevista(["PREPARO"], "2027-01-26", VANESSA)], []),
      [noVios("959753", "PREPARO", "2027-01-26", VANESSA)],
      [{ ci: "959753", motivo: "O robô não teve tempo de reler esta tarefa." }]
    );
    expect(linhas[0]).toMatchObject({ situacao: "conferir", data: { situacao: "confere" }, falha: "O robô não teve tempo de reler esta tarefa." });
  });
});

describe("semPrevisaoVelha", () => {
  it("nas checadas, só a previsão que confirma fica; o que foi enviado continua valendo", () => {
    const esperadas: TarefaEsperada[] = esperadasDoFluxo(
      [prevista([ED], "2026-12-07", VANESSA), prevista(["INSERIR PAUTA"], "2026-12-11", "Manoela Brisighello Angotti"), prevista(["VERIFICAR ATA"], "2026-12-11", VANESSA), prevista(["3. PROTOCOLAR"], "2026-12-17", VANESSA)],
      [{ caminho: ["3. PROTOCOLAR"], data: "2026-12-17" }]
    );
    const gravadas = [noVios("1", ED, "2026-12-03", VANESSA), noVios("2", "INSERIR PAUTA", "2026-12-11", "Letícia Zamarion Julio"), noVios("3", "3. PROTOCOLAR", "2026-12-15", VANESSA)];
    const linhas = compararFluxo(semPrevisaoVelha(esperadas, gravadas), gravadas);
    expect(linhas.map((linha) => [linha.ci, linha.situacao])).toEqual([
      ["1", "confere"],
      ["2", "confere"],
      ["3", "diverge"],
    ]);
    expect(linhas[0].data).toBeNull();
    expect(linhas[1].responsavel).toBeNull();
  });
});

describe("avisos do robô", () => {
  it("separa as falhas por CI, sem as que ele mesmo confirmou depois", () => {
    // 1019323-87 (15/12/2026): a tela do VIOS travou uma vez no 2. REVISAR, e a conferência do fim o achou certo.
    const retorno = lerAvisosDoRobo([
      "Responsáveis aplicados no fluxo: CI 960451 2. REVISAR: Lucas Sebinel Miranda; CI 960452 3. PROTOCOLAR: Laura Puente Ferreira Gomes, Samuel Willian Silva.",
      "Nem toda tarefa do fluxo ficou com o responsável certo. Confira no VIOS: CI 960451 (2. REVISAR): locator.click: Timeout 20000ms exceeded.\nCall log:\n  - waiting for locator('button#Gravar') | CI 960460 (PREPARO APELAÇÃO/RE/RESP/AI/REXT/RI): sem tempo para conferir | CI 960461 (INFORMAR CLIENTE): page.goto: Page crashed",
    ]);
    expect(retorno).toEqual({
      avisos: [],
      falhas: [
        { ci: "960460", motivo: "O robô não teve tempo de reler esta tarefa." },
        { ci: "960461", motivo: "O robô teve um erro ao conferir esta tarefa." },
      ],
    });
  });

  it("só mostra os que pedem atenção", () => {
    const { avisos } = lerAvisosDoRobo([
      "Ciência dos Agendamentos repetida cancelada no VIOS (Duplicidade): CI 960394; fica a CI 960390.",
      "A publicação não chegou a Intimações do VIOS até 14/12/2026 às 17h: as tarefas foram criadas direto na pasta, com o texto da publicação na descrição, sem ligar à intimação.",
      "CI 943104 (1. CIÊNCIA DOS AGENDAMENTOS) ficou repetida (fica a CI 943099) e não deu tempo de cancelar. Cancele no VIOS (Duplicidade).",
    ]);
    expect(avisos).toEqual(["CI 943104 (1. CIÊNCIA DOS AGENDAMENTOS) ficou repetida (fica a CI 943099) e não deu tempo de cancelar. Cancele no VIOS (Duplicidade)."]);
  });

  it("cada aviso vai para a tarefa do CI que ele cita; o sem CI, para a primeira", () => {
    const dividido = dividirRetorno(
      { avisos: ["CI 20 (CIÊNCIA NF): a JUSTIFICATIVA NF ficou vazia. Confira no VIOS.", "Não identifiquei no VIOS a tarefa X."], falhas: [{ ci: "21", motivo: "m" }] },
      [
        { id: "a", cis: ["10", "11"] },
        { id: "b", cis: ["20", "21"] },
      ]
    );
    expect(dividido.get("a")).toEqual({ avisos: ["Não identifiquei no VIOS a tarefa X."], falhas: [] });
    expect(dividido.get("b")).toEqual({ avisos: ["CI 20 (CIÊNCIA NF): a JUSTIFICATIVA NF ficou vazia. Confira no VIOS."], falhas: [{ ci: "21", motivo: "m" }] });
  });

  it("o aviso de data que a linha já mostra divergente não se repete", () => {
    const linhas = compararFluxo(esperadasDoFluxo(PREVISTAS_SENTENCA, ENVIADAS_SENTENCA), VIOS_SENTENCA);
    const avisos = [
      "CI 960441 (3. PROTOCOLAR): não deu tempo de pôr a data 22/01/2027 pedida pelo jurídico (está 22/12/2026). Confira no VIOS.",
      "CI 960440 (2. REVISAR) está com 22/01/2027, e o jurídico pediu 21/01/2027. Confira no VIOS.",
    ];
    expect(avisosAMostrar(avisos, linhas)).toEqual([avisos[1]]);
  });
});

describe("compararTarefa com o fluxo", () => {
  const fluxoEsperado = esperadasDoFluxo(PREVISTAS_SENTENCA, ENVIADAS_SENTENCA);

  it("a tarefa pedida certa com o fluxo errado não é mais Confere", () => {
    expect(compararTarefa(sentenca()).situacao).toBe("confere");
    const comparacao = compararTarefa(sentenca({ fluxoEsperado }));
    expect(comparacao.situacao).toBe("diverge");
    expect(comparacao.divergencias.map((divergencia) => divergencia.campo)).toEqual(["fluxo", "fluxo", "fluxo", "fluxo"]);
    expect(descricaoSugerida([sentenca({ fluxoEsperado })])).toContain(`${ED} › 3. PROTOCOLAR (CI 960441): data pedida 22/01/2027, no VIOS 22/12/2026`);
  });

  it("confere quando a pedida e o fluxo batem", () => {
    const certas = sentenca({
      fluxoEsperado: esperadasDoFluxo(PREVISTAS_SENTENCA.slice(0, 2), []),
      viosTarefas: [{ ...noVios("960437", "SENTENÇA", "2026-12-16", VANESSA), principal: true }, noVios("960438", "1. CIÊNCIA DOS AGENDAMENTOS", "2026-12-15", VANESSA), noVios("960439", ED, "2027-01-20", VANESSA)],
    });
    expect(compararTarefa(certas)).toMatchObject({ situacao: "confere", avisos: [], fluxoNaoLido: false });
  });

  it("sem ler o que foi enviado ao robô, ou com aviso dele, fica para conferir", () => {
    expect(compararTarefa(sentenca({ fluxoEsperado: null }))).toMatchObject({ situacao: "conferir", fluxoNaoLido: true, fluxo: [] });
    const soAPedida = [{ ...noVios("960437", "SENTENÇA", "2026-12-16", VANESSA), principal: true }];
    expect(compararTarefa(sentenca({ fluxoEsperado: null, viosTarefas: soAPedida })).situacao).toBe("confere");
    expect(compararTarefa(sentenca({ fluxoEsperado: [], viosTarefas: soAPedida, retornoDoRobo: { avisos: ["Confira no VIOS."], falhas: [] } })).situacao).toBe("conferir");
  });

  it("a data que o jurídico mudou aparece uma vez só, na linha do fluxo", () => {
    const comparacao = compararTarefa(sentenca({ fluxoEsperado, fluxoDatas: [{ caminho: [RO], data: "2027-01-25" }] }));
    expect(comparacao.datasDoFluxo).toEqual([]);
    expect(comparacao.divergencias.filter((divergencia) => divergencia.texto.includes("CI 960443"))).toHaveLength(1);
  });
});
