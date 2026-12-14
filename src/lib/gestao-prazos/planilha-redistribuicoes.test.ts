import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx-js-style";
import { planilhaDeRedistribuicoes } from "./planilha-redistribuicoes";
import { paraOrientacao, paraRedistribuicao } from "./redistribuicoes";

const comum = { dia: "2026-12-14", cnj: "0000000-00.2026.8.26.0100", area: "Insolvência", carteira: "Grupo Teste", tarefa: "MEMORIAIS", data_tarefa: "2026-12-15", protocolar_em: "2026-12-16" };
const troca = paraRedistribuicao({ ...comum, id: "1", ci: "100", tipo: "ENVIAR", responsavel: "Pessoa Um", novo_responsavel: "Pessoa Dois", nova_data: "2026-12-16", vios: "ok", pedido_por: "Pessoa Três", criado_em: "2026-12-14T12:00:00Z" });
const orientacao = (dados: Record<string, unknown>) => paraOrientacao({ ...comum, id: "2", quadro: "24h", ci: "200", responsaveis: ["Pessoa Um"], vios_situacao: "Aberta", ...dados });

describe("planilhaDeRedistribuicoes", () => {
  it("uma aba por dia com os três quadros da planilha", () => {
    const livro = planilhaDeRedistribuicoes([troca], [orientacao({ status: "pendente_cliente", observacao: "cobrar" }), orientacao({ quadro: "revisao", ci: "300" }), orientacao({ dia: "2026-12-11" })]);
    expect(livro.SheetNames).toEqual(["11", "14"]);
    const linhas = XLSX.utils.sheet_to_json<string[]>(livro.Sheets["14"], { header: 1, raw: false, defval: "" });
    const depoisDe = (titulo: string, n: number) => linhas[linhas.findIndex((l) => l[0] === titulo) + n];
    expect(depoisDe("REDISTRIBUIÇÕES", 1).slice(6)).toEqual(["Tipo Tarefa", "Responsável", "Novo Responsável", "D-1", "Vios"]);
    expect(depoisDe("REDISTRIBUIÇÕES", 2)).toEqual(["100", "16/12/2026", comum.cnj, "Insolvência", "MEMORIAIS", "Grupo Teste", "ENVIAR", "Pessoa Um", "Pessoa Dois", "16/12/2026", "OK"]);
    expect(depoisDe("CANCELAMENTOS / REAGENDAMENTOS / OBS", 2).slice(6, 10)).toEqual(["Pessoa Um", "PENDENTE RETORNO DO CLIENTE", "16/12/2026", "cobrar"]);
    expect(depoisDe("REVISÕES", 2).slice(0, 8)).toEqual(["300", "15/12/2026", comum.cnj, "Insolvência", "MEMORIAIS", "Grupo Teste", "Pessoa Um", "DISPONÍVEL PARA REVISÃO"]);
  });
});
