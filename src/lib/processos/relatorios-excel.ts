import "server-only";

import type { CellObject, CellStyle, WorkSheet } from "xlsx-js-style";
import * as XLSX from "xlsx-js-style";
import { cabecalho, dado, estiloLegenda, estiloTitulo } from "./export-excel";
import { ABA_DO_RESUMO, type CelulaDaSaida, type DadosDoRelatorio, type FormatoDaSaida } from "./relatorios-dados";

/** O relatório da aba Relatórios em Excel: o Resumo e uma aba por grupo, por área ou uma só, no padrão das planilhas. */

const FORMATOS: Record<FormatoDaSaida, string> = { moeda: '"R$" #,##0.00', percentual: '0"%"', fracao: "0.0%" };
const PRIMEIRA_LINHA = 3;

function por(ws: WorkSheet, r: number, c: number, valor: CelulaDaSaida, estilo: CellStyle, formato?: FormatoDaSaida) {
  const endereco = XLSX.utils.encode_cell({ r, c });
  if (typeof valor === "number") {
    ws[endereco] = { t: "n", v: valor, s: { ...estilo, numFmt: formato ? FORMATOS[formato] : undefined, alignment: { ...estilo.alignment, horizontal: "right" } } } as CellObject;
    return;
  }
  // O Excel aceita até 32.767 caracteres por célula.
  ws[endereco] = { t: "s", v: (valor ?? "").slice(0, 32000), s: estilo } as CellObject;
}

function faixa(ws: WorkSheet, titulo: string, legenda: string, ultima: number) {
  por(ws, 0, 0, titulo, estiloTitulo);
  por(ws, 1, 0, legenda, estiloLegenda);
  for (let c = 1; c <= ultima; c += 1) {
    por(ws, 0, c, "", estiloTitulo);
    por(ws, 1, c, "", estiloLegenda);
  }
  ws["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(ultima, 1) } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: Math.max(ultima, 1) } },
  ];
}

function montarResumo(dados: DadosDoRelatorio): WorkSheet {
  const ws: WorkSheet = {};
  const ultima = dados.resumo.cabecalho.length - 1;
  faixa(ws, dados.titulo, dados.legenda, Math.max(ultima, 3));
  dados.resumo.cabecalho.forEach((rotulo, c) => por(ws, 2, c, rotulo, cabecalho(false)));
  dados.resumo.linhas.forEach((linha, i) => {
    const total = linha[0] === "Total";
    const estilo = dado(i % 2 === 1);
    linha.forEach((valor, c) => por(ws, PRIMEIRA_LINHA + i, c, valor, total ? { ...estilo, font: { ...estilo.font, bold: true } } : estilo, dados.resumo.moeda.includes(c) ? "moeda" : undefined));
  });
  const ultimaLinha = PRIMEIRA_LINHA + Math.max(dados.resumo.linhas.length, 1) - 1;
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: ultimaLinha, c: Math.max(ultima, 3) } });
  ws["!cols"] = [{ wch: 40 }, { wch: 12 }, ...dados.resumo.cabecalho.slice(2).map(() => ({ wch: 20 }))];
  ws["!rows"] = [{ hpt: 26 }, { hpt: 18 }, { hpt: 30 }];
  return ws;
}

function montarAba(dados: DadosDoRelatorio, titulo: string, linhas: CelulaDaSaida[][]): WorkSheet {
  const ws: WorkSheet = {};
  const ultima = dados.colunas.length - 1;
  faixa(ws, `${dados.titulo} · ${titulo}`, `${linhas.length} processo${linhas.length === 1 ? "" : "s"} · Cabeçalho escuro: informação que já existe no VIOS · verde-água: informação nova`, ultima);
  dados.colunas.forEach((coluna, c) => por(ws, 2, c, coluna.rotulo, cabecalho(coluna.novo)));
  linhas.forEach((linha, i) => linha.forEach((valor, c) => por(ws, PRIMEIRA_LINHA + i, c, valor, dado(i % 2 === 1), dados.colunas[c]?.formato)));
  const ultimaLinha = PRIMEIRA_LINHA + Math.max(linhas.length, 1) - 1;
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: ultimaLinha, c: Math.max(ultima, 1) } });
  ws["!cols"] = dados.colunas.map((coluna) => ({ wch: coluna.largura }));
  ws["!rows"] = [{ hpt: 26 }, { hpt: 18 }, { hpt: 34 }];
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 2, c: 0 }, e: { r: ultimaLinha, c: ultima } }) };
  return ws;
}

export function montarPlanilhaDoRelatorio(dados: DadosDoRelatorio): Buffer {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, montarResumo(dados), ABA_DO_RESUMO);
  for (const aba of dados.abas) XLSX.utils.book_append_sheet(wb, montarAba(dados, aba.titulo, aba.linhas), aba.nome);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
