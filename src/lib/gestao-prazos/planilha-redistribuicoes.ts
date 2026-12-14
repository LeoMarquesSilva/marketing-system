import type { WorkBook, WorkSheet } from "xlsx-js-style";
import * as XLSX from "xlsx-js-style";
import { FONT, MESES, borda, faixa, fundo, serial } from "./planilha";
import { resolvida, rotuloDoStatus, type Orientacao, type Redistribuicao } from "./redistribuicoes";

/** Excel do mês no desenho da planilha "REDISTRIBUIÇÕES E ORIENTAÇÕES": uma aba por dia e os três quadros, um embaixo do outro. */

const AZUL = "4E95D9";
const VERMELHO = "FF0000";
const PRONTA = "DAF2D0";

interface Coluna<T> {
  rotulo: string;
  valor: (linha: T) => string | number;
}

const data = (iso: string | null) => (iso ? serial(iso) : "");
const SITUACAO: Record<Redistribuicao["vios"], string> = { pendente: "PENDENTE", enviado: "COM O ROBÔ", ok: "OK", erro: "ERRO", desfeita: "" };

const TROCAS: Coluna<Redistribuicao>[] = [
  { rotulo: "CI", valor: (r) => r.ci },
  { rotulo: "Data", valor: (r) => data(r.novaData ?? r.dataTarefa) },
  { rotulo: "Processo", valor: (r) => r.cnj ?? "" },
  { rotulo: "Área", valor: (r) => r.area ?? "" },
  { rotulo: "Tarefa Pai", valor: (r) => r.tarefa ?? "" },
  { rotulo: "Grupo", valor: (r) => r.carteira ?? "" },
  { rotulo: "Tipo Tarefa", valor: (r) => r.tipo },
  { rotulo: "Responsável", valor: (r) => r.responsavel },
  { rotulo: "Novo Responsável", valor: (r) => r.novoResponsavel ?? "" },
  { rotulo: "D-1", valor: (r) => data(r.protocolarEm) },
  { rotulo: "Vios", valor: (r) => SITUACAO[r.vios] },
];

const inicioDaOrientacao: Coluna<Orientacao>[] = [
  { rotulo: "CI", valor: (o) => o.ci },
  { rotulo: "Data", valor: (o) => data(o.dataTarefa) },
  { rotulo: "Processo", valor: (o) => o.cnj ?? "" },
  { rotulo: "Área", valor: (o) => o.area ?? "" },
  { rotulo: "Tarefa", valor: (o) => [o.tarefa, o.quadro === "24h" ? o.etapa : null].filter(Boolean).join(" - ") },
  { rotulo: "Grupo", valor: (o) => o.carteira ?? "" },
  { rotulo: "Responsável", valor: (o) => o.responsaveis.join(", ") },
  { rotulo: "Status", valor: (o) => rotuloDoStatus(o).toUpperCase() },
  { rotulo: "D-1", valor: (o) => data(o.protocolarEm) },
  { rotulo: "OBS", valor: (o) => o.observacao ?? "" },
];

const LARGURAS = [10, 12, 28, 22, 40, 28, 28, 34, 30, 14, 14];

function aba(trocas: Redistribuicao[], orientacoes: Orientacao[]): WorkSheet {
  const folha: WorkSheet = { "!merges": [], "!cols": LARGURAS.map((wch) => ({ wch })) };
  let linha = 0;

  function quadro<T>(titulo: string, colunas: Coluna<T>[], linhas: T[], pronta: (l: T) => boolean) {
    LARGURAS.forEach((_, c) => (folha[XLSX.utils.encode_cell({ r: linha, c })] = { t: "s", v: c ? "" : titulo, s: faixa(AZUL) }));
    folha["!merges"]!.push({ s: { r: linha, c: 0 }, e: { r: linha, c: LARGURAS.length - 1 } });
    linha++;
    colunas.forEach((coluna, c) => {
      folha[XLSX.utils.encode_cell({ r: linha, c })] = {
        t: "s",
        v: coluna.rotulo,
        s: {
          font: { name: FONT, sz: 11, bold: true, color: { rgb: "FFFFFF" } },
          fill: fundo(coluna.rotulo === "D-1" ? VERMELHO : AZUL),
          alignment: { horizontal: "center", vertical: "center", wrapText: true },
          border: borda,
        },
      };
    });
    linha++;
    for (const l of linhas) {
      const estilo = { font: { name: FONT, sz: 11 }, alignment: { horizontal: "center" as const, vertical: "center" as const, wrapText: true }, border: borda, ...(pronta(l) ? { fill: fundo(PRONTA) } : {}) };
      colunas.forEach((coluna, c) => {
        const v = coluna.valor(l);
        folha[XLSX.utils.encode_cell({ r: linha, c })] = typeof v === "number" ? { t: "n", v, z: "dd/mm/yyyy", s: estilo } : { t: "s", v, s: estilo };
      });
      linha++;
    }
    linha++;
  }

  quadro("REDISTRIBUIÇÕES", TROCAS, trocas, (r) => r.vios === "ok");
  quadro("CANCELAMENTOS / REAGENDAMENTOS / OBS", inicioDaOrientacao, orientacoes.filter((o) => o.quadro === "24h"), resolvida);
  quadro("REVISÕES", inicioDaOrientacao, orientacoes.filter((o) => o.quadro === "revisao"), resolvida);
  folha["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: linha, c: LARGURAS.length - 1 } });
  return folha;
}

export function planilhaDeRedistribuicoes(trocas: Redistribuicao[], orientacoes: Orientacao[]): WorkBook {
  const livro = XLSX.utils.book_new();
  const dias = [...new Set([...trocas, ...orientacoes].map((l) => l.dia))].sort();
  for (const dia of dias) {
    const doDia = aba(
      trocas.filter((r) => r.dia === dia),
      orientacoes.filter((o) => o.dia === dia)
    );
    XLSX.utils.book_append_sheet(livro, doDia, dia.slice(8, 10));
  }
  return livro;
}

export function baixarRedistribuicoesDoMes({ mes, redistribuicoes, orientacoes }: { mes: string; redistribuicoes: Redistribuicao[]; orientacoes: Orientacao[] }): void {
  if (!redistribuicoes.length && !orientacoes.length) throw new Error("Este mês ainda não tem nada para exportar.");
  const [ano, m] = mes.split("-");
  XLSX.writeFile(planilhaDeRedistribuicoes(redistribuicoes, orientacoes), `REDISTRIBUIÇÕES E ORIENTAÇÕES - ${MESES[Number(m) - 1]} ${ano}.xlsx`);
}
