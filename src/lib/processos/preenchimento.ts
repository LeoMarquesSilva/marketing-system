import { perfilDaArea, type PerfilArea } from "./areas";
import { CAMPOS, campoPorChave, estaPreenchido, type Valores } from "./campos";
import { ITENS_TRABALHISTAS, itensDoSaneamentoTrabalhista, type ContagensTrabalhistas } from "./trabalhista";
import type { ItemSaneamento, Parte, Preenchimento } from "./types";

/**
 * Saneamento: quanto da lista de campos da equipe de Recuperação de Crédito está preenchido em cada
 * processo. Os campos simples vêm do catálogo (naLista); os itens de partes olham proc_partes.
 * Item marcado como "não se aplica" (ex.: não há fiador) sai da conta. Também saem sozinhos, enquanto
 * vazios, os itens opcionais (outros números, acordo) e as datas de arquivamento e encerramento de
 * processo ativo.
 */

type ItemDePartes = { chave: string; rotulo: string; origem: "vios" | "novo"; ok: (partes: Parte[]) => boolean };

const PAPEIS_SOCIETARIOS = new Set(["representante", "socio", "administrador"]);
const PAPEIS_GARANTIA = new Set(["corresponsavel", "fiador", "avalista"]);

const partesDoPolo = (partes: Parte[], polo: string) => partes.filter((parte) => parte.papel === "parte" && parte.polo === polo);
const devedores = (partes: Parte[]) => partes.filter((parte) => parte.devedor);
const todos = <T,>(lista: T[], teste: (item: T) => boolean) => lista.length > 0 && lista.every(teste);

/** Advogados do devedor: os ligados a ele (referente a) ou, sem ligação, os do mesmo polo. */
function advogadosDoDevedor(partes: Parte[]): Parte[] {
  const alvo = devedores(partes);
  const ids = new Set(alvo.map((parte) => parte.id));
  const polos = new Set(alvo.map((parte) => parte.polo));
  return partes.filter((parte) => parte.papel === "advogado" && (parte.referenteA ? ids.has(parte.referenteA) : polos.has(parte.polo)));
}

export const ITENS_DE_PARTES: ItemDePartes[] = [
  { chave: "parte_ativa", rotulo: "Parte ativa: nome ou razão social", origem: "vios", ok: (partes) => partesDoPolo(partes, "ativo").length > 0 },
  { chave: "parte_ativa_documento", rotulo: "Parte ativa: CPF/CNPJ", origem: "vios", ok: (partes) => todos(partesDoPolo(partes, "ativo"), (parte) => Boolean(parte.documento)) },
  { chave: "parte_passiva", rotulo: "Parte passiva: nome ou razão social", origem: "vios", ok: (partes) => partesDoPolo(partes, "passivo").length > 0 },
  { chave: "parte_passiva_documento", rotulo: "Parte passiva: CPF/CNPJ", origem: "vios", ok: (partes) => todos(partesDoPolo(partes, "passivo"), (parte) => Boolean(parte.documento)) },
  { chave: "executado_enderecos", rotulo: "Executado: endereços", origem: "novo", ok: (partes) => todos(devedores(partes), (parte) => parte.enderecos.length > 0) },
  { chave: "executado_contatos", rotulo: "Executado: celular/WhatsApp, e-mail, site", origem: "novo", ok: (partes) => todos(devedores(partes), (parte) => parte.contatos.length > 0) },
  { chave: "representantes", rotulo: "Representantes, sócios, administradores", origem: "novo", ok: (partes) => partes.some((parte) => PAPEIS_SOCIETARIOS.has(parte.papel)) },
  { chave: "corresponsaveis", rotulo: "Corresponsáveis, fiadores, avalistas", origem: "novo", ok: (partes) => partes.some((parte) => PAPEIS_GARANTIA.has(parte.papel)) },
  { chave: "advogado_executado", rotulo: "Advogado do executado: nome e OAB", origem: "novo", ok: (partes) => todos(advogadosDoDevedor(partes), (parte) => Boolean(parte.oab)) },
  { chave: "advogado_executado_contatos", rotulo: "Advogado do executado: telefone, WhatsApp, e-mail", origem: "novo", ok: (partes) => todos(advogadosDoDevedor(partes), (parte) => parte.contatos.length > 0) },
];

/** Ordem da lista enviada pela equipe: os itens de partes entram depois do polo do cliente. */
const DEPOIS_DE = "polo_cliente";

function itensNaOrdem(): { chave: string; rotulo: string; origem: "vios" | "novo"; partes?: ItemDePartes }[] {
  const simples = CAMPOS.filter((item) => item.naLista).map((item) => ({ chave: item.chave, rotulo: item.rotulo, origem: item.origem }));
  const corte = simples.findIndex((item) => item.chave === DEPOIS_DE) + 1;
  const dePartes = ITENS_DE_PARTES.map((item) => ({ chave: item.chave, rotulo: item.rotulo, origem: item.origem, partes: item }));
  return [...simples.slice(0, corte), ...dePartes, ...simples.slice(corte)];
}

export const ITENS_SANEAMENTO = itensNaOrdem();

/** Só existem em alguns processos (não há outro número, não houve acordo): vazios, não contam como falta. */
const OPCIONAIS = new Set(["outros_numeros", "data_acordo", "valor_acordo"]);
/** Só fazem sentido depois que o processo deixa de estar ativo. */
const SO_ENCERRADO = new Set(["data_arquivamento", "data_encerramento"]);

function dispensado(chave: string, valores: Valores): boolean {
  if (OPCIONAIS.has(chave)) return true;
  return SO_ENCERRADO.has(chave) && /^ativo/i.test(String(valores.situacao ?? ""));
}

/* ----------------------------------------------------------- contencioso */

/**
 * Áreas sem roteiro feito com a equipe (Cível, Tributário, Contratos, Insolvência e as demais): a lista de praxe do
 * contencioso. Capa e partes como no VIOS, advogado da parte contrária, decisões, trânsito e garantia do juízo, e o
 * risco como pedem as auditorias (CPC 25: probabilidade de perda, valor estimado e provisão). Cada área soma os campos
 * típicos dela. Os itens `opcional` saem da conta enquanto vazios quando a regra diz que não cabem.
 */
export interface ItemContencioso {
  chave: string;
  rotulo: string;
  origem: "vios" | "novo";
  ok: (valores: Valores, partes: Parte[]) => boolean;
  opcional?: (valores: Valores) => boolean;
}

const preenchido = (chave: string) => (valores: Valores) => estaPreenchido(valores[chave]);
const doCampo = (chave: string, opcional?: ItemContencioso["opcional"], rotulo?: string): ItemContencioso => {
  const item = campoPorChave(chave);
  if (!item) throw new Error(`Campo do saneamento sem catálogo: ${chave}`);
  return { chave, rotulo: rotulo ?? item.rotulo, origem: item.origem, ok: preenchido(chave), ...(opcional ? { opcional } : {}) };
};
const daPartes = (chave: string, rotulo?: string): ItemContencioso => {
  const item = ITENS_DE_PARTES.find((parte) => parte.chave === chave)!;
  return { chave, rotulo: rotulo ?? item.rotulo, origem: item.origem, ok: (_valores, partes) => item.ok(partes) };
};
const sempre = () => true;
const ativo = (valores: Valores) => /^ativo/i.test(String(valores.situacao ?? ""));
const semSentenca = (valores: Valores) => !/recurs|execu|cumprimento|transit|encerr|arquiv/i.test(`${valores.fase ?? ""} ${valores.situacao ?? ""}`);
const naoProvavel = (valores: Valores) => !/provav/i.test(String(valores.probabilidade ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, ""));

const CAPA_CONTENCIOSO: ItemContencioso[] = [
  doCampo("cnj"),
  doCampo("area"),
  doCampo("acao"),
  doCampo("fase"),
  doCampo("situacao"),
  doCampo("jurisdicao_atual", undefined, "Instância / jurisdição atual"),
  doCampo("advogado_responsavel"),
  doCampo("grupo_cliente"),
  doCampo("polo_cliente"),
  daPartes("parte_ativa"),
  daPartes("parte_ativa_documento"),
  daPartes("parte_passiva"),
  daPartes("parte_passiva_documento"),
  { ...daPartes("advogado_executado", "Advogado da parte contrária: nome e OAB"), chave: "advogado_contrario" },
  doCampo("justica"),
  doCampo("uf"),
  doCampo("comarca_tribunal"),
  doCampo("orgao_julgador"),
  doCampo("data_distribuicao"),
  doCampo("data_citacao"),
  doCampo("valor_acao", undefined, "Valor da causa"),
  doCampo("objeto", undefined, "Objeto / pedidos"),
];

const DECISOES_E_RISCO: ItemContencioso[] = [
  doCampo("decisoes_relevantes"),
  doCampo("resultado_sentenca", semSentenca),
  doCampo("transito_julgado", (valores) => !/transit|encerr|arquiv|baixad/i.test(`${valores.fase ?? ""} ${valores.situacao ?? ""}`)),
  doCampo("deposito_judicial", sempre),
  doCampo("probabilidade", undefined, "Probabilidade de perda (provável, possível, remota)"),
  doCampo("valor_risco", undefined, "Valor estimado da perda"),
  doCampo("valor_provisionado", naoProvavel),
  doCampo("parecer_risco"),
  doCampo("sintese"),
  doCampo("ultimo_andamento_texto"),
  doCampo("data_arquivamento", ativo),
  doCampo("data_encerramento", ativo),
];

const DA_AREA: Record<Exclude<PerfilArea, "rec_credito" | "trabalhista">, ItemContencioso[]> = {
  civel: [],
  contencioso: [],
  tributario: [
    doCampo("tributo"),
    doCampo("esfera"),
    doCampo("numero_cda"),
    doCampo("periodo_apuracao"),
    doCampo("valor_debito"),
    doCampo("garantia_tipo"),
    doCampo("garantia_valor", (valores) => !valores.garantia_tipo || valores.garantia_tipo === "nenhuma"),
    doCampo("exigibilidade_suspensa"),
    doCampo("tese"),
  ],
  insolvencia: [
    doCampo("tipo_insolvencia"),
    doCampo("administrador_judicial"),
    doCampo("classe_credito"),
    doCampo("valor_credito"),
    doCampo("situacao_credito"),
    doCampo("data_deferimento"),
    doCampo("situacao_plano", (valores) => valores.tipo_insolvencia === "falencia"),
    doCampo("data_agc", sempre),
  ],
  contratos: [doCampo("contrato_discutido"), doCampo("data_contrato"), doCampo("valor_contrato"), doCampo("obrigacao_discutida"), doCampo("multa_contratual", sempre)],
};

export function itensDoContencioso(perfil: PerfilArea): ItemContencioso[] {
  const proprios = perfil === "rec_credito" || perfil === "trabalhista" ? [] : DA_AREA[perfil];
  return [...CAPA_CONTENCIOSO, ...proprios, ...DECISOES_E_RISCO];
}

/** Todas as chaves de saneamento de todas as listas, com o rótulo (para "não se aplica" e o histórico). */
export const ROTULOS_DO_SANEAMENTO = new Map<string, string>([
  ...ITENS_SANEAMENTO.map((item) => [item.chave, item.rotulo] as const),
  ...ITENS_TRABALHISTAS.map((item) => [item.chave, item.rotulo] as const),
  ...(["civel", "tributario", "insolvencia", "contratos"] as const).flatMap((perfil) => itensDoContencioso(perfil).map((item) => [item.chave, item.rotulo] as const)),
]);

function itensDoSaneamentoContencioso(perfil: PerfilArea, valores: Valores, partes: Parte[], naoAplicaveis: string[]): ItemSaneamento[] {
  const fora = new Set(naoAplicaveis);
  return itensDoContencioso(perfil).map((item) => {
    const base = { chave: item.chave, rotulo: item.rotulo, origem: item.origem };
    if (fora.has(item.chave)) return { ...base, estado: "nao_se_aplica" as const };
    const ok = item.ok(valores, partes);
    if (!ok && item.opcional?.(valores)) return { ...base, estado: "nao_se_aplica" as const, automatico: true };
    return { ...base, estado: ok ? ("ok" as const) : ("falta" as const) };
  });
}

/**
 * Cada área usa a sua lista: Trabalhista a da equipe trabalhista (contrato, pedidos, laudo, decisões, risco e
 * advogado do reclamante), Rec. Crédito a da equipe de Rec. Crédito e as demais a de praxe do contencioso.
 */
export function calcularPreenchimento(valores: Valores, partes: Parte[], naoAplicaveis: string[] = [], contagens: ContagensTrabalhistas = { pedidos: 0 }): Preenchimento {
  const perfil = perfilDaArea(valores.area);
  if (perfil === "trabalhista") return resumir(itensDoSaneamentoTrabalhista(valores, partes, naoAplicaveis, contagens));
  if (perfil !== "rec_credito") return resumir(itensDoSaneamentoContencioso(perfil, valores, partes, naoAplicaveis));
  const fora = new Set(naoAplicaveis);
  const itens: ItemSaneamento[] = ITENS_SANEAMENTO.map((item) => {
    if (fora.has(item.chave)) return { chave: item.chave, rotulo: item.rotulo, origem: item.origem, estado: "nao_se_aplica" };
    const ok = item.partes ? item.partes.ok(partes) : estaPreenchido(valores[item.chave]);
    if (!ok && dispensado(item.chave, valores)) return { chave: item.chave, rotulo: item.rotulo, origem: item.origem, estado: "nao_se_aplica", automatico: true };
    return { chave: item.chave, rotulo: item.rotulo, origem: item.origem, estado: ok ? "ok" : "falta" };
  });
  return resumir(itens);
}

function resumir(itens: ItemSaneamento[]): Preenchimento {
  const contam = itens.filter((item) => item.estado !== "nao_se_aplica");
  const feitos = contam.filter((item) => item.estado === "ok").length;
  return { itens, feitos, total: contam.length, percentual: contam.length ? Math.round((feitos / contam.length) * 100) : 100 };
}
