import { describe, expect, it, vi } from "vitest";
import { EsperaEsgotada } from "./conectores/tipos.ts";
import { TRIBUNAIS_DO_MAPA, mapaQueCabe, mapearTribunais, resumoDoTribunal, type MapaDosTribunais } from "./tribunais-jusbr.ts";

vi.mock("node:timers/promises", () => ({ setTimeout: async () => undefined }));

const TRT3 = {
  siglaTribunal: "TRT3",
  nomeTribunal: "Tribunal Regional do Trabalho da 3ª Região",
  jtrTribunal: "503",
  tribunalTipoArquivo: [{ id: 1, tamanhoMaximo: 3, tipoArquivo: { extensao: "pdf", mimeType: "application/pdf" } }],
  ativo: true,
  origemTipoDocumento: { id: 2, descricao: "Tribunal" },
  tribunalFuncionalidade: [
    { funcionalidades: { codigo: "PETICAO_INICIAL" }, tribunalFormularioFuncionalidades: [] },
    {
      funcionalidades: { codigo: "PETICAO_INTERCORRENTE" },
      tribunalFormularioFuncionalidades: [{ id: 7, obrigatorio: true, formularioDinamico: { id: 3, descricao: "Dados do pagamento", estrutura: '{"campos":[{"nome":"valor","obrigatorio":true}]}' } }],
    },
  ],
  tribunalTipoDocumentos: [
    { id: 13971, nomeDocumento: "Manifestação", tipo: 1, funcionalidade: { codigo: "PETICAO_INTERCORRENTE" }, ordem: 3 },
    { id: 13974, nomeDocumento: "ANEXO Documento Diverso ", tipo: 1, funcionalidade: null },
  ],
};

describe("mapa dos tribunais do Jus.br", () => {
  it("cobre STJ, TST, os 24 TRTs, os 6 TRFs e os 27 TJs, sem repetir", () => {
    expect(TRIBUNAIS_DO_MAPA).toHaveLength(59);
    expect(new Set(TRIBUNAIS_DO_MAPA).size).toBe(59);
    expect(TRIBUNAIS_DO_MAPA).toEqual(expect.arrayContaining(["300", "500", "501", "524", "401", "406", "801", "826", "827"]));
  });

  it("resume a configuração: origem, funcionalidades, tipos, formulários e o resto em campos simples", () => {
    const resumo = resumoDoTribunal("503", TRT3);
    expect(resumo).toMatchObject({ jtr: "503", status: 200, sigla: "TRT3", origem: 2, funcionalidades: ["PETICAO_INICIAL", "PETICAO_INTERCORRENTE"] });
    expect(resumo.tipos).toEqual([
      [13971, "Manifestação", 1, "PETICAO_INTERCORRENTE"],
      [13974, "ANEXO Documento Diverso", 1, null],
    ]);
    expect(resumo.formularios).toEqual([
      { id: 7, obrigatorio: true, formularioDinamico: { id: 3, descricao: "Dados do pagamento", estrutura: '{"campos":[{"nome":"valor","obrigatorio":true}]}' } },
    ]);
    expect(resumo.outros).toMatchObject({ ativo: true, origemTipoDocumento: "objeto(id,descricao)", tribunalTipoDocumentos: "lista(2)", tribunalTipoArquivo: "lista(1)" });
    expect(resumo.nome).toBe("Tribunal Regional do Trabalho da 3ª Região");
    expect(resumo.tiposDeArquivo).toEqual([{ id: 1, tamanhoMaximo: 3, tipoArquivo: "objeto(extensao,mimeType)", "tipoArquivo.extensao": "pdf", "tipoArquivo.mimeType": "application/pdf" }]);
    expect(resumo.exemploDeTipo).toEqual({ id: 13971, nomeDocumento: "Manifestação", tipo: 1, funcionalidade: "objeto(codigo)", ordem: 3 });
  });

  it("lê um tribunal por vez (só GET); o que o portal não devolve fica anotado, e a TPU só vem se alguém usa", async () => {
    const caminhos: string[] = [];
    const jusbr = {
      async lerDaApi(_ambiente: unknown, digitos: string, caminho: string) {
        expect(digitos).toBe("00102363220215030142");
        caminhos.push(caminho);
        if (caminho.endsWith("=503")) return { status: 200, corpo: { dadosResposta: [TRT3] } };
        if (caminho.endsWith("=826")) return { status: 200, corpo: { dadosResposta: [{ siglaTribunal: "TJSP", origemTipoDocumento: { id: 1 } }] } };
        if (caminho.endsWith("=300")) return { status: 200, corpo: { dadosResposta: [] } };
        if (caminho.endsWith("=500")) throw new Error("A conexão caiu");
        if (caminho.startsWith("/v1/tipo/documento")) return { status: 200, corpo: { dadosResposta: { content: [{ id: 50, codigo: "50", descricao: "Petição" }] } } };
        if (caminho === "/v1/tpu/tipoDocumentos") return { status: 200, corpo: [{ cod_item: 57, nome: "Petição" }] };
        return { status: 403, corpo: null };
      },
    };
    const mapa = await mapearTribunais({ registrar: () => undefined } as never, jusbr as never, "00102363220215030142", ["503", "826", "300", "500", "999"]);
    expect(caminhos.every((c) => c.startsWith("/v1/"))).toBe(true);
    expect(mapa.tribunais.map((t) => [t.jtr, t.status, t.sigla ?? null])).toEqual([
      ["503", 200, "TRT3"],
      ["826", 200, "TJSP"],
      ["300", 204, null],
      ["500", 0, null],
      ["999", 403, null],
    ]);
    expect(mapa.tribunais[3].erro).toBe("A conexão caiu");
    expect(mapa.catalogo).toEqual([[50, "50", "Petição"]]);
    expect(mapa.tpu).toEqual([[57, "Petição"]]);
  });

  it("login que precisa de pessoa interrompe o mapa", async () => {
    const jusbr = {
      async lerDaApi() {
        throw new EsperaEsgotada("Ninguém confirmou o login.");
      },
    };
    await expect(mapearTribunais({ registrar: () => undefined } as never, jusbr as never, "1", ["503"])).rejects.toBeInstanceOf(EsperaEsgotada);
  });

  it("passando do limite do corpo, corta as estruturas dos formulários e tira a TPU", () => {
    const grande = "x".repeat(5_000);
    const mapa: MapaDosTribunais = {
      em: "2026-12-04T00:00:00Z",
      tribunais: [{ jtr: "503", status: 200, formularios: [{ id: 1, formularioDinamico: { descricao: "F", estrutura: grande } }] }],
      catalogo: [],
      tpu: [[1, "a"]],
    };
    expect(mapaQueCabe(mapa)).toBe(mapa);
    const cortado = mapaQueCabe(mapa, 1_000);
    expect(cortado.tpu).toBeNull();
    expect(String((cortado.tribunais[0].formularios![0].formularioDinamico as { estrutura: string }).estrutura)).toHaveLength(2_000);
  });
});
