import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PassoDoProtocolo, ProtocoloPedido } from "./peticoes.ts";
import { protocolarNoJusbr } from "./protocolo.ts";

/**
 * O protocolo da Mala Direta de ponta a ponta, com o Jus.br e o Orquestra falsos (nada sai desta máquina).
 * As respostas imitam o que o código do portal (v1.1.4) lê; o que o portal de verdade faz só o 1º protocolo real mostra.
 */

// Sem esperas de verdade: o robô espera entre tentativas (20 s depois de uma queda, 10 s pelo recibo...).
vi.mock("node:timers/promises", () => ({ setTimeout: async () => undefined }));

const DIGITOS = "00102363220215030142";
const ID = 98765;
const FICHA = {
  numeroProcesso: DIGITOS,
  tramitacaoAtual: {
    permitePeticionar: true,
    tribunal: { sigla: "TRT3", nome: "Tribunal Regional do Trabalho da 3ª Região", segmento: "Trabalhista", jtr: "503" },
    grau: { sigla: "G1", numero: 1 },
    idFonteDadosCodex: 1234,
    idOrigem: "orig-1",
    classe: [{ codigo: 985, descricao: "ATOrd" }],
    distribuicao: [{ dataHora: "2021-03-04T09:08:07.000Z", orgaoJulgador: [{ id: 99, nome: "Vara do Trabalho de Ouro Preto" }] }],
  },
};
const PROCESSO = {
  numeroProcesso: DIGITOS,
  nivelSigilo: 0,
  tramitacaoAtual: {
    ...FICHA.tramitacaoAtual,
    valorAcao: 1000,
    partes: [
      { polo: "ATIVO", nome: "Fulano", representantes: [] },
      { polo: "PASSIVO", nome: "Empresa", representantes: [{ nome: "Dra. A", tipoRepresentacao: "ADVOGADO" }] },
    ],
  },
};
const CATALOGO = [
  { id: 50, codigo: "57", descricao: "Petição (Outras)" },
  { id: 61, codigo: "401", descricao: "Documento de Comprovação" },
  { id: 71, codigo: "59", descricao: "Renúncia de Mandato" },
];
const TRIBUNAL = { sigla: "TRT3", origemTipoDocumento: { id: 3 }, tribunalFuncionalidade: [] };
const PDF_PECA = Buffer.from("%PDF-1.4\npeça de renúncia\n%%EOF");
const PDF_ANEXO = Buffer.from("%PDF-1.4\nsubstabelecimento anexo\n%%EOF");
const RECIBO = Buffer.from(`%PDF-1.4\n${"recibo ".repeat(40)}\n%%EOF`);
const sha1 = (bytes: Buffer) => createHash("sha1").update(bytes).digest("hex");

type Rota = { status: number; corpo: unknown };
type Troca = (metodo: string, caminho: string, corpo: unknown, estado: Estado) => Rota | Error | undefined;
interface Estado {
  situacao: string;
  criada: Record<string, unknown> | null;
  envios: number;
  rascunhoPerdido: boolean;
}
interface Chamada {
  metodo: string;
  caminho: string;
  repetir?: boolean;
  corpo?: unknown;
}

function montarPortal(opcoes: { situacao?: string; rascunhosAbertos?: unknown[]; ficha?: unknown; tribunal?: unknown; trocar?: Troca } = {}) {
  const chamadas: Chamada[] = [];
  const estado: Estado = { situacao: opcoes.situacao ?? "EE", criada: null, envios: 0, rascunhoPerdido: false };
  const padrao = (metodo: string, caminho: string, corpo: unknown): Rota => {
    if (metodo === "GET" && caminho === `/v1/peticoes/processo/${DIGITOS}?dataDistribuicao=20210304090807`) return { status: 200, corpo: { dadosResposta: [PROCESSO] } };
    if (metodo === "GET" && caminho.startsWith("/v1/peticoes?numeroProcesso=") && caminho.endsWith("status=EE")) {
      const abertos = estado.rascunhoPerdido ? [{ id: ID, situacao: { codigo: "EE" } }] : (opcoes.rascunhosAbertos ?? []);
      return { status: 200, corpo: { content: abertos } };
    }
    if (metodo === "GET" && caminho === "/v1/tribunal/listar?jtrTribunal=503") return { status: 200, corpo: { dadosResposta: [opcoes.tribunal ?? TRIBUNAL] } };
    if (metodo === "GET" && caminho === "/v1/tipo/documento?size=1000") return { status: 200, corpo: { dadosResposta: { content: CATALOGO } } };
    if (metodo === "POST" && caminho === `/v1/documentos/${DIGITOS}/upload/url`) {
      estado.envios += 1;
      return { status: 200, corpo: { dadosResposta: { hash: (corpo as { hash: string }).hash, urlPreSigned: `https://s3.falso/obj-${estado.envios}` } } };
    }
    if (metodo === "POST" && caminho === "/v1/peticoes") {
      estado.criada = { ...(corpo as Record<string, unknown>), id: ID };
      return { status: 201, corpo: { dadosResposta: estado.criada } };
    }
    if (metodo === "POST" && caminho === "/v1/peticoes/protocolar") {
      estado.situacao = "AJ";
      return { status: 200, corpo: { dadosResposta: { idPeticao: ID } } };
    }
    if (metodo === "GET" && caminho === `/v1/peticoes/${ID}/recibo`) return { status: 200, corpo: { dadosResposta: { base64: RECIBO.toString("base64"), nroProtocolo: "TRT3-2026-0001" } } };
    if (metodo === "GET" && caminho.startsWith("/v1/peticoes/minhas-peticoes?")) return { status: 200, corpo: { content: [{ id: ID, situacao: { codigo: estado.situacao } }] } };
    if (metodo === "GET" && caminho === `/v1/peticoes?idPeticao=${ID}`) {
      const documentos = (estado.criada?.peticaoDocumentos as unknown[]) ?? [{ documento: { id: 1, nome: "peca.pdf", base64: "AAAA" } }];
      return { status: 200, corpo: { content: [{ id: ID, situacao: { codigo: estado.situacao }, peticaoDocumentos: documentos }] } };
    }
    return { status: 404, corpo: { message: `rota falsa sem resposta: ${metodo} ${caminho}` } };
  };
  const jusbr = {
    async fichaComStatus(_ambiente: unknown, cnj: string) {
      chamadas.push({ metodo: "FICHA", caminho: cnj });
      return { digitos: DIGITOS, status: 200, fichas: [opcoes.ficha ?? FICHA] };
    },
    async pedirNaApi(_ambiente: unknown, _digitos: string, metodo: string, caminho: string, { corpo, repetir }: { corpo?: unknown; repetir: boolean }) {
      chamadas.push({ metodo, caminho, repetir, corpo });
      const trocado = opcoes.trocar?.(metodo, caminho, corpo, estado);
      if (trocado instanceof Error) throw trocado;
      const { status, corpo: resposta } = trocado ?? padrao(metodo, caminho, corpo);
      return { ok: () => status >= 200 && status < 300, status: () => status, json: async () => resposta };
    },
    async enviarParaUrl(_ambiente: unknown, url: string, bytes: Buffer) {
      chamadas.push({ metodo: "PUT", caminho: url, corpo: bytes.length });
      return 200;
    },
  };
  return { jusbr, chamadas, estado };
}

function pedido(extra: Partial<ProtocoloPedido> = {}): ProtocoloPedido {
  return {
    id: "item-1",
    loteId: "lote-1",
    numeroLote: 1,
    cnj: "0010236-32.2021.5.03.0142",
    modo: "protocolar",
    peticaoIdJusbr: null,
    tipo: "renuncia",
    modeloNome: "Renúncia de poderes",
    clientePeca: "LATASA DISTRIBUIDORA LTDA",
    peca: { nome: "0010236-32.2021.5.03.0142 - Renúncia.pdf", url: "https://orquestra.falso/peca.pdf" },
    anexos: [{ nome: "DOC01_SUBS.pdf", url: "https://orquestra.falso/doc1.pdf" }],
    tentativas: 0,
    ...extra,
  };
}

async function rodar(portal: ReturnType<typeof montarPortal>, p: ProtocoloPedido) {
  const passos: PassoDoProtocolo[] = [];
  const log: string[] = [];
  const fila = { contarProtocolo: async (passo: PassoDoProtocolo) => (passos.push(passo), "ok") };
  const linha = await protocolarNoJusbr({ registrar: (m: string) => log.push(m) } as never, portal.jusbr as never, fila as never, p);
  return { linha, passos, log, etapas: passos.map((passo) => passo.etapa) };
}

const caminhos = (chamadas: Chamada[]) => chamadas.map((c) => `${c.metodo} ${c.caminho.split("?")[0]}`);
const conta = (chamadas: Chamada[], metodo: string, caminho: string) => chamadas.filter((c) => c.metodo === metodo && c.caminho.split("?")[0] === caminho).length;

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const bytes = url.endsWith("/peca.pdf") ? PDF_PECA : url.endsWith("/doc1.pdf") ? PDF_ANEXO : url.endsWith("/html.pdf") ? Buffer.from("<html>login</html>") : null;
      return bytes ? new Response(bytes) : new Response("não achei", { status: 404 });
    })
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("protocolo da Mala Direta, com o Jus.br falso", () => {
  it("Reiteração de Renúncia, sem anexo: sobe só a peça, com o tipo da renúncia e o nome do modelo", async () => {
    const portal = montarPortal();
    const { linha, passos } = await rodar(portal, pedido({ modeloNome: "Reiteração de Renúncia", anexos: [] }));
    expect(linha).toBe("protocolada: protocolada (TRT3-2026-0001) com o recibo.");
    expect(conta(portal.chamadas, "POST", `/v1/documentos/${DIGITOS}/upload/url`)).toBe(1);
    const documentos = (passos.at(-1)?.detalhe as { documentos?: { nome: string; principal: boolean }[] } | undefined)?.documentos ?? [];
    expect(documentos.map((d) => [d.nome, d.principal])).toEqual([["0010236-32.2021.5.03.0142 - Renúncia.pdf", true]]);
    const criada = portal.chamadas.find((c) => c.metodo === "POST" && c.caminho === "/v1/peticoes")?.corpo as { peticaoDocumentos: { documento: { descricao: string } }[] };
    expect(criada.peticaoDocumentos.map((d) => d.documento.descricao)).toEqual(["Reiteração de Renúncia"]);
  });

  it("caminho normal: sobe peça e anexo, cria o rascunho, protocola uma vez e traz o recibo", async () => {
    const portal = montarPortal();
    const { linha, passos, etapas } = await rodar(portal, pedido());

    expect(linha).toBe("protocolada: protocolada (TRT3-2026-0001) com o recibo.");
    expect(etapas).toEqual(["rascunho_criado", "protocolada"]);
    expect(passos[0]).toMatchObject({ id: "item-1", peticaoId: String(ID) });
    expect(passos[1]).toMatchObject({ peticaoId: String(ID), numero: "TRT3-2026-0001", recibo: RECIBO.toString("base64") });
    expect(caminhos(portal.chamadas)).toEqual([
      "FICHA 0010236-32.2021.5.03.0142",
      `GET /v1/peticoes/processo/${DIGITOS}`,
      "GET /v1/peticoes",
      "GET /v1/tribunal/listar",
      "GET /v1/tipo/documento",
      `POST /v1/documentos/${DIGITOS}/upload/url`,
      "PUT https://s3.falso/obj-1",
      `POST /v1/documentos/${DIGITOS}/upload/url`,
      "PUT https://s3.falso/obj-2",
      "POST /v1/peticoes",
      "POST /v1/peticoes/protocolar",
      `GET /v1/peticoes/${ID}/recibo`,
    ]);

    // Rascunho e protocolo nunca se repetem sozinhos.
    const criar = portal.chamadas.find((c) => c.metodo === "POST" && c.caminho === "/v1/peticoes")!;
    const protocolar = portal.chamadas.find((c) => c.caminho === "/v1/peticoes/protocolar")!;
    expect(criar.repetir).toBe(false);
    expect(protocolar.repetir).toBe(false);

    // A petição como o portal monta: tipo "A", renúncia do catálogo, peça primeiro com o nome do modelo.
    const peticao = criar.corpo as Record<string, any>;
    expect(peticao).toMatchObject({ id: null, tipo: "A", numeroProcesso: DIGITOS, distribuidoEm: "2021-03-04 09:08:07", idTipoDocumento: 71, siglaTribunal: "TRT3", jtrTribunal: "503", siglaGrau: "G1", sigiloso: "nao" });
    expect(peticao.peticaoDocumentos).toHaveLength(2);
    expect(peticao.peticaoDocumentos[0].documento).toMatchObject({ principal: true, ordem: 0, descricao: "Renúncia de poderes", hash: sha1(PDF_PECA), tamanho: PDF_PECA.length, idTipoDocumento: 71, mimeType: "application/pdf" });
    expect(peticao.peticaoDocumentos[1].documento).toMatchObject({ principal: false, ordem: 1, nome: "DOC01_SUBS.pdf", hash: sha1(PDF_ANEXO), tamanho: PDF_ANEXO.length });
    expect(peticao.peticaoPartes).toHaveLength(2);

    // Os arquivos sobem inteiros, cada um na sua URL.
    expect(portal.chamadas.filter((c) => c.metodo === "PUT").map((c) => c.corpo)).toEqual([PDF_PECA.length, PDF_ANEXO.length]);
    // Protocola o objeto salvo, com o id do rascunho e sem base64 nos documentos.
    expect((protocolar.corpo as Record<string, any>).id).toBe(ID);
    expect((protocolar.corpo as Record<string, any>).peticaoDocumentos.every((d: any) => d.documento.base64 === null)).toBe(true);
  });

  it("modo rascunho: cria e para, sem protocolar", async () => {
    const portal = montarPortal();
    const { etapas } = await rodar(portal, pedido({ modo: "rascunho" }));
    expect(etapas).toEqual(["rascunho_criado", "rascunho"]);
    expect(conta(portal.chamadas, "POST", "/v1/peticoes/protocolar")).toBe(0);
  });

  it("rascunho aberto de outra pessoa no processo: para antes de subir qualquer arquivo", async () => {
    const portal = montarPortal({ rascunhosAbertos: [{ id: 555, situacao: { codigo: "EE" } }] });
    const { linha, passos, etapas } = await rodar(portal, pedido());
    expect(etapas).toEqual(["erro"]);
    expect(passos[0].mensagem).toMatch(/Já existe rascunho no Jus.br para este processo \(petição 555\)/);
    expect(linha).toMatch(/^erro: /);
    expect(conta(portal.chamadas, "POST", `/v1/documentos/${DIGITOS}/upload/url`)).toBe(0);
    expect(conta(portal.chamadas, "POST", "/v1/peticoes")).toBe(0);
  });

  it("processo que termina no eproc: erro sem chamar a API de petição", async () => {
    const ficha = { ...FICHA, tramitacaoAtual: { ...FICHA.tramitacaoAtual, tribunal: { sigla: "TJSP", jtr: "826" }, idFonteDadosCodex: 2430 } };
    const portal = montarPortal({ ficha });
    const { passos, etapas } = await rodar(portal, pedido());
    expect(etapas).toEqual(["erro"]);
    expect(passos[0].mensagem).toMatch(/eproc.*O robô só protocola o que sai direto no portal/);
    expect(caminhos(portal.chamadas)).toEqual(["FICHA 0010236-32.2021.5.03.0142"]);
  });

  it("a conexão cai ao protocolar e o portal mostra a petição protocolada: fecha com o recibo, sem protocolar de novo", async () => {
    const portal = montarPortal({
      trocar: (metodo, caminho, _corpo, estado) => {
        if (caminho !== "/v1/peticoes/protocolar") return undefined;
        estado.situacao = "AJ";
        return new Error("socket hang up");
      },
    });
    const { etapas, passos } = await rodar(portal, pedido());
    expect(etapas).toEqual(["rascunho_criado", "protocolada"]);
    expect(passos[1].numero).toBe("TRT3-2026-0001");
    expect(conta(portal.chamadas, "POST", "/v1/peticoes/protocolar")).toBe(1);
  });

  it("a conexão cai ao protocolar e o portal segue em elaboração: erro para uma pessoa conferir, sem repetir", async () => {
    const portal = montarPortal({ trocar: (_m, caminho) => (caminho === "/v1/peticoes/protocolar" ? new Error("socket hang up") : undefined) });
    const { etapas, passos } = await rodar(portal, pedido());
    expect(etapas).toEqual(["rascunho_criado", "erro"]);
    expect(passos[1].mensagem).toMatch(/A conexão caiu ao protocolar .* não mostra a petição 98765 como protocolada/);
    expect(conta(portal.chamadas, "POST", "/v1/peticoes/protocolar")).toBe(1);
  });

  it("a resposta do rascunho se perde: adia; na volta seguinte acha o rascunho aberto e para (não cria outro)", async () => {
    const portal = montarPortal({
      trocar: (metodo, caminho, _corpo, estado) => {
        if (metodo !== "POST" || caminho !== "/v1/peticoes" || estado.rascunhoPerdido) return undefined;
        estado.rascunhoPerdido = true;
        return new Error("timeout");
      },
    });
    const primeira = await rodar(portal, pedido());
    expect(primeira.etapas).toEqual(["adiar"]);
    const segunda = await rodar(portal, pedido());
    expect(segunda.etapas).toEqual(["erro"]);
    expect(segunda.passos[0].mensagem).toMatch(/Já existe rascunho/);
    expect(conta(portal.chamadas, "POST", "/v1/peticoes")).toBe(1);
  });

  it("retomada com a petição já protocolada (AJ): só busca o recibo", async () => {
    const portal = montarPortal({ situacao: "AJ" });
    const { etapas } = await rodar(portal, pedido({ peticaoIdJusbr: String(ID), tentativas: 1 }));
    expect(etapas).toEqual(["protocolada"]);
    expect(conta(portal.chamadas, "POST", `/v1/documentos/${DIGITOS}/upload/url`)).toBe(0);
    expect(conta(portal.chamadas, "POST", "/v1/peticoes")).toBe(0);
    expect(conta(portal.chamadas, "POST", "/v1/peticoes/protocolar")).toBe(0);
  });

  it("retomada com o rascunho em elaboração (EE): protocola o que já está no portal, sem subir de novo", async () => {
    const portal = montarPortal({ situacao: "EE" });
    const { etapas } = await rodar(portal, pedido({ peticaoIdJusbr: String(ID), tentativas: 1 }));
    expect(etapas).toEqual(["protocolada"]);
    expect(conta(portal.chamadas, "POST", `/v1/documentos/${DIGITOS}/upload/url`)).toBe(0);
    expect(conta(portal.chamadas, "POST", "/v1/peticoes")).toBe(0);
    expect(conta(portal.chamadas, "POST", "/v1/peticoes/protocolar")).toBe(1);
  });

  it("retomada com a petição recusada pelo tribunal (RT): erro com o motivo", async () => {
    const portal = montarPortal({
      trocar: (_m, caminho) =>
        caminho.startsWith("/v1/peticoes/minhas-peticoes") ? { status: 200, corpo: { content: [{ id: ID, situacao: { codigo: "RT" }, mensagemTribunal: "Advogado sem procuração" }] } } : undefined,
    });
    const { etapas, passos } = await rodar(portal, pedido({ peticaoIdJusbr: String(ID), tentativas: 1 }));
    expect(etapas).toEqual(["erro"]);
    expect(passos[0].mensagem).toMatch(/recusou a petição 98765: Advogado sem procuração/);
  });

  it("Jus.br fora do ar (503): adia, sem virar erro", async () => {
    const portal = montarPortal({ trocar: (_m, caminho) => (caminho.startsWith("/v1/peticoes/processo/") ? { status: 503, corpo: { message: "Service Unavailable" } } : undefined) });
    const { linha, etapas } = await rodar(portal, pedido());
    expect(etapas).toEqual(["adiar"]);
    expect(linha).toMatch(/^fica para depois: O Jus.br falhou/);
  });

  it("lista própria do tribunal (origem 2, como o TRT3), sem 'Petição': peça como Renúncia, anexo como Substabelecimento", async () => {
    const tribunal = {
      ...TRIBUNAL,
      origemTipoDocumento: { id: 2 },
      tribunalTipoDocumentos: [
        { id: 50, codigo: "50", nomeDocumento: "Ata de Audiência", tipo: 1 },
        { id: 900, codigo: "900", nomeDocumento: "Manifestação", tipo: 1 },
        { id: 901, codigo: "901", nomeDocumento: "Renúncia de Mandato", tipo: 3 },
        { id: 902, codigo: "902", nomeDocumento: "Substabelecimento", tipo: 3 },
        { id: 903, codigo: "903", nomeDocumento: "Documento Diverso", tipo: 2 },
      ],
    };
    const portal = montarPortal({ tribunal });
    const { linha, passos, etapas } = await rodar(portal, pedido());
    expect(linha).toMatch(/^protocolada/);
    expect(etapas).toEqual(["rascunho_criado", "protocolada"]);
    const criar = portal.chamadas.find((c) => c.metodo === "POST" && c.caminho === "/v1/peticoes")!;
    const documentos = (criar.corpo as Record<string, any>).peticaoDocumentos.map((d: any) => d.documento);
    expect(documentos[0]).toMatchObject({ principal: true, idTipoDocumento: 901, nomeTipoDocumento: "Renúncia de Mandato", idOrigemTipoDocumento: "2" });
    expect(documentos[1]).toMatchObject({ principal: false, idTipoDocumento: 902, nomeTipoDocumento: "Substabelecimento" });
    expect(passos[1].detalhe?.tipos).toMatchObject({ origem: 2, peca: "Renúncia de Mandato (901)" });
    expect(passos[1].detalhe?.listaDoTribunal).toBeUndefined();
  });

  it("TRT3 como ele é (04/12): tudo tipo 1, anexos 'ANEXO …': peça de renúncia e anexo genérico (o nome não diz com/sem reserva)", async () => {
    const nomes = [
      "Manifestação",
      "Apresentação de Renúncia de Procuração/Substabelecimento",
      "Apresentação de Substabelecimento sem Reserva de Poderes",
      "Agravo de Petição",
      "ANEXO Documento Diverso",
      "ANEXO Substabelecimento com Reserva de Poderes",
      "ANEXO Substabelecimento sem Reserva de Poderes",
      "ANEXO Procuração",
    ];
    const tribunal = { ...TRIBUNAL, origemTipoDocumento: { id: 2 }, tribunalTipoDocumentos: nomes.map((nomeDocumento, i) => ({ id: 13970 + i, codigo: String(i), nomeDocumento, tipo: 1 })) };
    const portal = montarPortal({ tribunal });
    const { etapas, passos } = await rodar(portal, pedido());
    expect(etapas).toEqual(["rascunho_criado", "protocolada"]);
    const criar = portal.chamadas.find((c) => c.metodo === "POST" && c.caminho === "/v1/peticoes")!;
    const documentos = (criar.corpo as Record<string, any>).peticaoDocumentos.map((d: any) => d.documento);
    expect(documentos[0]).toMatchObject({ principal: true, nomeTipoDocumento: "Apresentação de Renúncia de Procuração/Substabelecimento", idTipoDocumento: 13971 });
    expect(documentos[1]).toMatchObject({ principal: false, nome: "DOC01_SUBS.pdf", nomeTipoDocumento: "ANEXO Documento Diverso", idTipoDocumento: 13974 });

    // Com o nome dizendo "sem reserva", o anexo vai com o tipo certo.
    const outro = montarPortal({ tribunal });
    await rodar(outro, pedido({ anexos: [{ nome: "DOC01 SUBS SEM RESERVA.pdf", url: "https://orquestra.falso/doc1.pdf" }] }));
    const anexo = (outro.chamadas.find((c) => c.metodo === "POST" && c.caminho === "/v1/peticoes")!.corpo as Record<string, any>).peticaoDocumentos[1].documento;
    expect(anexo).toMatchObject({ nomeTipoDocumento: "ANEXO Substabelecimento sem Reserva de Poderes", idTipoDocumento: 13976 });
  });

  it("lista própria do tribunal sem nada que sirva: erro antes de subir, com a lista no detalhe", async () => {
    const tribunal = {
      ...TRIBUNAL,
      origemTipoDocumento: { id: 2 },
      tribunalTipoDocumentos: [
        { id: 50, codigo: "50", nomeDocumento: "Ata de Audiência", tipo: 1 },
        { id: 2, codigo: "2", nomeDocumento: "Contestação", tipo: 1 },
        { id: 3, codigo: "3", nomeDocumento: "Documento Diverso", tipo: 2 },
      ],
    };
    const portal = montarPortal({ tribunal });
    const { etapas, passos } = await rodar(portal, pedido());
    expect(etapas).toEqual(["erro"]);
    expect(passos[0].mensagem).toMatch(/^Nenhum tipo de documento do TRT3 serve para a peça .*2 tipos; origem 2\)\. A lista do tribunal ficou no detalhe/);
    expect(passos[0].detalhe?.listaDoTribunal).toEqual({
      tribunal: "TRT3",
      origem: 2,
      contagem: { "tipo 1 · sem funcionalidade": 2, "tipo 2 · sem funcionalidade": 1 },
      peca: ["Ata de Audiência", "Contestação"],
      anexos: ["Documento Diverso"],
    });
    expect(conta(portal.chamadas, "POST", `/v1/documentos/${DIGITOS}/upload/url`)).toBe(0);
    expect(conta(portal.chamadas, "POST", "/v1/peticoes")).toBe(0);
  });

  it("tribunal que pede formulário na petição: para no rascunho com o aviso", async () => {
    const tribunal = {
      ...TRIBUNAL,
      tribunalFuncionalidade: [
        { funcionalidades: { codigo: "PETICAO_INTERCORRENTE" }, tribunalFormularioFuncionalidades: [{ formularioDinamico: { descricao: "Dados do pagamento", estrutura: "{}" } }] },
      ],
    };
    const portal = montarPortal({ tribunal });
    const { etapas, passos } = await rodar(portal, pedido());
    expect(etapas).toEqual(["rascunho_criado", "rascunho"]);
    expect(passos[1].mensagem).toMatch(/"Dados do pagamento"/);
    expect(conta(portal.chamadas, "POST", "/v1/peticoes/protocolar")).toBe(0);
  });

  it("portal recusa o protocolo (400): erro com a mensagem dele; o rascunho fica lá", async () => {
    const portal = montarPortal({
      trocar: (_m, caminho) => (caminho === "/v1/peticoes/protocolar" ? { status: 400, corpo: { message: "O documento principal deve estar no formato PDF/A" } } : undefined),
    });
    const { etapas, passos } = await rodar(portal, pedido());
    expect(etapas).toEqual(["rascunho_criado", "erro"]);
    expect(passos[1].mensagem).toMatch(/recusou o protocolo \(400: O documento principal deve estar no formato PDF\/A\)\. O rascunho 98765 continua no portal/);
  });

  it("peça que não é PDF (ex.: página de login): erro antes de subir", async () => {
    const portal = montarPortal();
    const { etapas, passos } = await rodar(portal, pedido({ peca: { nome: "peca.pdf", url: "https://orquestra.falso/html.pdf" } }));
    expect(etapas).toEqual(["erro"]);
    expect(passos[0].mensagem).toMatch(/"peca.pdf" não é um PDF/);
    expect(conta(portal.chamadas, "POST", `/v1/documentos/${DIGITOS}/upload/url`)).toBe(0);
  });

  it("recibo que não vem: conta protocolada assim mesmo, sem o PDF", async () => {
    const portal = montarPortal({ trocar: (_m, caminho) => (caminho.endsWith("/recibo") ? { status: 500, corpo: null } : undefined) });
    const { linha, etapas, passos } = await rodar(portal, pedido());
    expect(etapas).toEqual(["rascunho_criado", "protocolada"]);
    expect(passos[1].recibo).toBeUndefined();
    expect(passos[1].numero).toBe(`petição ${ID} no Jus.br`);
    expect(linha).toMatch(/sem o recibo/);
    expect(conta(portal.chamadas, "GET", `/v1/peticoes/${ID}/recibo`)).toBe(4);
  });
});
