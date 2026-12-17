import { describe, expect, it } from "vitest";
import { COLUNAS_DO_MODELO, COLUNAS_SANEAMENTO, abasDaEntrada, celulasDoSaneamento, linhasDoSaneamento, celulasDaEntrada, colunasDaAbaDaEntrada, linhasDePendencias, linhasDePrazos, linhasDoResumo, prazosEmCurso, type LinhaDaEntrada } from "./entrada-planilha";

// Dados fictícios (CNJs com dígito verificador válido, partes inventadas).
const A = "0000001-68.2026.8.26.0100";
const B = "0000002-84.2025.8.13.0024";

function linha(parcial: Partial<LinhaDaEntrada["item"]>, processo: LinhaDaEntrada["processo"] = null, prazos: LinhaDaEntrada["prazos"] = []): LinhaDaEntrada {
  return {
    item: {
      linha: 2,
      cnj: A,
      numeroOriginal: A,
      cnjCorrigido: false,
      cor: "Preto",
      area: "Cível",
      areaOrigem: "regra",
      areaMotivo: "Demais casos",
      areaConfirmadaEm: null,
      polo: "ativo",
      classe: "Execução de Título Extrajudicial",
      situacao: "a_conferir",
      pendencia: null,
      envio: null,
      dadosOriginais: { autor: "Empresa Exemplo", reu: "Fulano de Tal", valor_causa: 1000 },
      repetidaDe: null,
      problema: null,
      ...parcial,
    },
    processo,
    prazos,
  };
}

const prazo = (parcial: Partial<LinhaDaEntrada["prazos"][number]>): LinhaDaEntrada["prazos"][number] => ({
  etiqueta: "PRAZO",
  ato: "Manifestar sobre o laudo",
  tarefaNome: "Manifestação",
  dataIntimacao: "2026-11-10",
  formaIntimacao: "DJEN",
  dias: 15,
  contagem: "uteis",
  origemDias: "decisao",
  fundamento: "Despacho fixou 15 dias",
  dataFatal: "2026-12-02",
  dataEnviar: "2026-11-27",
  dataRevisar: "2026-11-30",
  dataProtocolar: "2026-12-01",
  situacao: "sugerido",
  pagina: 12,
  trecho: "Intime-se a parte para se manifestar em 15 dias.",
  motivo: null,
  semManifestacao: "Não há petição depois da intimação.",
  calculo: { explicacao: ["Início em 11/11/2026", "Fatal em 02/12/2026"], naoContaram: [], faixa: "em_curso", ajustada: false, inicio: "2026-11-11" },
  responsavel: null,
  revisor: null,
  envio: null,
  origem: "ia",
  confianca: "alta",
  ...parcial,
});

describe("Excel da entrada", () => {
  it("as colunas de prazo contam só o Prazo: a Providência e o Compromisso não têm fatal", () => {
    const lista = [prazo({}), prazo({ etiqueta: "PROVIDENCIA", dataFatal: null, situacao: "aceito" }), prazo({ etiqueta: "COMPROMISSO", dataFatal: null, situacao: "aceito" })];
    expect(prazosEmCurso(lista).map((item) => item.etiqueta)).toEqual(["PRAZO"]);
  });

  it("abre cada aba com as 19 colunas do modelo e não repete as do perfil", () => {
    const colunas = colunasDaAbaDaEntrada("civel");
    expect(colunas.slice(0, 19).map((coluna) => coluna.chave)).toEqual(COLUNAS_DO_MODELO.map((coluna) => coluna.chave));
    expect(new Set(colunas.map((coluna) => coluna.chave)).size).toBe(colunas.length);
  });

  it("sem a leitura, usa a outra parte da lista como contrário e marca o prazo em curso", () => {
    const colunas = colunasDaAbaDaEntrada("civel");
    const celulas = celulasDaEntrada(colunas, linha({}, { valores: {}, partes: [] }, [prazo({}), prazo({ situacao: "recusado", ato: "Recusado" })]));
    const valor = (chave: string) => celulas[colunas.findIndex((coluna) => coluna.chave === chave)];
    expect(valor("cnj")).toBe(A);
    expect(valor("contrario_principal")).toBe("Fulano de Tal");
    expect(valor("acao")).toBe("Execução de Título Extrajudicial");
    expect(valor("valor_acao")).toBe(1000);
    expect(valor("_prazo_em_curso")).toBe("Sim");
    expect(valor("_prazo_ato")).toBe("Manifestar sobre o laudo [Manifestação]");
    expect(valor("_prazo_fatal")).toBe("02/12/2026");
    expect(valor("_prazo_fluxo")).toBe("Enviar 27/11/2026, Revisar 30/11/2026, Protocolar 01/12/2026");
  });

  it("lista os prazos em curso com a explicação e separa as abas por área", () => {
    const linhas = [
      linha({}, { valores: {}, partes: [] }, [prazo({})]),
      linha({ linha: 3, cnj: B, area: "Insolvência", polo: "passivo" }),
      linha({ linha: 4, cnj: B, repetidaDe: 3, pendencia: "Número repetido na lista (linha 3)." }),
      linha({ linha: 5, cnj: null, numeroOriginal: "123", problema: "cnj_invalido", pendencia: "Número inválido.", situacao: "pendencia" }),
    ];
    const prazos = linhasDePrazos(linhas);
    expect(prazos).toHaveLength(1);
    expect(prazos[0]).toContain("Início em 11/11/2026\nFatal em 02/12/2026");
    expect(abasDaEntrada(linhas).map((aba) => [aba.titulo, aba.linhas.length])).toEqual([
      ["Cível", 1],
      ["Insolvência", 1],
    ]);
    expect(linhasDePendencias(linhas).map((linhaPendente) => linhaPendente[0])).toEqual([4, 5]);
    const resumo = linhasDoResumo(linhas);
    expect(resumo[0]).toEqual(["Processos na lista", 2, 2000]);
    expect(resumo.find((item) => item[0] === "Com prazo em curso")?.[1]).toBe(1);
  });
});

describe("aba Saneamento", () => {
  const coluna = (chave: string) => COLUNAS_SANEAMENTO.findIndex((item) => item.chave === chave);

  it("tem as 19 colunas do modelo, na ordem, mais área e polo", () => {
    expect(COLUNAS_SANEAMENTO.slice(0, 19).map((item) => item.chave)).toEqual(COLUNAS_DO_MODELO.map((item) => item.chave));
    expect(COLUNAS_SANEAMENTO[1].rotulo).toBe("PROCESSO");
    expect(COLUNAS_SANEAMENTO.slice(19).map((item) => item.rotulo)).toEqual(["ÁREA", "POLO DO CLIENTE"]);
  });

  it("usa o aprovado, depois a sugestão (a conferir), depois partes, classe e pedidos de execução", () => {
    const processo = {
      valores: { defesas_adotadas: "Contestação em 01/02/2026" },
      partes: [
        { polo: "ativo", papel: "parte", nome: "Empresa Exemplo Ltda" },
        { polo: "passivo", papel: "parte", nome: "Fulano de Tal" },
        { polo: "passivo", papel: "advogado", nome: "Advogada Inventada" },
      ],
    } as unknown as LinhaDaEntrada["processo"];
    const celulas = celulasDoSaneamento({
      ...linha({ assuntos: ["Duplicata"] }, processo, [prazo({})]),
      sugeridos: { renuncia_comunicada: "sim", orgao_julgador: "2ª", tipo_orgao_julgador: "Vara Cível", defesas_adotadas: "outra" },
      pedidos: [{ tipo: "SISBAJUD", situacao: "deferido", pedidoEm: "2026-03-10", resultado: "Bloqueio parcial", valorObtido: 1500 }],
    });
    expect(celulas[coluna("cliente")]).toBe("Empresa Exemplo Ltda");
    expect(celulas[coluna("contrario_principal")]).toBe("Fulano de Tal");
    expect(celulas[coluna("acao")]).toBe("Execução de Título Extrajudicial");
    expect(celulas[coluna("orgao_julgador")]).toBe("2ª Vara Cível (a conferir)");
    expect(celulas[coluna("objeto")]).toBe("Duplicata");
    expect(celulas[coluna("defesas_adotadas")]).toBe("Contestação em 01/02/2026");
    expect(celulas[coluna("renuncia_comunicada")]).toBe("Sim (a conferir)");
    expect(celulas[coluna("_bloqueio")]).toBe("Sim\n10/03/2026 SISBAJUD: Deferido (Bloqueio parcial)");
    expect(String(celulas[coluna("bens_penhorados")])).toMatch(/^SISBAJUD: R\$\s?1\.500,00$/);
    expect(celulas[coluna("_prazo_em_curso")]).toBe("Sim (a conferir)");
    expect(celulas[coluna("_prazo_fatal")]).toBe("02/12/2026 (a conferir)");
    expect(celulas[coluna("_area")]).toBe("Cível (a conferir)");
    expect(celulas[coluna("_polo")]).toBe("Ativo");
  });

  it("sem cadastro, cliente e contrário vêm da lista; repetidas ficam de fora", () => {
    const linhas = linhasDoSaneamento([linha({}), linha({ linha: 3, repetidaDe: 2 }), linha({ linha: 4, cnj: B, polo: "passivo" })]);
    expect(linhas).toHaveLength(2);
    expect(linhas[0][coluna("cliente")]).toBe("Empresa Exemplo");
    expect(linhas[1][coluna("cliente")]).toBe("Fulano de Tal");
    expect(linhas[1][coluna("contrario_principal")]).toBe("Empresa Exemplo");
  });
});
