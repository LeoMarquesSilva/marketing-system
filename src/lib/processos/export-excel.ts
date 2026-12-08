import "server-only";

import type { CellObject, CellStyle, WorkSheet } from "xlsx-js-style";
import * as XLSX from "xlsx-js-style";
import {
  COLUNAS_PEDIDOS,
  abasDaPlanilha,
  colunasDoPerfil,
  linhaDoPerfil,
  linhasDePedidos,
  resumoDaCarteira,
  type AbaDaPlanilha,
  type ColunaPlanilha,
  type ProcessoDaPlanilha,
  type ValorDaCelula,
} from "./planilha";

/**
 * Planilha de processos no padrão das exportações do sistema: título navy, cabeçalho por origem
 * (navy = já existe no VIOS, verde-água = informação nova), zebra e filtro.
 */

const FONT = "Calibri";
const NAVY = "04202F";
const TEAL = "47CDD0";
const WHITE = "FFFFFF";
const ZEBRA = "F4F7F8";
const BORDER = "D0D7DE";
const LINHA_TITULO = 0;
const LINHA_LEGENDA = 1;
const LINHA_CABECALHO = 2;
const PRIMEIRA_LINHA = 3;

const fina = (cor = BORDER) => ({ style: "thin" as const, color: { rgb: cor } });
const caixa = (cor = BORDER): CellStyle["border"] => ({ top: fina(cor), bottom: fina(cor), left: fina(cor), right: fina(cor) });

export const estiloTitulo: CellStyle = { font: { name: FONT, sz: 14, bold: true, color: { rgb: WHITE } }, fill: { patternType: "solid", fgColor: { rgb: NAVY } }, alignment: { vertical: "center" } };
export const estiloLegenda: CellStyle = { font: { name: FONT, sz: 10, color: { rgb: NAVY } }, fill: { patternType: "solid", fgColor: { rgb: "E8F8F8" } }, alignment: { vertical: "center" } };
export const cabecalho = (novo: boolean): CellStyle => ({
  font: { name: FONT, sz: 10, bold: true, color: { rgb: novo ? NAVY : WHITE } },
  fill: { patternType: "solid", fgColor: { rgb: novo ? TEAL : NAVY } },
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
  border: caixa(NAVY),
});
export const dado = (zebra: boolean): CellStyle => ({
  font: { name: FONT, sz: 10, color: { rgb: NAVY } },
  fill: zebra ? { patternType: "solid", fgColor: { rgb: ZEBRA } } : undefined,
  alignment: { vertical: "top", wrapText: true },
  border: caixa(),
});

const MOEDA = '"R$" #,##0.00';
const PERCENTUAL = '0"%"';

function celula(ws: WorkSheet, r: number, c: number, valor: ValorDaCelula, estilo: CellStyle, formato?: ColunaPlanilha["formato"]) {
  if (typeof valor === "number") {
    const z = formato === "moeda" ? MOEDA : formato === "percentual" ? PERCENTUAL : undefined;
    ws[XLSX.utils.encode_cell({ r, c })] = { t: "n", v: valor, s: estilo, ...(z ? { z } : {}) } as CellObject;
    return;
  }
  // O Excel aceita até 32.767 caracteres por célula; a síntese do VIOS às vezes passa de 15 mil.
  ws[XLSX.utils.encode_cell({ r, c })] = { t: "s", v: valor.slice(0, 32000), s: estilo } as CellObject;
}

const LARGAS = new Set([
  "sintese",
  "ultimo_andamento_texto",
  "executado_enderecos",
  "representantes",
  "corresponsaveis",
  "parte_ativa",
  "parte_passiva",
  "objeto",
  "decisoes_relevantes",
  "parecer_risco",
  "proximos_passos",
  "laudo_conclusao",
  "prescricao_detalhe",
  "observacoes_trabalhista",
  "tese",
  "obrigacao_discutida",
  "detalhe",
  "_pedidos_detalhe",
  "_afastamentos",
  "_faltando",
]);

/** Uma aba em tabela: título, legenda, cabeçalho colorido pela origem, zebra e filtro. */
export function montarTabela(titulo: string, legenda: string, colunas: ColunaPlanilha[], linhas: ValorDaCelula[][]): WorkSheet {
  const ws: WorkSheet = {};
  const ultima = colunas.length - 1;
  celula(ws, LINHA_TITULO, 0, titulo, estiloTitulo);
  celula(ws, LINHA_LEGENDA, 0, legenda, estiloLegenda);
  for (let c = 1; c <= ultima; c += 1) {
    celula(ws, LINHA_TITULO, c, "", estiloTitulo);
    celula(ws, LINHA_LEGENDA, c, "", estiloLegenda);
  }
  colunas.forEach((coluna, c) => celula(ws, LINHA_CABECALHO, c, coluna.rotulo, cabecalho(coluna.origem === "novo")));
  linhas.forEach((linha, i) => linha.forEach((valor, c) => celula(ws, PRIMEIRA_LINHA + i, c, valor, dado(i % 2 === 1), colunas[c]?.formato)));
  const ultimaLinha = PRIMEIRA_LINHA + Math.max(linhas.length, 1) - 1;
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: ultimaLinha, c: ultima } });
  ws["!merges"] = [
    { s: { r: LINHA_TITULO, c: 0 }, e: { r: LINHA_TITULO, c: Math.min(ultima, 12) } },
    { s: { r: LINHA_LEGENDA, c: 0 }, e: { r: LINHA_LEGENDA, c: Math.min(ultima, 12) } },
  ];
  ws["!cols"] = colunas.map((coluna) => ({ wch: LARGAS.has(coluna.chave) ? 48 : coluna.formato ? 16 : 22 }));
  ws["!rows"] = [{ hpt: 26 }, { hpt: 18 }, { hpt: 34 }];
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: LINHA_CABECALHO, c: 0 }, e: { r: ultimaLinha, c: ultima } }) };
  ws["!freeze"] = { xSplit: 1, ySplit: PRIMEIRA_LINHA };
  return ws;
}

const LEGENDA_ORIGEM = "Cabeçalho escuro: informação que já existe no VIOS · Cabeçalho verde-água: informação nova";

function montarAba(aba: AbaDaPlanilha, geradaEm: string): WorkSheet {
  const n = aba.processos.length;
  return montarTabela(
    `Processos — Bismarchi | Pires · ${aba.titulo}`,
    `Gerada em ${geradaEm} · ${n} processo${n === 1 ? "" : "s"} · ${LEGENDA_ORIGEM}`,
    colunasDoPerfil(aba.perfil),
    aba.processos.map((processo) => linhaDoPerfil(aba.perfil, processo))
  );
}

const estiloBloco: CellStyle = { font: { name: FONT, sz: 11, bold: true, color: { rgb: NAVY } }, border: { bottom: fina(TEAL) } };
const estiloTotal = (zebra: boolean): CellStyle => ({ ...dado(zebra), font: { name: FONT, sz: 10, bold: true, color: { rgb: NAVY } } });

/** A capa: o resumo da carteira em blocos, um abaixo do outro. */
function montarCapa(processos: ProcessoDaPlanilha[], geradaEm: string, abas: AbaDaPlanilha[]): WorkSheet {
  const ws: WorkSheet = {};
  const blocos = resumoDaCarteira(processos);
  const largura = Math.max(...blocos.map((bloco) => bloco.cabecalho.length), 4);
  const grupos = [...new Set(processos.map((processo) => String(processo.valores.grupo_cliente ?? "").trim()).filter(Boolean))];
  celula(ws, 0, 0, "Carteira de processos — Bismarchi | Pires", estiloTitulo);
  celula(
    ws,
    1,
    0,
    `Gerada em ${geradaEm} · ${processos.length} processo${processos.length === 1 ? "" : "s"}${grupos.length && grupos.length <= 3 ? ` · ${grupos.join(", ")}` : ""} · abas: ${abas.map((aba) => aba.nome).join(", ")}`,
    estiloLegenda
  );
  for (let c = 1; c < largura; c += 1) {
    celula(ws, 0, c, "", estiloTitulo);
    celula(ws, 1, c, "", estiloLegenda);
  }
  let r = 3;
  for (const bloco of blocos) {
    celula(ws, r, 0, bloco.titulo, estiloBloco);
    r += 1;
    bloco.cabecalho.forEach((rotulo, c) => celula(ws, r, c, rotulo, cabecalho(false)));
    r += 1;
    bloco.linhas.forEach((linha, i) => {
      const total = linha[0] === "Total";
      linha.forEach((valor, c) => celula(ws, r, c, valor, total ? estiloTotal(i % 2 === 1) : dado(i % 2 === 1), bloco.moeda?.includes(c) ? "moeda" : undefined));
      r += 1;
    });
    if (!bloco.linhas.length) {
      celula(ws, r, 0, "Nada a mostrar.", dado(false));
      r += 1;
    }
    r += 1;
  }
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(r, 3), c: largura - 1 } });
  ws["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: largura - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: largura - 1 } },
  ];
  ws["!cols"] = Array.from({ length: largura }, (_, c) => ({ wch: c === 0 ? 46 : 18 }));
  ws["!rows"] = [{ hpt: 26 }, { hpt: 18 }];
  return ws;
}

/**
 * A planilha da carteira: a Capa com o resumo, uma aba por área (cada área com todos os seus campos, o saneamento e o
 * que falta) e, se houver, os pedidos trabalhistas um por linha.
 */
export function montarPlanilhaDeProcessos(processos: ProcessoDaPlanilha[], agora: Date = new Date()): Buffer {
  const geradaEm = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(agora);
  const pedidos = linhasDePedidos(processos);
  const abas = abasDaPlanilha(processos, ["Capa", "Pedidos trabalhistas"]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, montarCapa(processos, geradaEm, abas), "Capa");
  for (const aba of abas) XLSX.utils.book_append_sheet(wb, montarAba(aba, geradaEm), aba.nome);
  if (pedidos.length) {
    XLSX.utils.book_append_sheet(
      wb,
      montarTabela("Pedidos trabalhistas — Bismarchi | Pires", `Gerada em ${geradaEm} · ${pedidos.length} pedido${pedidos.length === 1 ? "" : "s"} · um por linha, com o resultado em cada decisão`, COLUNAS_PEDIDOS, pedidos),
      "Pedidos trabalhistas"
    );
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
