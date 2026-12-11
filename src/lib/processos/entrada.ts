/**
 * Entrada de cliente novo (ou carteira transferida de outro escritório): a lista de processos que o cliente manda,
 * lida coluna a coluna pelo nome, com o CNJ normalizado, os repetidos e os números inválidos marcados e a cor da
 * fonte guardada como etiqueta de origem. Depois, a área do VIOS de cada processo, por regras configuráveis
 * (`proc_configuracoes`, chave "entrada"): a IA sugere outra ao ler os autos e a equipe confirma.
 * Sem banco: o servidor (`entrada-server.ts`) grava.
 */

import JSZip from "jszip";
import { digitosDoCnj, mascararCnj } from "./tribunais";

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function texto(valor: unknown): string {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "number") return String(valor);
  return String(valor).replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------- colunas

export type ColunaDaLista = "cnj" | "autor" | "reu" | "cliente" | "contrario" | "valorCausa" | "valorRelacao" | "observacao" | "pasta" | "sequencia";

export const ROTULO_COLUNA: Record<ColunaDaLista, string> = {
  cnj: "Processo (CNJ)",
  autor: "Autor",
  reu: "Réu",
  cliente: "Cliente",
  contrario: "Contrário",
  valorCausa: "Valor da causa",
  valorRelacao: "Valor na relação do cliente",
  observacao: "Observação",
  pasta: "Pasta",
  sequencia: "Nº da lista",
};

/** Ordem importa: a primeira regra que casa com o cabeçalho leva a coluna. */
const NOMES_DE_COLUNA: [ColunaDaLista, RegExp][] = [
  ["cnj", /^(n[o°º.]?\s*(do\s+)?)?(processo|cnj|autos)$|numero (do )?(processo|cnj)|^n[o°º.]? (do )?processo|processo judicial|^cnj/],
  ["valorRelacao", /valor (conforme|da|na|segundo) (relacao|lista)|valor (do|informado pelo) cliente/],
  ["valorCausa", /valor (da )?causa|^valor( r\$)?$|^valor \(r\$\)$/],
  ["autor", /^autor|requerente|exequente|polo ativo|reclamante/],
  ["reu", /^reu|requerido|executado|polo passivo|reclamad/],
  ["contrario", /contrario|parte contraria|adverso/],
  ["cliente", /^cliente/],
  ["observacao", /^obs|observ/],
  ["pasta", /^pasta|^ci$|codigo interno/],
  ["sequencia", /^n[o°º.]?$|^item$|^seq|^#$/],
];

function colunaDoCabecalho(rotulo: string): ColunaDaLista | null {
  const nome = semAcento(rotulo).replace(/[:*]/g, "").replace(/\s+/g, " ").trim();
  if (!nome) return null;
  for (const [coluna, regra] of NOMES_DE_COLUNA) if (regra.test(nome)) return coluna;
  return null;
}

// ---------------------------------------------------------------- valores

/** "R$ 1.234,56", "1234.56" ou número do Excel → número; o resto → null. */
export function lerValor(valor: unknown): number | null {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : null;
  const bruto = texto(valor).replace(/r\$|\s/gi, "");
  if (!bruto || !/\d/.test(bruto)) return null;
  const limpo = /,\d{1,2}$/.test(bruto) ? bruto.replace(/\./g, "").replace(",", ".") : bruto.replace(/,/g, "");
  const numero = Number(limpo);
  return Number.isFinite(numero) ? numero : null;
}

// ---------------------------------------------------------------- cor da fonte

/** Nome da cor da fonte para a tela e o filtro ("Vermelho", "Preto"...). ARGB ou RGB em hexadecimal. */
export function nomeDaCor(cor: string | null | undefined): string {
  if (!cor) return "Preto";
  const hex = cor.replace(/^#/, "").slice(-6).toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(hex)) return "Preto";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const maior = Math.max(r, g, b);
  const menor = Math.min(r, g, b);
  if (maior < 70) return "Preto";
  if (maior - menor < 30) return menor > 200 ? "Branco" : "Cinza";
  if (r >= g && r >= b) return g > 150 ? (g > 200 ? "Amarelo" : "Laranja") : b > 120 ? "Rosa" : "Vermelho";
  if (g >= r && g >= b) return "Verde";
  return r > 120 ? "Roxo" : "Azul";
}

function atributo(tag: string, nome: string): string | null {
  const achado = new RegExp(`\\b${nome}="([^"]*)"`).exec(tag);
  return achado ? achado[1] : null;
}

function caminhoNoZip(base: string, alvo: string): string {
  if (alvo.startsWith("/")) return alvo.slice(1);
  const partes = base.split("/").slice(0, -1);
  for (const parte of alvo.split("/")) {
    if (parte === "..") partes.pop();
    else if (parte && parte !== ".") partes.push(parte);
  }
  return partes.join("/");
}

/** "D5" → { linha: 4, coluna: 3 } (a partir de 0, como o sheet_to_json com header: 1). */
export function posicaoDaCelula(ref: string): { linha: number; coluna: number } | null {
  const achado = /^([A-Z]+)(\d+)$/.exec(ref.toUpperCase());
  if (!achado) return null;
  let coluna = 0;
  for (const letra of achado[1]) coluna = coluna * 26 + (letra.charCodeAt(0) - 64);
  return { linha: Number(achado[2]) - 1, coluna: coluna - 1 };
}

/**
 * Cor da fonte de cada célula de uma aba do .xlsx ("linha:coluna" a partir de 0 → ARGB). O SheetJS da comunidade
 * não lê a cor da fonte; aqui ela sai do próprio arquivo (styles.xml e a aba). Cor de tema ou automática fica de
 * fora (= preto). Arquivo que não é .xlsx (csv, xls antigo) → mapa vazio.
 */
export async function coresDaFonte(arquivo: Uint8Array, aba?: string): Promise<Map<string, string>> {
  const cores = new Map<string, string>();
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(arquivo);
  } catch {
    return cores;
  }
  const ler = async (caminho: string) => (await zip.file(caminho)?.async("string")) ?? null;
  const workbook = await ler("xl/workbook.xml");
  const rels = await ler("xl/_rels/workbook.xml.rels");
  const estilos = await ler("xl/styles.xml");
  if (!workbook || !rels || !estilos) return cores;

  const abas = [...workbook.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({ nome: atributo(m[0], "name") ?? "", rid: atributo(m[0], "r:id") }));
  const escolhida = (aba && abas.find((item) => item.nome === aba)) || abas[0];
  if (!escolhida?.rid) return cores;
  const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((tag) => atributo(tag, "Id") === escolhida.rid);
  const alvo = rel ? atributo(rel, "Target") : null;
  if (!alvo) return cores;
  const planilha = await ler(caminhoNoZip("xl/workbook.xml", alvo));
  if (!planilha) return cores;

  const fontes = (/<fonts\b[^>]*>([\s\S]*?)<\/fonts>/.exec(estilos)?.[1] ?? "").match(/<font\b[^>]*\/>|<font\b[^>]*>[\s\S]*?<\/font>/g) ?? [];
  const corDaFonte = fontes.map((fonte) => {
    const tag = /<color\b[^>]*>/.exec(fonte)?.[0];
    return tag ? atributo(tag, "rgb") : null;
  });
  const xfs = (/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(estilos)?.[1] ?? "").match(/<xf\b[^>]*>/g) ?? [];
  const fonteDoEstilo = xfs.map((xf) => Number(atributo(xf, "fontId") ?? 0));

  for (const m of planilha.matchAll(/<c\b[^>]*>/g)) {
    const ref = atributo(m[0], "r");
    const estilo = atributo(m[0], "s");
    if (!ref || estilo === null) continue;
    const cor = corDaFonte[fonteDoEstilo[Number(estilo)] ?? -1];
    const posicao = posicaoDaCelula(ref);
    if (cor && posicao) cores.set(`${posicao.linha}:${posicao.coluna}`, cor.toUpperCase());
  }
  return cores;
}

// ---------------------------------------------------------------- número CNJ

/** Dígito verificador do CNJ (Res. 65/2008, módulo 97) confere? */
export function dvDoCnjConfere(digitos: string): boolean {
  if (!/^\d{20}$/.test(digitos)) return false;
  const resto = BigInt(`${digitos.slice(0, 7)}${digitos.slice(9)}00`) % BigInt(97);
  return Number(digitos.slice(7, 9)) === 98 - Number(resto);
}

export interface CnjLido {
  digitos: string | null;
  /** O número veio com um dígito a mais e foi corrigido pelo dígito verificador: precisa de conferência. */
  corrigido: boolean;
  /** 20 dígitos, mas o dígito verificador não confere (erro de digitação provável). */
  dvNaoConfere: boolean;
}

/**
 * Lê o número do processo. Com 21 dígitos (erro comum: um zero a mais no 1º bloco), tenta tirar cada dígito do
 * 1º bloco e fica com a única versão cujo dígito verificador confere.
 */
export function lerNumeroCnj(valor: string): CnjLido {
  const digitos = digitosDoCnj(valor);
  if (digitos) return { digitos, corrigido: false, dvNaoConfere: !dvDoCnjConfere(digitos) };
  const so = valor.replace(/\D/g, "");
  if (so.length === 21) {
    const candidatos = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const candidato = so.slice(0, i) + so.slice(i + 1);
      if (dvDoCnjConfere(candidato)) candidatos.add(candidato);
    }
    if (candidatos.size === 1) return { digitos: [...candidatos][0], corrigido: true, dvNaoConfere: false };
  }
  return { digitos: null, corrigido: false, dvNaoConfere: false };
}

// ---------------------------------------------------------------- leitura da lista

export type ProblemaDaLinha = "sem_cnj" | "cnj_invalido";

export interface LinhaDaLista {
  /** Linha na planilha, a partir de 1, como o Excel mostra. */
  linha: number;
  /** 20 dígitos, ou null. */
  cnj: string | null;
  /** Como veio escrito. */
  numeroOriginal: string;
  /** Número corrigido pelo dígito verificador (tinha um dígito a mais): conferir. */
  cnjCorrigido: boolean;
  /** Dígito verificador não confere: provável erro de digitação, conferir no tribunal. */
  dvNaoConfere: boolean;
  autor: string | null;
  reu: string | null;
  cliente: string | null;
  contrario: string | null;
  valorCausa: number | null;
  valorRelacao: number | null;
  observacao: string | null;
  pasta: string | null;
  /** Cor da fonte do número na lista (ARGB), null = automática. */
  cor: string | null;
  /** Colunas que a leitura não reconheceu: guardadas como vieram. */
  outras: Record<string, string>;
  /** Linha onde o mesmo CNJ apareceu primeiro, se esta for repetida. */
  repetidaDe: number | null;
  problema: ProblemaDaLinha | null;
}

export interface LeituraDaLista {
  /** Linha do cabeçalho (a partir de 1). */
  linhaDoCabecalho: number;
  colunas: Partial<Record<ColunaDaLista, string>>;
  itens: LinhaDaLista[];
  totais: { linhas: number; processos: number; repetidas: number; invalidas: number; corrigidas: number; dvNaoConfere: number; porCor: Record<string, number> };
  avisos: string[];
}

/**
 * Lê a lista de processos (linhas do `sheet_to_json` com `header: 1`). O cabeçalho é a primeira linha, entre as
 * 15 primeiras, com uma coluna de processo/CNJ; sem ele, a primeira coluna que tem um CNJ válido vira a do número.
 * `cores`: o mapa de `coresDaFonte`.
 */
export function lerListaDeProcessos(linhas: unknown[][], cores?: Map<string, string>): LeituraDaLista {
  const avisos: string[] = [];
  let linhaDoCabecalho = -1;
  let mapa = new Map<number, ColunaDaLista>();
  for (let i = 0; i < Math.min(linhas.length, 15); i++) {
    const candidato = new Map<number, ColunaDaLista>();
    (linhas[i] ?? []).forEach((celula, c) => {
      const coluna = colunaDoCabecalho(texto(celula));
      if (coluna && ![...candidato.values()].includes(coluna)) candidato.set(c, coluna);
    });
    if ([...candidato.values()].includes("cnj")) {
      linhaDoCabecalho = i;
      mapa = candidato;
      break;
    }
  }
  if (linhaDoCabecalho < 0) {
    const coluna = acharColunaDeCnj(linhas);
    if (coluna === null) {
      return { linhaDoCabecalho: 0, colunas: {}, itens: [], totais: { linhas: 0, processos: 0, repetidas: 0, invalidas: 0, corrigidas: 0, dvNaoConfere: 0, porCor: {} }, avisos: ["Nenhuma coluna com número de processo foi achada na planilha."] };
    }
    mapa.set(coluna, "cnj");
    avisos.push("A planilha não tem cabeçalho reconhecível: só o número do processo foi lido.");
  }
  const cabecalho = linhaDoCabecalho >= 0 ? (linhas[linhaDoCabecalho] ?? []) : [];
  const colunas: Partial<Record<ColunaDaLista, string>> = {};
  for (const [c, coluna] of mapa) colunas[coluna] = texto(cabecalho[c]) || ROTULO_COLUNA[coluna];
  const colunaDoCnj = [...mapa.entries()].find(([, coluna]) => coluna === "cnj")![0];

  const itens: LinhaDaLista[] = [];
  const primeira = new Map<string, number>();
  for (let i = linhaDoCabecalho + 1; i < linhas.length; i++) {
    const linha = linhas[i] ?? [];
    if (!linha.some((celula) => texto(celula))) continue;
    const pega = (coluna: ColunaDaLista) => {
      for (const [c, nome] of mapa) if (nome === coluna) return linha[c];
      return null;
    };
    const numeroOriginal = texto(pega("cnj"));
    // Linha de total, rodapé ou nota: sem número e sem partes.
    if (!numeroOriginal && !texto(pega("autor")) && !texto(pega("reu"))) continue;
    const lido = lerNumeroCnj(numeroOriginal);
    const cnj = lido.digitos;
    const outras: Record<string, string> = {};
    linha.forEach((celula, c) => {
      if (mapa.has(c) || !texto(celula)) return;
      outras[texto(cabecalho[c]) || `Coluna ${c + 1}`] = texto(celula);
    });
    const item: LinhaDaLista = {
      linha: i + 1,
      cnj,
      numeroOriginal,
      cnjCorrigido: lido.corrigido,
      dvNaoConfere: lido.dvNaoConfere,
      autor: texto(pega("autor")) || null,
      reu: texto(pega("reu")) || null,
      cliente: texto(pega("cliente")) || null,
      contrario: texto(pega("contrario")) || null,
      valorCausa: lerValor(pega("valorCausa")),
      valorRelacao: lerValor(pega("valorRelacao")),
      observacao: texto(pega("observacao")) || null,
      pasta: texto(pega("pasta")) || null,
      cor: cores?.get(`${i}:${colunaDoCnj}`) ?? null,
      outras,
      repetidaDe: null,
      problema: !numeroOriginal ? "sem_cnj" : cnj ? null : "cnj_invalido",
    };
    if (cnj) {
      const antes = primeira.get(cnj);
      if (antes !== undefined) item.repetidaDe = antes;
      else primeira.set(cnj, item.linha);
    }
    itens.push(item);
  }

  const porCor: Record<string, number> = {};
  for (const item of itens) {
    const nome = nomeDaCor(item.cor);
    porCor[nome] = (porCor[nome] ?? 0) + 1;
  }
  const repetidas = itens.filter((item) => item.repetidaDe !== null).length;
  const invalidas = itens.filter((item) => item.problema).length;
  if (repetidas) avisos.push(`${repetidas} ${repetidas === 1 ? "linha repete" : "linhas repetem"} um processo já listado.`);
  const corrigidas = itens.filter((item) => item.cnjCorrigido).length;
  const dvNaoConfere = itens.filter((item) => item.dvNaoConfere).length;
  if (corrigidas) avisos.push(`${corrigidas} ${corrigidas === 1 ? "número veio" : "números vieram"} com um dígito a mais e ${corrigidas === 1 ? "foi corrigido" : "foram corrigidos"} pelo dígito verificador: confira.`);
  if (dvNaoConfere) avisos.push(`${dvNaoConfere} ${dvNaoConfere === 1 ? "número tem" : "números têm"} dígito verificador que não confere: confira no tribunal.`);
  if (invalidas) avisos.push(`${invalidas} ${invalidas === 1 ? "linha não tem" : "linhas não têm"} número CNJ válido.`);
  return {
    linhaDoCabecalho: linhaDoCabecalho + 1,
    colunas,
    itens,
    totais: { linhas: itens.length, processos: primeira.size, repetidas, invalidas, corrigidas, dvNaoConfere, porCor },
    avisos,
  };
}

function acharColunaDeCnj(linhas: unknown[][]): number | null {
  const contagem = new Map<number, number>();
  for (const linha of linhas.slice(0, 200)) {
    (linha ?? []).forEach((celula, c) => {
      if (digitosDoCnj(texto(celula))) contagem.set(c, (contagem.get(c) ?? 0) + 1);
    });
  }
  const melhor = [...contagem.entries()].sort((a, b) => b[1] - a[1])[0];
  return melhor ? melhor[0] : null;
}

/** CNJ com máscara para a tela; número inválido volta como veio. */
export function cnjParaTela(item: Pick<LinhaDaLista, "cnj" | "numeroOriginal">): string {
  return item.cnj ? mascararCnj(item.cnj) : item.numeroOriginal;
}

// ---------------------------------------------------------------- polo do cliente

export type PoloCliente = "ativo" | "passivo";

const PALAVRAS_GENERICAS = new Set([
  "ltda", "eireli", "epp", "me", "sa", "s", "a", "s/a", "cia", "companhia", "de", "da", "do", "das", "dos", "e", "em",
  "servicos", "servico", "comercio", "industria", "industrial", "participacoes", "holding", "grupo", "brasil",
  "empresa", "sociedade", "limitada", "the", "and", "recuperacao", "judicial", "massa", "falida", "em", "outros", "outro",
]);

/** Palavras que identificam o cliente no nome das partes ("Exemplo Serviços Ltda." → ["exemplo"]). */
export function palavrasDoCliente(nome: string): string[] {
  return semAcento(nome)
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((palavra) => palavra.length >= 3 && !PALAVRAS_GENERICAS.has(palavra));
}

/**
 * Em que polo o cliente está, pelos nomes de autor e réu da lista: a primeira palavra própria do nome do cliente
 * (ou uma das informadas) aparece no autor ou no réu. Nos dois ou em nenhum → null (a leitura dos autos decide).
 */
export function poloDoCliente(cliente: string | string[], autor: string | null, reu: string | null): PoloCliente | null {
  const palavras = Array.isArray(cliente) ? cliente.flatMap(palavrasDoCliente) : palavrasDoCliente(cliente).slice(0, 1);
  if (!palavras.length) return null;
  const contem = (parte: string | null) => {
    if (!parte) return false;
    const nome = ` ${semAcento(parte).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ")} `;
    return palavras.some((palavra) => nome.includes(` ${palavra} `));
  };
  const ativo = contem(autor);
  const passivo = contem(reu);
  if (ativo === passivo) return null;
  return ativo ? "ativo" : "passivo";
}

/**
 * Nome do cliente para a IA ler os autos: o da entrada (como no VIOS), o do processo ou, sem nenhum dos dois, a parte
 * da lista no polo do cliente (o autor, se ativo; o réu, se passivo). Por último, as palavras que o identificam.
 */
export function clienteDaLinha(dados: {
  cliente?: string | null;
  clienteDoProcesso?: string | null;
  palavras?: readonly string[] | null;
  polo?: PoloCliente | null;
  autor?: string | null;
  reu?: string | null;
}): string | null {
  const nome = dados.cliente?.trim() || dados.clienteDoProcesso?.trim();
  if (nome) return nome;
  const daLista = dados.polo === "ativo" ? dados.autor : dados.polo === "passivo" ? dados.reu : null;
  if (daLista?.trim()) return daLista.trim();
  return dados.palavras?.length ? dados.palavras.join(" ") : null;
}

export { acaoDaClasse, classeEhRito, classeInformativa } from "./classe";

/**
 * Os nomes de uma célula de parte da lista ("Empresa A Ltda e Empresa B Ltda"). Só separa quando cada pedaço termina
 * como nome de empresa (Ltda, S.A., EIRELI, ME, EPP): "Comércio e Indústria Ltda" continua um nome só.
 */
export function nomesDaParte(texto: string | null | undefined): string[] {
  const limpo = (texto ?? "").replace(/\s+/g, " ").trim();
  if (!limpo) return [];
  // Separa em ";" e "/" e no " e " que vem logo depois de um fim de nome de empresa ("... Ltda e Outra Ltda").
  const pedacos = limpo
    .split(/\s*;\s*|\s*\/\s*(?![aA]\b)|(?<=\b(?:ltda|s\.?\s?\/?a|eireli|me|epp)\.?)\s+e\s+/i)
    .map((pedaco) => pedaco.trim())
    .filter(Boolean);
  const empresa = /\b(ltda|s\.?\s?\/?a|eireli|me|epp)\.?$/i;
  if (pedacos.length > 1 && pedacos.every((pedaco) => empresa.test(pedaco))) return pedacos;
  return [limpo];
}

/** Nome de empresa para comparar: sem acento e pontuação, sem Ltda, S.A., EIRELI, ME, EPP e "em recuperação judicial". */
export function nomeDeEmpresaParaComparar(nome: string): string {
  return semAcento(nome)
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(em recuperacao judicial|recuperacao judicial|ltda|s a|eireli|me|epp)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * O cliente como o VIOS grava, para o nome da parte na lista: o mesmo nome (sem Ltda, S.A., "em recuperação judicial"…)
 * ou, sem um igual, um que começa pelo outro; entre os que conferem, o que tem mais pastas. null quando nenhum confere.
 */
export function clienteDoViosParaParte(nomes: string[], clientes: readonly { nome: string; pastas: number }[]): string | null {
  for (const nome of nomes) {
    const alvo = nomeDeEmpresaParaComparar(nome);
    if (alvo.length < 4) continue;
    const comparados = clientes.map((cliente) => ({ ...cliente, chave: nomeDeEmpresaParaComparar(cliente.nome) }));
    const iguais = comparados.filter((cliente) => cliente.chave === alvo);
    const parecidos = iguais.length ? iguais : comparados.filter((cliente) => cliente.chave.startsWith(`${alvo} `) || alvo.startsWith(`${cliente.chave} `));
    if (parecidos.length) return [...parecidos].sort((a, b) => b.pastas - a.pastas)[0].nome;
  }
  return null;
}

// ---------------------------------------------------------------- área da entrada

/** Segmento da Justiça pelo dígito J do CNJ. */
export const SEGMENTO_DA_JUSTICA: Record<string, string> = {
  "1": "STF", "2": "CNJ", "3": "STJ", "4": "Justiça Federal", "5": "Justiça do Trabalho", "6": "Justiça Eleitoral",
  "7": "Justiça Militar da União", "8": "Justiça Estadual", "9": "Justiça Militar Estadual",
};

export function segmentoDoCnj(cnj: string | null | undefined): string | null {
  const digitos = digitosDoCnj(cnj);
  return digitos ? digitos[13] : null;
}

/**
 * Uma regra de área. Todas as condições informadas precisam casar; a primeira regra que casa decide. Os textos
 * de `classe` e `assunto` são expressões regulares sem acento e em minúsculas (a comparação tira acento e caixa).
 */
export interface RegraDeArea {
  area: string;
  segmentos?: string[];
  classe?: string;
  assunto?: string;
  /** Classe OU assunto (qualquer dos dois casa). */
  classeOuAssunto?: string;
  polo?: PoloCliente;
  motivo: string;
}

/** Nomes das áreas no VIOS usados pelas regras padrão. */
export const AREA_CIVEL = "Cível";
export const AREA_CIVEL_INSOLVENCIA = "Cível | Insolvência";
export const AREA_INSOLVENCIA = "Insolvência";
export const AREA_REC_CREDITO = "Recuperação de Crédito";
export const AREA_TRABALHISTA = "Trabalhista";
export const AREA_TRIBUTARIO = "Tributário";

const CONCURSAL = "falencia|recuperacao judicial|recuperacao extrajudicial|habilitacao de credito|impugnacao de credito|impugnacao a relacao de credores|divergencia de credito|autofalencia|insolvencia civil|concurso de credores|classificacao de creditos|pedido de restituicao|massa falida";
const COBRANCA = "execucao|monitoria|cobranca|cumprimento de sentenca|cumprimento provisorio|titulo extrajudicial|busca e apreensao|reintegracao de posse de bem|duplicata|cheque|nota promissoria|protesto";
/** Defesa do executado: o cliente que embarga ou impugna está sendo cobrado, mesmo no polo ativo do incidente. */
const DEFESA_DO_EXECUTADO = "embargos (a|à|de|do) execucao|embargos do devedor|embargos a monitoria|impugnacao ao cumprimento";
/** Pós-sentença ou risco de constrição contra o cliente (decisão do Cível, 08/12/2026). */
const CONSTRICAO = "execucao|monitoria|cumprimento de sentenca|cumprimento provisorio|titulo extrajudicial|busca e apreensao";

/**
 * Regras padrão, na ordem. Decisão do escritório (08/12/2026):
 * - Recuperação de Crédito: o cliente cobrando (autor de execução, monitória, cobrança, cumprimento) ou credor numa
 *   falência ou recuperação (cliente no polo ativo do processo concursal ou do incidente, como a habilitação);
 * - Cível | Insolvência: o cliente sendo cobrado depois da sentença ou com risco de constrição (réu de execução,
 *   monitória, cumprimento de sentença, busca e apreensão; ou embargante/impugnante);
 * - Insolvência: o processo concursal em que o cliente não é o credor;
 * - Cível: o resto. Trabalhista e Tributário saem da Justiça e da classe.
 */
export const REGRAS_PADRAO_DE_AREA: RegraDeArea[] = [
  { area: AREA_TRABALHISTA, segmentos: ["5"], motivo: "Justiça do Trabalho (dígito J = 5 no número CNJ)." },
  { area: AREA_TRIBUTARIO, classeOuAssunto: "execucao fiscal|divida ativa|\\bcda\\b|tributari|imposto|contribuicao previdenciaria|contribuicoes sociais|icms|\\biss\\b|\\bipi\\b|\\bpis\\b|cofins|irpj|csll", motivo: "Execução fiscal ou matéria tributária na classe ou nos assuntos." },
  { area: AREA_REC_CREDITO, classeOuAssunto: CONCURSAL, polo: "ativo", motivo: "O cliente é credor numa falência ou recuperação (polo ativo do processo concursal ou do incidente, como a habilitação de crédito)." },
  { area: AREA_INSOLVENCIA, classeOuAssunto: CONCURSAL, motivo: "Processo concursal (falência, recuperação judicial ou extrajudicial) ou incidente dele, sem o cliente como credor." },
  { area: AREA_CIVEL_INSOLVENCIA, classe: DEFESA_DO_EXECUTADO, motivo: "O cliente se defende de uma cobrança (embargos à execução ou impugnação ao cumprimento): risco de constrição." },
  { area: AREA_REC_CREDITO, classe: COBRANCA, polo: "ativo", motivo: "O cliente está no polo ativo cobrando crédito (execução, monitória, cobrança ou cumprimento de sentença)." },
  { area: AREA_CIVEL_INSOLVENCIA, classe: CONSTRICAO, polo: "passivo", motivo: "O cliente é réu numa execução, monitória, cumprimento de sentença ou busca e apreensão: pós-sentença ou risco de constrição." },
  { area: AREA_CIVEL, motivo: "Nenhuma regra específica casou: ação cível em geral." },
];

export interface DadosParaArea {
  cnj?: string | null;
  /** Dígito J do CNJ; sai do `cnj` quando não vem. */
  segmento?: string | null;
  classe?: string | null;
  assuntos?: string[] | null;
  polo?: PoloCliente | null;
}

export interface AreaSugerida {
  area: string;
  motivo: string;
  /** Índice da regra que decidiu. */
  regra: number;
  /** Faltou dado para uma decisão segura (sem classe da capa ou sem polo): a equipe precisa olhar. */
  incerta: boolean;
}

function casa(regra: string | undefined, valor: string): boolean {
  if (!regra) return true;
  try {
    return new RegExp(regra).test(valor);
  } catch {
    return false;
  }
}

export function areaDaEntrada(dados: DadosParaArea, regras: RegraDeArea[] = REGRAS_PADRAO_DE_AREA): AreaSugerida {
  const segmento = dados.segmento ?? segmentoDoCnj(dados.cnj);
  const classe = semAcento(dados.classe ?? "");
  const assuntos = semAcento((dados.assuntos ?? []).join(" | "));
  for (const [indice, regra] of regras.entries()) {
    if (regra.segmentos?.length && (!segmento || !regra.segmentos.includes(segmento))) continue;
    if (regra.classe && !casa(regra.classe, classe)) continue;
    if (regra.assunto && !casa(regra.assunto, assuntos)) continue;
    if (regra.classeOuAssunto && !(casa(regra.classeOuAssunto, classe) || casa(regra.classeOuAssunto, assuntos))) continue;
    if (regra.polo && dados.polo !== regra.polo) continue;
    const ultima = !regra.segmentos?.length && !regra.classe && !regra.assunto && !regra.classeOuAssunto && !regra.polo;
    return { area: regra.area, motivo: regra.motivo, regra: indice, incerta: ultima && (!classe || !dados.polo) };
  }
  return { area: AREA_CIVEL, motivo: "Nenhuma regra casou.", regra: -1, incerta: true };
}

/** Regras gravadas na configuração (JSON): as inválidas são descartadas; sem nenhuma válida, as padrão. */
export function lerRegrasDeArea(valor: unknown): RegraDeArea[] {
  if (!Array.isArray(valor)) return REGRAS_PADRAO_DE_AREA;
  const regras = valor.filter((item): item is RegraDeArea => {
    if (!item || typeof item !== "object") return false;
    const regra = item as Record<string, unknown>;
    if (typeof regra.area !== "string" || !regra.area.trim() || typeof regra.motivo !== "string") return false;
    for (const chave of ["classe", "assunto", "classeOuAssunto"]) {
      if (regra[chave] === undefined) continue;
      if (typeof regra[chave] !== "string") return false;
      try {
        new RegExp(regra[chave] as string);
      } catch {
        return false;
      }
    }
    if (regra.polo !== undefined && regra.polo !== "ativo" && regra.polo !== "passivo") return false;
    if (regra.segmentos !== undefined && !(Array.isArray(regra.segmentos) && regra.segmentos.every((s) => typeof s === "string"))) return false;
    return true;
  });
  return regras.length ? regras : REGRAS_PADRAO_DE_AREA;
}

/** Onde estão os autos de um processo da entrada. */
export type EstadoDosAutos = "baixado" | "na_fila" | "erro" | "sem_pedido";

/** Situações de pedido ao robô que ainda vão andar. */
export const PEDIDO_ABERTO = ["pendente", "em_andamento", "aguardando_pessoa"] as const;

/**
 * O estado dos autos pelo que existe: pedido aberto (inclusive o resto de um processo enorme do Jus.br) = na fila;
 * documento anexado ou pedido concluído = baixado; o último pedido com erro = erro; nada disso = sem pedido.
 */
export function estadoDosAutos(documentos: number, pedidos: readonly { status: string; criadoEm: string }[]): EstadoDosAutos {
  if (pedidos.some((pedido) => (PEDIDO_ABERTO as readonly string[]).includes(pedido.status))) return "na_fila";
  if (documentos > 0 || pedidos.some((pedido) => pedido.status === "concluido")) return "baixado";
  const ultimo = [...pedidos].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))[0];
  return ultimo?.status === "erro" ? "erro" : "sem_pedido";
}

export interface ProgressoDosAutos {
  processos: number;
  baixados: number;
  naFila: number;
  comErro: number;
  semPedido: number;
  /** Baixados sobre o total, de 0 a 100, arredondado para baixo (100 só quando todos vieram). */
  percentual: number;
}

export function progressoDosAutos(estados: readonly EstadoDosAutos[]): ProgressoDosAutos {
  const conta = (estado: EstadoDosAutos) => estados.filter((item) => item === estado).length;
  const baixados = conta("baixado");
  return {
    processos: estados.length,
    baixados,
    naFila: conta("na_fila"),
    comErro: conta("erro"),
    semPedido: conta("sem_pedido"),
    percentual: estados.length ? Math.floor((baixados / estados.length) * 100) : 0,
  };
}

// ─── Partes que vão para a pasta nova ───────────────────────────────────────

export interface ParteDoProcessoParaAPasta {
  nome: string | null;
  documento: string | null;
  polo: string | null;
  papel: string | null;
  /** "cadastro" (já nas partes do processo) ou "ia" (sugestão da leitura dos autos ainda sem decisão). */
  origem: "cadastro" | "ia";
}

export interface ParteDaPasta {
  nome: string;
  cpf_cnpj: string | null;
  polo: "Ativo" | "Passivo" | "Terceiro";
  origem: "cadastro" | "ia";
}

const POLO_DA_PASTA: Record<string, ParteDaPasta["polo"]> = { ativo: "Ativo", passivo: "Passivo", terceiro: "Terceiro" };
const chaveDoNome = (nome: string) =>
  nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, " ").trim().toUpperCase();

/**
 * As partes do processo (o polo ativo, o passivo e terceiros, sem advogados, sócios e fiadores) que o robô inclui
 * na pasta nova. O cadastro vem antes da sugestão da IA; a mesma pessoa (pelo CPF/CNPJ ou pelo nome) entra uma vez,
 * com o documento de quem o tiver.
 */
export function partesParaAPasta(partes: ParteDoProcessoParaAPasta[]): ParteDaPasta[] {
  const ordenadas = [...partes].sort((a, b) => (a.origem === b.origem ? 0 : a.origem === "cadastro" ? -1 : 1));
  const saida: ParteDaPasta[] = [];
  for (const parte of ordenadas) {
    const nome = (parte.nome ?? "").trim();
    const polo = POLO_DA_PASTA[(parte.polo ?? "").toLowerCase()];
    if (!nome || !polo || (parte.papel ?? "parte") !== "parte") continue;
    const doc = (parte.documento ?? "").replace(/\D/g, "");
    const cpfCnpj = doc.length === 11 || doc.length === 14 ? doc : null;
    const mesma = saida.find(
      (outra) => (cpfCnpj && outra.cpf_cnpj === cpfCnpj) || chaveDoNome(outra.nome) === chaveDoNome(nome)
    );
    if (mesma) {
      if (!mesma.cpf_cnpj && cpfCnpj) mesma.cpf_cnpj = cpfCnpj;
      continue;
    }
    saida.push({ nome, cpf_cnpj: cpfCnpj, polo, origem: parte.origem });
  }
  return saida;
}
