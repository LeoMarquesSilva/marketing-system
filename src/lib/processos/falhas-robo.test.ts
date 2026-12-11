import { describe, expect, it } from "vitest";
import { agruparFalhas, causaDaFalha, erroResumido } from "./falhas-robo";

const CNJ = "0000001-23.2020.8.26.0100";

describe("causaDaFalha", () => {
  it("reconhece as falhas conhecidas do robô", () => {
    expect(causaDaFalha("O download dos autos não terminou na pasta digital: locator.waitFor: Timeout 30000ms exceeded.. Diagnóstico guardado em /dados/x.png.").chave).toBe("pasta_digital_demorou");
    expect(causaDaFalha("Falha inesperada no robô: File size (2685531783) is greater than 2 GiB").chave).toBe("arquivo_grande");
    expect(causaDaFalha("Falha inesperada no robô: browserContext.newPage: Target page, context or browser has been closed").chave).toBe("navegador_fechou");
    expect(causaDaFalha(`${CNJ}: o processo não foi encontrado no Jus.br (tribunal ou sistema ainda não integrado, ou processo sigiloso).`).chave).toBe("jusbr_sem_tribunal");
    expect(causaDaFalha(`${CNJ}: o Jus.br não entregou 10 documentos seguidos (a integração do tribunal parece fora do ar).`).chave).toBe("jusbr_fora_do_ar");
    expect(causaDaFalha(`O eproc do TJRJ não mostrou o processo ${CNJ} (1º grau: "Processo não encontrado.")`).chave).toBe("eproc_nao_encontrado");
    expect(causaDaFalha("O processo não tem pasta digital no e-SAJ (processo físico ou sem autos disponíveis).").chave).toBe("sem_pasta_digital");
    expect(causaDaFalha(`O e-SAJ do TJSP não mostrou o processo ${CNJ}: "Não existem informações disponíveis para os parâmetros informados."`).chave).toBe("esaj_nao_mostrou");
  });

  it("reconhece o acesso negado e o eproc sem documentos", () => {
    expect(causaDaFalha(`${CNJ}: o Jus.br negou o acesso (processo sigiloso ou limite de consultas).`).chave).toBe("jusbr_negou_acesso");
    expect(causaDaFalha("Nenhum documento do processo veio como PDF do eproc do TJSP (o advogado pode não ter acesso aos autos).").chave).toBe("eproc_sem_acesso");
    expect(causaDaFalha(`${CNJ}: nenhum documento do Jus.br pôde ser baixado.`).chave).toBe("jusbr_sem_documentos");
    expect(causaDaFalha(`Não reconheci a página de consulta do e-SAJ para o processo ${CNJ}.`).chave).toBe("esaj_tela_desconhecida");
  });

  it("reconhece a página travada antes da pasta digital", () => {
    expect(causaDaFalha("Falha inesperada no robô: page.goto: Page crashed").chave).toBe("navegador_travou");
    expect(causaDaFalha("O download dos autos não terminou na pasta digital: locator.waitFor: Target crashed . Diagnóstico guardado em /dados/x.png.").chave).toBe("navegador_travou");
    expect(causaDaFalha("O navegador do robô travou duas vezes neste processo (page.goto: Page crashed).").chave).toBe("navegador_travou");
  });

  it("deixa o resto como causa desconhecida", () => {
    expect(causaDaFalha("algo novo").chave).toBe("desconhecida");
    expect(causaDaFalha(null).chave).toBe("desconhecida");
  });
});

describe("erroResumido", () => {
  it("tira o caminho do diagnóstico e o número do processo", () => {
    expect(erroResumido(`${CNJ}: falhou. Diagnóstico guardado em /dados/diagnostico/a.png.`)).toBe("[processo]: falhou.");
  });
});

describe("agruparFalhas", () => {
  const pedido = (processoId: string, status: string, em: string, erro: string | null = null) => ({ processoId, cnj: CNJ, tribunal: "TJSP", sistema: "esaj", erro, em, tentativas: 1, status });

  it("só conta o processo cujo pedido mais recente falhou, e marca a causa repetida", () => {
    const grupos = agruparFalhas([
      pedido("a", "erro", "2026-01-01", "Target page, context or browser has been closed"),
      pedido("a", "concluido", "2026-01-02"),
      pedido("b", "erro", "2026-01-01", "O download dos autos não terminou na pasta digital: x"),
      pedido("b", "erro", "2026-01-03", "O download dos autos não terminou na pasta digital: y"),
      pedido("c", "erro", "2026-01-02", "Target page, context or browser has been closed"),
    ]);
    expect(grupos.map((grupo) => [grupo.causa.chave, grupo.processos.length, grupo.repetidas])).toEqual([
      ["pasta_digital_demorou", 1, 1],
      ["navegador_fechou", 1, 0],
    ]);
    expect(grupos[0].processos[0].anteriores).toHaveLength(1);
  });

  it("o Jus.br que falha no mesmo processo em outro dia vira caso da equipe", () => {
    const fora = `${CNJ}: o Jus.br não entregou 10 documentos seguidos (a integração do tribunal parece fora do ar).`;
    const grupos = agruparFalhas([
      pedido("a", "erro", "2026-01-01T18:00:00Z", fora),
      pedido("a", "erro", "2026-01-04T17:00:00Z", fora),
      pedido("b", "erro", "2026-01-04T10:00:00Z", fora),
      pedido("b", "erro", "2026-01-04T17:00:00Z", fora),
    ]);
    const chaves = Object.fromEntries(grupos.map((grupo) => [grupo.causa.chave, grupo]));
    expect(chaves.jusbr_recusa_o_tribunal.processos.map((processo) => processo.processoId)).toEqual(["a"]);
    expect(chaves.jusbr_recusa_o_tribunal.causa.acao).toBe("equipe");
    expect(chaves.jusbr_recusa_o_tribunal.repetidas).toBe(1);
    // No mesmo dia ainda é passageira.
    expect(chaves.jusbr_fora_do_ar.processos.map((processo) => processo.processoId)).toEqual(["b"]);
  });
});
