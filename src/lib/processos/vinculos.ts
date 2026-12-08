import { ProcessosError } from "./errors";
import { numeroDaBusca } from "./visao-carteira";

/**
 * Recursos, incidentes e demais processos ligados a um principal. Só exibição: a ficha do vinculado mostra o
 * principal para referência, recortado nas partes envolvidas (o recurso pode ser só em face de uma delas) e com o
 * objeto (o recurso pode ser só sobre alguns assuntos). Nada é copiado de um cadastro para o outro. Sem banco.
 */

export const TIPOS_VINCULO = [
  { valor: "recurso", rotulo: "Recurso" },
  { valor: "incidente", rotulo: "Incidente" },
  { valor: "cumprimento", rotulo: "Cumprimento de sentença" },
  { valor: "apenso", rotulo: "Apenso ou dependente" },
  { valor: "conexo", rotulo: "Ação conexa" },
  { valor: "rj_do_devedor", rotulo: "Recuperação judicial do devedor" },
] as const;
export type TipoVinculo = (typeof TIPOS_VINCULO)[number]["valor"];

export function rotuloDoVinculo(tipo: string): string {
  return TIPOS_VINCULO.find((item) => item.valor === tipo)?.rotulo ?? tipo;
}

/** O outro processo do vínculo, no tamanho que a ficha e a carteira mostram. */
export interface ProcessoDoVinculo {
  id: string;
  cnj: string | null;
  ci: string | null;
  area: string | null;
  acao: string | null;
  fase: string | null;
  situacao: string | null;
  cliente: string | null;
  ultimoAndamento: { texto: string; data: string | null } | null;
}

export interface ParteDoPrincipal {
  pessoaId: string;
  nome: string;
  polo: string;
  papel: string;
}

export interface Vinculo {
  id: string;
  tipo: TipoVinculo;
  objeto: string | null;
  /** Pessoas do principal envolvidas no vinculado; nulo = todas. */
  pessoas: string[] | null;
  criadoPorNome: string | null;
  criadoEm: string;
  principal: ProcessoDoVinculo;
  vinculado: ProcessoDoVinculo;
  /** As partes do principal (para escolher o recorte e mostrar só as envolvidas). */
  partesDoPrincipal: ParteDoPrincipal[];
}

/** Número em "Outros números" que é de um processo do cadastro ainda não ligado: a ficha oferece vincular. */
export interface PossivelVinculo {
  numero: string;
  processo: ProcessoDoVinculo;
}

export interface VinculosDoProcesso {
  /** Sem a tabela no banco (migration ainda não aplicada): a ficha avisa e não oferece vincular. */
  disponivel: boolean;
  principal: Vinculo | null;
  vinculados: Vinculo[];
  possiveis: PossivelVinculo[];
}

export const SEM_VINCULOS: VinculosDoProcesso = { disponivel: true, principal: null, vinculados: [], possiveis: [] };

/** Tipo, objeto e recorte de partes vindos da tela, validados. `pessoas` vazio ou ausente = todas. */
export function dadosDoVinculo(corpo: Record<string, unknown>): { tipo: TipoVinculo; objeto: string | null; pessoas: string[] | null } {
  const tipo = TIPOS_VINCULO.find((item) => item.valor === corpo.tipo)?.valor;
  if (!tipo) throw new ProcessosError("Escolha o tipo do vínculo.", 400);
  let objeto: string | null = null;
  if (corpo.objeto !== undefined && corpo.objeto !== null) {
    if (typeof corpo.objeto !== "string") throw new ProcessosError("Objeto inválido.", 400);
    objeto = corpo.objeto.trim() || null;
    if (objeto && objeto.length > 500) throw new ProcessosError("O objeto passa de 500 caracteres.", 400);
  }
  let pessoas: string[] | null = null;
  if (corpo.pessoas !== undefined && corpo.pessoas !== null) {
    if (!Array.isArray(corpo.pessoas) || corpo.pessoas.some((item) => typeof item !== "string" || !/^[0-9a-f-]{36}$/i.test(item))) {
      throw new ProcessosError("Partes inválidas.", 400);
    }
    pessoas = corpo.pessoas.length ? [...new Set(corpo.pessoas as string[])] : null;
  }
  return { tipo, objeto, pessoas };
}

/**
 * Um nível só, um principal por processo: recusa ligar o processo a ele mesmo, dar segundo principal, fazer
 * principal de quem já é vinculado ou vinculado de quem já tem vinculados.
 */
export function conferirVinculo(situacao: {
  principalId: string;
  vinculadoId: string;
  /** O que vai ser principal já é vinculado de outro. */
  principalJaEVinculado: boolean;
  /** O que vai ser vinculado já tem um principal. */
  vinculadoJaTemPrincipal: boolean;
  /** O que vai ser vinculado já tem vinculados. */
  vinculadoTemVinculados: boolean;
}): void {
  if (situacao.principalId === situacao.vinculadoId) throw new ProcessosError("O processo não pode ser vinculado a ele mesmo.", 400);
  if (situacao.vinculadoJaTemPrincipal) throw new ProcessosError("Este processo já está vinculado a um principal. Desvincule antes.", 409);
  if (situacao.principalJaEVinculado) throw new ProcessosError("O principal escolhido já é vinculado de outro processo: vincule ao principal dele.", 409);
  if (situacao.vinculadoTemVinculados) throw new ProcessosError("Este processo já tem vinculados: ele não pode virar vinculado de outro.", 409);
}

/** Os CNJs (só dígitos) de "Outros números", em qualquer formato que o VIOS ou a IA tenham gravado. */
export function cnjsDosOutrosNumeros(outros: unknown): string[] {
  const lista = Array.isArray(outros) ? outros : typeof outros === "string" ? outros.split(/[\n;,]+/) : [];
  const achados: string[] = [];
  for (const item of lista) {
    if (typeof item !== "string") continue;
    for (const trecho of item.match(/\d[\d.\-\s]{18,}\d/g) ?? []) {
      const numero = numeroDaBusca(trecho);
      if (numero && "cnj" in numero && !achados.includes(numero.cnj)) achados.push(numero.cnj);
    }
  }
  return achados;
}

/** As partes do principal envolvidas no vinculado (todas, quando o vínculo não recorta). */
export function partesEnvolvidas<T extends { pessoaId: string }>(partes: T[], pessoas: string[] | null): T[] {
  if (!pessoas?.length) return partes;
  const escolhidas = new Set(pessoas);
  return partes.filter((parte) => escolhidas.has(parte.pessoaId));
}

/** "Recurso · só a penhora do imóvel · em face de Fulano" para selo e dica. */
export function descreverVinculo(vinculo: Pick<Vinculo, "tipo" | "objeto" | "pessoas" | "partesDoPrincipal">): string {
  const partes = vinculo.pessoas?.length ? partesEnvolvidas(vinculo.partesDoPrincipal, vinculo.pessoas).map((parte) => parte.nome) : [];
  return [rotuloDoVinculo(vinculo.tipo), vinculo.objeto, partes.length ? `envolve ${partes.join(", ")}` : null].filter(Boolean).join(" · ");
}

/**
 * Carteira: os vinculados saem da lista quando o principal está nela (o valor não conta duas vezes) e entram como
 * "+N" na linha do principal. Vinculado cujo principal não está na lista continua com linha própria.
 */
export function agruparNaCarteira<L extends { id: string }>(
  linhas: L[],
  vinculos: { principalId: string; vinculadoId: string; tipo: string; objeto: string | null; cnj: string | null }[]
): (L & { vinculados: { id: string; cnj: string | null; tipo: string; objeto: string | null }[] })[] {
  const presentes = new Set(linhas.map((linha) => linha.id));
  const doPrincipal = new Map<string, { id: string; cnj: string | null; tipo: string; objeto: string | null }[]>();
  const escondidos = new Set<string>();
  for (const vinculo of vinculos) {
    if (!presentes.has(vinculo.principalId)) continue;
    escondidos.add(vinculo.vinculadoId);
    doPrincipal.set(vinculo.principalId, [...(doPrincipal.get(vinculo.principalId) ?? []), { id: vinculo.vinculadoId, cnj: vinculo.cnj, tipo: vinculo.tipo, objeto: vinculo.objeto }]);
  }
  return linhas.filter((linha) => !escondidos.has(linha.id)).map((linha) => ({ ...linha, vinculados: doPrincipal.get(linha.id) ?? [] }));
}

const PLURAL: Record<TipoVinculo, string> = {
  recurso: "recursos",
  incidente: "incidentes",
  cumprimento: "cumprimentos de sentença",
  apenso: "apensos",
  conexo: "ações conexas",
  rj_do_devedor: "recuperações judiciais",
};

/** "+1 recurso", "+2 recursos", "+3 vinculados" (tipos diferentes). */
export function rotuloDosVinculados(vinculados: { tipo: string }[]): string | null {
  if (!vinculados.length) return null;
  const tipos = new Set(vinculados.map((item) => item.tipo));
  if (tipos.size > 1) return `+${vinculados.length} vinculados`;
  const tipo = vinculados[0].tipo as TipoVinculo;
  return vinculados.length === 1 ? `+1 ${rotuloDoVinculo(tipo).toLowerCase()}` : `+${vinculados.length} ${PLURAL[tipo] ?? "vinculados"}`;
}
