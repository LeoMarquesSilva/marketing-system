import { ROTULO_DO_PERFIL, perfilDaArea, type PerfilArea } from "./areas";
import { GRUPOS_CAMPO, campoPorChave } from "./campos";
import { ProcessosError } from "./errors";
import { ORDEM_DOS_PERFIS, colunasDoCadastro, nomeDeAba } from "./planilha";
import { COLUNAS_DA_CARTEIRA } from "./rec-credito-colunas";

/**
 * Aba Relatórios: a equipe monta o relatório em Excel escolhendo as colunas, a ordem, as áreas, os grupos de cliente
 * e como separar as abas (uma por grupo, uma por área ou uma só). Os modelos prontos vêm daqui; os salvos pela equipe
 * ficam em proc_configuracoes (chave "relatorios") e valem para todos. Sem servidor, para a tela e os testes.
 */

export type FonteDoRelatorio = "processos" | "carteira";
export type AbasDoRelatorio = "grupo" | "area" | "unica";
export type SituacaoDoRelatorio = "todos" | "ativos" | "encerrados";

export const FONTES_DO_RELATORIO: { valor: FonteDoRelatorio; rotulo: string; descricao: string }[] = [
  { valor: "processos", rotulo: "Cadastro dos processos", descricao: "Os campos da ficha de qualquer área, as partes e o saneamento." },
  { valor: "carteira", rotulo: "Carteira Rec. Crédito", descricao: "O crédito atualizado pelo TJSP, citação, execução, acordos e recuperado." },
];
export const ABAS_DO_RELATORIO: { valor: AbasDoRelatorio; rotulo: string }[] = [
  { valor: "grupo", rotulo: "Uma aba por grupo de cliente" },
  { valor: "area", rotulo: "Uma aba por área" },
  { valor: "unica", rotulo: "Tudo numa aba só" },
];
export const SITUACOES_DO_RELATORIO: { valor: SituacaoDoRelatorio; rotulo: string }[] = [
  { valor: "ativos", rotulo: "Só ativos" },
  { valor: "encerrados", rotulo: "Só encerrados" },
  { valor: "todos", rotulo: "Ativos e encerrados" },
];

export interface ModeloDeRelatorio {
  /** "pronto:…" nos modelos que vêm com o sistema; um uuid nos salvos pela equipe. */
  id: string;
  nome: string;
  descricao: string | null;
  fonte: FonteDoRelatorio;
  /** Chaves das colunas, na ordem do relatório. */
  colunas: string[];
  /** Áreas que entram (vazio: todas). Só no cadastro; a carteira é toda da Rec. Crédito. */
  areas: PerfilArea[];
  /** Grupos de cliente que entram (vazio: todos). */
  grupos: string[];
  situacao: SituacaoDoRelatorio;
  abas: AbasDoRelatorio;
  pronto: boolean;
  /** Área do modelo pronto, para agrupar na lista ("Todas as áreas" quando junta várias). */
  areaDoModelo?: string;
  atualizadoPorNome?: string | null;
  atualizadoEm?: string | null;
}

export interface ColunaDoCatalogo {
  chave: string;
  rotulo: string;
  /** Seção da lista de colunas disponíveis na tela. */
  secao: string;
  /** Cabeçalho verde-água no Excel: informação que só existe no ORQESTRAI. */
  novo: boolean;
}

/* --------------------------------------------------------- catálogo */

const SECAO_DE_ESPECIAIS: Record<string, string> = {
  parte_ativa: "Partes",
  parte_ativa_documento: "Partes",
  parte_passiva: "Partes",
  parte_passiva_documento: "Partes",
  executado_enderecos: "Partes",
  executado_contatos: "Partes",
  representantes: "Partes",
  corresponsaveis: "Partes",
  advogado_executado: "Partes",
  advogado_executado_contatos: "Partes",
  advogado_contrario: "Partes",
  reclamante: "Trabalhista",
  advogado_reclamante: "Trabalhista",
  advogado_reclamante_email: "Trabalhista",
  pedidos: "Trabalhista",
  periodo_calculo: "Trabalhista",
  _pedidos_detalhe: "Trabalhista",
  _afastamentos: "Trabalhista",
  _percentual: "Saneamento",
  _faltando: "Saneamento",
};

const ROTULO_DO_GRUPO = new Map<string, string>(GRUPOS_CAMPO.map((grupo) => [grupo.id, grupo.rotulo]));

const SECAO_DA_CARTEIRA: Record<string, string> = {
  valor_atualizado: "Valores",
  atualizado_por: "Valores",
  rj_valor: "Valores",
  rj_descricao: "Valores",
  valor_ajuizamento: "Valores",
  valor_original: "Valores",
  valor_recuperado: "Valores",
  guias_pagas: "Valores",
  saving: "Valores",
  avisos: "Valores",
  citacao: "Cobrança",
  citado_em_outro: "Cobrança",
  enderecos: "Cobrança",
  pedidos: "Cobrança",
  pedidos_deferidos: "Cobrança",
  acordo: "Cobrança",
  proximos_passos: "Cobrança",
  robo: "Acompanhamento",
  ia: "Acompanhamento",
  duracao: "Acompanhamento",
};

let catalogoDoCadastro: ColunaDoCatalogo[] | null = null;
let catalogoDaCarteira: ColunaDoCatalogo[] | null = null;

/** As colunas que o relatório pode ter, na ordem das planilhas de hoje, com a seção de cada uma. */
export function catalogoDoRelatorio(fonte: FonteDoRelatorio): ColunaDoCatalogo[] {
  if (fonte === "carteira") {
    catalogoDaCarteira ??= COLUNAS_DA_CARTEIRA.map((coluna) => ({ chave: coluna.chave, rotulo: coluna.rotulo, secao: SECAO_DA_CARTEIRA[coluna.chave] ?? "Processo", novo: false }));
    return catalogoDaCarteira;
  }
  catalogoDoCadastro ??= colunasDoCadastro().map((coluna) => {
    const campo = campoPorChave(coluna.chave);
    const secao = SECAO_DE_ESPECIAIS[coluna.chave] ?? (campo ? (ROTULO_DO_GRUPO.get(campo.grupo) ?? "Outros") : "Outros");
    return { chave: coluna.chave, rotulo: coluna.rotulo, secao, novo: coluna.origem === "novo" };
  });
  return catalogoDoCadastro;
}

/** As colunas do modelo que existem no catálogo, na ordem do modelo (uma coluna que saiu do sistema é ignorada). */
export function colunasDoModelo(modelo: Pick<ModeloDeRelatorio, "fonte" | "colunas">): ColunaDoCatalogo[] {
  const porChave = new Map(catalogoDoRelatorio(modelo.fonte).map((coluna) => [coluna.chave, coluna]));
  const vistas = new Set<string>();
  return modelo.colunas.flatMap((chave) => {
    const coluna = porChave.get(chave);
    if (!coluna || vistas.has(chave)) return [];
    vistas.add(chave);
    return [coluna];
  });
}

/* --------------------------------------------------------- modelos prontos */

const pronto = (id: string, areaDoModelo: string, modelo: Omit<ModeloDeRelatorio, "id" | "pronto" | "areaDoModelo">): ModeloDeRelatorio => ({ ...modelo, id: `pronto:${id}`, pronto: true, areaDoModelo });

/** Os modelos que já vêm com o sistema, por área. A equipe pode usar como estão ou salvar uma cópia alterada. */
export const MODELOS_PRONTOS: ModeloDeRelatorio[] = [
  pronto("rec-credito-cliente", ROTULO_DO_PERFIL.rec_credito, {
    nome: "Carteira por cliente",
    descricao: "Uma aba por grupo de cliente com o crédito atualizado, o crédito na RJ do devedor, o recuperado e os próximos passos.",
    fonte: "carteira",
    colunas: ["ci", "cnj", "cliente", "devedor", "advogado_responsavel", "fase", "situacao", "valor_atualizado", "rj_valor", "rj_descricao", "valor_original", "citacao", "acordo", "valor_recuperado", "saving", "proximos_passos"],
    areas: [],
    grupos: [],
    situacao: "ativos",
    abas: "grupo",
  }),
  pronto("rec-credito-cobranca", ROTULO_DO_PERFIL.rec_credito, {
    nome: "Andamento da cobrança",
    descricao: "Citação, endereços pleiteados, pedidos de execução, acordos e a última conferência do robô e da IA.",
    fonte: "carteira",
    colunas: ["ci", "cnj", "grupo_cliente", "devedor", "advogado_responsavel", "fase", "citacao", "citado_em_outro", "enderecos", "pedidos", "pedidos_deferidos", "acordo", "proximos_passos", "robo", "ia"],
    areas: [],
    grupos: [],
    situacao: "ativos",
    abas: "unica",
  }),
  pronto("rec-credito-cadastro", ROTULO_DO_PERFIL.rec_credito, {
    nome: "Cadastro do devedor",
    descricao: "Partes, endereços e contatos do executado, representantes, corresponsáveis e o advogado do devedor.",
    fonte: "processos",
    colunas: ["ci", "cnj", "grupo_cliente", "cliente", "parte_passiva", "parte_passiva_documento", "executado_enderecos", "executado_contatos", "representantes", "corresponsaveis", "advogado_executado", "advogado_executado_contatos", "valor_original", "data_origem_debito"],
    areas: ["rec_credito"],
    grupos: [],
    situacao: "ativos",
    abas: "grupo",
  }),
  pronto("trabalhista-cliente", ROTULO_DO_PERFIL.trabalhista, {
    nome: "Relatório ao cliente",
    descricao: "Uma aba por grupo de cliente: reclamante, contrato, pedidos e resultados, risco e provisão, último andamento.",
    fonte: "processos",
    colunas: ["ci", "cnj", "cliente", "reclamante", "advogado_reclamante", "cargo", "data_admissao", "data_termino", "tipo_termino", "fase", "situacao", "valor_acao", "_pedidos_detalhe", "risco_total", "valor_provisionado", "sintese", "ultimo_andamento_data", "ultimo_andamento_texto"],
    areas: ["trabalhista"],
    grupos: [],
    situacao: "ativos",
    abas: "grupo",
  }),
  pronto("trabalhista-risco", ROTULO_DO_PERFIL.trabalhista, {
    nome: "Risco e provisão",
    descricao: "Laudo, decisão que prevalece, prescrição e o risco (valor, reflexos e total) com a provisão.",
    fonte: "processos",
    colunas: ["ci", "cnj", "grupo_cliente", "cliente", "reclamante", "fase", "laudo_agente", "laudo_grau", "decisao_prevalece", "prescricao_quinquenal", "data_transito", "risco_valor", "risco_reflexos", "risco_total", "probabilidade", "valor_provisionado"],
    areas: ["trabalhista"],
    grupos: [],
    situacao: "ativos",
    abas: "unica",
  }),
  pronto("civel-contingencia", ROTULO_DO_PERFIL.civel, {
    nome: "Contingência (CPC 25)",
    descricao: "Cível e contencioso: objeto, decisões, probabilidade de perda, valor estimado da perda e provisão.",
    fonte: "processos",
    colunas: ["ci", "cnj", "grupo_cliente", "cliente", "parte_ativa", "parte_passiva", "acao", "fase", "situacao", "valor_acao", "objeto", "decisoes_relevantes", "probabilidade", "valor_risco", "valor_provisionado", "ultimo_andamento_data", "ultimo_andamento_texto"],
    areas: ["civel", "contencioso"],
    grupos: [],
    situacao: "ativos",
    abas: "grupo",
  }),
  pronto("tributario", ROTULO_DO_PERFIL.tributario, {
    nome: "Carteira tributária",
    descricao: "Tributo, CDA ou auto, débito discutido, garantia, exigibilidade, tese e o risco.",
    fonte: "processos",
    colunas: ["ci", "cnj", "grupo_cliente", "cliente", "tributo", "esfera", "numero_cda", "periodo_apuracao", "valor_debito", "garantia_tipo", "garantia_valor", "exigibilidade_suspensa", "tese", "fase", "situacao", "probabilidade", "valor_risco", "valor_provisionado", "ultimo_andamento_texto"],
    areas: ["tributario"],
    grupos: [],
    situacao: "ativos",
    abas: "grupo",
  }),
  pronto("contratos", ROTULO_DO_PERFIL.contratos, {
    nome: "Contratos discutidos",
    descricao: "O contrato, a obrigação ou cláusula discutida, a multa e o risco de cada processo.",
    fonte: "processos",
    colunas: ["ci", "cnj", "grupo_cliente", "cliente", "parte_ativa", "parte_passiva", "contrato_discutido", "data_contrato", "valor_contrato", "obrigacao_discutida", "multa_contratual", "fase", "situacao", "probabilidade", "valor_risco", "valor_provisionado", "ultimo_andamento_texto"],
    areas: ["contratos"],
    grupos: [],
    situacao: "ativos",
    abas: "grupo",
  }),
  pronto("insolvencia", ROTULO_DO_PERFIL.insolvencia, {
    nome: "Créditos em recuperação e falência",
    descricao: "O crédito do cliente (classe, valor e situação), o administrador judicial, o plano e a assembleia.",
    fonte: "processos",
    colunas: ["ci", "cnj", "grupo_cliente", "cliente", "parte_passiva", "tipo_insolvencia", "administrador_judicial", "classe_credito", "valor_credito", "situacao_credito", "data_deferimento", "situacao_plano", "data_agc", "fase", "situacao", "ultimo_andamento_texto"],
    areas: ["insolvencia"],
    grupos: [],
    situacao: "ativos",
    abas: "grupo",
  }),
  pronto("fechamento-cliente", "Todas as áreas", {
    nome: "Fechamento por cliente",
    descricao: "Todas as áreas, uma aba por grupo de cliente: o processo, as partes, valores, risco e o último andamento.",
    fonte: "processos",
    colunas: ["ci", "cnj", "area", "cliente", "acao", "parte_ativa", "parte_passiva", "advogado_responsavel", "fase", "situacao", "valor_acao", "probabilidade", "valor_risco", "valor_provisionado", "ultimo_andamento_data", "ultimo_andamento_texto"],
    areas: [],
    grupos: [],
    situacao: "ativos",
    abas: "grupo",
  }),
  pronto("saneamento", "Todas as áreas", {
    nome: "Saneamento por área",
    descricao: "Uma aba por área com quanto do saneamento de cada processo está feito e o que falta.",
    fonte: "processos",
    colunas: ["ci", "cnj", "grupo_cliente", "cliente", "advogado_responsavel", "fase", "situacao", "_percentual", "_faltando"],
    areas: [],
    grupos: [],
    situacao: "ativos",
    abas: "area",
  }),
];

/* --------------------------------------------------------- validação */

const LIMITE_DE_COLUNAS = 150;
const LIMITE_DE_GRUPOS = 300;

function texto(valor: unknown, maximo: number): string | null {
  if (typeof valor !== "string") return null;
  const limpo = valor.replace(/\s+/g, " ").trim();
  return limpo ? limpo.slice(0, maximo) : null;
}

function umaDas<T extends string>(valor: unknown, opcoes: readonly T[], padrao: T): T {
  return typeof valor === "string" && (opcoes as readonly string[]).includes(valor) ? (valor as T) : padrao;
}

/**
 * O modelo enviado pela tela, conferido: nome obrigatório, colunas do catálogo (sem repetir, na ordem enviada),
 * áreas e situação conhecidas. A carteira não tem aba por área (é toda da Rec. Crédito) nem filtro de área.
 */
export function modeloDoCorpo(corpo: unknown): Omit<ModeloDeRelatorio, "id" | "pronto"> & { id: string | null } {
  const bruto = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const nome = texto(bruto.nome, 80);
  if (!nome) throw new ProcessosError("Dê um nome ao relatório.");
  const fonte = umaDas(bruto.fonte, ["processos", "carteira"] as const, "processos");
  const colunas = colunasDoModelo({ fonte, colunas: Array.isArray(bruto.colunas) ? bruto.colunas.filter((item): item is string => typeof item === "string") : [] }).map((coluna) => coluna.chave);
  if (!colunas.length) throw new ProcessosError("Escolha ao menos uma coluna.");
  if (colunas.length > LIMITE_DE_COLUNAS) throw new ProcessosError(`O relatório tem no máximo ${LIMITE_DE_COLUNAS} colunas.`);
  const areas = fonte === "carteira" ? [] : [...new Set((Array.isArray(bruto.areas) ? bruto.areas : []).filter((item): item is PerfilArea => typeof item === "string" && (ORDEM_DOS_PERFIS as string[]).includes(item)))];
  const grupos = [...new Set((Array.isArray(bruto.grupos) ? bruto.grupos : []).map((item) => texto(item, 120)).filter((item): item is string => Boolean(item)))].slice(0, LIMITE_DE_GRUPOS);
  const abas = umaDas(bruto.abas, ["grupo", "area", "unica"] as const, "unica");
  const id = typeof bruto.id === "string" && /^[0-9a-f-]{36}$/i.test(bruto.id) ? bruto.id : null;
  return {
    id,
    nome,
    descricao: texto(bruto.descricao, 300),
    fonte,
    colunas,
    areas,
    grupos,
    situacao: umaDas(bruto.situacao, ["todos", "ativos", "encerrados"] as const, "todos"),
    abas: fonte === "carteira" && abas === "area" ? "unica" : abas,
  };
}

/** Os modelos salvos guardados em proc_configuracoes; o que não confere é deixado de fora. */
export function modelosGuardados(valor: unknown): ModeloDeRelatorio[] {
  const lista = valor && typeof valor === "object" && Array.isArray((valor as { modelos?: unknown }).modelos) ? (valor as { modelos: unknown[] }).modelos : [];
  return lista.flatMap((item) => {
    try {
      const modelo = modeloDoCorpo(item);
      if (!modelo.id) return [];
      const bruto = item as Record<string, unknown>;
      return [{ ...modelo, id: modelo.id, pronto: false, atualizadoPorNome: texto(bruto.atualizadoPorNome, 120), atualizadoEm: texto(bruto.atualizadoEm, 40) }];
    } catch {
      return [];
    }
  });
}

/* --------------------------------------------------------- filtro e abas */

const semAcento = (valor: string) => valor.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** O que o relatório precisa de cada linha para filtrar e separar as abas. */
export interface ChaveDaLinha {
  grupo: string | null;
  /** A área como está no cadastro (vazia: Rec. Crédito, como no saneamento). */
  area: string | null;
  encerrado: boolean;
}

/** A linha entra no relatório? Áreas pelo perfil, grupos sem caixa nem acento, situação ativa ou encerrada. */
export function entraNoRelatorio(modelo: Pick<ModeloDeRelatorio, "areas" | "grupos" | "situacao">, linha: ChaveDaLinha): boolean {
  if (modelo.situacao === "ativos" && linha.encerrado) return false;
  if (modelo.situacao === "encerrados" && !linha.encerrado) return false;
  if (modelo.areas.length && !modelo.areas.includes(perfilDaArea(linha.area))) return false;
  if (modelo.grupos.length) {
    const grupos = new Set(modelo.grupos.map(semAcento));
    if (!grupos.has(semAcento(linha.grupo ?? ""))) return false;
  }
  return true;
}

export interface AbaDoRelatorio<T> {
  nome: string;
  titulo: string;
  itens: T[];
}

const SEM_GRUPO = "Sem grupo de cliente";

/**
 * Separa as linhas em abas: uma por grupo de cliente (em ordem alfabética, "Sem grupo" no fim), uma por área (na
 * ordem das áreas) ou uma só. Nomes de aba que o Excel aceita, sem repetir os `reservados` (o Resumo).
 */
export function separarEmAbas<T>(itens: T[], abas: AbasDoRelatorio, chave: (item: T) => ChaveDaLinha, tituloUnico: string, reservados: string[] = []): AbaDoRelatorio<T>[] {
  const usados = new Set(reservados.map((nome) => nome.toLowerCase()));
  if (abas === "unica") return [{ nome: nomeDeAba(tituloUnico, usados), titulo: tituloUnico, itens }];
  const porChave = new Map<string, { titulo: string; ordem: string; itens: T[] }>();
  for (const item of itens) {
    const linha = chave(item);
    let titulo: string;
    let ordem: string;
    if (abas === "grupo") {
      titulo = linha.grupo?.trim() || SEM_GRUPO;
      ordem = titulo === SEM_GRUPO ? "1" : `0 ${semAcento(titulo)}`;
    } else {
      const perfil = perfilDaArea(linha.area);
      titulo = linha.area?.trim() || ROTULO_DO_PERFIL[perfil];
      ordem = `${ORDEM_DOS_PERFIS.indexOf(perfil)} ${semAcento(titulo)}`;
    }
    const atual = porChave.get(semAcento(titulo)) ?? { titulo, ordem, itens: [] };
    atual.itens.push(item);
    porChave.set(semAcento(titulo), atual);
  }
  return [...porChave.values()]
    .sort((a, b) => a.ordem.localeCompare(b.ordem, "pt-BR", { numeric: true }))
    .map((aba) => ({ nome: nomeDeAba(aba.titulo, usados), titulo: aba.titulo, itens: aba.itens }));
}

/** Nome do arquivo: o nome do relatório sem acento nem símbolo, e o dia. */
export function nomeDoArquivo(nome: string, dia: string): string {
  const base = nome.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 60) || "relatorio";
  return `${base}-${dia}.xlsx`;
}
