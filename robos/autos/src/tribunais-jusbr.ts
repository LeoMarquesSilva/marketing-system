import { setTimeout as dormir } from "node:timers/promises";
import type { ConectorJusbr } from "./conectores/jusbr.ts";
import { EsperaEsgotada, type Ambiente } from "./conectores/tipos.ts";
import { listaDoCatalogo } from "./peticoes-jusbr.ts";

/**
 * Mala Direta: o mapa dos tribunais no Jus.br (só leitura). Para cada tribunal, o que a tela de petição intercorrente
 * ofereceria: de onde vêm os tipos de documento (origem 1 TPU, 2 lista própria, 3 catálogo do portal), os tipos da
 * lista própria e os formulários que o tribunal pede. O robô manda ao Orquestra (bucket jusbr/tribunais.json) para a
 * controladoria ver, tribunal por tribunal, que tipo a peça e cada anexo vão levar antes de protocolar.
 */

type Bruto = Record<string, unknown>;
const objeto = (valor: unknown): Bruto | null => (valor && typeof valor === "object" && !Array.isArray(valor) ? (valor as Bruto) : null);
const lista = (valor: unknown): unknown[] => (Array.isArray(valor) ? valor : []);

const faixa = (prefixo: string, ate: number) => Array.from({ length: ate }, (_, i) => `${prefixo}${String(i + 1).padStart(2, "0")}`);

/** Os tribunais em que a Mala Direta pode protocolar (código J.TR do CNJ): STJ, TST, os 24 TRTs, os 6 TRFs e os 27 TJs. */
export const TRIBUNAIS_DO_MAPA: string[] = ["300", "500", ...faixa("5", 24), ...faixa("4", 6), ...faixa("8", 27)];

/** Um tipo da lista própria do tribunal: [id, nome, tipo (1 peça, 2 anexo, 3 os dois), funcionalidade]. */
export type TipoNoMapa = [number | string, string, number | null, string | null];

export interface TribunalNoMapa {
  jtr: string;
  /** 200 com a configuração; outro número: o que o portal respondeu. */
  status: number;
  sigla?: string;
  nome?: string;
  origem?: number | null;
  /** Códigos das funcionalidades (PETICAO_INTERCORRENTE, PETICAO_INICIAL…). */
  funcionalidades?: string[];
  tipos?: TipoNoMapa[];
  /** Formulários do tribunal na petição intercorrente (o robô manda em branco). */
  formularios?: Bruto[];
  /** Os tipos de arquivo que o tribunal aceita (extensão, tamanho…), como vieram, com um nível de objeto aberto. */
  tiposDeArquivo?: Bruto[];
  /** O resto da configuração (campos simples) e o tamanho do que é lista: para descobrir o que mais o tribunal pede. */
  outros?: Bruto;
  /** Um tipo da lista própria como veio (sem os objetos de dentro): para ver os campos de cada tipo. */
  exemploDeTipo?: Bruto | null;
  erro?: string;
}

/** Os campos simples de um objeto; listas e objetos viram "lista(N)"/"objeto(chaves)". Textos longos são cortados. */
function camposSimples(bruto: Bruto, limiteDoTexto = 300): Bruto {
  const saida: Bruto = {};
  for (const [chave, valor] of Object.entries(bruto)) {
    if (Array.isArray(valor)) saida[chave] = `lista(${valor.length})`;
    else if (valor && typeof valor === "object") saida[chave] = `objeto(${Object.keys(valor).slice(0, 12).join(",")})`;
    else if (typeof valor === "string" && valor.length > limiteDoTexto) saida[chave] = `${valor.slice(0, limiteDoTexto)}…`;
    else saida[chave] = valor;
  }
  return saida;
}

/** Os campos simples e, de cada objeto de dentro, os campos simples dele ("tipoArquivo.extensao"). */
function abrirUmNivel(bruto: Bruto): Bruto {
  const saida: Bruto = camposSimples(bruto);
  for (const [chave, valor] of Object.entries(bruto)) {
    const dentro = objeto(valor);
    if (dentro) for (const [k, v] of Object.entries(camposSimples(dentro))) saida[`${chave}.${k}`] = v;
  }
  return saida;
}

/** A configuração do tribunal (GET /v1/tribunal/listar?jtrTribunal=) resumida para o mapa. */
export function resumoDoTribunal(jtr: string, tribunal: Bruto): TribunalNoMapa {
  const funcionalidadesBrutas = lista(tribunal.tribunalFuncionalidade).map(objeto).filter((f): f is Bruto => Boolean(f));
  const intercorrente = funcionalidadesBrutas.find((f) => objeto(f.funcionalidades)?.codigo === "PETICAO_INTERCORRENTE");
  const formularios = lista(intercorrente?.tribunalFormularioFuncionalidades)
    .map(objeto)
    .filter((f): f is Bruto => Boolean(f))
    .map((f) => {
      const dinamico = objeto(f.formularioDinamico);
      return { ...camposSimples(f), formularioDinamico: dinamico ? { ...camposSimples(dinamico), estrutura: String(dinamico.estrutura ?? "").slice(0, 20_000) } : null };
    });
  const tiposBrutos = lista(tribunal.tribunalTipoDocumentos).map(objeto).filter((t): t is Bruto => Boolean(t));
  const tipos: TipoNoMapa[] = tiposBrutos
    .filter((t) => t.id !== undefined && t.id !== null)
    .map((t) => [
      t.id as number | string,
      String(t.nomeDocumento ?? t.descricao ?? "").trim(),
      t.tipo === undefined || t.tipo === null ? null : Number(t.tipo),
      (objeto(t.funcionalidade)?.codigo as string | undefined) ?? null,
    ]);
  return {
    jtr,
    status: 200,
    sigla: String(tribunal.siglaTribunal ?? tribunal.sigla ?? ""),
    nome: String(tribunal.nomeTribunal ?? tribunal.nome ?? ""),
    origem: objeto(tribunal.origemTipoDocumento)?.id === undefined ? null : Number(objeto(tribunal.origemTipoDocumento)!.id),
    funcionalidades: funcionalidadesBrutas.map((f) => String(objeto(f.funcionalidades)?.codigo ?? "?")),
    tipos,
    formularios,
    tiposDeArquivo: lista(tribunal.tribunalTipoArquivo).map(objeto).filter((a): a is Bruto => Boolean(a)).map(abrirUmNivel),
    outros: camposSimples(tribunal),
    exemploDeTipo: tiposBrutos[0] ? camposSimples(tiposBrutos[0]) : null,
  };
}

export interface MapaDosTribunais {
  em: string;
  tribunais: TribunalNoMapa[];
  /** O catálogo do portal (origem 3): [id, código, descrição]. */
  catalogo: [number | string, string | number | null, string][];
  /** A TPU (origem 1), só se algum tribunal usa: [código, nome]. */
  tpu: [number | string, string][] | null;
}

const curta = (erro: unknown) => (erro instanceof Error ? erro.message.split("\n")[0].slice(0, 200) : String(erro).slice(0, 200));

/**
 * Lê a configuração de cada tribunal no Jus.br, um por vez (só GET, 1,5 s entre um e outro). `digitos`: um processo
 * que a busca pela tela aceita, para renovar o token. Falha de um tribunal fica anotada nele; login que precisa de
 * pessoa (EsperaEsgotada) interrompe e sobe.
 */
export async function mapearTribunais(ambiente: Ambiente, jusbr: ConectorJusbr, digitos: string, jtrs = TRIBUNAIS_DO_MAPA): Promise<MapaDosTribunais> {
  const tribunais: TribunalNoMapa[] = [];
  for (const jtr of jtrs) {
    await ambiente.sinalDeVida?.();
    try {
      const { status, corpo } = await jusbr.lerDaApi(ambiente, digitos, `/v1/tribunal/listar?jtrTribunal=${jtr}`);
      const tribunal = objeto(lista(objeto(corpo)?.dadosResposta)[0]);
      tribunais.push(status === 200 && tribunal ? resumoDoTribunal(jtr, tribunal) : { jtr, status: status === 200 ? 204 : status });
    } catch (erro) {
      if (erro instanceof EsperaEsgotada) throw erro;
      tribunais.push({ jtr, status: 0, erro: curta(erro) });
    }
    await dormir(1_500);
  }
  let catalogo: MapaDosTribunais["catalogo"] = [];
  try {
    const { corpo } = await jusbr.lerDaApi(ambiente, digitos, "/v1/tipo/documento?size=1000");
    catalogo = (listaDoCatalogo(corpo) ?? [])
      .map(objeto)
      .filter((t): t is Bruto => Boolean(t) && t!.id !== undefined)
      .map((t) => [t.id as number | string, (t.codigo as string | number | null) ?? null, String(t.descricao ?? "").trim()]);
  } catch (erro) {
    if (erro instanceof EsperaEsgotada) throw erro;
  }
  let tpu: MapaDosTribunais["tpu"] = null;
  if (tribunais.some((t) => t.origem === 1)) {
    try {
      const { corpo } = await jusbr.lerDaApi(ambiente, digitos, "/v1/tpu/tipoDocumentos");
      tpu = (Array.isArray(corpo) ? corpo : (listaDoCatalogo(corpo) ?? []))
        .map(objeto)
        .filter((t): t is Bruto => Boolean(t) && t!.cod_item !== undefined && typeof t!.nome === "string")
        .map((t) => [t.cod_item as number | string, String(t.nome).trim()]);
    } catch (erro) {
      if (erro instanceof EsperaEsgotada) throw erro;
    }
  }
  return { em: new Date().toISOString(), tribunais, catalogo, tpu };
}

/** O corpo da Vercel vai até 4,5 MB: passando de 4 MB, corta as estruturas dos formulários e tira a TPU. */
export function mapaQueCabe(mapa: MapaDosTribunais, limite = 4_000_000): MapaDosTribunais {
  if (JSON.stringify(mapa).length <= limite) return mapa;
  const tribunais = mapa.tribunais.map((t) => ({
    ...t,
    formularios: t.formularios?.map((f) => {
      const dinamico = objeto(f.formularioDinamico);
      return dinamico ? { ...f, formularioDinamico: { ...dinamico, estrutura: String(dinamico.estrutura ?? "").slice(0, 2_000) } } : f;
    }),
  }));
  return { ...mapa, tribunais, tpu: null };
}
