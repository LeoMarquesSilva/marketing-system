import type { CellObject, CellStyle, WorkBook, WorkSheet } from "xlsx-js-style";
import * as XLSX from "xlsx-js-style";
import { emOrdem, rotuloReagendado, type PrazoDoDia, type Quadro } from "./tipos";

/**
 * Excel do mês no mesmo desenho da planilha "FATAIS e D-1": uma aba por dia ("01", "02"…), a faixa vermelha dos FATAIS, a
 * roxa do D-1, as colunas do jurídico em verde, as do VIOS em azul e a linha verde-clara quando o prazo foi protocolado.
 */

export const FONT = "Calibri";
const VERMELHO = "FF0000";
const ROXO = "782170";
const VERDE = "4EA72E";
const AZUL = "44B3E1";
const PROTOCOLADO = "DAF2D0";
const BORDA = "BFBFBF";

interface Coluna {
  rotulo: string;
  largura: number;
  juridico?: boolean;
  soFatal?: boolean;
  valor: (p: PrazoDoDia) => string | number;
  data?: boolean;
}

const simNao = (v: boolean | null) => (v === null ? "" : v ? "SIM" : "NÃO");
const comNota = (valor: string, nota: string | null) => [valor, nota ? `(${nota})` : ""].filter(Boolean).join(" ");

const COLUNAS: Coluna[] = [
  { rotulo: "Enviado", largura: 10, juridico: true, valor: (p) => simNao(p.enviado) },
  { rotulo: "Revisado", largura: 10, juridico: true, valor: (p) => simNao(p.revisado) },
  { rotulo: "Protocolado", largura: 12, juridico: true, valor: (p) => simNao(p.protocolado) },
  { rotulo: "Reagendado / Cancelado", largura: 30, juridico: true, valor: (p) => comNota(rotuloReagendado(p.reagendado).toUpperCase(), p.observacao) },
  { rotulo: "Responsável pela Revisão", largura: 28, juridico: true, valor: (p) => p.responsavelRevisao ?? "" },
  { rotulo: "COMPUTÁVEL COMO FATAL?", largura: 26, soFatal: true, valor: (p) => comNota(simNao(p.computavelFatal), p.computavelMotivo) },
  { rotulo: "DATA DA TAREFA PROTOC", largura: 14, data: true, valor: (p) => serial(p.dataTarefa) },
  { rotulo: "CI", largura: 10, valor: (p) => p.ci },
  { rotulo: "Responsável pelo Protocolo", largura: 34, valor: (p) => p.responsaveisProtocolo.join(", ") },
  { rotulo: "Carteira", largura: 28, valor: (p) => p.carteira ?? "" },
  { rotulo: "CNJ", largura: 28, valor: (p) => p.cnj ?? "" },
  { rotulo: "Tarefa", largura: 40, valor: (p) => p.tarefa ?? "" },
];

/** Dia do Excel (1 = 01/01/1900), sem fuso. */
export function serial(iso: string): number {
  return Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000) + 25_569;
}

const fina = { style: "thin" as const, color: { rgb: BORDA } };
export const borda: CellStyle["border"] = { top: fina, bottom: fina, left: fina, right: fina };
export const fundo = (rgb: string): CellStyle["fill"] => ({ patternType: "solid", fgColor: { rgb } });

export const faixa = (rgb: string): CellStyle => ({ font: { name: FONT, sz: 14, bold: true, color: { rgb: "FFFFFF" } }, fill: fundo(rgb), alignment: { horizontal: "center", vertical: "center" } });
const cabecalho = (c: Coluna): CellStyle => ({
  font: { name: FONT, sz: 11, bold: true, color: { rgb: "FFFFFF" } },
  fill: fundo(c.juridico ? VERDE : AZUL),
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
  border: borda,
});
const celula = (p: PrazoDoDia): CellStyle => ({
  font: { name: FONT, sz: 11 },
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
  border: borda,
  ...(p.protocolado ? { fill: fundo(PROTOCOLADO) } : {}),
});

function aba(prazos: PrazoDoDia[]): WorkSheet {
  const folha: WorkSheet = {};
  const mesclas: XLSX.Range[] = [];
  const alturas: XLSX.RowInfo[] = [];
  let linha = 0;
  const por = (coluna: number, conteudo: CellObject) => {
    folha[XLSX.utils.encode_cell({ r: linha, c: coluna })] = conteudo;
  };

  const quadro = (tipo: Quadro, titulo: string, cor: string) => {
    for (let c = 0; c < COLUNAS.length; c++) por(c, { t: "s", v: c === 0 ? titulo : "", s: faixa(cor) });
    mesclas.push({ s: { r: linha, c: 0 }, e: { r: linha, c: COLUNAS.length - 1 } });
    alturas[linha] = { hpt: 22 };
    linha++;
    // A coluna "Computável" só existe nos fatais; no D-1 fica vazia, para as colunas do VIOS ficarem alinhadas nos dois.
    COLUNAS.forEach((c, i) => por(i, { t: "s", v: c.soFatal && tipo === "d1" ? "" : c.rotulo, s: cabecalho(c) }));
    alturas[linha] = { hpt: 32 };
    linha++;
    for (const p of emOrdem(prazos.filter((x) => x.quadro === tipo))) {
      COLUNAS.forEach((c, i) => {
        const valor = c.soFatal && tipo === "d1" ? "" : c.valor(p);
        por(i, typeof valor === "number" ? { t: "n", v: valor, z: "dd/mm/yyyy", s: celula(p) } : { t: "s", v: valor, s: celula(p) });
      });
      linha++;
    }
  };

  quadro("fatal", "FATAIS", VERMELHO);
  linha++;
  quadro("d1", "D-1", ROXO);

  folha["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(linha - 1, 0), c: COLUNAS.length - 1 } });
  folha["!cols"] = COLUNAS.map((c) => ({ wch: c.largura }));
  folha["!rows"] = alturas;
  folha["!merges"] = mesclas;
  return folha;
}

export function planilhaDoMes(prazos: PrazoDoDia[]): WorkBook {
  const livro = XLSX.utils.book_new();
  for (const dia of [...new Set(prazos.map((p) => p.dia))].sort()) XLSX.utils.book_append_sheet(livro, aba(prazos.filter((p) => p.dia === dia)), dia.slice(8, 10));
  return livro;
}

export const MESES = ["JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];

/** "FATAIS e D-1 - DEZEMBRO 2026.xlsx", como o arquivo que a equipe criava todo mês. */
export function nomeDoArquivo(mes: string): string {
  const [ano, m] = mes.split("-");
  return `FATAIS e D-1 - ${MESES[Number(m) - 1]} ${ano}.xlsx`;
}

export function baixarPlanilhaDoMes(mes: string, prazos: PrazoDoDia[]): void {
  XLSX.writeFile(planilhaDoMes(prazos), nomeDoArquivo(mes));
}
