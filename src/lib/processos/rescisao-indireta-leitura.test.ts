import { describe, expect, it } from "vitest";
import { leituraRescisaoVazia, rescisaoDaLeitura, type LeituraRescisao } from "./rescisao-indireta-leitura";

const paginas = [
  "PETIÇÃO INICIAL. A reclamante requer a rescisão indireta do contrato, com base no art. 483, d, da CLT, pois o FGTS não foi depositado.\nNum. 111222333 - Pág. 1",
  "Continua trabalhando na reclamada, como faculta o §3º do art. 483. Requer indenização por danos morais.\nNum. 111222333 - Pág. 2",
  "ATA DE AUDIÊNCIA. Proposta conciliatória de R$ 5.000,00 recusada. Designo audiência de instrução para 10/03/2027.",
];
const conferidor = { trecho: (pagina: number | null) => ({ pagina, conferido: true }) };
const de = (pagina: number, trecho = "trecho") => ({ pagina, trecho, confianca: "alta" as const });

describe("leitura da rescisão indireta", () => {
  it("junta os pedaços, tira o Num. do rodapé e afirma o \"não\" pela inicial lida", () => {
    const pedaco1: LeituraRescisao = {
      ...leituraRescisaoVazia(),
      peticao_inicial: de(1),
      pedido_ri: de(1),
      alineas: [{ alinea: "d", inferida: false, ...de(1) }],
      fatos_ri: { texto: "FGTS não depositado", ...de(1) },
    };
    const pedaco2: LeituraRescisao = {
      ...leituraRescisaoVazia(),
      situacao_declarada: { situacao: "continua_trabalhando", data: null, ...de(2) },
      alegacoes_morais: [{ tipo: "dano_moral", ...de(2) }],
      propostas_acordo_ata: [{ valor: 5000, ...de(3) }],
      atos_designados: [{ data: "2027-03-10", descricao: "Audiência de instrução", ...de(3) }],
    };
    const { dados, origens, temAlgo } = rescisaoDaLeitura([pedaco1, pedaco2], ["Rescisão indireta", "Indenização por danos morais"], paginas, "doc-1", conferidor);
    expect(temAlgo).toBe(true);
    expect(dados.pedidoRi).toBe(true);
    expect(dados.alineas).toEqual(["d"]);
    expect(dados.alineasInferidas).toBe(false);
    expect(dados.situacaoDeclarada).toBe("continua_trabalhando");
    expect(dados.danoMoral).toBe(true);
    // Não alegados na inicial lida: "não", com confiança média.
    expect(dados.assedio).toBe(false);
    expect(dados.estabilidadeAlegada).toBe(false);
    expect(origens.assedio?.confianca).toBe("media");
    expect(dados.propostaAcordoAta).toBe(true);
    expect(dados.propostaAcordoValor).toBe(5000);
    expect(dados.proximoAtoData).toBe("2027-03-10");
    expect(dados.pedidosLidos).toEqual(["Rescisão indireta", "Danos morais"]);
    expect(origens.pedidoRi?.numPje).toBe("111222333");
    expect(origens.propostaAcordoAta?.numPje).toBeNull();
  });

  it("sem a inicial, o que não foi lido fica não localizado (nulo)", () => {
    const { dados, temAlgo } = rescisaoDaLeitura([leituraRescisaoVazia()], [], paginas, "doc-1", conferidor);
    expect(temAlgo).toBe(false);
    expect(dados.pedidoRi).toBeNull();
    expect(dados.assedio).toBeNull();
  });

  it("trecho que não confere cai para confiança baixa; alínea só inferida fica marcada", () => {
    const naoConfere = { trecho: (pagina: number | null) => ({ pagina, conferido: false }) };
    const pedaco: LeituraRescisao = { ...leituraRescisaoVazia(), pedido_ri: de(1), alineas: [{ alinea: "b", inferida: true, ...de(1) }] };
    const { dados, origens } = rescisaoDaLeitura([pedaco], [], paginas, "doc-1", naoConfere);
    expect(origens.pedidoRi?.confianca).toBe("baixa");
    expect(dados.alineasInferidas).toBe(true);
  });
});
