import { describe, expect, it } from "vitest";
import { subtipoNoVios, sugerirVinculo, tipoDoVinculoPelaClasse, tipoNoVios, type LinhaParaVinculo } from "./entrada-vinculos";

// CNJs fictícios (só o formato importa).
const A = "00000011920208260100"; // 2020
const B = "00000022320248260100"; // 2024
const C = "00000033520268260100"; // 2026
const FORA = "00000044420198260100";

const entrada = (linhas: LinhaParaVinculo[]) => new Map(linhas.map((linha) => [linha.cnj, linha]));
const mascarar = (d: string) => `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16)}`;

describe("tipoDoVinculoPelaClasse", () => {
  it("reconhece recurso, incidente e cumprimento", () => {
    expect(tipoDoVinculoPelaClasse("Agravo em Recurso Especial")).toBe("recurso");
    expect(tipoDoVinculoPelaClasse("Apelação Cível")).toBe("recurso");
    expect(tipoDoVinculoPelaClasse("Impugnação de Crédito")).toBe("incidente");
    expect(tipoDoVinculoPelaClasse("Habilitação de Crédito")).toBe("incidente");
    expect(tipoDoVinculoPelaClasse("Embargos à Execução")).toBe("incidente");
    expect(tipoDoVinculoPelaClasse("Tutela Cautelar Antecedente")).toBe("incidente");
    expect(tipoDoVinculoPelaClasse("Cumprimento de sentença")).toBe("cumprimento");
  });

  it("deixa as classes de processo principal de fora", () => {
    expect(tipoDoVinculoPelaClasse("Procedimento Comum Cível")).toBeNull();
    expect(tipoDoVinculoPelaClasse("Execução de Título Extrajudicial")).toBeNull();
    expect(tipoDoVinculoPelaClasse("Recuperação Judicial")).toBeNull();
    expect(tipoDoVinculoPelaClasse(null)).toBeNull();
  });
});

describe("tipoNoVios", () => {
  it("leva recurso, incidente, cumprimento e apenso; conexa e RJ não têm equivalente", () => {
    expect(tipoNoVios("recurso")).toBe("RECURSO");
    expect(tipoNoVios("incidente")).toBe("INCIDENTE");
    expect(tipoNoVios("cumprimento")).toBe("INCIDENTE");
    expect(tipoNoVios("apenso")).toBe("APENSO");
    expect(tipoNoVios("conexo")).toBeNull();
    expect(tipoNoVios("rj_do_devedor")).toBeNull();
  });
});

describe("sugerirVinculo", () => {
  it("incidente ligado a um principal da mesma entrada", () => {
    const linhas = entrada([
      { cnj: A, linha: 1, classe: "Procedimento Comum Cível" },
      { cnj: C, linha: 2, classe: "Tutela Cautelar Antecedente" },
    ]);
    const sugestao = sugerirVinculo(linhas.get(C)!, [mascarar(A)], linhas);
    expect(sugestao).toMatchObject({ principal: A, linhaDoPrincipal: 1, tipo: "incidente" });
  });

  it("incidente ligado a um processo de fora da entrada", () => {
    const linhas = entrada([{ cnj: C, linha: 2, classe: "Impugnação de Crédito" }]);
    expect(sugerirVinculo(linhas.get(C)!, [{ valor: mascarar(FORA) }].map((item) => item.valor), linhas)).toMatchObject({ principal: FORA, linhaDoPrincipal: null, tipo: "incidente" });
  });

  it("duas ações principais da entrada: a mais nova fica como dependente da mais antiga", () => {
    const linhas = entrada([
      { cnj: B, linha: 1, classe: "Procedimento Comum Cível" },
      { cnj: C, linha: 2, classe: "Procedimento Comum Cível" },
    ]);
    expect(sugerirVinculo(linhas.get(C)!, [mascarar(B)], linhas)).toMatchObject({ principal: B, tipo: "apenso" });
    expect(sugerirVinculo(linhas.get(B)!, [mascarar(C)], linhas)).toBeNull();
  });

  it("o principal não vira vinculado do próprio incidente, e ação comum não liga a número de fora", () => {
    const linhas = entrada([
      { cnj: A, linha: 1, classe: "Procedimento Comum Cível" },
      { cnj: C, linha: 2, classe: "Tutela Cautelar Antecedente" },
    ]);
    expect(sugerirVinculo(linhas.get(A)!, [mascarar(C)], linhas)).toBeNull();
    expect(sugerirVinculo(linhas.get(A)!, [mascarar(FORA)], linhas)).toBeNull();
  });

  it("ignora o próprio número e textos sem CNJ", () => {
    const linhas = entrada([{ cnj: C, linha: 2, classe: "Apelação Cível" }]);
    expect(sugerirVinculo(linhas.get(C)!, [mascarar(C), "sem número"], linhas)).toBeNull();
  });
});

describe("subtipoNoVios", () => {
  it("escolhe o tipo de vínculo do VIOS pela classe, ou o genérico", () => {
    expect(subtipoNoVios("INCIDENTE", "Habilitação de Crédito")).toBe("Habilitação de Crédito");
    expect(subtipoNoVios("INCIDENTE", "Impugnação de Crédito")).toBe("Impugnação de Crédito");
    expect(subtipoNoVios("INCIDENTE", "Cumprimento de sentença")).toBe("Cumprimento de sentença");
    expect(subtipoNoVios("RECURSO", "Agravo em Recurso Especial")).toBe("Agravo em Recurso Especial");
    expect(subtipoNoVios("RECURSO", "Apelação Cível")).toBe("Apelação");
    expect(subtipoNoVios("INCIDENTE", "Procedimento Comum Cível")).toBe("INCIDENTE");
    expect(subtipoNoVios("APENSO", "Procedimento Comum Cível")).toBe("Apenso");
  });
});

describe("sugerirVinculo com a lista da IA em texto", () => {
  it("lê um número por linha (a IA grava a lista separada por quebras de linha)", () => {
    const linha = { cnj: B, linha: 2, classe: "Tutela Cautelar Antecedente" };
    const entrada = new Map([[B, linha]]);
    const texto = `${mascara(FORA)}\n${mascara(A)}\n${mascara(C)}`;
    expect(sugerirVinculo(linha, [texto], entrada)?.principal).toBe(FORA);
  });
});

function mascara(d: string): string {
  return `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16)}`;
}

describe("sugerirVinculo fora da entrada", () => {
  it("prefere o número do mesmo tribunal", () => {
    const linha = { cnj: B, linha: 2, classe: "Impugnação de Crédito" };
    const trabalhista = "00000055520235020074";
    expect(sugerirVinculo(linha, [[trabalhista, FORA]], new Map([[B, linha]]))?.principal).toBe(FORA);
  });
});
