import { perfilDaArea, ROTULO_DO_PERFIL, type PerfilArea } from "./areas";
import { campoPorChave, formatarValor, type Valores } from "./campos";
import { ITENS_SANEAMENTO, calcularPreenchimento, itensDoContencioso } from "./preenchimento";
import { ITENS_TRABALHISTAS, advogadosDoReclamante, emailsDaParte, poloDoReclamante, type ContagensTrabalhistas } from "./trabalhista";
import { rotuloDoPapel, type Contato, type Parte } from "./types";

/**
 * Linhas da planilha de processos: uma coluna por item do saneamento da área do processo (Rec. Crédito, na ordem
 * da equipe; Trabalhista; ou a lista de praxe do contencioso de cada área). Sem servidor, para dar para testar.
 */

export interface ColunaPlanilha {
  chave: string;
  rotulo: string;
  origem: "vios" | "novo";
}

export const COLUNAS_PLANILHA: ColunaPlanilha[] = ITENS_SANEAMENTO.map((item) => ({ chave: item.chave, rotulo: item.rotulo, origem: item.origem }));

const juntar = (itens: (string | null | undefined)[]) => itens.filter(Boolean).join("\n");

function contato(item: Contato): string {
  return `${item.valor}${item.whatsapp ? " (WhatsApp)" : ""}`;
}

function comDocumento(parte: Parte): string {
  return parte.documento ? `${parte.nome} (${parte.documento})` : parte.nome;
}

const PARTES: Record<string, (partes: Parte[]) => string> = {
  parte_ativa: (partes) => juntar(partes.filter((parte) => parte.papel === "parte" && parte.polo === "ativo").map((parte) => parte.nome)),
  parte_ativa_documento: (partes) => juntar(partes.filter((parte) => parte.papel === "parte" && parte.polo === "ativo").map((parte) => parte.documento)),
  parte_passiva: (partes) => juntar(partes.filter((parte) => parte.papel === "parte" && parte.polo === "passivo").map((parte) => parte.nome)),
  parte_passiva_documento: (partes) => juntar(partes.filter((parte) => parte.papel === "parte" && parte.polo === "passivo").map((parte) => parte.documento)),
  executado_enderecos: (partes) =>
    juntar(partes.filter((parte) => parte.devedor).flatMap((parte) => parte.enderecos.map((item) => juntar([item.endereco, juntar([item.cidade, item.uf, item.cep]).replace(/\n/g, " · ")]).replace(/\n/g, " · ")))),
  executado_contatos: (partes) => juntar(partes.filter((parte) => parte.devedor).flatMap((parte) => parte.contatos.map(contato))),
  representantes: (partes) =>
    juntar(partes.filter((parte) => ["representante", "socio", "administrador"].includes(parte.papel)).map((parte) => `${comDocumento(parte)}: ${parte.vinculo ?? rotuloDoPapel(parte.papel)}`)),
  corresponsaveis: (partes) =>
    juntar(partes.filter((parte) => ["corresponsavel", "fiador", "avalista"].includes(parte.papel)).map((parte) => `${comDocumento(parte)}: ${parte.vinculo ?? rotuloDoPapel(parte.papel)}`)),
  advogado_executado: (partes) => juntar(advogadosDoDevedor(partes).map((parte) => (parte.oab ? `${parte.nome} (OAB ${parte.oab})` : parte.nome))),
  advogado_executado_contatos: (partes) => juntar(advogadosDoDevedor(partes).flatMap((parte) => parte.contatos.map(contato))),
};

function advogadosDoDevedor(partes: Parte[]): Parte[] {
  const devedores = partes.filter((parte) => parte.devedor);
  const ids = new Set(devedores.map((parte) => parte.id));
  const polos = new Set(devedores.map((parte) => parte.polo));
  return partes.filter((parte) => parte.papel === "advogado" && (parte.referenteA ? ids.has(parte.referenteA) : polos.has(parte.polo)));
}

export function linhaDaPlanilha(valores: Valores, partes: Parte[]): string[] {
  return COLUNAS_PLANILHA.map((coluna) => {
    const dePartes = PARTES[coluna.chave];
    if (dePartes) return dePartes(partes);
    return formatarValor(campoPorChave(coluna.chave), valores[coluna.chave]);
  });
}

/* --------------------------------------------------------- por área */

export interface ProcessoDaPlanilha {
  valores: Valores;
  partes: Parte[];
  naoAplicaveis?: string[];
  contagens?: ContagensTrabalhistas;
}

const CI: ColunaPlanilha = { chave: "ci", rotulo: "CI", origem: "vios" };
const CLIENTE: ColunaPlanilha = { chave: "cliente", rotulo: "Cliente", origem: "vios" };
/** Ao fim de cada aba: quanto do saneamento está feito e o que falta. */
export const COLUNAS_DO_SANEAMENTO: ColunaPlanilha[] = [
  { chave: "_percentual", rotulo: "Saneamento (%)", origem: "novo" },
  { chave: "_faltando", rotulo: "O que falta", origem: "novo" },
];

/** As colunas da aba de um perfil: o saneamento da área, com CI e cliente na frente. */
export function colunasDoPerfil(perfil: PerfilArea): ColunaPlanilha[] {
  if (perfil === "rec_credito") return [...COLUNAS_PLANILHA, ...COLUNAS_DO_SANEAMENTO];
  const itens = perfil === "trabalhista" ? ITENS_TRABALHISTAS : itensDoContencioso(perfil);
  const proprias = itens.map((item) => ({ chave: item.chave, rotulo: item.rotulo, origem: item.origem }));
  return [CI, CLIENTE, ...proprias.filter((coluna) => coluna.chave !== "ci" && coluna.chave !== "cliente"), ...COLUNAS_DO_SANEAMENTO];
}

const data = (valor: unknown) => formatarValor(campoPorChave("data_admissao"), valor as Valores[string]);

const ESPECIAIS: Record<string, (processo: ProcessoDaPlanilha) => string> = {
  advogado_contrario: ({ partes }) => PARTES.advogado_executado(partes),
  reclamante: ({ valores, partes }) => juntar(partes.filter((parte) => parte.papel === "parte" && parte.polo === poloDoReclamante(valores.polo_cliente)).map((parte) => parte.nome)),
  advogado_reclamante: ({ valores, partes }) => juntar(advogadosDoReclamante(partes, valores.polo_cliente).map((parte) => (parte.oab ? `${parte.nome} (OAB ${parte.oab})` : parte.nome))),
  advogado_reclamante_email: ({ valores, partes }) => juntar(advogadosDoReclamante(partes, valores.polo_cliente).flatMap(emailsDaParte)),
  pedidos: ({ contagens }) => (contagens?.pedidos ? String(contagens.pedidos) : ""),
  periodo_calculo: ({ valores }) => (valores.periodo_calculo_inicio || valores.periodo_calculo_fim ? `${data(valores.periodo_calculo_inicio)} a ${data(valores.periodo_calculo_fim)}` : ""),
};

/** Uma linha da aba do perfil, na ordem de `colunasDoPerfil`. */
export function linhaDoPerfil(perfil: PerfilArea, processo: ProcessoDaPlanilha): string[] {
  const preenchimento = calcularPreenchimento(processo.valores, processo.partes, processo.naoAplicaveis ?? [], processo.contagens ?? { pedidos: 0 });
  return colunasDoPerfil(perfil).map((coluna) => {
    if (coluna.chave === "_percentual") return `${preenchimento.percentual}%`;
    if (coluna.chave === "_faltando") return preenchimento.itens.filter((item) => item.estado === "falta").map((item) => item.rotulo).join("; ");
    const especial = ESPECIAIS[coluna.chave];
    if (especial) return especial(processo);
    const dePartes = PARTES[coluna.chave];
    if (dePartes) return dePartes(processo.partes);
    return formatarValor(campoPorChave(coluna.chave), processo.valores[coluna.chave]);
  });
}

export interface AbaDaPlanilha {
  nome: string;
  titulo: string;
  perfil: PerfilArea;
  processos: ProcessoDaPlanilha[];
}

const ORDEM_DOS_PERFIS: PerfilArea[] = ["rec_credito", "trabalhista", "civel", "tributario", "contratos", "insolvencia", "contencioso"];

/** Nome de aba que o Excel aceita: até 31 caracteres, sem : \\ / ? * [ ], sem repetir. */
function nomeDeAba(texto: string, usados: Set<string>): string {
  const base = texto.replace(/[:\\/?*[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Processos";
  let nome = base;
  for (let n = 2; usados.has(nome.toLowerCase()); n += 1) nome = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
  usados.add(nome.toLowerCase());
  return nome;
}

/**
 * Separa os processos em abas, uma por área (cada área tem os seus campos de saneamento). Com uma área só, uma aba.
 * Área vazia vai junto da Rec. Crédito, como no saneamento.
 */
export function abasDaPlanilha(processos: ProcessoDaPlanilha[]): AbaDaPlanilha[] {
  const porArea = new Map<string, { area: string; perfil: PerfilArea; processos: ProcessoDaPlanilha[] }>();
  for (const processo of processos) {
    const perfil = perfilDaArea(processo.valores.area);
    const area = typeof processo.valores.area === "string" && processo.valores.area.trim() ? processo.valores.area.trim() : ROTULO_DO_PERFIL[perfil];
    const chave = area.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const grupo = porArea.get(chave) ?? { area, perfil, processos: [] };
    grupo.processos.push(processo);
    porArea.set(chave, grupo);
  }
  const usados = new Set<string>();
  return [...porArea.values()]
    .sort((a, b) => ORDEM_DOS_PERFIS.indexOf(a.perfil) - ORDEM_DOS_PERFIS.indexOf(b.perfil) || a.area.localeCompare(b.area, "pt-BR"))
    .map((grupo) => ({ nome: nomeDeAba(grupo.area, usados), titulo: grupo.area, perfil: grupo.perfil, processos: grupo.processos }));
}
