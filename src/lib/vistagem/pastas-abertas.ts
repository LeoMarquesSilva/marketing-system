import type { AberturaDaEntrada } from "@/lib/processos/entrada-robo";
import { camposDaConferencia } from "./busca";
import type { ConferenciaItem, PublicacaoStatus } from "./types";

/**
 * As pastas que o robô abriu no VIOS a partir de uma publicação sem pasta (pedido de 11/12/2026). Depois de liberada, a
 * publicação sai da Triagem Manual; aqui fica o que foi aberto, com a ATUALIZAÇÃO DE CADASTRO e onde a publicação está
 * agora. Só leitura: vem da fila do SAMA (operacao abrir_pasta). Desde 14/12/2026 aparecem na Conferência, aba "Abertura
 * de pasta", na mesma lista dos pedidos que foram à Central (`unirAberturas`); antes eram uma aba da Triagem Manual.
 */

/** Quantos dias para trás a aba mostra (pelo fim da abertura no robô). */
export const DIAS_PASTAS_ABERTAS = 90;

/** Colunas da fila do SAMA que a aba lê (sem os passos e as evidências do robô). */
export const COLUNAS_PASTAS_ABERTAS =
  "id, pasta, responsavel, criado_em, atualizado_em, ci:resultado->>ci_pasta, cnj:resultado->>cnj, tarefas:resultado->tarefas, publicacao:abertura->>publicacao_id, cliente:abertura->capa->>cliente";

/** A linha da fila do SAMA, como a consulta devolve. */
export interface LinhaPastaAberta {
  id: string;
  pasta: string | null;
  responsavel: string | null;
  criado_em: string;
  atualizado_em: string | null;
  ci: string | null;
  cnj: string | null;
  tarefas: unknown;
  publicacao: string | null;
  cliente: string | null;
}

/** A publicação da Vistagem que pediu a abertura. */
export interface PublicacaoDaPastaAberta {
  id: string;
  status: PublicacaoStatus;
  pastaCi: string | null;
  escritorio: string | null;
  tribunal: string | null;
  dataPublicacao: string | null;
}

export interface PastaAberta {
  /** Id do pedido na fila do robô. */
  id: string;
  processo: string;
  ci: string;
  cliente: string | null;
  pedidaPor: string | null;
  pedidaEm: string;
  abertaEm: string;
  /** A ATUALIZAÇÃO DE CADASTRO que a pasta nova leva: o CI, a data e a situação no VIOS (da cópia da madrugada). */
  cadastro: { ci: string | null; data: string | null; situacao: string | null; erro: string | null } | null;
  publicacao: PublicacaoDaPastaAberta | null;
  /** A publicação seguiu sem esta pasta: foi à Central antes de o robô terminar, ou tem outra CI. */
  semAPasta: boolean;
}

/**
 * Fora da Triagem Manual, mas ainda sem tarefa no robô: a pasta que ele abrir depois da liberação entra sozinha na
 * publicação (`pastaAbertaDepoisDeLiberar`), ao abrir a vistagem ou ao validar na Conferência.
 */
export function ehStatusQueEsperaAPasta(status: string): boolean {
  return status === "juridico_vistar" || status === "controladoria_vistar";
}

export const TAREFA_DO_CADASTRO = "ATUALIZAÇÃO DE CADASTRO";

type Objeto = Record<string, unknown>;
const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** "19/11/2026" (como o robô grava) → "2026-11-19"; o que já vem em ISO fica. */
export function dataIso(valor: unknown): string | null {
  const v = texto(valor);
  if (!v) return null;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(v);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;
}

/** A ATUALIZAÇÃO DE CADASTRO que o robô criou (ou tentou) na pasta nova. */
export function cadastroDaPasta(tarefas: unknown): { ci: string | null; data: string | null; erro: string | null } | null {
  if (!Array.isArray(tarefas)) return null;
  const tarefa = (tarefas as unknown[]).find(
    (item): item is Objeto => Boolean(item) && typeof item === "object" && texto((item as Objeto).tarefa) === TAREFA_DO_CADASTRO
  );
  if (!tarefa) return null;
  return { ci: texto(tarefa.ci_vios) ?? texto(tarefa.ci), data: dataIso(tarefa.data), erro: texto(tarefa.erro) };
}

/** A linha da fila como a aba mostra. Null se não for uma pasta aberta de verdade (sem CI ou sem a publicação). */
export function pastaAberta(
  linha: LinhaPastaAberta,
  publicacao: PublicacaoDaPastaAberta | null,
  situacaoNoVios: ReadonlyMap<string, string>
): PastaAberta | null {
  const ci = texto(linha.ci);
  if (!ci || !texto(linha.publicacao)) return null;
  const cadastro = cadastroDaPasta(linha.tarefas);
  return {
    id: linha.id,
    processo: texto(linha.cnj) ?? texto(linha.pasta) ?? "",
    ci,
    cliente: texto(linha.cliente),
    pedidaPor: texto(linha.responsavel),
    pedidaEm: linha.criado_em,
    abertaEm: linha.atualizado_em ?? linha.criado_em,
    cadastro: cadastro ? { ...cadastro, situacao: cadastro.ci ? (situacaoNoVios.get(cadastro.ci) ?? null) : null } : null,
    publicacao,
    semAPasta: Boolean(
      publicacao &&
        publicacao.pastaCi !== ci &&
        publicacao.status !== "descartada" &&
        publicacao.status !== "duplicidade" &&
        // Ainda sem pasta, na vistagem ou na conferência: a CI entra sozinha.
        (publicacao.pastaCi || !ehStatusQueEsperaAPasta(publicacao.status))
    ),
  };
}

/** Onde a publicação está agora (como no Histórico; a abertura de pasta, desde 01/12/2026, vira pedido em Pastas). */
export const SITUACAO_DA_PUBLICACAO: Record<PublicacaoStatus, string> = {
  captada: "Captada, esperando a triagem",
  duplicidade: "Marcada como duplicidade",
  descartada: "Descartada",
  triagem_pendente: "Ainda na Triagem Manual",
  juridico_vistar: "No jurídico, para vistar",
  controladoria_vistar: "Na Conferência",
  pronto_para_agendar: "Com o robô",
  agendado: "Agendada no VIOS",
  checado: "Checada",
  revisar: "Em revisão no Check",
  abertura_pasta: "Pedido de abertura de pasta",
};

/** Os campos que a busca da aba olha. */
export function camposDaPastaAberta(pasta: PastaAberta): string[] {
  return [pasta.processo, pasta.ci, pasta.cliente, pasta.pedidaPor, pasta.cadastro?.ci, pasta.publicacao?.escritorio, pasta.publicacao?.tribunal].filter(
    (campo): campo is string => Boolean(campo)
  );
}

/**
 * Uma linha da aba "Abertura de pasta": o pedido que foi à Central, a pasta que o robô abriu ou, na mesma publicação, os
 * dois. Desde 16/12/2026, também a linha da Entrada de clientes (módulo Processos), que vai direto ao robô e não tem
 * publicação.
 */
export interface AberturaUnida {
  /** Id da publicação; sem ela, o do pedido na fila do robô ou o da linha da Entrada de clientes. */
  id: string;
  item: ConferenciaItem | null;
  pasta: PastaAberta | null;
  entrada: AberturaDaEntrada | null;
  /** Quando a pasta foi aberta ou, sem ela, quando o pedido foi à Central (ou foi vistada). Ordena a lista. */
  em: string;
}

/**
 * Os pedidos da Central, as pastas abertas pelo robô e as da Entrada de clientes numa lista só, uma linha por publicação
 * (ou por linha da entrada), a mais nova primeiro.
 */
export function unirAberturas(itens: ConferenciaItem[], pastas: PastaAberta[], entradas: AberturaDaEntrada[] = []): AberturaUnida[] {
  const porPublicacao = new Map<string, AberturaUnida>();
  for (const item of itens) {
    const { id, centralEnviadaEm, vistadoEm } = item.publicacao;
    porPublicacao.set(id, { id, item, pasta: null, entrada: null, em: centralEnviadaEm ?? vistadoEm ?? "" });
  }
  // As pastas vêm da mais nova para a mais velha: se a publicação tiver duas, fica a última aberta.
  for (const pasta of pastas) {
    const id = pasta.publicacao?.id ?? pasta.id;
    const linha = porPublicacao.get(id);
    if (linha?.pasta) continue;
    porPublicacao.set(id, { id, item: linha?.item ?? null, pasta, entrada: null, em: pasta.abertaEm });
  }
  const daEntrada = entradas.map((entrada): AberturaUnida => ({ id: entrada.id, item: null, pasta: null, entrada, em: entrada.enviadaEm }));
  return [...porPublicacao.values(), ...daEntrada].sort((a, b) => Date.parse(b.em || "1970-01-01") - Date.parse(a.em || "1970-01-01"));
}

/** Filtro "Pasta" da aba: pelo que aconteceu com ela ou por onde foi pedida. */
export type FiltroAbertura = "" | "aberta" | "central" | "entrada" | "erro";

export function combinaComOFiltro(linha: AberturaUnida, filtro: FiltroAbertura): boolean {
  if (filtro === "aberta") return Boolean(linha.pasta || (linha.entrada?.situacao === "feito" && !linha.entrada.pastaJaExistia));
  if (filtro === "central") return Boolean(linha.item && !linha.pasta);
  if (filtro === "entrada") return Boolean(linha.entrada);
  if (filtro === "erro") return linha.entrada?.situacao === "erro";
  return true;
}

/** Os campos que a busca da lista unida olha. */
export function camposDaAbertura(linha: AberturaUnida): string[] {
  const { entrada } = linha;
  return [
    ...(linha.item ? camposDaConferencia(linha.item) : []),
    ...(linha.pasta ? camposDaPastaAberta(linha.pasta) : []),
    ...(entrada ? [entrada.processo, entrada.ci, entrada.cliente, entrada.pedidaPor, entrada.area, entrada.entrada.nome, ...entrada.tarefas.map((tarefa) => tarefa.ci)] : []),
  ].filter((campo): campo is string => Boolean(campo));
}
