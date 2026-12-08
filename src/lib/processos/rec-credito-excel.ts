import "server-only";

import type { CellObject, CellStyle, WorkSheet } from "xlsx-js-style";
import * as XLSX from "xlsx-js-style";
import { cabecalho, dado, estiloLegenda, estiloTitulo } from "./export-excel";
import type { LinhaCarteira } from "./rec-credito";
import { COLUNAS_DA_CARTEIRA as COLUNAS } from "./rec-credito-colunas";

/** Planilha da carteira de Recuperação de Crédito: uma linha por processo, valores como número. */

const FORMATO = { real: '"R$" #,##0.00', percentual: "0.0%" };

export function montarPlanilhaDaCarteira(linhas: LinhaCarteira[], indicesAte: string | null, agora: Date = new Date()): Buffer {
  const ws: WorkSheet = {};
  const ultima = COLUNAS.length - 1;
  const geradaEm = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(agora);
  const indices = indicesAte ? `índices do TJSP até ${indicesAte.slice(5, 7)}/${indicesAte.slice(0, 4)}` : "sem índices do TJSP";
  const por = (r: number, c: number, item: CellObject) => {
    ws[XLSX.utils.encode_cell({ r, c })] = item;
  };
  por(0, 0, { t: "s", v: "Carteira de Recuperação de Crédito — Bismarchi | Pires", s: estiloTitulo });
  por(1, 0, {
    t: "s",
    v: `Gerada em ${geradaEm} · ${linhas.length} processo${linhas.length === 1 ? "" : "s"} · Atualização pela Tabela Prática do TJSP (Lei 14.905/2024), juros de 1% a.m. até 27/08/2024 e taxa legal depois · ${indices} · Saving = valor recuperado ÷ valor atualizado`,
    s: estiloLegenda,
  });
  for (let c = 1; c <= ultima; c += 1) {
    por(0, c, { t: "s", v: "", s: estiloTitulo });
    por(1, c, { t: "s", v: "", s: estiloLegenda });
  }
  COLUNAS.forEach((coluna, c) => por(2, c, { t: "s", v: coluna.rotulo, s: cabecalho(false) }));
  linhas.forEach((linha, i) => {
    const estilo = dado(i % 2 === 1);
    COLUNAS.forEach((coluna, c) => {
      const valor = coluna.valor(linha);
      if (typeof valor === "number") {
        const s: CellStyle = { ...estilo, numFmt: coluna.formato ? FORMATO[coluna.formato] : undefined, alignment: { ...estilo.alignment, horizontal: "right" } };
        por(3 + i, c, { t: "n", v: valor, s });
      } else por(3 + i, c, { t: "s", v: (valor ?? "").slice(0, 32000), s: estilo });
    });
  });
  const ultimaLinha = 3 + Math.max(linhas.length, 1) - 1;
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: ultimaLinha, c: ultima } });
  ws["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: ultima } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: ultima } },
  ];
  ws["!cols"] = COLUNAS.map((coluna) => ({ wch: coluna.largura }));
  ws["!rows"] = [{ hpt: 26 }, { hpt: 18 }, { hpt: 34 }];
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 2, c: 0 }, e: { r: ultimaLinha, c: ultima } }) };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Carteira");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
