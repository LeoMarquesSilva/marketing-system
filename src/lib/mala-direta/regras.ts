import { dataPorExtenso } from "./datas";
import { REFERENCIA_A_LOCALIZAR, textoDaReferencia } from "./referencia";
import type { Decisao, Item, Lote, Modelo, Rota, SituacaoJusbr, StatusProtocolo } from "./tipos";

/** Para comparar nomes: sem acento, minúsculo, espaços simples. */
export function chaveDeNome(nome: string | null | undefined): string {
  return (nome ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Os 20 dígitos do CNJ, ou null. */
export function digitosDoCnj(cnj: string | null | undefined): string | null {
  const d = (cnj ?? "").replace(/\D/g, "");
  return d.length === 20 ? d : null;
}

/** "0001234-56.2024.8.26.0100". */
export function mascaraCnj(digitos: string): string {
  return `${digitos.slice(0, 7)}-${digitos.slice(7, 9)}.${digitos.slice(9, 13)}.${digitos.slice(13, 14)}.${digitos.slice(14, 16)}.${digitos.slice(16, 20)}`;
}

/** Um CNJ no meio de um texto: com ou sem a máscara. */
const PADRAO_CNJ = /\d{7}-?\d{2}\.?\d{4}\.?\d\.?\d{2}\.?\d{4}/g;

/**
 * Os processos colados em "Só estes processos" (de uma planilha, de um e-mail…): cada CNJ achado no texto, com a
 * máscara, na ordem e sem repetir. O resto do texto é ignorado.
 */
export function cnjsDoTexto(texto: string): string[] {
  const cnjs = new Set<string>();
  for (const achado of texto.match(PADRAO_CNJ) ?? []) cnjs.add(mascaraCnj(achado.replace(/\D/g, "")));
  return [...cnjs];
}

/** Dígito verificador do CNJ (Resolução CNJ 65/2008: módulo 97). */
export function cnjConfere(digitos: string): boolean {
  if (!/^\d{20}$/.test(digitos)) return false;
  const numero = digitos.slice(0, 7);
  const dv = digitos.slice(7, 9);
  const resto = digitos.slice(9);
  const base = `${numero}${resto}00`;
  let modulo = 0;
  for (const c of base) modulo = (modulo * 10 + Number(c)) % 97;
  return String(98 - modulo).padStart(2, "0") === dv;
}

/**
 * Por onde o protocolo vai, pelo sistema do tribunal que o SIOE conhece (o robô confere na ficha do Jus.br antes):
 * PJe e e-SAJ pelo Jus.br; eproc pelo Jus.br, que termina no eproc do tribunal; sem sistema, tenta o Jus.br pelo
 * CNJ; o resto (Projudi, STJ, administrativo, físico…) à mão.
 */
export function rotaDoSistema(sistema: string | null | undefined, cnj: string | null | undefined): Rota {
  if (!digitosDoCnj(cnj)) return "manual";
  const s = chaveDeNome(sistema);
  if (!s) return "jusbr";
  if (s === "pje" || s.startsWith("e saj") || s === "esaj") return "jusbr";
  if (s.startsWith("e proc") || s === "eproc") return "eproc";
  return "manual";
}

const PROIBIDOS_NO_SHAREPOINT = /["*:<>?/\\|#%~&{}]+/g;

/** Nome que o SharePoint aceita: sem os caracteres proibidos, sem espaço ou ponto no fim, até 120 letras. */
export function nomeSeguro(nome: string): string {
  const limpo = nome.replace(PROIBIDOS_NO_SHAREPOINT, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  return limpo.replace(/[.\s]+$/, "") || "SEM NOME";
}

/** "GRUPO PAGUE MENOS - 02.12.2026" (o dia é AAAA-MM-DD). */
export function nomeDaPastaDoLote(grupo: string, dia: string): string {
  return nomeSeguro(`${grupo.toLocaleUpperCase("pt-BR")} - ${dia.slice(8, 10)}.${dia.slice(5, 7)}.${dia.slice(0, 4)}`);
}

/** "DOC1, DOC2, DOC3": um por anexo da petição. */
export function textoDosAnexos(quantos: number): string {
  return Array.from({ length: Math.max(0, quantos) }, (_, i) => `DOC${i + 1}`).join(", ");
}

/** Os valores dos campos do modelo para um processo. `dia` é a data da peça (AAAA-MM-DD). */
export function valoresDoItem(lote: Pick<Lote, "grupoCliente" | "anexos">, item: Item, dia: string): Record<string, string> {
  const digitos = digitosDoCnj(item.cnj);
  return {
    N_CNJ: digitos ? mascaraCnj(digitos) : (item.cnj ?? ""),
    CLIENTE: (item.clientePeca ?? item.cliente ?? "").trim(),
    GRUPO: lote.grupoCliente.replace(/^grupo\s+/i, ""),
    CI: item.ci ?? "",
    AREA: item.area ?? "",
    ACAO: item.acao ?? "",
    ADVOGADO: item.advogadoResponsavel ?? "",
    ANEXOS: textoDosAnexos(lote.anexos.length),
    REFERENCIA: item.referencia?.escolhida ? textoDaReferencia(item.referencia.escolhida) : REFERENCIA_A_LOCALIZAR,
    DATA: dataPorExtenso(dia),
  };
}

/** A mala com o modelo precisa de anexo: marcado assim, ou o texto cita os anexos ({{ANEXOS}}, senão sai "()"). */
export function modeloExigeAnexo(modelo: Pick<Modelo, "anexoObrigatorio" | "campos">): boolean {
  return modelo.anexoObrigatorio !== false || modelo.campos.some((c) => c.toUpperCase() === "ANEXOS");
}

const EMPRESA_NO_TEXTO = /\b(?:LTDA|Ltda|EIRELI|Eireli)\b|\bS\.\s?A\.|\bS\/A\b/;
const DOC_NO_TEXTO = /\bDOC\.?\s*\d{1,2}\b/gi;
const CNJ_NO_TEXTO = /\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/;
/** "Id b87ecad", "ID 224479033": a referência de uma peça só, que sairia igual em todas. */
const ID_NO_TEXTO = /\b[Ii][Dd]\.?:?\s+(?=[0-9a-f]*\d)(?:[0-9a-f]{7}|\d{5,11})\b/;

/** Até ~50 letras antes do achado (começando numa palavra), para o aviso mostrar onde está. */
function trechoAte(texto: string, inicio: number, fim: number): string {
  const linha = texto.lastIndexOf("\n", inicio - 1) + 1;
  let de = Math.max(linha, inicio - 50);
  if (de > linha) {
    const espaco = texto.indexOf(" ", de);
    de = espaco !== -1 && espaco < inicio ? espaco + 1 : de;
  }
  return `${de > linha ? "…" : ""}${texto.slice(de, fim)}`;
}

/**
 * O que sairia errado em toda peça de um modelo: nome de parte, anexos ou processo escritos à mão no texto (como na
 * Reiteração de Renúncia de 04/12, que foi com o cliente e os DOC1–3 de outra petição). `textoFixo` é o texto sem os
 * campos (`textoFixoDoModelo`). Só avisa: quem decide é a controladoria.
 */
export function avisosDoModelo(modelo: Pick<Modelo, "anexoObrigatorio" | "campos">, textoFixo: string): string[] {
  const avisos: string[] = [];
  const campos = new Set(modelo.campos.map((c) => c.toUpperCase()));
  if (!campos.has("CLIENTE")) {
    avisos.push("Não usa o campo CLIENTE: o nome da parte fica escrito no texto e sai igual em todas as peças. Troque o nome por {{CLIENTE}}.");
  }
  const empresa = EMPRESA_NO_TEXTO.exec(textoFixo);
  if (empresa) {
    avisos.push(`O texto tem um nome de empresa escrito à mão ("${trechoAte(textoFixo, empresa.index, empresa.index + empresa[0].length)}"). O nome da parte deve vir do campo {{CLIENTE}}.`);
  }
  const docs = [...new Set([...textoFixo.matchAll(DOC_NO_TEXTO)].map((m) => m[0]))];
  if (docs.length) {
    avisos.push(`O texto cita ${docs.join(", ")} escrito à mão. Use o campo {{ANEXOS}}, que numera os anexos de cada mala; se a peça vai sem anexo, tire a citação.`);
  }
  const cnj = CNJ_NO_TEXTO.exec(textoFixo);
  if (cnj) avisos.push(`O texto tem o processo ${cnj[0]} escrito à mão. Use o campo N_CNJ.`);
  const id = ID_NO_TEXTO.exec(textoFixo);
  if (id) avisos.push(`O texto cita o ${id[0]} escrito à mão. Use o campo {{REFERENCIA}}, que traz a última renúncia de cada processo.`);
  if (campos.has("ANEXOS") && modelo.anexoObrigatorio === false) {
    avisos.push("Usa o campo ANEXOS: a mala com este modelo vai pedir anexo, mesmo marcado como anexo opcional.");
  }
  return avisos;
}

/** O que a controladoria precisa olhar antes de validar um processo que recebe. */
export function alertasDoItem(item: Item, repetidos: ReadonlySet<string>): string[] {
  const alertas: string[] = [];
  const digitos = digitosDoCnj(item.cnj);
  if (!item.cnj?.trim()) alertas.push("Sem CNJ na pasta");
  else if (!digitos) alertas.push("CNJ incompleto");
  else if (!cnjConfere(digitos)) alertas.push("Dígito do CNJ não confere");
  if (digitos && repetidos.has(digitos)) alertas.push("CNJ repetido no lote");
  if (!(item.clientePeca ?? item.cliente)?.trim()) alertas.push("Sem nome do cliente para a peça");
  if (item.situacao && chaveDeNome(item.situacao) !== "ativo") alertas.push(`Situação no VIOS: ${item.situacao}`);
  if (item.rota === "manual") alertas.push("Protocolo à mão (fora do Jus.br)");
  // O que o robô viu no Jus.br (só leitura): o que impede o protocolo pelo portal.
  if (item.jusbr?.situacao === "nao_permite") alertas.push("O Jus.br não deixa peticionar neste processo");
  else if (item.jusbr?.situacao === "nao_encontrado") alertas.push("O Jus.br não achou o processo");
  else if (item.jusbr?.situacao === "stj") alertas.push("No Jus.br a petição termina no STJ");
  if (item.pecaErro) alertas.push(`Peça: ${item.pecaErro}`);
  return alertas;
}

/** CNJs que aparecem em mais de um processo que recebe. */
export function cnjsRepetidos(itens: Item[]): Set<string> {
  const vistos = new Set<string>();
  const repetidos = new Set<string>();
  for (const item of itens) {
    if (item.decisao !== "recebe") continue;
    const d = digitosDoCnj(item.cnj);
    if (!d) continue;
    if (vistos.has(d)) repetidos.add(d);
    vistos.add(d);
  }
  return repetidos;
}

export interface ProgressoDoResponsavel {
  responsavel: string;
  total: number;
  respondidos: number;
  recebe: number;
}

/** Quanto cada advogado responsável já respondeu, quem falta mais primeiro. */
export function progressoPorResponsavel(itens: Item[]): ProgressoDoResponsavel[] {
  const mapa = new Map<string, ProgressoDoResponsavel>();
  for (const item of itens) {
    // Processo com pastas de dois advogados conta para os dois (qualquer um responde).
    const nomes = separarNomes(item.advogadoResponsavel);
    for (const nome of nomes.length ? nomes : ["Sem responsável no VIOS"]) {
      const atual = mapa.get(nome) ?? { responsavel: nome, total: 0, respondidos: 0, recebe: 0 };
      atual.total++;
      if (item.decisao !== "pendente") atual.respondidos++;
      if (item.decisao === "recebe") atual.recebe++;
      mapa.set(nome, atual);
    }
  }
  return [...mapa.values()].sort((a, b) => b.total - b.respondidos - (a.total - a.respondidos) || a.responsavel.localeCompare(b.responsavel, "pt-BR"));
}

/** O item é de um dos responsáveis (pela grafia do nome no SIOE). */
export function ehDoResponsavel(item: Pick<Item, "advogadoResponsavel">, chaves: ReadonlySet<string>): boolean {
  return separarNomes(item.advogadoResponsavel).some((nome) => chaves.has(chaveDeNome(nome)));
}

/** Separa os nomes quando as pastas do mesmo processo têm advogados (ou clientes, situações…) diferentes. */
export const SEPARADOR_DE_NOMES = " / ";

/** Os nomes de um campo do processo (advogados, clientes): um por pasta do mesmo CNJ, sem repetir. */
export function separarNomes(nomes: string | null | undefined): string[] {
  return (nomes ?? "")
    .split(SEPARADOR_DE_NOMES)
    .map((nome) => nome.trim())
    .filter(Boolean);
}

/** "A", "A e B", "A, B e C": os clientes do mesmo processo no texto da peça. */
export function listaPorExtenso(nomes: string[]): string {
  return nomes.length <= 1 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

/** O que a mala direta lê de uma pasta do SIOE. */
export interface PastaParaJuntar {
  ci: string;
  cnj: string | null;
  cliente: string | null;
  area: string | null;
  advogadoResponsavel: string | null;
  situacao: string | null;
  acao: string | null;
  faseProcessual: string | null;
  sistemaTribunal: string | null;
}

/** Os valores sem repetir (pela chave do nome), na ordem das pastas, juntos com " / ". */
function juntarNomes(valores: (string | null)[]): string | null {
  const vistos = new Map<string, string>();
  for (const valor of valores) {
    const limpo = valor?.trim() ?? "";
    const chave = chaveDeNome(limpo);
    if (chave && !vistos.has(chave)) vistos.set(chave, limpo);
  }
  return [...vistos.values()].join(SEPARADOR_DE_NOMES) || null;
}

/**
 * A mala direta é por processo, não por pasta: as pastas do mesmo CNJ (2 CIs do mesmo processo, até de clientes
 * diferentes do grupo) viram um processo só, com as CIs juntas ("32667, 32668"), os clientes na peça ("A e B") e os
 * responsáveis de todas ("Renato / Fernanda": qualquer um responde). Sem CNJ completo, cada pasta fica sozinha.
 */
export function juntarPorProcesso<T extends PastaParaJuntar>(pastas: T[]): (T & { clientePeca: string | null; pastas: number })[] {
  const porProcesso = new Map<string, T[]>();
  for (const pasta of pastas) {
    const digitos = digitosDoCnj(pasta.cnj);
    const chave = digitos ? `cnj:${digitos}` : `ci:${pasta.ci}`;
    porProcesso.set(chave, [...(porProcesso.get(chave) ?? []), pasta]);
  }
  return [...porProcesso.values()].map((doProcesso) => {
    const ordem = [...doProcesso].sort((a, b) => Number(a.ci) - Number(b.ci) || a.ci.localeCompare(b.ci));
    const clientes = separarNomes(juntarNomes(ordem.map((p) => p.cliente)));
    return {
      ...ordem[0],
      ci: [...new Set(ordem.map((p) => p.ci))].join(", "),
      cliente: clientes.join(SEPARADOR_DE_NOMES) || null,
      clientePeca: listaPorExtenso(clientes) || null,
      area: juntarNomes(ordem.map((p) => p.area)),
      advogadoResponsavel: juntarNomes(ordem.map((p) => p.advogadoResponsavel)),
      situacao: juntarNomes(ordem.map((p) => p.situacao)),
      acao: juntarNomes(ordem.map((p) => p.acao)),
      faseProcessual: juntarNomes(ordem.map((p) => p.faseProcessual)),
      sistemaTribunal: ordem.find((p) => p.sistemaTribunal?.trim())?.sistemaTribunal ?? null,
      pastas: ordem.length,
    };
  });
}

/** Data de hoje em Brasília (AAAA-MM-DD). */
export function hojeEmBrasilia(agora = Date.now()): string {
  return new Date(agora - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function dataBr(iso: string | null): string {
  if (!iso) return "";
  const t = new Date(Date.parse(iso) - 3 * 60 * 60 * 1000).toISOString();
  return `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)}`;
}

/**
 * As linhas da base validada (.xlsx do SharePoint), na ordem das colunas da "PLANILHA PADRÃO MALA DIRETA E CADASTRO"
 * (aba 2. MANIFESTAÇÕES - RENÚNCIAS) mais o que o Orquestra sabe da pasta. `recebem` e `naoRecebem` viram duas abas.
 */
export function linhasDaBase(lote: Pick<Lote, "grupoCliente" | "modeloNome">, itens: Item[]): { recebem: Record<string, string>[]; naoRecebem: Record<string, string>[] } {
  const ordenados = [...itens].sort((a, b) => (a.cnj ?? "").localeCompare(b.cnj ?? ""));
  const recebem = ordenados
    .filter((item) => item.decisao === "recebe")
    .map((item) => {
      const digitos = digitosDoCnj(item.cnj);
      return {
        "ÁREA DO PROCESSO": item.area ?? "",
        N_CNJ: digitos ? mascaraCnj(digitos) : (item.cnj ?? ""),
        "SITUAÇÃO DO PROCESSO": item.situacao ?? "",
        "TIPO DA AÇÃO": item.acao ?? "",
        "FASE PROCESSUAL": item.faseProcessual ?? "",
        "QUEM DEVEMOS HABILITAR? NOME DO CLIENTE": (item.clientePeca ?? item.cliente ?? "").trim(),
        "HABILITAR/RENUNCIAR PELA MALA DIRETA?": "SIM",
        CI: item.ci ?? "",
        GRUPO: lote.grupoCliente,
        "CLIENTE NA PASTA": item.cliente ?? "",
        "ADVOGADO RESPONSÁVEL": item.advogadoResponsavel ?? "",
        "SISTEMA DO TRIBUNAL": item.sistemaTribunal ?? "",
        PROTOCOLO: item.rota === "manual" ? "À mão" : item.rota === "eproc" ? "eproc (pelo Jus.br)" : "Jus.br",
        "CONFERIDO POR": item.decididoPor ?? "",
        "CONFERIDO EM": dataBr(item.decididoEm),
        MODELO: lote.modeloNome,
      };
    });
  const naoRecebem = ordenados
    .filter((item) => item.decisao === "nao_recebe")
    .map((item) => ({
      N_CNJ: item.cnj ?? "",
      CI: item.ci ?? "",
      "CLIENTE NA PASTA": item.cliente ?? "",
      "ADVOGADO RESPONSÁVEL": item.advogadoResponsavel ?? "",
      MOTIVO: item.motivo ?? "",
      "CONFERIDO POR": item.decididoPor ?? "",
      "CONFERIDO EM": dataBr(item.decididoEm),
    }));
  return { recebem, naoRecebem };
}

/** Nome do arquivo da petição de um processo: "<CNJ>.pdf", como a macro de hoje. */
export function nomeDaPeca(item: Pick<Item, "cnj" | "ci">): string {
  const digitos = digitosDoCnj(item.cnj);
  return nomeSeguro(`${digitos ? mascaraCnj(digitos) : item.cnj || `CI ${item.ci}`}.pdf`);
}

/** Subpasta do processo: o CNJ (ou a CI, sem CNJ). */
export function nomeDaSubpasta(item: Pick<Item, "cnj" | "ci">): string {
  const digitos = digitosDoCnj(item.cnj);
  return nomeSeguro(digitos ? mascaraCnj(digitos) : item.cnj || `CI ${item.ci}`);
}

/** "COMPROVANTE - 2026120212345.pdf". */
export function nomeDoComprovante(numero: string | null): string {
  return nomeSeguro(`COMPROVANTE - ${numero?.trim() || "PROTOCOLO"}.pdf`);
}

/** O que decide se um processo pode ir ao robô (do banco ou da tela). */
export interface ProcessoParaORobo {
  decisao: Decisao;
  cnj: string | null;
  rota: Rota | null;
  temPeca: boolean;
  protocoloStatus: StatusProtocolo;
  jusbrSituacao: SituacaoJusbr | null;
  /** O tribunal da consulta ao Jus.br ("TJSP"…): o eproc do TJSP vai ao robô do eproc. */
  jusbrTribunal?: string | null;
}

/**
 * A petição termina no eproc do TJSP (o Jus.br só abre o sistema do tribunal): quem protocola é a parte do eproc
 * do robo-mala-direta, que entra no eproc com o login do advogado. Decisão de 09/12/2026.
 */
export function ehEprocDoTjsp(situacao: SituacaoJusbr | null | undefined, tribunal: string | null | undefined): boolean {
  return situacao === "eproc" && (tribunal ?? "").trim().toUpperCase() === "TJSP";
}

/** Situações do protocolo em que a controladoria pode mandar o processo ao robô. */
export const PODE_IR_AO_ROBO: StatusProtocolo[] = ["aguardando", "erro", "rascunho"];

/** Por que o processo não pode ir ao robô (null: pode). */
export function motivoDeNaoIrAoRobo(p: ProcessoParaORobo): string | null {
  const eprocDoTjsp = ehEprocDoTjsp(p.jusbrSituacao, p.jusbrTribunal);
  if (p.decisao !== "recebe") return "não recebe a mala direta";
  if (!p.cnj) return "não tem CNJ";
  if (p.rota === "manual") return "a rota é manual";
  if (p.rota === "eproc" && !eprocDoTjsp) return p.jusbrSituacao ? "a rota é o eproc: protocole à mão" : "a rota é o eproc: espere a consulta ao Jus.br";
  if (!p.temPeca) return "a peça ainda não foi gerada";
  if (!PODE_IR_AO_ROBO.includes(p.protocoloStatus)) return `o protocolo está como "${p.protocoloStatus}"`;
  if (p.jusbrSituacao === "eproc" && !eprocDoTjsp) return "no Jus.br a petição termina no eproc de outro tribunal: protocole à mão";
  if (p.jusbrSituacao === "stj") return "no Jus.br a petição termina no STJ: protocole à mão";
  if (p.jusbrSituacao && p.jusbrSituacao !== "pode" && p.jusbrSituacao !== "erro" && !eprocDoTjsp) return "o Jus.br não deixa peticionar neste processo";
  return null;
}

/** O processo da tela no formato da regra. */
export function itemParaORobo(item: Item): ProcessoParaORobo {
  return {
    decisao: item.decisao,
    cnj: item.cnj,
    rota: item.rota,
    temPeca: Boolean(item.pecaGeradaEm),
    protocoloStatus: item.protocoloStatus,
    jusbrSituacao: item.jusbr?.situacao ?? null,
    jusbrTribunal: item.jusbr?.tribunal ?? null,
  };
}
