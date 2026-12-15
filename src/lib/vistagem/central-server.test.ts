import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({ publicacao: null as Record<string, unknown> | null, atual: null as Record<string, unknown> | null, gravado: [] as Record<string, unknown>[] }));
const criarItemNaCentral = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("./sharepoint", () => ({ criarItemNaCentral }));
vi.mock("./bkp-sioe-server", () => ({ registrarNoBkpSemFalhar: async () => undefined }));
vi.mock("./fluxo-previsto-server", () => ({ carregarBaseDoFluxo: async () => null, comFluxoPrevisto: () => [] }));
vi.mock("./server", () => {
  const consulta = (dados: () => unknown) => {
    const item: Record<string, unknown> = {};
    for (const nome of ["eq", "is", "or", "select"]) item[nome] = () => item;
    item.maybeSingle = async () => ({ data: dados(), error: null });
    item.order = async () => ({ data: dados(), error: null });
    item.then = (ok: (valor: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok);
    return item;
  };
  const tarefa = {
    id: "t1", ordem: 1, tarefa_id: "796", etiqueta: "PROVIDENCIA", tarefa: "CIÊNCIA NF", data: "2099-01-05", data_fatal: null, dias_prazo: null,
    contagem_prazo: null, hora: null, hora_fim: null, responsavel: "Ligia Gilberti Lopes", revisor: null, observacao: null, fluxo_datas: [],
  };
  return {
    hojeEmSaoPaulo: () => "2026-12-15",
    falhou: (onde: string) => { throw new Error(onde); },
    admin: () => ({
      from: (tabela: string) => ({
        update: (campos: Record<string, unknown>) => {
          banco.gravado.push(campos);
          return consulta(() => banco.publicacao);
        },
        select: () => consulta(() => (tabela === "vistagem_agendamentos" ? [tarefa] : tabela === "users" ? { name: "Lucas Sebinel Miranda" } : banco.atual)),
      }),
    }),
  };
});

import { enviarParaCentral } from "./central-server";
import { linkDoItemNaCentral } from "./central";

const publicacao = {
  numero_processo: "4184585-17.2026.8.26.0000", processo_sufixo: null, numero_processo_original: "4184585-17.2026.8.26.0000", grupo_cliente: "Grupo AXPR", cliente: null,
  escritorio_responsavel: "Cível | Insolvência", area_processo: null, demanda_risco: false, teor: "Processo distribuído.", observacao_vistagem: null,
  publicacao_esocial: null, sugestao_triagem: null, vistado_por: "u1", revistado_por: null, data_publicacao: "2026-12-09", tribunal: "TJSP", djen_orgao: null, advogado_responsavel: null,
};

describe("publicação validada sem pasta", () => {
  beforeEach(() => {
    Object.assign(banco, { publicacao, atual: null, gravado: [] });
    criarItemNaCentral.mockReset().mockResolvedValue("65800");
  });

  it("vira item na Central do SharePoint, e não pedido na do Orquestra", async () => {
    expect(await enviarParaCentral("pub")).toEqual({ itemId: "65800", erro: null });
    expect(criarItemNaCentral).toHaveBeenCalledTimes(1);
    expect(criarItemNaCentral.mock.calls[0][0]).toMatchObject({ PROCESSO: "4184585-17.2026.8.26.0000", Status: "Pendente", Tipo_x0020_de_x0020_Agendamento_: "Abertura de Pasta Com Agendamentos" });
    expect(banco.gravado.at(-1)).toMatchObject({ central_item_id: "65800", central_erro: null });
    expect(linkDoItemNaCentral("65800")).toContain("sharepoint.com");
  });

  it("se o SharePoint recusar, o erro fica na publicação, sem item", async () => {
    criarItemNaCentral.mockRejectedValue(new Error("A Central do SharePoint recusou o item (503)"));
    expect(await enviarParaCentral("pub")).toEqual({ itemId: null, erro: "A Central do SharePoint recusou o item (503)" });
    expect(banco.gravado.at(-1)).toEqual({ central_erro: "A Central do SharePoint recusou o item (503)" });
  });

  it("a que já tem pedido, no SharePoint ou no Orquestra, não ganha outro", async () => {
    for (const item of ["65195", "pasta:25df0757"]) {
      Object.assign(banco, { publicacao: null, atual: { status: "abertura_pasta", central_item_id: item, central_erro: null } });
      expect(await enviarParaCentral("pub")).toEqual({ itemId: item, erro: null });
    }
    expect(criarItemNaCentral).not.toHaveBeenCalled();
  });
});
