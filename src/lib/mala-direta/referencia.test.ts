import { describe, expect, it } from "vitest";
import { avisoDaReferencia, faltaOId, lerReferencia, lerSaidaDoProcesso, mesmaSaida, modeloUsaReferencia, textoDaReferencia } from "./referencia";
import { avisosDoModelo, valoresDoItem } from "./regras";
import type { Item, ReferenciaDoItem, SaidaDoProcesso } from "./tipos";

const saida = (campos: Partial<SaidaDoProcesso> = {}): SaidaDoProcesso => ({
  tipo: "substabelecimento",
  id: "b87ecad",
  data: "2024-02-09",
  documento: "Apresentação de Substabelecimento sem Reserva de Poderes - peticao.pdf",
  assinante: "GUSTAVO BISMARCHI MOTTA",
  confirmada: true,
  motivo: null,
  ...campos,
});
const referencia = (campos: Partial<ReferenciaDoItem> = {}): ReferenciaDoItem => ({
  situacao: "achou",
  escolhida: saida(),
  saidas: [saida()],
  mensagem: null,
  escolhidaPor: null,
  buscadaEm: "2026-12-14T18:00:00Z",
  ...campos,
});
const item = (r: ReferenciaDoItem | null, cnj: string | null = "0010088-68.2022.5.15.0007") => ({ cnj, cliente: "Empresa X Ltda", clientePeca: null, referencia: r }) as Item;

describe("o texto que vai na peça, depois de “conforme”", () => {
  it("com número cita o Id; sem número, a data do que foi juntado", () => {
    expect(textoDaReferencia(saida())).toBe("o Id b87ecad");
    expect(textoDaReferencia(saida({ id: null, tipo: "renuncia", data: "2026-11-04" }))).toBe("a renúncia juntada em 04/11/2026");
    expect(textoDaReferencia(saida({ id: null }))).toBe("o substabelecimento sem reserva de poderes juntado em 09/02/2024");
  });
  it("campo REFERENCIA do modelo; sem referência, a prévia mostra que falta", () => {
    const lote = { grupoCliente: "GRUPO X", anexos: [] };
    expect(valoresDoItem(lote, item(referencia()), "2026-12-14").REFERENCIA).toBe("o Id b87ecad");
    expect(valoresDoItem(lote, item(null), "2026-12-14").REFERENCIA).toBe("o Id [a localizar]");
    expect(valoresDoItem(lote, { cnj: null } as Item, "2026-12-14").REFERENCIA).toBe("o Id [a localizar]");
  });
  it("quais modelos esperam a referência", () => {
    expect(modeloUsaReferencia({ campos: ["N_CNJ", "REFERENCIA"] })).toBe(true);
    expect(modeloUsaReferencia({ campos: ["N_CNJ", "CLIENTE"] })).toBe(false);
    expect(modeloUsaReferencia({ campos: null })).toBe(false);
    expect(modeloUsaReferencia(null)).toBe(false);
  });
});

describe("o que o robô manda", () => {
  it("só entra no formato do tribunal: o Id vai na petição", () => {
    expect(lerSaidaDoProcesso(saida())).toEqual(saida());
    expect(lerSaidaDoProcesso(saida({ id: "162345678" }))?.id).toBe("162345678");
    expect(lerSaidaDoProcesso(saida({ id: null }))?.id).toBeNull();
    for (const ruim of [saida({ id: "xyz" }), saida({ id: "B87ECAD" }), saida({ id: "311731234567890123456789012345" }), saida({ data: "09/02/2024" }), saida({ data: "2024-13-09" }), { ...saida(), tipo: "contestacao" }, null, "x"]) {
      expect(lerSaidaDoProcesso(ruim), JSON.stringify(ruim)).toBeNull();
    }
  });
  it("sem a busca terminada, ainda não há referência", () => {
    const guardada = { situacao: "erro", escolhida: null, saidas: [], mensagem: "O Jus.br está instável.", escolhidaPor: null };
    expect(lerReferencia(guardada, null)).toBeNull();
    expect(lerReferencia(undefined, undefined)).toBeNull();
    expect(lerReferencia(guardada, "2026-12-14T18:00:00Z")).toMatchObject({ situacao: "erro", mensagem: "O Jus.br está instável." });
  });
});

describe("o que a controladoria precisa conferir", () => {
  it("confirmada, sem nada mais novo: nada", () => {
    expect(avisoDaReferencia(item(referencia()))).toBeNull();
    const antiga = saida({ id: "1111111", data: "2020-01-01", confirmada: false });
    expect(avisoDaReferencia(item(referencia({ saidas: [saida(), antiga] })))).toBeNull();
  });
  it("outra mais nova sem confirmação: avisa, até alguém escolher", () => {
    const nova = saida({ id: "2222222", data: "2025-05-05", confirmada: false, motivo: "A peça está escaneada." });
    expect(avisoDaReferencia(item(referencia({ saidas: [nova, saida()] })))).toMatch(/de 05\/05\/2025, que o robô não confirmou/);
    expect(avisoDaReferencia(item(referencia({ saidas: [nova, saida()], escolhidaPor: "Fulana" })))).toBeNull();
  });
  it("Justiça do Trabalho sem o Id: avisa, mesmo escolhida à mão; nos outros tribunais a data é o normal", () => {
    const semId = referencia({ escolhida: saida({ id: null }), saidas: [saida({ id: null })] });
    const doTrabalho = { cnj: "0011879-12.2017.5.15.0116", referencia: semId };
    expect(faltaOId(doTrabalho)).toBe(true);
    expect(avisoDaReferencia(doTrabalho)).toMatch(/sem o Id desta peça/);
    expect(avisoDaReferencia({ ...doTrabalho, referencia: { ...semId, escolhidaPor: "Fulana" } })).toMatch(/sem o Id desta peça/);
    expect(faltaOId({ ...doTrabalho, referencia: referencia() })).toBe(false);
    expect(avisoDaReferencia({ cnj: "1008167-98.2024.8.26.0405", referencia: semId })).toBeNull();
  });
  it("sem referência: diz por que a peça não sai", () => {
    expect(avisoDaReferencia(item(null))).toBeNull();
    expect(avisoDaReferencia(item(null, null))).toMatch(/Sem CNJ/);
    expect(avisoDaReferencia(item(referencia({ situacao: "nao_achou", escolhida: null, saidas: [saida({ confirmada: false })] })))).toMatch(/escolha a certa/);
    expect(avisoDaReferencia(item(referencia({ situacao: "nao_achou", escolhida: null, saidas: [] })))).toMatch(/não achou renúncia/);
    expect(avisoDaReferencia(item(referencia({ situacao: "nao_encontrado", escolhida: null, saidas: [] })))).toMatch(/não mostra este processo/);
    expect(avisoDaReferencia(item(referencia({ situacao: "erro", escolhida: null, saidas: [], mensagem: "O Jus.br está instável." })))).toBe("A busca da última renúncia falhou (O Jus.br está instável): a peça não sai.");
  });
  it("a mesma juntada, pelo Id, pela data e pelo documento", () => {
    expect(mesmaSaida(saida(), saida({ motivo: "x" }))).toBe(true);
    expect(mesmaSaida(saida(), saida({ documento: "outro.pdf" }))).toBe(false);
    expect(mesmaSaida(null, null)).toBe(false);
  });
});

describe("modelo com o Id escrito à mão", () => {
  const campos = { campos: ["N_CNJ", "CLIENTE"], anexoObrigatorio: false };
  it("avisa para usar o campo", () => {
    expect(avisosDoModelo(campos, "REQUERER a RENÚNCIA DE PODERES conforme o Id b87ecad.")[0]).toMatch(/Id b87ecad escrito à mão.*REFERENCIA/);
    expect(avisosDoModelo(campos, "conforme o ID 224479033.")[0]).toMatch(/ID 224479033/);
  });
  it("sem confundir com outras palavras nem com o campo", () => {
    for (const texto of ["REQUERER a RENÚNCIA DE PODERES conforme «REFERENCIA».", "a medida efetuada em 2024", "conforme o Id da petição"]) expect(avisosDoModelo(campos, texto), texto).toEqual([]);
  });
});
