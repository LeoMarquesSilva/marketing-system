import type { CellObject, CellStyle, WorkBook, WorkSheet } from "xlsx-js-style";
import * as XLSX from "xlsx-js-style";
import { consultaProcessual } from "@/lib/vistagem/consulta-processual";
import { local } from "./agenda";
import { ROTULO_TIPO, type Audiencia, type PessoaPauta } from "./tipos";

/**
 * Excel da pauta para mandar ao cliente (30/11/2026), no padrão das exportações do sistema: título navy, cabeçalho,
 * uma faixa por dia, zebra, a prévia em amarelo-claro (como na tela) e o link da sala clicável (e o número do processo, que abre a consulta do tribunal). Fica de fora o que é
 * interno: observação, alertas, Ex-Cliente (é de outro cliente) e as canceladas (na remarcação, a metade antiga sai
 * cancelada e só confundiria quem recebe).
 */

const FONT = "Calibri";
const NAVY = "04202F";
const AZUL = "285F7A";
const FAIXA = "D9F2F3";
const ZEBRA = "F4F7F8";
const PREVIA = "E7F9A5";
const BORDA = "D0D7DE";
const CINZA = "8A99A6";
const BRANCO = "FFFFFF";
const LINK = "1F6FB2";

const fina = (cor = BORDA) => ({ style: "thin" as const, color: { rgb: cor } });
const caixa = (cor = BORDA): CellStyle["border"] => ({ top: fina(cor), bottom: fina(cor), left: fina(cor), right: fina(cor) });

const estiloTitulo: CellStyle = { font: { name: FONT, sz: 15, bold: true, color: { rgb: BRANCO } }, fill: { patternType: "solid", fgColor: { rgb: NAVY } }, alignment: { vertical: "center" } };
const estiloSubtitulo: CellStyle = { font: { name: FONT, sz: 10, color: { rgb: AZUL } }, fill: { patternType: "solid", fgColor: { rgb: "E8F8F8" } }, alignment: { vertical: "center" } };
const estiloCabecalho: CellStyle = {
  font: { name: FONT, sz: 10, bold: true, color: { rgb: BRANCO } },
  fill: { patternType: "solid", fgColor: { rgb: AZUL } },
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
  border: caixa(AZUL),
};
const estiloDia: CellStyle = {
  font: { name: FONT, sz: 11, bold: true, color: { rgb: NAVY } },
  fill: { patternType: "solid", fgColor: { rgb: FAIXA } },
  alignment: { vertical: "center" },
  border: { top: fina(AZUL), bottom: fina(AZUL) },
};

interface Coluna {
  rotulo: string;
  largura: number;
  centro?: boolean;
}

const COLUNAS: Coluna[] = [
  { rotulo: "HORÁRIO", largura: 9, centro: true },
  { rotulo: "EVENTO", largura: 16 },
  { rotulo: "CLIENTE", largura: 22 },
  { rotulo: "PROCESSO", largura: 27 },
  { rotulo: "PARTE CONTRÁRIA", largura: 30 },
  { rotulo: "LOCAL", largura: 30 },
  { rotulo: "MODALIDADE", largura: 12, centro: true },
  { rotulo: "RESPONSÁVEL", largura: 30 },
  { rotulo: "LINK DA SALA", largura: 15, centro: true },
];
const ULTIMA = COLUNAS.length - 1;
const COLUNA_PROCESSO = COLUNAS.findIndex((coluna) => coluna.rotulo === "PROCESSO");

const MODALIDADE: Record<string, string> = { presencial: "Presencial", video: "Online", hibrida: "Híbrida" };

export function nomeDoCliente(aud: Pick<Audiencia, "grupoCliente" | "cliente">): string {
  return aud.grupoCliente?.replace(/^grupo\s+/i, "") || aud.cliente || "—";
}

const dataCurta = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;

/** "SEGUNDA-FEIRA, 30/11/2026". */
export function diaDaFaixa(dia: string): string {
  const semana = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "America/Sao_Paulo" }).format(new Date(`${dia}T12:00:00-03:00`));
  return `${semana}, ${dataCurta(dia)}`.toUpperCase();
}

function responsavel(aud: Audiencia, pessoas: Map<string, PessoaPauta>): string {
  if (aud.naoComparecer) return "Não compareceremos (BP)";
  const nome = (id: string | null) => (id ? pessoas.get(id)?.nomeCurto ?? null : null);
  const correspondente = aud.correspondente?.trim();
  const titular = correspondente ? `${correspondente} (correspondente)` : nome(aud.titularId);
  return [titular, nome(aud.backupId)].filter(Boolean).join(" / ") || "A definir";
}

function evento(aud: Audiencia): string {
  const rotulo = aud.tipo === "previa" ? "Prévia (alinhamento)" : ROTULO_TIPO[aud.tipo];
  return aud.situacao === "cancelada" ? `${rotulo} · CANCELADA` : rotulo;
}

function lugar(aud: Audiencia): string {
  if (aud.tipo === "previa") return "Reunião com o cliente (Teams)";
  return [aud.orgao, aud.sala].filter(Boolean).join(" · ") || "—";
}

function modalidade(aud: Audiencia): string {
  const valor = aud.modalidadeTribunal === "hibrida" && aud.modalidadeEquipe ? aud.modalidadeEquipe : aud.modalidadeTribunal;
  return valor ? MODALIDADE[valor] ?? "—" : "—";
}

/** Linhas que o texto ocupa na largura da coluna (o Excel não ajusta a altura sozinho ao abrir). */
const linhasDoTexto = (texto: string, largura: number) => Math.max(1, Math.ceil(texto.length / Math.max(largura - 2, 1)));

export interface PlanilhaDaPauta {
  livro: WorkBook;
  nomeDoArquivo: string;
  audiencias: number;
}

/** Monta o Excel com as audiências da tela (já filtradas), em ordem de dia e hora. */
export function planilhaDaPauta(audiencias: Audiencia[], pessoas: Map<string, PessoaPauta>, agora = new Date()): PlanilhaDaPauta {
  const auds = audiencias.filter((a) => !a.exCliente && a.situacao === "designada").sort((x, y) => Date.parse(x.inicio) - Date.parse(y.inicio));
  const ws: WorkSheet = {};
  const merges: NonNullable<WorkSheet["!merges"]> = [];
  const alturas: { hpt: number }[] = [];
  const por = (r: number, c: number, celula: CellObject) => {
    ws[XLSX.utils.encode_cell({ r, c })] = celula;
  };
  const linhaInteira = (r: number, texto: string, estilo: CellStyle, altura: number) => {
    por(r, 0, { t: "s", v: texto, s: estilo });
    for (let c = 1; c <= ULTIMA; c += 1) por(r, c, { t: "s", v: "", s: estilo });
    merges.push({ s: { r, c: 0 }, e: { r, c: ULTIMA } });
    alturas[r] = { hpt: altura };
  };

  const dias = [...new Set(auds.map((a) => local(a.inicio).dia))];
  const clientes = [...new Set(auds.map(nomeDoCliente))];
  const geradaEm = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(agora);
  const periodo = dias.length ? (dias.length === 1 ? dataCurta(dias[0]!) : `${dataCurta(dias[0]!)} a ${dataCurta(dias[dias.length - 1]!)}`) : "—";
  const quantas = auds.filter((a) => a.situacao !== "cancelada").length;

  linhaInteira(0, "Pauta de Audiências · Bismarchi | Pires", estiloTitulo, 30);
  linhaInteira(
    1,
    [clientes.length === 1 ? `Cliente: ${clientes[0]}` : null, `Período: ${periodo}`, `${quantas} ${quantas === 1 ? "compromisso" : "compromissos"}`, `Gerada em ${geradaEm}`]
      .filter(Boolean)
      .join("   ·   "),
    estiloSubtitulo,
    20
  );
  COLUNAS.forEach((coluna, c) => por(2, c, { t: "s", v: coluna.rotulo, s: estiloCabecalho }));
  alturas[2] = { hpt: 24 };

  let r = 3;
  for (const dia of dias) {
    const doDia = auds.filter((a) => local(a.inicio).dia === dia);
    const ativos = doDia.filter((a) => a.situacao !== "cancelada").length;
    linhaInteira(r, `${diaDaFaixa(dia)}   ·   ${ativos} ${ativos === 1 ? "compromisso" : "compromissos"}`, estiloDia, 22);
    r += 1;
    doDia.forEach((aud, i) => {
      const cancelada = aud.situacao === "cancelada";
      const fundo = aud.tipo === "previa" && !cancelada ? PREVIA : i % 2 === 1 ? ZEBRA : null;
      const base = (coluna: Coluna, extra: Partial<CellStyle> = {}): CellStyle => ({
        font: { name: FONT, sz: 10, color: { rgb: cancelada ? CINZA : NAVY }, strike: cancelada, ...(extra.font ?? {}) },
        fill: fundo ? { patternType: "solid", fgColor: { rgb: fundo } } : undefined,
        alignment: { vertical: "center", wrapText: true, horizontal: coluna.centro ? "center" : "left" },
        border: caixa(),
      });
      const valores = [
        local(aud.inicio).hora === "00:00" ? "—" : local(aud.inicio).hora,
        evento(aud),
        nomeDoCliente(aud),
        aud.cnj,
        aud.parteContraria ?? "—",
        lugar(aud),
        modalidade(aud),
        responsavel(aud, pessoas),
      ];
      // O número abre o processo na consulta pública do tribunal (só onde o endereço já leva ao processo).
      const consulta = consultaProcessual(aud.tribunal, aud.cnj);
      const processoNoTribunal = consulta && !consulta.copiar && !cancelada ? consulta : null;
      valores.forEach((valor, c) => {
        const coluna = COLUNAS[c]!;
        if (c === COLUNA_PROCESSO && processoNoTribunal) {
          por(r, c, {
            t: "s",
            v: valor,
            l: { Target: processoNoTribunal.url, Tooltip: `Abrir o processo ${processoNoTribunal.onde}` },
            s: base(coluna, { font: { name: FONT, sz: 10, color: { rgb: LINK }, underline: true } }),
          });
          return;
        }
        const negrito = c === 0 || c === 1;
        por(r, c, { t: "s", v: valor, s: base(coluna, negrito ? { font: { name: FONT, sz: 10, bold: true, color: { rgb: cancelada ? CINZA : NAVY }, strike: cancelada } } : {}) });
      });
      const coluna = COLUNAS[ULTIMA]!;
      if (aud.linkSala && !cancelada)
        por(r, ULTIMA, {
          t: "s",
          v: "Entrar na sala",
          l: { Target: aud.linkSala, Tooltip: aud.linkSala },
          s: base(coluna, { font: { name: FONT, sz: 10, color: { rgb: LINK }, underline: true } }),
        });
      else por(r, ULTIMA, { t: "s", v: "—", s: base(coluna) });
      const linhas = Math.max(...valores.map((valor, c) => linhasDoTexto(valor, COLUNAS[c]!.largura)));
      alturas[r] = { hpt: Math.max(20, 13 * linhas + 7) };
      r += 1;
    });
  }
  if (!dias.length) {
    linhaInteira(r, "Nenhuma audiência no período escolhido.", { ...estiloSubtitulo, fill: undefined }, 22);
    r += 1;
  }

  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: r - 1, c: ULTIMA } });
  ws["!merges"] = merges;
  ws["!cols"] = COLUNAS.map((coluna) => ({ wch: coluna.largura }));
  ws["!rows"] = alturas;
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, ws, "Pauta");

  const sufixoDoCliente =
    clientes.length === 1
      ? `-${clientes[0]!
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")}`
      : "";
  const periodoNoNome = dias.length ? (dias.length === 1 ? dias[0] : `${dias[0]}-a-${dias[dias.length - 1]}`) : "vazia";
  return { livro, nomeDoArquivo: `pauta-de-audiencias${sufixoDoCliente}-${periodoNoNome}.xlsx`, audiencias: auds.length };
}

/** No navegador: monta e baixa o arquivo. */
export function baixarPlanilhaDaPauta(audiencias: Audiencia[], pessoas: Map<string, PessoaPauta>): void {
  const { livro, nomeDoArquivo } = planilhaDaPauta(audiencias, pessoas);
  XLSX.writeFile(livro, nomeDoArquivo);
}
