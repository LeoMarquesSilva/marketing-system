import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx-js-style";
import { diaDaFaixa, planilhaDaPauta } from "./planilha-pauta";
import type { Audiencia, PessoaPauta } from "./tipos";

const pessoa = (id: string, nomeCurto: string): PessoaPauta => ({ id, nomeVios: nomeCurto, nomeCurto, sigla: null, userId: null, email: null, whatsapp: null, cargo: null, fazAudiencia: true, coordenacao: false, ativo: true });
const pessoas = new Map([pessoa("a", "Ana Lima"), pessoa("b", "Bruno Reis")].map((p) => [p.id, p]));

let seq = 0;
const aud = (p: Partial<Audiencia>): Audiencia => ({
  id: `x${++seq}`, chave: `pje:${seq}`, origem: "pje", tribunal: "TRT15", cnj: "0001111-22.2026.5.15.0001", inicio: "2026-12-01T13:00:00.000Z", fim: null,
  tipo: "instrucao", tipoDescricao: "Instrução por videoconferência", ritoSumarissimo: false, modalidadeTribunal: "video", modalidadeEquipe: null,
  orgao: "CON1 - Campinas", sala: null, juizoDigital: null, situacao: "designada", linkSala: "https://sala.exemplo/1", linkFonte: "pje", linkFonteData: null,
  linkAnterior: null, cliente: "Empresa Exemplo Ltda", grupoCliente: "Grupo Empresa Exemplo", ciProcesso: null, reclamanteIniciais: "M. S. A.", parteContraria: "Maria Souza Alves",
  titularId: "a", backupId: "b", substituiId: null, mudancas: [], mudancaConferidaEm: null, viosInicio: null, viosSituacao: null, viosTarefaCi: null, viosConferidoEm: null,
  djenConferidoEm: null, djenData: null, djenInicio: null, djenModalidade: null, correspondente: null, observacao: "nota interna", exCliente: false, naoComparecer: false, periciaTipo: null,
  lidaEm: "2026-11-30T12:00:00.000Z", ...p,
});

const texto = (ws: XLSX.WorkSheet, r: number, c: number) => String(ws[XLSX.utils.encode_cell({ r, c })]?.v ?? "");

describe("Excel da pauta para o cliente", () => {
  it("título, faixa do dia, linhas em ordem e o link clicável; sem o que é interno", () => {
    const { livro, nomeDoArquivo, audiencias } = planilhaDaPauta(
      [
        aud({ inicio: "2026-12-01T17:00:00.000Z" }),
        aud({ inicio: "2026-12-01T13:00:00.000Z", tipo: "previa", origem: "outlook" }),
        aud({ situacao: "cancelada" }),
        aud({ exCliente: true }),
      ],
      pessoas,
      new Date("2026-11-30T14:00:00.000Z")
    );
    const ws = livro.Sheets.Pauta!;
    expect(audiencias).toBe(2);
    expect(nomeDoArquivo).toBe("pauta-de-audiencias-empresa-exemplo-2026-12-01.xlsx");
    expect(texto(ws, 0, 0)).toContain("Pauta de Audiências");
    expect(texto(ws, 1, 0)).toContain("Cliente: Empresa Exemplo");
    expect(texto(ws, 2, 4)).toBe("PARTE CONTRÁRIA");
    expect(texto(ws, 3, 0)).toBe(`${diaDaFaixa("2026-12-01")}   ·   2 compromissos`);
    expect([texto(ws, 4, 0), texto(ws, 4, 1)]).toEqual(["10:00", "Prévia (alinhamento)"]);
    expect(ws[XLSX.utils.encode_cell({ r: 4, c: 0 })]!.s).toMatchObject({ fill: { fgColor: { rgb: "E7F9A5" } } });
    expect([texto(ws, 5, 0), texto(ws, 5, 4), texto(ws, 5, 7)]).toEqual(["14:00", "Maria Souza Alves", "Ana Lima / Bruno Reis"]);
    expect(ws[XLSX.utils.encode_cell({ r: 5, c: 8 })]!.l?.Target).toBe("https://sala.exemplo/1");
    expect(ws[XLSX.utils.encode_cell({ r: 5, c: 3 })]!.l?.Target).toBe("https://pje.trt15.jus.br/consultaprocessual/detalhe-processo/0001111-22.2026.5.15.0001");
    const tudo = Object.values(ws).map((celula) => String((celula as { v?: unknown })?.v ?? "")).join(" ");
    expect(tudo).not.toContain("nota interna");
  });

  it("parte contrária só do VIOS: sem ela, não usa as iniciais do tribunal", () => {
    const { livro } = planilhaDaPauta([aud({ parteContraria: null, reclamanteIniciais: "M. S. A." })], pessoas);
    expect(texto(livro.Sheets.Pauta!, 4, 4)).toBe("—");
  });

  it("dia da faixa por extenso", () => {
    expect(diaDaFaixa("2026-11-30")).toBe("SEGUNDA-FEIRA, 30/11/2026");
  });
});
