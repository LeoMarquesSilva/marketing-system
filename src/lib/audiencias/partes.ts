/**
 * Parte contrária da audiência (30/11/2026), pelas partes do processo no VIOS (cópia do SAMA, vios_tarefas). O VIOS
 * manda cada polo como "Reclamante: Fulano" e, com mais de uma parte, grudadas: "Reclamado: Empresa LtdaReclamado:
 * Outra SA". A contrária é o polo em que o cliente não está.
 */

export interface ParteDoVios {
  papel: string;
  nome: string;
}

/**
 * "Reclamado: Empresa LtdaReclamado: Outra SA" → [{ Reclamado, Empresa Ltda }, { Reclamado, Outra SA }]. A cópia do
 * SAMA guarda cada polo como lista de textos; cada texto pode trazer mais de uma parte grudada.
 */
export function partesDoVios(texto: string | readonly string[] | null | undefined): ParteDoVios[] {
  if (Array.isArray(texto)) return texto.flatMap((item) => partesDoVios(typeof item === "string" ? item : null));
  const valor = (typeof texto === "string" ? texto : "").trim();
  if (!valor) return [];
  const marcas = [...valor.matchAll(/([A-ZÀ-Ý][a-zà-ÿ]+(?: [a-zà-ÿ]+)?): /g)];
  if (!marcas.length) return [{ papel: "", nome: valor }];
  return marcas
    .map((marca, i) => ({
      papel: marca[1]!,
      nome: valor.slice(marca.index! + marca[0].length, marcas[i + 1]?.index ?? valor.length).trim(),
    }))
    .filter((parte) => parte.nome);
}

const normal = (texto: string | null | undefined) =>
  (texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** A primeira palavra que identifica o cliente ("Pague Menos Comercio …" → "pague"; "Alx Industria …" → "alx"). */
function chaveDoCliente(cliente: string | null | undefined): string | null {
  const palavra = normal(cliente)
    .replace(/^grupo\s+/, "")
    .split(/[^a-z0-9]+/)
    .find((p) => p.length >= 3);
  return palavra ?? null;
}

/** O nome é de uma parte do cliente: a palavra que identifica o cliente aparece nele (a regra de `parteContraria`). */
export function ehDoCliente(nome: string, cliente: string | null | undefined): boolean {
  const chave = chaveDoCliente(cliente);
  return Boolean(chave) && normal(nome).split(/[^a-z0-9]+/).includes(chave!);
}

/** Ligam as partes do nome e ficam em minúscula ("Maria de Souza e Silva"), menos no começo. */
const LIGACOES = new Set(["da", "das", "de", "do", "dos", "e", "di", "du", "del", "della"]);
/** Siglas de empresa que continuam em maiúscula ("Banco Exemplo S/A"). */
const SIGLAS = new Set(["S/A", "S.A.", "S.A", "SA", "S/S", "ME", "EPP", "EIRELI", "SPE", "SCP"]);
const ROMANOS = /^(II|III|IV|VI|VII|VIII|IX|XI|XII)$/;

function palavraDoNome(palavra: string, primeira: boolean): string {
  const maiuscula = palavra.toLocaleUpperCase("pt-BR");
  if (SIGLAS.has(maiuscula) || ROMANOS.test(maiuscula)) return maiuscula;
  const minuscula = palavra.toLocaleLowerCase("pt-BR");
  if (!primeira && LIGACOES.has(minuscula)) return minuscula;
  // Cada pedaço depois de hífen, apóstrofo ou ponto também começa maiúsculo ("Ana-Clara", "D'Ávila", "J.").
  return minuscula.replace(/(^|[-'’.])(\p{L})/gu, (_, antes: string, letra: string) => antes + letra.toLocaleUpperCase("pt-BR"));
}

/**
 * Nome com as iniciais maiúsculas (pedido de 30/11/2026: no VIOS umas partes vêm em MAIÚSCULAS e outras não):
 * "LEONARDO PEREIRA DOS SANTOS" → "Leonardo Pereira dos Santos"; "BANCO EXEMPLO S/A" → "Banco Exemplo S/A".
 */
export function nomeProprio(nome: string): string {
  return nome
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((palavra, i) => palavraDoNome(palavra, i === 0))
    .join(" ");
}

/**
 * Os nomes do polo em que o cliente não está, com as iniciais maiúsculas (`nomeProprio`). Sem achar o cliente em
 * nenhum polo, vale o ativo (na trabalhista o escritório defende a reclamada). Nomes repetidos saem uma vez só.
 */
export function parteContraria(
  ativas: string | readonly string[] | null | undefined,
  passivas: string | readonly string[] | null | undefined,
  cliente: string | null | undefined
): string | null {
  const ativo = partesDoVios(ativas);
  const passivo = partesDoVios(passivas);
  const chave = chaveDoCliente(cliente);
  const ehDoCliente = (parte: ParteDoVios) => Boolean(chave) && normal(parte.nome).split(/[^a-z0-9]+/).includes(chave!);
  const contrarias = passivo.some(ehDoCliente) ? ativo : ativo.some(ehDoCliente) ? passivo : ativo;
  const nomes = [...new Set(contrarias.map((parte) => nomeProprio(parte.nome)))];
  return nomes.length ? nomes.join(", ").slice(0, 300) : null;
}
