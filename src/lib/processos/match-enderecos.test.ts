import { describe, expect, it } from "vitest";
import { confrontarEnderecos, enderecosDasCitacoes, pedeConferencia, resumoDoConfronto, type EnderecoDaFonte } from "./enderecos-confronto";
import { chaveDoDevedor, citadoEmOutrosProcessos, montarMatch, type ProcessoParaMatch } from "./match-devedores";

// Item 6: match de endereços e de citações entre processos do mesmo devedor. Só dados fictícios.

const fonte = (endereco: string, extra: Partial<EnderecoDaFonte> = {}): EnderecoDaFonte => ({ endereco, cidade: null, uf: null, cep: null, fonte: "vios", quem: "Devedor Teste", ...extra });

describe("confronto dos endereços", () => {
  it("o mesmo lugar escrito de jeitos diferentes vira uma linha só, com as fontes", () => {
    const linhas = confrontarEnderecos([
      fonte("Avenida das Flores, nº 1.234, Centro", { cep: "01000-000" }),
      fonte("AV DAS FLORES 1234", { fonte: "citacao_negativa", quem: null }),
      fonte("Rua dos Pinheiros, 50"),
    ]);
    expect(linhas).toHaveLength(2);
    const flores = linhas.find((linha) => linha.endereco.startsWith("Avenida"))!;
    expect(flores.fontes.map((item) => item.fonte)).toEqual(["vios", "citacao_negativa"]);
    expect(flores.alertas[0]).toMatch(/negativa/);
  });

  it("mesma rua com outro número e mesmo CEP com outra rua divergem", () => {
    const linhas = confrontarEnderecos([
      fonte("Rua Joaquim Teste Silva, 100", { cep: "02000-000" }),
      fonte("Rua Joaquim Teste Silva, 250"),
      fonte("Rua Outra Qualquer Coisa, 7", { cep: "02000000" }),
    ]);
    expect(linhas.every((linha) => linha.divergencias.length > 0)).toBe(true);
    expect(resumoDoConfronto(linhas).divergentes).toBe(3);
    expect(pedeConferencia(resumoDoConfronto(linhas))).toBe(true);
  });

  it("a citação sem endereço (edital) fica de fora; a positiva vem primeiro", () => {
    const fontes = [
      fonte("Rua dos Pinheiros, 50"),
      ...enderecosDasCitacoes([
        { endereco: null, resultado: "negativa", tentativaEm: "2025-01-01" },
        { endereco: "Travessa Nova Esperança, 9", resultado: "positiva", tentativaEm: "2025-02-01" },
      ]),
    ];
    const linhas = confrontarEnderecos(fontes);
    expect(linhas).toHaveLength(2);
    expect(linhas[0].endereco).toMatch(/Travessa/);
    expect(linhas[0].alertas).toContain("Já houve citação positiva neste endereço.");
  });
});

const devedor = { pessoaId: "pessoa-1", nome: "Devedor Teste Ltda", documento: "00.000.000/0001-00", enderecos: [{ endereco: "Rua dos Pinheiros, 50", cidade: "Cidade", uf: "SP", cep: null, observacao: null, origem: "vios" as const }] };
const processo = (id: string, extra: Partial<ProcessoParaMatch> = {}): ProcessoParaMatch => ({
  id,
  cnj: `000000${id}-00.0000.0.00.0000`,
  ci: id,
  grupoCliente: "Grupo Teste",
  cliente: "Cliente Teste",
  encerrado: false,
  devedores: [devedor],
  citacoes: [],
  ...extra,
});

describe("match entre processos do mesmo devedor", () => {
  it("o mesmo CPF/CNPJ junta pessoas repetidas; sem documento, a pessoa", () => {
    expect(chaveDoDevedor({ pessoaId: "a", documento: "00.000.000/0001-00" })).toBe(chaveDoDevedor({ pessoaId: "b", documento: "00000000000100" }));
    expect(chaveDoDevedor({ pessoaId: "a", documento: null })).toBe("pessoa:a");
  });

  it("citado num processo e com outro ativo sem citação: a pista para o outro", () => {
    const processos = [
      processo("1", { citacoes: [{ endereco: "Travessa Nova Esperança, 9", resultado: "positiva", tentativaEm: "2025-02-01", meio: "ar" }] }),
      processo("2", { citacoes: [{ endereco: "Rua dos Pinheiros, 50", resultado: "negativa", tentativaEm: "2025-03-01", meio: "ar" }] }),
      processo("3", { encerrado: true }),
      processo("4", { devedores: [{ ...devedor, pessoaId: "pessoa-sozinha", documento: null, nome: "Outro Devedor" }] }),
    ];
    const devedores = montarMatch(processos);
    // O devedor com um processo só não entra.
    expect(devedores).toHaveLength(1);
    const [match] = devedores;
    expect(match.oportunidade).toBe(true);
    expect(match.aCitar.map((item) => item.id)).toEqual(["2"]);
    expect(match.positivas[0]).toMatchObject({ processoId: "1", endereco: "Travessa Nova Esperança, 9" });
    expect(citadoEmOutrosProcessos(devedores, "2").map((item) => item.processoId)).toEqual(["1"]);
    // O próprio processo citado não recebe pista; o encerrado também não.
    expect(citadoEmOutrosProcessos(devedores, "1")).toEqual([]);
    expect(citadoEmOutrosProcessos(devedores, "3")).toEqual([]);
    // O endereço do cadastro e as tentativas dos dois processos, no confronto.
    expect(match.enderecos.map((linha) => linha.endereco)).toEqual(["Travessa Nova Esperança, 9", "Rua dos Pinheiros, 50"]);
  });

  it("sem nenhuma citação positiva não há oportunidade", () => {
    const devedores = montarMatch([processo("1"), processo("2")]);
    expect(devedores[0].oportunidade).toBe(false);
    expect(devedores[0].aCitar).toHaveLength(2);
  });
});
