import JSZip from "jszip";
import { formatarDataWord } from "./datas";

export { dataPorExtenso, formatarDataWord } from "./datas";

/**
 * Preenche um modelo .docx da Mala Direta. Aceita os dois jeitos de marcar um campo no Word:
 * - o campo da Mala Direta do Word («N_CNJ»: `MERGEFIELD N_CNJ`), como nos modelos de hoje;
 * - o texto `{{N_CNJ}}`, mesmo quando o Word o parte em vários pedaços de formatação.
 * Os campos de data do Word (`TIME`/`DATE`/`CREATEDATE` com `\@ "d 'de' MMMM 'de' yyyy"`) viram a data da peça
 * escrita, para o PDF sair com a data certa sem depender de o conversor atualizar o campo.
 */

const PARTES_DO_DOCX = /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/;

export type ValoresDoModelo = Record<string, string>;

function escapar(texto: string): string {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function desescapar(texto: string): string {
  return texto
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

/** Um `<w:r>` (o `<w:rPr>` também começa com `<w:r`, por isso o espaço ou `>` logo depois). */
const RUN = /<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
const PARAGRAFO = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;

function textoDoRun(run: string): string {
  return [...run.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => desescapar(m[1])).join("");
}

function propriedadesDoRun(run: string): string {
  return run.match(/<w:rPr>[\s\S]*?<\/w:rPr>/)?.[0] ?? "";
}

function runComTexto(rPr: string, texto: string): string {
  return `<w:r>${rPr}<w:t xml:space="preserve">${escapar(texto)}</w:t></w:r>`;
}

interface Campo {
  inicio: number;
  fim: number;
  instrucao: string;
  /** Formatação do resultado (ou do primeiro pedaço do campo). */
  rPr: string;
}

/** Os campos complexos de um parágrafo (fldChar begin … separate … end), só os do primeiro nível. */
function camposDoParagrafo(paragrafo: string): Campo[] {
  const campos: Campo[] = [];
  let profundidade = 0;
  let atual: { inicio: number; instrucao: string; rPr: string; resultado: boolean } | null = null;
  for (const m of paragrafo.matchAll(RUN)) {
    const run = m[0];
    const tipo = run.match(/<w:fldChar[^>]*w:fldCharType="(\w+)"/)?.[1];
    if (tipo === "begin") {
      profundidade++;
      if (profundidade === 1) atual = { inicio: m.index!, instrucao: "", rPr: propriedadesDoRun(run), resultado: false };
      continue;
    }
    if (!atual) continue;
    if (tipo === "separate" && profundidade === 1) {
      atual.resultado = true;
      continue;
    }
    if (tipo === "end") {
      profundidade--;
      if (profundidade === 0) {
        campos.push({ inicio: atual.inicio, fim: m.index! + run.length, instrucao: atual.instrucao.trim(), rPr: atual.rPr });
        atual = null;
      }
      continue;
    }
    if (profundidade !== 1) continue;
    const instr = run.match(/<w:instrText(?:\s[^>]*)?>([^<]*)<\/w:instrText>/);
    if (instr) atual.instrucao += desescapar(instr[1]);
    else if (atual.resultado && /<w:t[\s>]/.test(run)) atual.rPr = propriedadesDoRun(run);
  }
  return campos;
}

/** O valor de um campo do Word: MERGEFIELD pelo nome; data pelo formato `\@`. Null: deixa o campo como está. */
function valorDoCampo(instrucao: string, valores: ValoresDoModelo, dia: string): string | null {
  const merge = instrucao.match(/^MERGEFIELD\s+"?([^"\s\\]+)"?/i);
  if (merge) {
    const nome = merge[1].toUpperCase();
    return nome in valores ? valores[nome] : null;
  }
  if (/^(TIME|DATE|CREATEDATE|SAVEDATE|PRINTDATE)\b/i.test(instrucao)) {
    const formato = instrucao.match(/\\@\s*"([^"]*)"/)?.[1];
    return formatarDataWord(dia, formato ?? "dd/MM/yyyy");
  }
  return null;
}

/** Troca, num parágrafo, um texto que pode estar partido em vários `<w:t>`: o novo texto fica no primeiro pedaço. */
export function trocarTextoNoParagrafo(paragrafo: string, procurar: RegExp, trocar: (achado: RegExpExecArray) => string): string {
  const pedacos = [...paragrafo.matchAll(/(<w:t(?:\s[^>]*)?>)([^<]*)(<\/w:t>)/g)].map((m) => ({
    inicio: m.index!,
    fim: m.index! + m[0].length,
    texto: desescapar(m[2]),
  }));
  if (pedacos.length === 0) return paragrafo;
  const completo = pedacos.map((p) => p.texto).join("");
  const regra = new RegExp(procurar.source, procurar.flags.includes("g") ? procurar.flags : `${procurar.flags}g`);
  const achados = [...completo.matchAll(regra)];
  if (achados.length === 0) return paragrafo;

  const textos = pedacos.map((p) => p.texto);
  const deslocamento: number[] = [];
  let soma = 0;
  for (const t of textos) {
    deslocamento.push(soma);
    soma += t.length;
  }
  const pedacoDe = (posicao: number) => {
    let i = 0;
    while (i + 1 < textos.length && deslocamento[i + 1] <= posicao) i++;
    return i;
  };
  // Do último para o primeiro, para as posições dos anteriores continuarem valendo.
  for (const achado of achados.reverse()) {
    const inicio = achado.index!;
    const fim = inicio + achado[0].length;
    if (fim === inicio) continue;
    const a = pedacoDe(inicio);
    const b = pedacoDe(fim - 1);
    const novo = trocar(achado as RegExpExecArray);
    const restoB = textos[b].slice(fim - deslocamento[b]);
    if (a === b) {
      textos[a] = textos[a].slice(0, inicio - deslocamento[a]) + novo + restoB;
    } else {
      textos[a] = textos[a].slice(0, inicio - deslocamento[a]) + novo;
      for (let i = a + 1; i < b; i++) textos[i] = "";
      textos[b] = restoB;
    }
  }
  let saida = "";
  let cursor = 0;
  pedacos.forEach((p, i) => {
    saida += paragrafo.slice(cursor, p.inicio) + `<w:t xml:space="preserve">${escapar(textos[i])}</w:t>`;
    cursor = p.fim;
  });
  return saida + paragrafo.slice(cursor);
}

const MARCADOR = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;

function preencherParagrafo(paragrafo: string, valores: ValoresDoModelo, dia: string): string {
  let saida = paragrafo;
  const campos = camposDoParagrafo(saida);
  for (const campo of campos.reverse()) {
    const valor = valorDoCampo(campo.instrucao, valores, dia);
    if (valor === null) continue;
    saida = saida.slice(0, campo.inicio) + runComTexto(campo.rPr, valor) + saida.slice(campo.fim);
  }
  return trocarTextoNoParagrafo(saida, MARCADOR, (achado) => {
    const nome = achado[1].toUpperCase();
    return nome in valores ? valores[nome] : achado[0];
  });
}

/** Preenche um XML do Word inteiro (corpo, cabeçalho ou rodapé). */
export function preencherXml(xml: string, valores: ValoresDoModelo, dia: string): string {
  const maiusculas = Object.fromEntries(Object.entries(valores).map(([k, v]) => [k.toUpperCase(), v]));
  return xml.replace(PARAGRAFO, (paragrafo) => preencherParagrafo(paragrafo, maiusculas, dia));
}

/** Os campos que o modelo usa (MERGEFIELD e {{…}}), em maiúsculas, sem repetir. */
export function camposDoXml(xml: string): string[] {
  const nomes = new Set<string>();
  for (const paragrafo of xml.match(PARAGRAFO) ?? []) {
    for (const campo of camposDoParagrafo(paragrafo)) {
      const merge = campo.instrucao.match(/^MERGEFIELD\s+"?([^"\s\\]+)"?/i);
      if (merge) nomes.add(merge[1].toUpperCase());
    }
    for (const fld of paragrafo.matchAll(/<w:fldSimple[^>]*w:instr="\s*MERGEFIELD\s+([^"\s\\]+)/gi)) nomes.add(fld[1].toUpperCase());
    const texto = (paragrafo.match(RUN) ?? []).map(textoDoRun).join("");
    for (const m of texto.matchAll(MARCADOR)) nomes.add(m[1].toUpperCase());
  }
  return [...nomes];
}

/** `<w:fldSimple w:instr="MERGEFIELD X">…</w:fldSimple>` vira texto simples com o valor. */
function preencherCamposSimples(xml: string, valores: ValoresDoModelo, dia: string): string {
  return xml.replace(/<w:fldSimple\s[^>]*w:instr="([^"]*)"[^>]*>([\s\S]*?)<\/w:fldSimple>/g, (inteiro, instr: string, dentro: string) => {
    const valor = valorDoCampo(desescapar(instr).trim(), valores, dia);
    if (valor === null) return inteiro;
    const primeiro = dentro.match(RUN)?.[0] ?? "";
    return runComTexto(propriedadesDoRun(primeiro), valor);
  });
}

/**
 * O texto escrito à mão no corpo, um parágrafo por linha: o que sai igual em toda peça. Os campos do Word (MERGEFIELD,
 * data, página) ficam de fora e o `{{CAMPO}}` vira «CAMPO», para a conferência do modelo não confundir campo com texto.
 */
export function textoFixoDoXml(xml: string): string {
  const linhas: string[] = [];
  for (const paragrafo of xml.match(PARAGRAFO) ?? []) {
    let profundidade = 0;
    let texto = "";
    for (const m of paragrafo.replace(/<w:fldSimple\s[\s\S]*?<\/w:fldSimple>/g, "").matchAll(RUN)) {
      const tipo = m[0].match(/<w:fldChar[^>]*w:fldCharType="(\w+)"/)?.[1];
      if (tipo === "begin") profundidade++;
      else if (tipo === "end") profundidade = Math.max(0, profundidade - 1);
      else if (profundidade === 0) texto += textoDoRun(m[0]);
    }
    const limpo = texto
      .replace(MARCADOR, (_, nome: string) => `«${nome.toUpperCase()}»`)
      .replace(/\s+/g, " ")
      .trim();
    if (limpo) linhas.push(limpo);
  }
  return linhas.join("\n");
}

async function abrir(modelo: Uint8Array | ArrayBuffer): Promise<JSZip> {
  try {
    return await JSZip.loadAsync(modelo);
  } catch {
    throw new Error("O arquivo não é um .docx válido.");
  }
}

/** Os campos de um modelo .docx (para a tela mostrar e conferir antes de usar). */
export async function camposDoModelo(modelo: Uint8Array | ArrayBuffer): Promise<string[]> {
  const zip = await abrir(modelo);
  if (!zip.file("word/document.xml")) throw new Error("O arquivo não é um .docx válido (falta word/document.xml).");
  const nomes = new Set<string>();
  for (const nome of Object.keys(zip.files).filter((n) => PARTES_DO_DOCX.test(n))) {
    for (const campo of camposDoXml(await zip.file(nome)!.async("string"))) nomes.add(campo);
  }
  return [...nomes];
}

/** O texto escrito à mão no corpo de um modelo .docx (veja `textoFixoDoXml`). */
export async function textoFixoDoModelo(modelo: Uint8Array | ArrayBuffer): Promise<string> {
  const zip = await abrir(modelo);
  const corpo = zip.file("word/document.xml");
  if (!corpo) throw new Error("O arquivo não é um .docx válido (falta word/document.xml).");
  return textoFixoDoXml(await corpo.async("string"));
}

/**
 * O .docx preenchido para um processo. `dia` (AAAA-MM-DD) é a data da peça. O resto do pacote (estilos, imagens do
 * timbrado, rodapé) não muda. Tira a fonte de dados da mala direta do Word (`w:mailMerge`), senão o Word pede o Excel.
 */
export async function preencherModelo(modelo: Uint8Array | ArrayBuffer, valores: ValoresDoModelo, dia: string): Promise<Uint8Array> {
  const zip = await abrir(modelo);
  const maiusculas = Object.fromEntries(Object.entries(valores).map(([k, v]) => [k.toUpperCase(), v]));
  for (const nome of Object.keys(zip.files).filter((n) => PARTES_DO_DOCX.test(n))) {
    const xml = await zip.file(nome)!.async("string");
    zip.file(nome, preencherXml(preencherCamposSimples(xml, maiusculas, dia), maiusculas, dia));
  }
  const settings = zip.file("word/settings.xml");
  if (settings) zip.file("word/settings.xml", (await settings.async("string")).replace(/<w:mailMerge>[\s\S]*?<\/w:mailMerge>/, ""));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/** Troca um texto do modelo por outro (usado para transformar um exemplo, como o nome do cliente, em `{{CLIENTE}}`). */
export async function trocarNoModelo(modelo: Uint8Array | ArrayBuffer, trocas: { de: string; para: string }[]): Promise<{ bytes: Uint8Array; feitas: number }> {
  const zip = await abrir(modelo);
  let feitas = 0;
  const xml = await zip.file("word/document.xml")!.async("string");
  let novo = xml;
  for (const { de, para } of trocas) {
    const regra = new RegExp(de.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    novo = novo.replace(PARAGRAFO, (paragrafo) => {
      const trocado = trocarTextoNoParagrafo(paragrafo, regra, () => para);
      if (trocado !== paragrafo) feitas++;
      return trocado;
    });
  }
  zip.file("word/document.xml", novo);
  return { bytes: await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }), feitas };
}
