import { describe, expect, it } from "vitest";
import { avisosDeFalha, mensagemDosErros, oQueAcertarNaCapa, partesQueFaltaram, processoDaFila, resumoDoErroDoRobo, type ErroDeRobo } from "./erros";

const CAPA = 'Não gravou a pasta: o VIOS recusaria: Matéria; não achou nas listas do VIOS: cidade "Lapa" (parecidas: FORO REGIONAL IV - LAPA.), materias "Cível".';

describe("erro de qualquer robô no WhatsApp", () => {
  it("o documento do cliente nunca vai para o grupo", () => {
    expect(processoDaFila("1000000-11.2026.8.26.0100")).toBe("1000000-11.2026.8.26.0100");
    expect(processoDaFila("10000001120268260100")).toBe("1000000-11.2026.8.26.0100");
    expect(processoDaFila("61340")).toBe("Pasta 61340");
    for (const documento of ["12345678901", "123.456.789-01", "12345678000190", "12.345.678/0001-90", "", null]) expect(processoDaFila(documento)).toBeNull();
  });

  it("traduz os erros técnicos", () => {
    expect(resumoDoErroDoRobo('Graph GET /shares/u!abc/driveItem: 404 {"error":{"code":"itemNotFound"}}')).toBe("O link da peça não abre: o arquivo não está mais no SharePoint.");
    expect(resumoDoErroDoRobo("Graph GET /shares/u!abc/driveItem: 403 accessDenied")).toBe("O link da peça não abre: o robô não tem permissão nele.");
    expect(resumoDoErroDoRobo("Não reconheci a página de consulta do e-SAJ para o processo 1000000-11.2026.8.26.0100")).toBe("Não reconheci a página de consulta do e-SAJ");
    expect(resumoDoErroDoRobo("1000000-11.2026.8.26.0100: page.goto: Page crashed")).toBe("O navegador do robô fechou no meio.");
    expect(resumoDoErroDoRobo("locator.click: Timeout 20000ms exceeded.\nCall log:\n  - waiting")).toBe("A página não respondeu em 20 s.");
    expect(resumoDoErroDoRobo("page.goto: Navigation to x is interrupted by another navigation to y")).toBe("O VIOS demorou a entrar e o robô parou antes de gravar.");
    expect(resumoDoErroDoRobo("Execução interrompida (RPA reiniciou ou travou).")).toBe("Execução interrompida: o robô reiniciou no meio. Confira no VIOS antes de reenviar.");
  });

  it("do trabalho concluído, só os avisos que contam uma falha", () => {
    const falhas = [
      "O robô teve um erro depois do Gravar (O VIOS não respondeu ao Gravar em 90 s.), mas a busca achou a pasta nova: confira a capa no VIOS.",
      "O VIOS gravou o processo, mas não conseguiu monitorá-lo: monitore à mão.",
      "Não consegui ler o status depois de cancelar; confira a tarefa CI 1 no VIOS.",
      "Nem toda tarefa do fluxo ficou com o responsável certo. Confira no VIOS: CI 1: sem tempo para alterar",
      "Campos do processo que ficaram diferentes depois de gravar: form[vara]. Confira o CI 1 no VIOS.",
    ];
    const notas = [
      "Pasta aberta no VIOS: CI 61827.",
      "As partes ativas e passivas (pessoas do VIOS) não foram incluídas: inclua à mão.",
      "Parte FULANO sem CPF/CNPJ e sem pessoa com o mesmo nome no VIOS: inclua à mão.",
      "ATUALIZAÇÃO DE CADASTRO: a regra do tipo também põe grupo de responsáveis, que a pasta nova ainda não tem: confira os responsáveis.",
    ];
    expect(avisosDeFalha([...notas, ...falhas])).toEqual(falhas);
    expect(avisosDeFalha(null)).toEqual([]);
  });

  it("as partes que não entraram na pasta aberta viram um aviso só", () => {
    const antigos = ["A", "B", "C", "D"].map((nome) => `Sem tempo para incluir a parte ${nome}: inclua à mão.`);
    const deOutroTipo = "O VIOS gravou o processo, mas não conseguiu monitorá-lo: monitore à mão.";
    expect(partesQueFaltaram([...antigos, deOutroTipo], "61907")).toEqual({ erro: "Faltam 4 partes na pasta CI 61907: A, B, C e mais 1. Inclua no VIOS.", daParte: antigos, outros: [deOutroTipo] });
    const novos = ["Parte A não entrou: uma janela do VIOS ficou na frente do botão Gravar. Inclua à mão.", "Sem tempo para incluir 2 parte(s): B S.A.; C. Inclua à mão."];
    expect(avisosDeFalha(novos)).toEqual(novos);
    expect(partesQueFaltaram(novos, null).erro).toBe("Faltam 3 partes: A, B S.A., C. Inclua no VIOS.");
    expect(partesQueFaltaram([novos[0]], "1").erro).toBe("Falta 1 parte na pasta CI 1: A. Inclua no VIOS.");
    expect(partesQueFaltaram([deOutroTipo], "1")).toEqual({ erro: null, daParte: [], outros: [deOutroTipo] });
  });

  it("na abertura de pasta, diz o que acertar na capa", () => {
    expect(oQueAcertarNaCapa(CAPA)).toBe('cidade "Lapa", matéria "Cível"');
    expect(oQueAcertarNaCapa("Tempo limite de 180s excedido")).toBeNull();
  });

  it("uma mensagem por rodada, por robô e por erro, sem repetir o processo", () => {
    const agora = new Date("2026-12-15T15:00:00Z");
    const erro = (campos: Partial<ErroDeRobo>): ErroDeRobo => ({ chave: "k", robo: "Agendamento no VIOS", processo: "A", erro: "Tempo limite de 180s excedido", em: "2026-12-15T14:00:00Z", ...campos });
    expect(mensagemDosErros([], agora)).toBeNull();
    const texto = mensagemDosErros([erro({}), erro({}), erro({ processo: "B" }), erro({ robo: "Abertura de pasta no VIOS", processo: "C", erro: CAPA }), erro({ robo: "Busca no DJEN", processo: null, erro: "fora do ar" })], agora)!;
    expect(texto.split("\n\n")).toHaveLength(4);
    expect(texto).toMatch(/^⚠️ \*Erro de robô\*\n\n\*Agendamento no VIOS\*\nO robô passou do tempo limite \(180 s\) e parou\. \(.*11:00, 3 vezes\)\n• A\n• B\n/);
    expect(texto).toContain('• C: cidade "Lapa", matéria "Cível"');
    expect(texto).toContain("*Busca no DJEN*\nfora do ar");
  });
});
