import { describe, expect, it } from "vitest";
import { grupoNaLista, gruposDaLista, perfilDaArea } from "./areas";
import { camposDaLeituraContencioso, esquemaLeituraContencioso, instrucoesDaLeituraContencioso, instrucoesDaSinteseContencioso, sugestaoDasDecisoes } from "./contencioso-leitura";
import { campoPorChave } from "./campos";
import { calcularPreenchimento, itensDoContencioso, ROTULOS_DO_SANEAMENTO } from "./preenchimento";
import { abasDaPlanilha, colunasDoPerfil, linhaDoPerfil, linhasDePedidos, resumoDaCarteira, textoDoPedido } from "./planilha";
import type { PedidoTrabalhista } from "./trabalhista";
import { estaNoRecorte, lerRecorte } from "./sincronizacao";
import type { Parte } from "./types";

// Só dados fictícios: grupos, partes e números inventados.

const parte = (dados: Partial<Parte> & Pick<Parte, "id" | "nome" | "polo">): Parte =>
  ({ papel: "parte", vinculo: null, devedor: false, referenteA: null, documento: null, oab: null, enderecos: [], contatos: [], origem: "vios", ...dados }) as Parte;

describe("perfil da área", () => {
  it("separa Rec. Crédito, Trabalhista e as áreas do contencioso", () => {
    expect(perfilDaArea("Recuperação de Crédito")).toBe("rec_credito");
    expect(perfilDaArea("")).toBe("rec_credito");
    expect(perfilDaArea(null)).toBe("rec_credito");
    expect(perfilDaArea("Trabalhista")).toBe("trabalhista");
    expect(perfilDaArea("Cível")).toBe("civel");
    expect(perfilDaArea("Tributário")).toBe("tributario");
    expect(perfilDaArea("Contratos")).toBe("contratos");
    expect(perfilDaArea("Insolvência")).toBe("insolvencia");
    expect(perfilDaArea("Cível | Insolvência")).toBe("insolvencia");
    expect(perfilDaArea("Recuperação Judicial")).toBe("insolvencia");
    expect(perfilDaArea("Societário")).toBe("contencioso");
  });
});

describe("grupos do saneamento", () => {
  it("lê a lista da variável e compara sem acento nem caixa", () => {
    const lista = gruposDaLista("Grupo Exemplo; Grupo Ação");
    expect(lista).toEqual(["Grupo Exemplo", "Grupo Ação"]);
    expect(grupoNaLista("grupo exemplo", lista)).toBe(true);
    expect(grupoNaLista("GRUPO ACAO", lista)).toBe(true);
    expect(grupoNaLista("Grupo Outro", lista)).toBe(false);
    expect(grupoNaLista("Grupo Exemplo", [])).toBe(false);
    expect(grupoNaLista(null, lista)).toBe(false);
  });
});

describe("recorte com grupos de todas as áreas", () => {
  it("o grupo listado entra com qualquer área; os demais seguem o recorte de áreas", () => {
    const recorte = lerRecorte({ PROCESSOS_GRUPOS_TODAS_AREAS: "Grupo Exemplo" });
    expect(recorte.gruposTodasAreas).toEqual(["Grupo Exemplo"]);
    expect(estaNoRecorte({ area: "Tributário", grupo_cliente: "Grupo Exemplo" }, recorte)).toBe(true);
    expect(estaNoRecorte({ area: "Tributário", grupo_cliente: "Grupo Outro" }, recorte)).toBe(false);
    expect(estaNoRecorte({ area: "Recuperação de Crédito", grupo_cliente: "Grupo Outro" }, recorte)).toBe(true);
    expect(lerRecorte({}).gruposTodasAreas).toEqual([]);
  });
});

describe("saneamento do contencioso", () => {
  it("toda chave da lista existe no catálogo ou nas partes, e cada área soma os seus campos", () => {
    for (const perfil of ["civel", "tributario", "contratos", "insolvencia", "contencioso"] as const) {
      for (const item of itensDoContencioso(perfil)) expect(ROTULOS_DO_SANEAMENTO.has(item.chave)).toBe(true);
    }
    const chaves = (perfil: Parameters<typeof itensDoContencioso>[0]) => itensDoContencioso(perfil).map((item) => item.chave);
    expect(chaves("tributario")).toEqual(expect.arrayContaining(["tributo", "numero_cda", "exigibilidade_suspensa", "garantia_tipo"]));
    expect(chaves("insolvencia")).toEqual(expect.arrayContaining(["classe_credito", "administrador_judicial", "situacao_plano"]));
    expect(chaves("contratos")).toEqual(expect.arrayContaining(["contrato_discutido", "obrigacao_discutida"]));
    expect(chaves("civel")).not.toContain("tributo");
    expect(chaves("civel")).toEqual(expect.arrayContaining(["probabilidade", "valor_risco", "decisoes_relevantes", "advogado_contrario"]));
  });

  it("processo do Cível não usa a lista da Rec. Crédito e dispensa o que não cabe", () => {
    const valores = { area: "Cível", situacao: "Ativo", fase: "Conhecimento", probabilidade: "Possível" };
    const preenchimento = calcularPreenchimento(valores, []);
    const estado = (chave: string) => preenchimento.itens.find((item) => item.chave === chave)?.estado;
    expect(estado("valor_original")).toBeUndefined();
    expect(estado("objeto")).toBe("falta");
    // Sem sentença ainda, sem trânsito; provisão só cabe na perda provável; ativo não tem arquivamento.
    expect(estado("resultado_sentenca")).toBe("nao_se_aplica");
    expect(estado("transito_julgado")).toBe("nao_se_aplica");
    expect(estado("valor_provisionado")).toBe("nao_se_aplica");
    expect(estado("data_arquivamento")).toBe("nao_se_aplica");
    expect(estado("probabilidade")).toBe("ok");
  });

  it("no Tributário, sem garantia não pede o valor dela", () => {
    const comGarantia = calcularPreenchimento({ area: "Tributário", garantia_tipo: "seguro_garantia" }, []);
    const semGarantia = calcularPreenchimento({ area: "Tributário", garantia_tipo: "nenhuma" }, []);
    expect(comGarantia.itens.find((item) => item.chave === "garantia_valor")?.estado).toBe("falta");
    expect(semGarantia.itens.find((item) => item.chave === "garantia_valor")?.estado).toBe("nao_se_aplica");
  });
});

describe("leitura dos autos do contencioso", () => {
  it("pede os campos da área e aceita só eles no esquema", () => {
    expect(camposDaLeituraContencioso("tributario")).toEqual(expect.arrayContaining(["tributo", "numero_cda", "valor_acao"]));
    expect(camposDaLeituraContencioso("civel")).not.toContain("tributo");
    for (const campo of camposDaLeituraContencioso("insolvencia")) expect(campoPorChave(campo)).toBeDefined();
    const esquema = esquemaLeituraContencioso("tributario");
    const base = { pessoas: [], enderecos: [], contatos: [], fatos: [], acordos: { acordos: [], pagamentos: [], descumprimentos: [] } };
    const lido = { campo: "tributo", valor: "ICMS", pagina: 1, trecho: "ICMS", confianca: "alta" };
    expect(esquema.safeParse({ ...base, campos: [lido] }).success).toBe(true);
    expect(esquema.safeParse({ ...base, campos: [{ ...lido, campo: "valor_original" }] }).success).toBe(false);
    const instrucoes = instrucoesDaLeituraContencioso("tributario");
    expect(instrucoes).toMatch(/Campos do Tributário/);
    expect(instrucoes).toMatch(/PARTE CONTRÁRIA/);
    expect(instrucoes).not.toMatch(/representa o credor/);
    expect(instrucoesDaLeituraContencioso("civel")).not.toMatch(/Campos do Tributário/);
  });

  it("a síntese não toma o lado do credor e pede as decisões relevantes", () => {
    const instrucoes = instrucoesDaSinteseContencioso();
    expect(instrucoes).not.toMatch(/representa o credor/);
    expect(instrucoes).toMatch(/decisoes_relevantes/);
    expect(instrucoes).toMatch(/não classifique a probabilidade/);
  });

  it("as decisões viram proposta só com o campo vazio", () => {
    const texto = "10/03/2025: sentença de improcedência (p. 120)";
    expect(sugestaoDasDecisoes(texto, {}, "doc-1")?.campo).toBe("decisoes_relevantes");
    expect(sugestaoDasDecisoes(texto, { decisoes_relevantes: "já preenchido" }, "doc-1")).toBeNull();
    expect(sugestaoDasDecisoes(null, {}, "doc-1")).toBeNull();
  });
});

describe("planilha por área", () => {
  const processo = (ci: string, area: string, extra: Record<string, string> = {}) => ({
    valores: { ci, area, cliente: "Cliente Exemplo", ...extra },
    partes: [
      parte({ id: `${ci}-a`, nome: "Autor Exemplo", polo: "ativo" }),
      parte({ id: `${ci}-p`, nome: "Réu Exemplo", polo: "passivo", devedor: true }),
      parte({ id: `${ci}-adv`, nome: "Advogada Exemplo", polo: "passivo", papel: "advogado", oab: "SP 000001" }),
    ],
  });

  it("uma aba por área, na ordem dos perfis, cada uma com as suas colunas", () => {
    const abas = abasDaPlanilha([processo("3", "Tributário"), processo("1", "Trabalhista"), processo("2", "Cível"), processo("4", "Cível")]);
    expect(abas.map((aba) => aba.nome)).toEqual(["Trabalhista", "Cível", "Tributário"]);
    expect(abas[1].processos).toHaveLength(2);
    expect(colunasDoPerfil("tributario").map((coluna) => coluna.chave)).toEqual(expect.arrayContaining(["ci", "tributo", "_percentual", "_faltando"]));
    expect(colunasDoPerfil("civel").map((coluna) => coluna.chave)).not.toContain("tributo");
  });

  it("com uma área só, uma aba", () => {
    expect(abasDaPlanilha([processo("1", "Cível"), processo("2", "Cível")])).toHaveLength(1);
  });

  it("a linha traz CI, cliente, o advogado da parte contrária e o que falta", () => {
    const linha = linhaDoPerfil("civel", processo("9", "Cível", { tributo: "ignorado" }));
    const colunas = colunasDoPerfil("civel").map((coluna) => coluna.chave);
    const valor = (chave: string) => linha[colunas.indexOf(chave)];
    expect(valor("ci")).toBe("9");
    expect(valor("cliente")).toBe("Cliente Exemplo");
    expect(valor("advogado_contrario")).toBe("Advogada Exemplo (OAB SP 000001)");
    expect(valor("_faltando")).toMatch(/Objeto/);
    expect(typeof valor("_percentual")).toBe("number");
  });

  it("traz todos os campos da área, não só o saneamento", () => {
    const trabalhista = colunasDoPerfil("trabalhista").map((coluna) => coluna.chave);
    expect(trabalhista).toEqual(expect.arrayContaining(["sintese", "objeto", "_pedidos_detalhe", "_afastamentos", "laudo_conclusao", "risco_valor", "parte_ativa"]));
    expect(trabalhista).not.toContain("tributo");
    expect(trabalhista).not.toContain("valor_original");
    const tributario = colunasDoPerfil("tributario").map((coluna) => coluna.chave);
    expect(tributario).toEqual(expect.arrayContaining(["sintese", "tributo", "decisoes_relevantes"]));
    expect(tributario).not.toContain("administrador_judicial");
    expect(new Set(tributario).size).toBe(tributario.length);
    expect(colunasDoPerfil("rec_credito").map((coluna) => coluna.chave)).toEqual(expect.arrayContaining(["valor_original", "sintese"]));
  });

  const pedido = (dados: Partial<PedidoTrabalhista>): PedidoTrabalhista =>
    ({ id: "p", pedido: "Horas extras", valorPedido: 1000, resultadoSentenca: null, resultadoAcordao: null, resultadoRr: null, detalhe: null, prescricao: null, prescricaoMarco: null, ...dados }) as PedidoTrabalhista;

  it("pedidos trabalhistas: cada um com o resultado, na coluna e na aba de pedidos", () => {
    const comPedidos = {
      ...processo("5", "Trabalhista"),
      itens: { afastamentos: [], pedidos: [pedido({ resultadoSentenca: "deferido", resultadoAcordao: "em_parte" }), pedido({ pedido: "Adicional de insalubridade", valorPedido: null })] },
    };
    expect(textoDoPedido(comPedidos.itens.pedidos[0])).toMatch(/^Horas extras \(R\$\s1\.000,00\) · Sentença: Deferido · Acórdão: Deferido em parte$/);
    const colunas = colunasDoPerfil("trabalhista").map((coluna) => coluna.chave);
    const linha = linhaDoPerfil("trabalhista", comPedidos);
    expect(linha[colunas.indexOf("pedidos")]).toBe("2");
    expect(String(linha[colunas.indexOf("_pedidos_detalhe")])).toMatch(/Horas extras[\s\S]*Adicional de insalubridade/);
    const linhas = linhasDePedidos([comPedidos, processo("6", "Cível")]);
    expect(linhas).toHaveLength(2);
    expect(linhas[0].slice(3, 7)).toEqual(["Horas extras", 1000, "Deferido", "Deferido em parte"]);
  });

  it("a capa resume a carteira por área, situação, probabilidade e o que falta", () => {
    const blocos = resumoDaCarteira([
      { ...processo("1", "Cível", { situacao: "Ativo", probabilidade: "Possível" }), valores: { ...processo("1", "Cível").valores, situacao: "Ativo", probabilidade: "Possível", valor_acao: 1000, valor_risco: 400 } },
      { ...processo("2", "Cível"), valores: { ...processo("2", "Cível").valores, situacao: "Arquivado definitivamente", valor_acao: 500 } },
      { ...processo("3", "Trabalhista"), valores: { ...processo("3", "Trabalhista").valores, situacao: "Ativo", risco_total: 300 } },
    ]);
    const area = blocos.find((bloco) => bloco.titulo === "Carteira por área")!;
    const civel = area.linhas.find((linha) => linha[0] === "Cível")!;
    expect(civel.slice(1, 4)).toEqual([2, 1, 1]);
    expect(civel[6]).toBe(1500);
    const total = area.linhas.find((linha) => linha[0] === "Total")!;
    expect(total[1]).toBe(3);
    expect(total[7]).toBe(700);
    expect(blocos.find((bloco) => bloco.titulo.startsWith("Probabilidade"))?.linhas).toEqual([["Possível", 1, 400, 0]]);
    expect(blocos.some((bloco) => bloco.titulo.startsWith("O que mais falta"))).toBe(true);
    const situacao = resumoDaCarteira([
      { ...processo("7", "Cível"), valores: { ...processo("7", "Cível").valores, situacao: "Arquivado definitivamente" } },
      { ...processo("8", "Cível"), valores: { ...processo("8", "Cível").valores, situacao: "Arquivado Definitivamente" } },
    ]).find((bloco) => bloco.titulo === "Situação");
    expect(situacao?.linhas).toEqual([["Arquivado definitivamente", 2]]);
  });
});
