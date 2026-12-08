import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx-js-style";
import { planilhaDaPauta } from "./planilha-pauta";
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
  it("título, coluna DATA, linhas em ordem, filtro e o link clicável; sem o que é interno", () => {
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
    expect([texto(ws, 2, 0), texto(ws, 2, 5)]).toEqual(["DATA", "PARTE CONTRÁRIA"]);
    // Sem faixa mesclada por dia: a data é uma coluna de data de verdade, e o cabeçalho tem filtro (08/12/2026).
    expect(ws[XLSX.utils.encode_cell({ r: 3, c: 0 })]).toMatchObject({ t: "n", v: 46357, z: "[$-416]ddd dd/mm/yyyy" });
    expect([texto(ws, 3, 1), texto(ws, 3, 2)]).toEqual(["10:00", "Prévia (alinhamento)"]);
    expect(ws[XLSX.utils.encode_cell({ r: 3, c: 0 })]!.s).toMatchObject({ fill: { fgColor: { rgb: "E7F9A5" } } });
    expect([texto(ws, 4, 1), texto(ws, 4, 5), texto(ws, 4, 8)]).toEqual(["14:00", "Maria Souza Alves", "Ana Lima / Bruno Reis"]);
    expect(ws[XLSX.utils.encode_cell({ r: 4, c: 9 })]!.l?.Target).toBe("https://sala.exemplo/1");
    expect(ws[XLSX.utils.encode_cell({ r: 4, c: 4 })]!.l?.Target).toBe("https://pje.trt15.jus.br/consultaprocessual/detalhe-processo/0001111-22.2026.5.15.0001");
    expect(ws["!autofilter"]?.ref).toBe("A3:J5");
    expect((ws["!merges"] ?? []).every((m) => m.s.r < 3)).toBe(true);
    const tudo = Object.values(ws).map((celula) => String((celula as { v?: unknown })?.v ?? "")).join(" ");
    expect(tudo).not.toContain("nota interna");
  });

  it("parte contrária só do VIOS: sem ela, não usa as iniciais do tribunal", () => {
    const { livro } = planilhaDaPauta([aud({ parteContraria: null, reclamanteIniciais: "M. S. A." })], pessoas);
    expect(texto(livro.Sheets.Pauta!, 3, 5)).toBe("—");
  });
});

describe("Excel no modelo do cliente (08/12/2026)", () => {
  const celula = (ws: XLSX.WorkSheet, r: number, c: number) => ws[XLSX.utils.encode_cell({ r, c })];
  const gerar = () =>
    planilhaDaPauta(
      [
        aud({ inicio: "2026-12-08T13:00:00.000Z", tipo: "pericia", periciaTipo: "tecnica", tipoDescricao: "Perícia", modalidadeTribunal: "presencial", linkSala: null, naoComparecer: true }),
        aud({ inicio: "2026-12-09T11:40:00.000Z" }),
        aud({ inicio: "2026-12-09T12:00:00.000Z", tipo: "previa", origem: "outlook" }),
        aud({ inicio: "2026-12-10T17:00:00.000Z", tipo: "sessao", modalidadeTribunal: null, linkSala: null }),
      ],
      pessoas,
      new Date("2026-12-07T14:00:00.000Z"),
      { modelo: "cliente", periodo: { de: "2026-12-07", ate: "2026-12-18" }, cliente: "Empresa Exemplo" }
    );

  it("aba Pauta como a planilha da equipe: sem resumo, sem responsável e link da sala, sem prévia", () => {
    const { livro, nomeDoArquivo, audiencias } = gerar();
    expect(nomeDoArquivo).toBe("Pauta de Compromissos Trabalhista_Empresa Exemplo_07.12 a 18.12.2026.xlsx");
    expect(audiencias).toBe(3);
    expect(livro.SheetNames).toEqual(["Pauta", "Total"]);
    const ws = livro.Sheets.Pauta!;
    expect(texto(ws, 0, 0)).toBe("Pauta de Audiências · Bismarchi | Pires");
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((c) => texto(ws, 1, c))).toEqual(["DATA", "HORÁRIO", "EVENTO", "CLIENTE", "PROCESSO", "PARTE CONTRÁRIA", "LOCAL", "MODALIDADE"]);
    expect(celula(ws, 1, 8)).toBeUndefined();
    expect(celula(ws, 2, 0)).toMatchObject({ t: "n", v: 46364 });
    expect([1, 2, 3, 7].map((c) => texto(ws, 2, c))).toEqual(["10:00", "Perícia técnica", "Empresa Exemplo", "Presencial"]);
    // Dia novo: borda mais grossa em cima, no lugar da faixa.
    expect(celula(ws, 3, 0)).toMatchObject({ v: 46365, s: { border: { top: { style: "medium" } } } });
    expect(celula(ws, 2, 0)!.s).toMatchObject({ border: { top: { style: "thin" } } });
    expect(ws["!autofilter"]?.ref).toBe("A2:H5");
    const tudo = Object.values(ws).map((c) => String((c as { v?: unknown })?.v ?? "")).join(" ");
    for (const interno of ["Ana Lima", "Entrar na sala", "Prévia", "Não compareceremos", "nota interna", "Período:"]) expect(tudo).not.toContain(interno);
  });

  it("aba Total: uma linha por compromisso em que o cliente vai (sessão fora), data como data e filtro no cabeçalho", () => {
    const ws = gerar().livro.Sheets.Total!;
    expect([0, 1, 2, 3, 4, 5, 6].map((c) => texto(ws, 0, c))).toEqual(["Nro CNJ", "Data para conclusão", "Horário", "Reclamante", "Tarefa", "Grupo Cliente", "Modalidade"]);
    expect(celula(ws, 1, 1)).toMatchObject({ t: "n", v: 46364, z: "dd/mm/yyyy" });
    expect([0, 2, 3, 4, 5, 6].map((c) => texto(ws, 1, c))).toEqual(["0001111-22.2026.5.15.0001", "10:00", "Maria Souza Alves", "Perícia técnica", "Empresa Exemplo", "Presencial"]);
    expect([2, 4, 6].map((c) => texto(ws, 2, c))).toEqual(["08:40", "Instrução", "Online"]);
    expect(celula(ws, 3, 0)).toBeUndefined();
    expect(ws["!autofilter"]?.ref).toBe("A1:G3");
  });

  it("nome do arquivo sem cliente e com período em anos diferentes", () => {
    const { nomeDoArquivo } = planilhaDaPauta([aud({ grupoCliente: "Grupo Outra" }), aud({})], pessoas, new Date(), { modelo: "cliente", periodo: { de: "2026-12-28", ate: "2027-01-08" } });
    expect(nomeDoArquivo).toBe("Pauta de Compromissos Trabalhista_28.12.2026 a 08.01.2027.xlsx");
  });
});
