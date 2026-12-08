import { describe, expect, it } from "vitest";
import type { ProcessoResumo } from "./types";
import { FILTROS_VAZIOS, distribuicao, enderecoDosFiltros, filtrarCarteira, filtrosDoEndereco, resumoDosProcessos, rotuloDaChave } from "./visao-carteira";

// Só dados fictícios.
let sequencia = 0;
const processo = (dados: Partial<ProcessoResumo>): ProcessoResumo => ({
  id: `p${(sequencia += 1)}`,
  ci: String(1000 + sequencia),
  cnj: null,
  grupoCliente: "Grupo Exemplo",
  cliente: "Cliente Exemplo",
  area: "Cível",
  acao: "Procedimento Comum",
  fase: "Conhecimento",
  situacao: "Ativo",
  uf: "SP",
  comarca: null,
  advogadoResponsavel: "Advogada Exemplo",
  parteAtiva: "Autor Exemplo",
  partePassiva: "Réu Exemplo",
  valorAcao: 1000,
  etiquetas: [],
  pendentesVios: 0,
  feitos: 5,
  total: 10,
  percentual: 50,
  faltando: [],
  ...dados,
});

const carteira = [
  processo({ area: "Cível", fase: "Conhecimento" }),
  processo({ area: "Cível", fase: "Execução", situacao: "Arquivado definitivamente", valorAcao: 500 }),
  processo({ area: "Trabalhista", fase: "Conhecimento", situacao: "Arquivado Definitivamente" }),
  processo({ area: "Trabalhista", fase: null, grupoCliente: "Grupo Outro", percentual: 100 }),
  processo({ area: "Tributário", fase: "Recursal", situacao: "Suspenso", parteAtiva: "Fazenda Exemplo" }),
];

describe("visão da carteira", () => {
  it("filtra por área e conta as fases só daquela área, sem esconder as outras fases ao escolher uma", () => {
    const filtros = { ...FILTROS_VAZIOS, area: ["civel"] };
    expect(filtrarCarteira(carteira, filtros)).toHaveLength(2);
    const fases = distribuicao(carteira, { ...filtros, fase: ["execucao"] }, "fase");
    expect(fases.map((fatia) => [fatia.rotulo, fatia.total])).toEqual([
      ["Conhecimento", 1],
      ["Execução", 1],
    ]);
  });

  it("junta o que só muda em maiúsculas e nomeia o vazio", () => {
    const situacoes = distribuicao(carteira, FILTROS_VAZIOS, "situacao");
    expect(situacoes.find((fatia) => fatia.chave === "arquivado definitivamente")?.total).toBe(2);
    expect(distribuicao(carteira, FILTROS_VAZIOS, "fase").find((fatia) => fatia.chave === "-")?.rotulo).toBe("Fase não informada");
    expect(rotuloDaChave(carteira, "area", "tributario")).toBe("Tributário");
  });

  it("o escolhido que zera com os outros filtros continua na lista, para desmarcar", () => {
    const fases = distribuicao(carteira, { ...FILTROS_VAZIOS, area: ["tributario"], fase: ["conhecimento"] }, "fase");
    expect(fases.find((fatia) => fatia.chave === "conhecimento")?.total).toBe(0);
  });

  it("busca por parte e por número", () => {
    expect(filtrarCarteira(carteira, { ...FILTROS_VAZIOS, busca: "fazenda" })).toHaveLength(1);
    expect(filtrarCarteira(carteira, { ...FILTROS_VAZIOS, busca: carteira[0].ci! })).toHaveLength(1);
  });

  it("resume ativos (suspenso conta), valor da causa dos ativos e saneamento", () => {
    expect(resumoDosProcessos(carteira)).toMatchObject({ total: 5, ativos: 3, encerrados: 2, valorDaCausaAtivos: 3000, saneamentoMedio: 60, completos: 1 });
  });

  it("os filtros vão e voltam pelo endereço", () => {
    const filtros = { ...FILTROS_VAZIOS, area: ["civel"], fase: ["execucao", "recursal"], busca: "exemplo" };
    const endereco = enderecoDosFiltros(filtros);
    expect(filtrosDoEndereco(new URLSearchParams(endereco))).toEqual(filtros);
    expect(enderecoDosFiltros(FILTROS_VAZIOS)).toBe("");
  });
});
