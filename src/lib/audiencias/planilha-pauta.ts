import type { CellObject, CellStyle, WorkBook, WorkSheet } from "xlsx-js-style";
import * as XLSX from "xlsx-js-style";
import { consultaProcessual } from "@/lib/vistagem/consulta-processual";
import { local } from "./agenda";
import { doModelo, entraNoTotal, nomeDoCliente, type ModeloDaExportacao } from "./exportacao";
import { rotuloDoCompromisso, type Audiencia, type PessoaPauta } from "./tipos";

/**
 * Excel da pauta (30/11/2026), no padrão das exportações do sistema: título navy, cabeçalho, zebra, a prévia em
 * amarelo-claro (como na tela) e o número do processo clicável (abre a consulta do tribunal). O dia é a coluna DATA,
 * uma data de verdade, e o cabeçalho tem filtro (08/12/2026: a faixa mesclada por dia impedia filtrar e ordenar); uma
 * borda mais grossa separa os dias. Fica de fora
 * o que é interno: observação, alertas, Ex-Cliente (é de outro cliente) e as canceladas (na remarcação, a metade
 * antiga sai cancelada e só confundiria quem recebe).
 *
 * Dois modelos (08/12/2026):
 * - "cliente": o que a equipe manda ao cliente, como a planilha da Pague Menos de 07 a 18/12/2026. Aba "Pauta" sem a
 *   linha de resumo e sem responsável e link da sala, e aba "Total" com uma linha por compromisso em que o cliente vai
 *   (sem sessão e julgamento). A prévia fica de fora: é a reunião de alinhamento com o próprio cliente.
 * - "interno": como era, com a linha de resumo, o responsável e o link da sala.
 */

const FONT = "Calibri";
const NAVY = "04202F";
const AZUL = "285F7A";
const ZEBRA = "F4F7F8";
const PREVIA = "E7F9A5";
const BORDA = "D0D7DE";
const CINZA = "8A99A6";
const BRANCO = "FFFFFF";
const LINK = "1F6FB2";
/** O cabeçalho da aba Total, no azul-marinho da planilha que a equipe manda ao cliente. */
const CABECALHO_TOTAL = "10253F";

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
/** "ter 08/12/2026", com o dia da semana em português em qualquer Excel; o filtro agrupa por ano, mês e dia. */
const FORMATO_DATA = "[$-416]ddd dd/mm/yyyy";

type Rotulo = "DATA" | "HORÁRIO" | "EVENTO" | "CLIENTE" | "PROCESSO" | "PARTE CONTRÁRIA" | "LOCAL" | "MODALIDADE" | "RESPONSÁVEL" | "LINK DA SALA";

interface Coluna {
  rotulo: Rotulo;
  largura: number;
  centro?: boolean;
  /** Só no modelo interno: quem vai e o link da sala não vão ao cliente. */
  interna?: boolean;
}

const COLUNAS: Coluna[] = [
  { rotulo: "DATA", largura: 15, centro: true },
  { rotulo: "HORÁRIO", largura: 12, centro: true },
  { rotulo: "EVENTO", largura: 16 },
  { rotulo: "CLIENTE", largura: 22 },
  { rotulo: "PROCESSO", largura: 27 },
  { rotulo: "PARTE CONTRÁRIA", largura: 30 },
  { rotulo: "LOCAL", largura: 30 },
  { rotulo: "MODALIDADE", largura: 15, centro: true },
  { rotulo: "RESPONSÁVEL", largura: 30, interna: true },
  { rotulo: "LINK DA SALA", largura: 17, centro: true, interna: true },
];

/** A aba Total do modelo do cliente: as colunas e os nomes da planilha que a equipe já mandava. */
const COLUNAS_TOTAL = ["Nro CNJ", "Data para conclusão", "Horário", "Reclamante", "Tarefa", "Grupo Cliente", "Modalidade"] as const;
const LARGURA_TOTAL = 25;

const MODALIDADE: Record<string, string> = { presencial: "Presencial", video: "Online", hibrida: "Híbrida" };

export { nomeDoCliente };
export type { ModeloDaExportacao };

const dataCurta = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;

function responsavel(aud: Audiencia, pessoas: Map<string, PessoaPauta>): string {
  if (aud.naoComparecer) return "Não compareceremos (BP)";
  const nome = (id: string | null) => (id ? pessoas.get(id)?.nomeCurto ?? null : null);
  const correspondente = aud.correspondente?.trim();
  const titular = correspondente ? `${correspondente} (correspondente)` : nome(aud.titularId);
  return [titular, nome(aud.backupId)].filter(Boolean).join(" / ") || "A definir";
}

function evento(aud: Audiencia): string {
  const rotulo = aud.tipo === "previa" ? "Prévia (alinhamento)" : rotuloDoCompromisso(aud);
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

const horaDa = (aud: Audiencia) => (local(aud.inicio).hora === "00:00" ? "—" : local(aud.inicio).hora);

/** O dia como data do Excel (número de série), para a coluna de data filtrar e ordenar como data. */
const serialDoDia = (dia: string) => Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10))) / 86_400_000 + 25_569;

/** Linhas que o texto ocupa na largura da coluna (o Excel não ajusta a altura sozinho ao abrir). */
const linhasDoTexto = (texto: string, largura: number) => Math.max(1, Math.ceil(texto.length / Math.max(largura - 2, 1)));

/** "07.12 a 18.12.2026" (o período escolhido, como no nome da planilha que a equipe manda). */
export function periodoNoNome(de: string, ate: string): string {
  const ddmm = (dia: string) => `${dia.slice(8, 10)}.${dia.slice(5, 7)}`;
  if (de === ate) return `${ddmm(de)}.${de.slice(0, 4)}`;
  if (de.slice(0, 4) === ate.slice(0, 4)) return `${ddmm(de)} a ${ddmm(ate)}.${ate.slice(0, 4)}`;
  return `${ddmm(de)}.${de.slice(0, 4)} a ${ddmm(ate)}.${ate.slice(0, 4)}`;
}

export interface OpcoesDaPlanilha {
  /** "interno" (padrão): como era; "cliente": o modelo para mandar ao cliente, com a aba Total. */
  modelo?: ModeloDaExportacao;
  /** O período escolhido (AAAA-MM-DD, inclusive), para o nome do arquivo; sem ele, o primeiro e o último dia. */
  periodo?: { de: string; ate: string };
  /** O grupo cliente escolhido; sem ele, o nome sai quando só há um cliente nas linhas. */
  cliente?: string;
}

export interface PlanilhaDaPauta {
  livro: WorkBook;
  nomeDoArquivo: string;
  audiencias: number;
}

/** A aba Total do modelo do cliente: uma linha por compromisso, com filtro no cabeçalho. */
function abaTotal(auds: Audiencia[]): WorkSheet {
  const ws: WorkSheet = {};
  const por = (r: number, c: number, celula: CellObject) => {
    ws[XLSX.utils.encode_cell({ r, c })] = celula;
  };
  const cabecalho: CellStyle = {
    font: { name: FONT, sz: 11, bold: true, color: { rgb: BRANCO } },
    fill: { patternType: "solid", fgColor: { rgb: CABECALHO_TOTAL } },
    alignment: { horizontal: "center", vertical: "center", wrapText: true },
    border: caixa(CABECALHO_TOTAL),
  };
  COLUNAS_TOTAL.forEach((rotulo, c) => por(0, c, { t: "s", v: rotulo, s: cabecalho }));
  const alturas: { hpt: number }[] = [{ hpt: 25 }];
  auds.forEach((aud, i) => {
    const r = i + 1;
    const estilo: CellStyle = {
      font: { name: FONT, sz: 11 },
      fill: i % 2 === 1 ? { patternType: "solid", fgColor: { rgb: ZEBRA } } : undefined,
      alignment: { horizontal: "center", vertical: "center", wrapText: true },
      border: caixa(),
    };
    const { dia } = local(aud.inicio);
    const reclamante = aud.parteContraria ?? "—";
    por(r, 0, { t: "s", v: aud.cnj, s: estilo });
    por(r, 1, { t: "n", v: serialDoDia(dia), z: "dd/mm/yyyy", s: { ...estilo, numFmt: "dd/mm/yyyy" } });
    por(r, 2, { t: "s", v: horaDa(aud), s: estilo });
    por(r, 3, { t: "s", v: reclamante, s: estilo });
    por(r, 4, { t: "s", v: rotuloDoCompromisso(aud), s: estilo });
    por(r, 5, { t: "s", v: nomeDoCliente(aud), s: estilo });
    por(r, 6, { t: "s", v: modalidade(aud), s: estilo });
    alturas[r] = { hpt: Math.max(25, 15 * linhasDoTexto(reclamante, LARGURA_TOTAL) + 8) };
  });
  const ultima = COLUNAS_TOTAL.length - 1;
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(auds.length, 1), c: ultima } });
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(auds.length, 1), c: ultima } }) };
  ws["!cols"] = COLUNAS_TOTAL.map(() => ({ wch: LARGURA_TOTAL }));
  ws["!rows"] = alturas;
  return ws;
}

/** Monta o Excel com as audiências da tela (já filtradas), em ordem de dia e hora. */
export function planilhaDaPauta(audiencias: Audiencia[], pessoas: Map<string, PessoaPauta>, agora = new Date(), opcoes: OpcoesDaPlanilha = {}): PlanilhaDaPauta {
  const modelo = opcoes.modelo ?? "interno";
  const paraOCliente = modelo === "cliente";
  const auds = doModelo(audiencias, modelo)
    .filter((a) => !a.exCliente && a.situacao === "designada")
    .sort((x, y) => Date.parse(x.inicio) - Date.parse(y.inicio));
  const colunas = paraOCliente ? COLUNAS.filter((coluna) => !coluna.interna) : COLUNAS;
  const ultima = colunas.length - 1;
  const ws: WorkSheet = {};
  const merges: NonNullable<WorkSheet["!merges"]> = [];
  const alturas: { hpt: number }[] = [];
  const por = (r: number, c: number, celula: CellObject) => {
    ws[XLSX.utils.encode_cell({ r, c })] = celula;
  };
  const linhaInteira = (r: number, texto: string, estilo: CellStyle, altura: number) => {
    por(r, 0, { t: "s", v: texto, s: estilo });
    for (let c = 1; c <= ultima; c += 1) por(r, c, { t: "s", v: "", s: estilo });
    merges.push({ s: { r, c: 0 }, e: { r, c: ultima } });
    alturas[r] = { hpt: altura };
  };

  const dias = [...new Set(auds.map((a) => local(a.inicio).dia))];
  const clientes = [...new Set(auds.map(nomeDoCliente))];
  const cliente = opcoes.cliente || (clientes.length === 1 ? clientes[0]! : null);
  const geradaEm = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(agora);
  const periodo = dias.length ? (dias.length === 1 ? dataCurta(dias[0]!) : `${dataCurta(dias[0]!)} a ${dataCurta(dias[dias.length - 1]!)}`) : "—";
  const quantas = auds.filter((a) => a.situacao !== "cancelada").length;

  let r = 0;
  linhaInteira(r++, "Pauta de Audiências · Bismarchi | Pires", estiloTitulo, 30);
  // O resumo (cliente, período, quantos, quando) é do modelo interno; a planilha que vai ao cliente não tem.
  if (!paraOCliente)
    linhaInteira(
      r++,
      [cliente ? `Cliente: ${cliente}` : null, `Período: ${periodo}`, `${quantas} ${quantas === 1 ? "compromisso" : "compromissos"}`, `Gerada em ${geradaEm}`].filter(Boolean).join("   ·   "),
      estiloSubtitulo,
      20
    );
  const linhaDoCabecalho = r;
  colunas.forEach((coluna, c) => por(r, c, { t: "s", v: coluna.rotulo, s: estiloCabecalho }));
  alturas[r] = { hpt: 24 };
  r += 1;

  auds.forEach((aud, i) => {
    const { dia } = local(aud.inicio);
    // Primeiro compromisso de um dia novo: borda mais grossa em cima, no lugar da antiga faixa do dia.
    const novoDia = i > 0 && local(auds[i - 1]!.inicio).dia !== dia;
    const cancelada = aud.situacao === "cancelada";
    const fundo = aud.tipo === "previa" && !cancelada ? PREVIA : i % 2 === 1 ? ZEBRA : null;
    const base = (coluna: Coluna, extra: Partial<CellStyle> = {}): CellStyle => ({
      font: { name: FONT, sz: 10, color: { rgb: cancelada ? CINZA : NAVY }, strike: cancelada, ...(extra.font ?? {}) },
      fill: fundo ? { patternType: "solid", fgColor: { rgb: fundo } } : undefined,
      alignment: { vertical: "center", wrapText: true, horizontal: coluna.centro ? "center" : "left" },
      border: novoDia ? { ...caixa(), top: { style: "medium", color: { rgb: AZUL } } } : caixa(),
    });
    const linkDaSala = aud.linkSala && !cancelada ? aud.linkSala : null;
    const valores: Record<Rotulo, string> = {
      DATA: dataCurta(dia),
      HORÁRIO: horaDa(aud),
      EVENTO: evento(aud),
      CLIENTE: nomeDoCliente(aud),
      PROCESSO: aud.cnj,
      "PARTE CONTRÁRIA": aud.parteContraria ?? "—",
      LOCAL: lugar(aud),
      MODALIDADE: modalidade(aud),
      RESPONSÁVEL: responsavel(aud, pessoas),
      "LINK DA SALA": linkDaSala ? "Entrar na sala" : "—",
    };
    // O número abre o processo na consulta pública do tribunal (só onde o endereço já leva ao processo).
    const consulta = consultaProcessual(aud.tribunal, aud.cnj);
    const processoNoTribunal = consulta && !consulta.copiar && !cancelada ? consulta : null;
    const sublinhado = (coluna: Coluna) => base(coluna, { font: { name: FONT, sz: 10, color: { rgb: LINK }, underline: true } });
    const negrito = (coluna: Coluna) => base(coluna, { font: { name: FONT, sz: 10, bold: true, color: { rgb: cancelada ? CINZA : NAVY }, strike: cancelada } });
    colunas.forEach((coluna, c) => {
      const valor = valores[coluna.rotulo];
      if (coluna.rotulo === "DATA") {
        // Data de verdade (número de série), para o filtro e a ordenação do Excel tratarem como data.
        por(r, c, { t: "n", v: serialDoDia(dia), z: FORMATO_DATA, s: { ...negrito(coluna), numFmt: FORMATO_DATA } });
        return;
      }
      if (coluna.rotulo === "PROCESSO" && processoNoTribunal) {
        por(r, c, { t: "s", v: valor, l: { Target: processoNoTribunal.url, Tooltip: `Abrir o processo ${processoNoTribunal.onde}` }, s: sublinhado(coluna) });
        return;
      }
      if (coluna.rotulo === "LINK DA SALA" && linkDaSala) {
        por(r, c, { t: "s", v: valor, l: { Target: linkDaSala, Tooltip: linkDaSala }, s: sublinhado(coluna) });
        return;
      }
      por(r, c, { t: "s", v: valor, s: coluna.rotulo === "HORÁRIO" || coluna.rotulo === "EVENTO" ? negrito(coluna) : base(coluna) });
    });
    const linhas = Math.max(...colunas.map((coluna) => linhasDoTexto(valores[coluna.rotulo], coluna.largura)));
    alturas[r] = { hpt: Math.max(20, 13 * linhas + 7) };
    r += 1;
  });
  if (!dias.length) {
    linhaInteira(r, "Nenhuma audiência no período escolhido.", { ...estiloSubtitulo, fill: undefined }, 22);
    r += 1;
  }

  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: r - 1, c: ultima } });
  // Filtro do cabeçalho até a última linha: data, hora, tipo, cliente, processo... (o título fica fora).
  if (auds.length) ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: linhaDoCabecalho, c: 0 }, e: { r: r - 1, c: ultima } }) };
  ws["!merges"] = merges;
  ws["!cols"] = colunas.map((coluna) => ({ wch: coluna.largura }));
  ws["!rows"] = alturas;
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, ws, "Pauta");
  if (paraOCliente) XLSX.utils.book_append_sheet(livro, abaTotal(auds.filter(entraNoTotal)), "Total");

  if (paraOCliente) {
    // "Pauta de Compromissos Trabalhista_Pague Menos_07.12 a 18.12.2026.xlsx", como a equipe já nomeava.
    const de = opcoes.periodo?.de ?? dias[0];
    const ate = opcoes.periodo?.ate ?? dias[dias.length - 1];
    const partes = ["Pauta de Compromissos Trabalhista", cliente ? cliente.replace(/[\\/:*?"<>|]+/g, " ").trim() : null, de && ate ? periodoNoNome(de, ate) : null];
    return { livro, nomeDoArquivo: `${partes.filter(Boolean).join("_")}.xlsx`, audiencias: auds.length };
  }
  const sufixoDoCliente = cliente
    ? `-${cliente
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")}`
    : "";
  const periodoDoNome = dias.length ? (dias.length === 1 ? dias[0] : `${dias[0]}-a-${dias[dias.length - 1]}`) : "vazia";
  return { livro, nomeDoArquivo: `pauta-de-audiencias${sufixoDoCliente}-${periodoDoNome}.xlsx`, audiencias: auds.length };
}

/** No navegador: monta e baixa o arquivo. */
export function baixarPlanilhaDaPauta(audiencias: Audiencia[], pessoas: Map<string, PessoaPauta>, opcoes: OpcoesDaPlanilha = {}): void {
  const { livro, nomeDoArquivo } = planilhaDaPauta(audiencias, pessoas, new Date(), opcoes);
  XLSX.writeFile(livro, nomeDoArquivo);
}
