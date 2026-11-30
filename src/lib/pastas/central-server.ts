import "server-only";

import { tokenGraph } from "@/lib/vistagem/sharepoint";
import { CAMPO, chavePessoa, usuarioDoEmail, type CamposDaCentral } from "./regras";
import { AREAS, DEPARTAMENTOS } from "./tipos";
import { PastasError } from "./server";

/**
 * A lista "SOLICITAÇÃO DE AGENDAMENTOS E REAGENDAMENTOS" (site CONTROLADORIAJURDICA), onde o Power Apps da Central de
 * Solicitações grava os pedidos de abertura de pasta. A mesma lista que a Vistagem usa (vistagem/sharepoint.ts).
 */
const GRAPH = "https://graph.microsoft.com/v1.0";
const SITE = "bpplaw2.sharepoint.com,48982ae6-70e4-47ef-94f5-1ae8ec3fbec4,3966f7f5-9dbf-47a8-abab-f35a490b8b11";
const LISTA = "d586975b-1c50-49ed-84e3-2cbe94c1e974";
/** "User Information List" do site: traduz o LookupId das colunas de pessoa (ENVIAR, AGENDADO POR, Criado por…). */
const LISTA_USUARIOS = "d4e48e9f-cf9c-4793-92f0-8aef5e35872f";

let token: { valor: string; ate: number } | null = null;

async function tokenDoGraph(): Promise<string> {
  if (token && Date.now() < token.ate) return token.valor;
  const valor = await tokenGraph();
  // O token vale 1 h; renova antes.
  token = { valor, ate: Date.now() + 45 * 60 * 1000 };
  return valor;
}

async function graph<T>(caminho: string, init: RequestInit = {}, contexto = "ler a Central do SharePoint"): Promise<T> {
  const resposta = await fetch(caminho.startsWith("http") ? caminho : `${GRAPH}${caminho}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${await tokenDoGraph()}`,
      // A lista passa de 5 mil itens: o filtro por data (coluna indexada) precisa deste aviso.
      Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
    cache: "no-store",
  });
  const corpo = (await resposta.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!resposta.ok || !corpo) {
    throw new PastasError(`O SharePoint respondeu ${resposta.status} ao ${contexto}: ${corpo?.error?.message ?? "sem detalhe"}`, 502);
  }
  return corpo;
}

/* ------------------------------------------------------------------ itens */

/** Itens da lista mudados desde `desde` (ISO), de todos os tipos: quem chama separa os de abertura. */
export async function itensMudadosDesde(desde: string): Promise<CamposDaCentral[]> {
  const itens: CamposDaCentral[] = [];
  const filtro = encodeURIComponent(`fields/Modified ge '${desde}'`);
  let proxima: string | undefined = `/sites/${SITE}/lists/${LISTA}/items?$expand=fields&$top=999&$filter=${filtro}`;
  while (proxima) {
    const pagina: { value: { id: string; fields: CamposDaCentral }[]; "@odata.nextLink"?: string } = await graph(proxima);
    for (const item of pagina.value) itens.push({ ...item.fields, id: item.id });
    proxima = pagina["@odata.nextLink"];
  }
  return itens;
}

type RespostaDosCampos = Record<string, unknown> & { Modified?: string };

/** Cria o item; devolve o número (ID) e quando a lista registrou. */
export async function criarItem(campos: Record<string, unknown>): Promise<{ id: string; modificadoEm: string | null }> {
  const item = await graph<{ id: string; fields?: RespostaDosCampos }>(
    `/sites/${SITE}/lists/${LISTA}/items`,
    { method: "POST", body: JSON.stringify({ fields: campos }) },
    "criar o pedido na Central"
  );
  return { id: item.id, modificadoEm: item.fields?.Modified ?? null };
}

/** Grava os campos num item que já existe; devolve quando a lista registrou. */
export async function atualizarItem(id: string, campos: Record<string, unknown>): Promise<{ modificadoEm: string | null }> {
  const resposta = await graph<RespostaDosCampos>(
    `/sites/${SITE}/lists/${LISTA}/items/${encodeURIComponent(id)}/fields`,
    { method: "PATCH", body: JSON.stringify(campos) },
    `gravar o andamento no item ${id} da Central`
  );
  return { modificadoEm: resposta.Modified ?? null };
}

export function linkDoItem(id: string): string {
  return `https://bpplaw2.sharepoint.com/sites/CONTROLADORIAJURDICA/Lists/SOLICITAO%20DE%20AGENDAMENTOS%20E%20REAGENDAMENTOS/DispForm.aspx?ID=${encodeURIComponent(id)}`;
}

/* ------------------------------------------------------------------ pessoas do site */

export interface PessoaDoSite {
  id: string;
  nome: string;
  email: string | null;
}

export interface PessoasDoSite {
  porId: Map<string, PessoaDoSite>;
  /** LookupId pelo nome (sem acento/caixa) ou pelo usuário do e-mail. */
  idDe: (nome: string | null, email?: string | null) => string | null;
}

const PESSOAS_MS = 6 * 60 * 60 * 1000;
let pessoasGuardadas: { em: number; promessa: Promise<PessoasDoSite> } | null = null;

/** Quem a lista conhece (521 pessoas em 30/11/2026), guardado por 6 h nesta instância. */
export function pessoasDoSite(): Promise<PessoasDoSite> {
  if (pessoasGuardadas && Date.now() - pessoasGuardadas.em < PESSOAS_MS) return pessoasGuardadas.promessa;
  const promessa = (async (): Promise<PessoasDoSite> => {
    const porId = new Map<string, PessoaDoSite>();
    let proxima: string | undefined = `/sites/${SITE}/lists/${LISTA_USUARIOS}/items?$expand=fields($select=Title,EMail)&$top=999`;
    while (proxima) {
      const pagina: { value: { id: string; fields: { Title?: string; EMail?: string } }[]; "@odata.nextLink"?: string } = await graph(
        proxima,
        {},
        "ler as pessoas do site"
      );
      for (const v of pagina.value) {
        const nome = v.fields.Title?.trim();
        if (nome) porId.set(String(v.id), { id: String(v.id), nome, email: v.fields.EMail?.trim().toLowerCase() || null });
      }
      proxima = pagina["@odata.nextLink"];
    }
    const porNome = new Map<string, PessoaDoSite>();
    const porEmail = new Map<string, PessoaDoSite>();
    for (const pessoa of porId.values()) {
      // Mesmo nome duas vezes (conta antiga): fica a que tem e-mail.
      const chave = chavePessoa(pessoa.nome);
      if (!porNome.has(chave) || (!porNome.get(chave)!.email && pessoa.email)) porNome.set(chave, pessoa);
      const usuario = usuarioDoEmail(pessoa.email);
      if (usuario) porEmail.set(usuario, pessoa);
    }
    return {
      porId,
      idDe: (nome, email) => (email ? porEmail.get(usuarioDoEmail(email))?.id : null) ?? (nome ? porNome.get(chavePessoa(nome))?.id ?? null : null),
    };
  })();
  promessa.catch(() => {
    if (pessoasGuardadas?.promessa === promessa) pessoasGuardadas = null;
  });
  pessoasGuardadas = { em: Date.now(), promessa };
  return promessa;
}

/* ------------------------------------------------------------------ opções das colunas */

export interface OpcoesDaCentral {
  tiposDeAcao: string[];
  clientes: string[];
  departamentos: string[];
  areas: string[];
}

const OPCOES_MS = 60 * 60 * 1000;
let opcoesGuardadas: { em: number; promessa: Promise<OpcoesDaCentral> } | null = null;

/** As opções das colunas de escolha, como o Power Apps mostra (guardadas por 1 h). */
export function opcoesDaCentral(): Promise<OpcoesDaCentral> {
  if (opcoesGuardadas && Date.now() - opcoesGuardadas.em < OPCOES_MS) return opcoesGuardadas.promessa;
  const promessa = graph<{ value: { name: string; choice?: { choices?: string[] } }[] }>(`/sites/${SITE}/lists/${LISTA}/columns`, {}, "ler as opções da Central").then(
    ({ value }) => {
      const opcoes = (nome: string) => value.find((coluna) => coluna.name === nome)?.choice?.choices ?? [];
      const ordenar = (lista: string[]) => [...new Set(lista.map((item) => item.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
      return {
        tiposDeAcao: ordenar(opcoes(CAMPO.tipoAcao)),
        clientes: ordenar(opcoes(CAMPO.cliente)),
        departamentos: opcoes(CAMPO.departamento).length ? opcoes(CAMPO.departamento) : [...DEPARTAMENTOS],
        areas: opcoes(CAMPO.area).length ? opcoes(CAMPO.area) : [...AREAS],
      };
    }
  );
  promessa.catch(() => {
    if (opcoesGuardadas?.promessa === promessa) opcoesGuardadas = null;
  });
  opcoesGuardadas = { em: Date.now(), promessa };
  return promessa;
}
