import { perfilDaArea, ROTULO_DO_PERFIL, type PerfilArea } from "./areas";
import { CAMPOS, campoPorChave, formatarValor, type CampoProcesso, type GrupoCampo, type Valores } from "./campos";
import { ITENS_SANEAMENTO, calcularPreenchimento, itensDoContencioso } from "./preenchimento";
import {
  ESPECIES_AFASTAMENTO,
  ITENS_TRABALHISTAS,
  RESULTADOS_PEDIDO,
  SITUACOES_PRESCRICAO,
  advogadosDoReclamante,
  emailsDaParte,
  poloDoReclamante,
  type ContagensTrabalhistas,
  type ItensTrabalhistas,
  type PedidoTrabalhista,
} from "./trabalhista";
import { rotuloDoPapel, type Contato, type Parte } from "./types";

/**
 * Linhas da planilha de processos: uma coluna por item do saneamento da área do processo (Rec. Crédito, na ordem
 * da equipe; Trabalhista; ou a lista de praxe do contencioso de cada área). Sem servidor, para dar para testar.
 */

export interface ColunaPlanilha {
  chave: string;
  rotulo: string;
  origem: "vios" | "novo";
  /** Coluna numérica: em reais ou percentual (a célula sai como número, para somar no Excel). */
  formato?: "moeda" | "percentual";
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
  /** Pedidos e afastamentos (só os trabalhistas têm). */
  itens?: ItensTrabalhistas;
}

/** Valor de célula: texto, ou número (valores em reais e percentuais saem como número, para somar no Excel). */
export type ValorDaCelula = string | number;

const CI: ColunaPlanilha = { chave: "ci", rotulo: "CI", origem: "vios" };
const CLIENTE: ColunaPlanilha = { chave: "cliente", rotulo: "Cliente", origem: "vios" };
/** Ao fim de cada aba: quanto do saneamento está feito e o que falta. */
export const COLUNAS_DO_SANEAMENTO: ColunaPlanilha[] = [
  { chave: "_percentual", rotulo: "Saneamento (%)", origem: "novo" },
  { chave: "_faltando", rotulo: "O que falta", origem: "novo" },
];
const PEDIDOS_DETALHE: ColunaPlanilha = { chave: "_pedidos_detalhe", rotulo: "Pedidos e resultados", origem: "novo" };
const AFASTAMENTOS: ColunaPlanilha = { chave: "_afastamentos", rotulo: "Afastamentos INSS", origem: "novo" };
const PARTES_DO_PROCESSO: ColunaPlanilha[] = ["parte_ativa", "parte_ativa_documento", "parte_passiva", "parte_passiva_documento"].map((chave) => {
  const item = COLUNAS_PLANILHA.find((coluna) => coluna.chave === chave)!;
  return { chave, rotulo: item.rotulo, origem: item.origem };
});

/** Grupos de campos do contencioso que valem em cada área. */
const GRUPOS_DO_CONTENCIOSO: Partial<Record<PerfilArea, GrupoCampo[]>> = {
  // Rec. Crédito: a recuperação judicial ou falência do devedor e o crédito do cliente nela.
  rec_credito: ["insolvencia"],
  civel: ["decisoes_contencioso"],
  contencioso: ["decisoes_contencioso"],
  tributario: ["decisoes_contencioso", "tributario"],
  insolvencia: ["decisoes_contencioso", "insolvencia"],
  contratos: ["decisoes_contencioso", "contratos"],
};

/** O campo existe para a área? Os do processo valem em todas; os de crédito, trabalhistas e do contencioso, só na sua. */
function campoDaArea(campo: CampoProcesso, perfil: PerfilArea): boolean {
  if (campo.tabela === "processo") return true;
  if (campo.tabela === "credito") return perfil === "rec_credito";
  if (campo.tabela === "trabalhista") return perfil === "trabalhista";
  return GRUPOS_DO_CONTENCIOSO[perfil]?.includes(campo.grupo) ?? false;
}

const formatoDoCampo = (campo: CampoProcesso | undefined): ColunaPlanilha["formato"] =>
  campo?.tipo === "valor" ? "moeda" : campo?.tipo === "percentual" ? "percentual" : undefined;

/**
 * As colunas da aba de uma área: CI e cliente, os itens do saneamento da área (na ordem da equipe), as partes, todos
 * os demais campos da ficha que valem para a área, os pedidos e afastamentos (Trabalhista) e, no fim, o saneamento.
 */
export function colunasDoPerfil(perfil: PerfilArea): ColunaPlanilha[] {
  const saneamento: ColunaPlanilha[] =
    perfil === "rec_credito"
      ? COLUNAS_PLANILHA
      : (perfil === "trabalhista" ? ITENS_TRABALHISTAS : itensDoContencioso(perfil)).map((item) => ({ chave: item.chave, rotulo: item.rotulo, origem: item.origem }));
  const colunas: ColunaPlanilha[] = [];
  const usadas = new Set<string>();
  const incluir = (coluna: ColunaPlanilha) => {
    if (usadas.has(coluna.chave)) return;
    usadas.add(coluna.chave);
    colunas.push({ ...coluna, formato: coluna.formato ?? formatoDoCampo(campoPorChave(coluna.chave)) });
  };
  [CI, CLIENTE, ...saneamento, ...PARTES_DO_PROCESSO].forEach(incluir);
  // O resumo do processo logo depois do saneamento: objeto, síntese e último andamento.
  for (const chave of ["objeto", "sintese", "ultimo_andamento_texto", "ultimo_andamento_data"]) {
    const campo = campoPorChave(chave)!;
    incluir({ chave, rotulo: campo.rotulo, origem: campo.origem });
  }
  if (perfil === "trabalhista") {
    // "Pedidos da inicial" do saneamento é a contagem; a coluna seguinte traz cada pedido com o resultado.
    incluir(PEDIDOS_DETALHE);
    incluir(AFASTAMENTOS);
    // O período de cálculo e o risco do saneamento juntam campos: os campos soltos vêm também, um por coluna.
  }
  for (const campo of CAMPOS) if (campoDaArea(campo, perfil)) incluir({ chave: campo.chave, rotulo: campo.rotulo, origem: campo.origem });
  COLUNAS_DO_SANEAMENTO.forEach(incluir);
  return colunas;
}

const data = (valor: unknown) => formatarValor(campoPorChave("data_admissao"), valor as Valores[string]);
const reais = (valor: number | null | undefined) => (valor === null || valor === undefined ? "" : valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const rotuloDe = (opcoes: readonly { valor: string; rotulo: string }[], valor: string | null | undefined) => (valor ? (opcoes.find((item) => item.valor === valor)?.rotulo ?? valor) : "");

/** "Adicional de insalubridade (R$ 10.000,00) · Sentença: Deferido · Acórdão: Deferido em parte · período 2019 a 2021". */
export function textoDoPedido(pedido: PedidoTrabalhista): string {
  const decisoes = [
    pedido.resultadoSentenca ? `Sentença: ${rotuloDe(RESULTADOS_PEDIDO, pedido.resultadoSentenca)}` : null,
    pedido.resultadoAcordao ? `Acórdão: ${rotuloDe(RESULTADOS_PEDIDO, pedido.resultadoAcordao)}` : null,
    pedido.resultadoRr ? `RR: ${rotuloDe(RESULTADOS_PEDIDO, pedido.resultadoRr)}` : null,
    pedido.prescricao ? `Prescrição: ${rotuloDe(SITUACOES_PRESCRICAO, pedido.prescricao)}${pedido.prescricaoMarco ? ` (antes de ${data(pedido.prescricaoMarco)})` : ""}` : null,
    pedido.detalhe,
  ].filter(Boolean);
  return [`${pedido.pedido}${pedido.valorPedido ? ` (${reais(pedido.valorPedido)})` : ""}`, ...decisoes].join(" · ");
}

const ESPECIAIS: Record<string, (processo: ProcessoDaPlanilha) => string> = {
  advogado_contrario: ({ partes }) => PARTES.advogado_executado(partes),
  reclamante: ({ valores, partes }) => juntar(partes.filter((parte) => parte.papel === "parte" && parte.polo === poloDoReclamante(valores.polo_cliente)).map((parte) => parte.nome)),
  advogado_reclamante: ({ valores, partes }) => juntar(advogadosDoReclamante(partes, valores.polo_cliente).map((parte) => (parte.oab ? `${parte.nome} (OAB ${parte.oab})` : parte.nome))),
  advogado_reclamante_email: ({ valores, partes }) => juntar(advogadosDoReclamante(partes, valores.polo_cliente).flatMap(emailsDaParte)),
  pedidos: ({ contagens, itens }) => {
    const quantos = itens?.pedidos.length ?? contagens?.pedidos ?? 0;
    return quantos ? String(quantos) : "";
  },
  periodo_calculo: ({ valores }) => (valores.periodo_calculo_inicio || valores.periodo_calculo_fim ? `${data(valores.periodo_calculo_inicio)} a ${data(valores.periodo_calculo_fim)}` : ""),
  _pedidos_detalhe: ({ itens }) => juntar((itens?.pedidos ?? []).map(textoDoPedido)),
  _afastamentos: ({ itens }) =>
    juntar((itens?.afastamentos ?? []).map((item) => `${data(item.inicio)} a ${item.fim ? data(item.fim) : "em curso"} (${rotuloDe(ESPECIES_AFASTAMENTO, item.especie)})`)),
};

/**
 * As células de um processo para as colunas pedidas, de qualquer área (a coluna que não vale para a área sai vazia).
 * Serve às abas por área e aos relatórios montados na aba Relatórios.
 */
export function celulasDoProcesso(colunas: ColunaPlanilha[], processo: ProcessoDaPlanilha): ValorDaCelula[] {
  let preenchimento: ReturnType<typeof calcularPreenchimento> | null = null;
  const saneamento = () => {
    const contagens = processo.contagens ?? { pedidos: processo.itens?.pedidos.length ?? 0 };
    preenchimento ??= calcularPreenchimento(processo.valores, processo.partes, processo.naoAplicaveis ?? [], contagens);
    return preenchimento;
  };
  return colunas.map((coluna) => {
    if (coluna.chave === "_percentual") return saneamento().percentual;
    if (coluna.chave === "_faltando") return saneamento().itens.filter((item) => item.estado === "falta").map((item) => item.rotulo).join("; ");
    const especial = ESPECIAIS[coluna.chave];
    if (especial) return especial(processo);
    const dePartes = PARTES[coluna.chave];
    if (dePartes) return dePartes(processo.partes);
    const campo = campoPorChave(coluna.chave);
    const valor = processo.valores[coluna.chave];
    if (coluna.formato && valor !== null && valor !== undefined && valor !== "" && Number.isFinite(Number(valor))) return Number(valor);
    return formatarValor(campo, valor);
  });
}

/** Uma linha da aba do perfil, na ordem de `colunasDoPerfil`. */
export function linhaDoPerfil(perfil: PerfilArea, processo: ProcessoDaPlanilha): ValorDaCelula[] {
  return celulasDoProcesso(colunasDoPerfil(perfil), processo);
}

/** Todas as colunas do cadastro, de todas as áreas, sem repetir (o rótulo é o da primeira área que tem a coluna). */
export function colunasDoCadastro(): ColunaPlanilha[] {
  const vistas = new Map<string, ColunaPlanilha>();
  for (const perfil of ORDEM_DOS_PERFIS) for (const coluna of colunasDoPerfil(perfil)) if (!vistas.has(coluna.chave)) vistas.set(coluna.chave, coluna);
  return [...vistas.values()];
}

/* --------------------------------------------------------- pedidos trabalhistas */

export const COLUNAS_PEDIDOS: ColunaPlanilha[] = [
  { chave: "ci", rotulo: "CI", origem: "vios" },
  { chave: "cnj", rotulo: "N.º CNJ", origem: "vios" },
  { chave: "reclamante", rotulo: "Reclamante", origem: "vios" },
  { chave: "pedido", rotulo: "Pedido", origem: "novo" },
  { chave: "valor", rotulo: "Valor do pedido", origem: "novo", formato: "moeda" },
  { chave: "sentenca", rotulo: "Sentença", origem: "novo" },
  { chave: "acordao", rotulo: "Acórdão", origem: "novo" },
  { chave: "rr", rotulo: "Recurso de revista", origem: "novo" },
  { chave: "prescricao", rotulo: "Prescrição", origem: "novo" },
  { chave: "marco", rotulo: "Marco da prescrição", origem: "novo" },
  { chave: "detalhe", rotulo: "Limites da condenação", origem: "novo" },
];

/** Um pedido por linha, de todos os processos trabalhistas que têm pedidos lançados. */
export function linhasDePedidos(processos: ProcessoDaPlanilha[]): ValorDaCelula[][] {
  return processos.flatMap((processo) =>
    (processo.itens?.pedidos ?? []).map((pedido) => [
      formatarValor(campoPorChave("ci"), processo.valores.ci),
      formatarValor(campoPorChave("cnj"), processo.valores.cnj),
      ESPECIAIS.reclamante(processo),
      pedido.pedido,
      pedido.valorPedido ?? "",
      rotuloDe(RESULTADOS_PEDIDO, pedido.resultadoSentenca),
      rotuloDe(RESULTADOS_PEDIDO, pedido.resultadoAcordao),
      rotuloDe(RESULTADOS_PEDIDO, pedido.resultadoRr),
      rotuloDe(SITUACOES_PRESCRICAO, pedido.prescricao),
      pedido.prescricaoMarco ? data(pedido.prescricaoMarco) : "",
      pedido.detalhe ?? "",
    ])
  );
}

/* --------------------------------------------------------- abas */

export interface AbaDaPlanilha {
  nome: string;
  titulo: string;
  perfil: PerfilArea;
  processos: ProcessoDaPlanilha[];
}

export const ORDEM_DOS_PERFIS: PerfilArea[] = ["rec_credito", "trabalhista", "civel", "tributario", "contratos", "insolvencia", "contencioso"];

/** Nome de aba que o Excel aceita: até 31 caracteres, sem : \ / ? * [ ], sem repetir. */
export function nomeDeAba(texto: string, usados: Set<string>): string {
  const base = texto.replace(/[:\\/?*[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Processos";
  let nome = base;
  for (let n = 2; usados.has(nome.toLowerCase()); n += 1) nome = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
  usados.add(nome.toLowerCase());
  return nome;
}

const semAcento = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const areaDe = (processo: ProcessoDaPlanilha) => {
  const perfil = perfilDaArea(processo.valores.area);
  const area = typeof processo.valores.area === "string" && processo.valores.area.trim() ? processo.valores.area.trim() : ROTULO_DO_PERFIL[perfil];
  return { area, perfil };
};

/**
 * Separa os processos em abas, uma por área (cada área tem os seus campos). Com uma área só, uma aba. Área vazia vai
 * junto da Rec. Crédito, como no saneamento. `reservados` são nomes que outras abas (Capa, Pedidos) já usam.
 */
export function abasDaPlanilha(processos: ProcessoDaPlanilha[], reservados: string[] = []): AbaDaPlanilha[] {
  const porArea = new Map<string, { area: string; perfil: PerfilArea; processos: ProcessoDaPlanilha[] }>();
  for (const processo of processos) {
    const { area, perfil } = areaDe(processo);
    const chave = semAcento(area);
    const grupo = porArea.get(chave) ?? { area, perfil, processos: [] };
    grupo.processos.push(processo);
    porArea.set(chave, grupo);
  }
  const usados = new Set(reservados.map((nome) => nome.toLowerCase()));
  return [...porArea.values()]
    .sort((a, b) => ORDEM_DOS_PERFIS.indexOf(a.perfil) - ORDEM_DOS_PERFIS.indexOf(b.perfil) || a.area.localeCompare(b.area, "pt-BR"))
    .map((grupo) => ({ nome: nomeDeAba(grupo.area, usados), titulo: grupo.area, perfil: grupo.perfil, processos: grupo.processos }));
}

/* --------------------------------------------------------- capa */

export interface BlocoDaCapa {
  titulo: string;
  cabecalho: string[];
  /** Colunas em reais (índices), para o formato de moeda. */
  moeda?: number[];
  linhas: ValorDaCelula[][];
}

const centavos = (valor: number) => Math.round(valor * 100) / 100;
const somar = <T,>(itens: T[], valor: (item: T) => number) => centavos(itens.reduce((soma, item) => soma + valor(item), 0));
const numero = (valor: unknown) => {
  const n = Number(valor);
  return valor !== null && valor !== undefined && valor !== "" && Number.isFinite(n) ? n : 0;
};
const encerrado = (valores: Valores) => !/^ativo|suspens/i.test(String(valores.situacao ?? ""));
const texto = (valor: unknown, vazio: string) => (typeof valor === "string" && valor.trim() ? valor.trim() : vazio);

/** Conta por rótulo, juntando os que só mudam em caixa ou acento ("Arquivado Definitivamente" = "Arquivado definitivamente"). */
function contar<T>(itens: T[], chave: (item: T) => string): [string, number][] {
  const mapa = new Map<string, [string, number]>();
  for (const item of itens) {
    const rotulo = chave(item);
    const atual = mapa.get(semAcento(rotulo)) ?? [rotulo, 0];
    mapa.set(semAcento(rotulo), [atual[0], atual[1] + 1]);
  }
  return [...mapa.values()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"));
}

/** Risco de cada processo: o total do risco trabalhista ou o valor estimado da perda. */
const riscoDe = (processo: ProcessoDaPlanilha) => (perfilDaArea(processo.valores.area) === "trabalhista" ? numero(processo.valores.risco_total) : numero(processo.valores.valor_risco));

/**
 * O resumo da carteira para a capa: os números por área (processos, ativos, saneamento, valores), situação, fase,
 * probabilidade de perda, responsáveis, UF, os itens que mais faltam e os pedidos trabalhistas mais frequentes.
 */
export function resumoDaCarteira(processos: ProcessoDaPlanilha[]): BlocoDaCapa[] {
  const comPreenchimento = processos.map((processo) => ({
    processo,
    preenchimento: calcularPreenchimento(processo.valores, processo.partes, processo.naoAplicaveis ?? [], processo.contagens ?? { pedidos: processo.itens?.pedidos.length ?? 0 }),
  }));
  const blocos: BlocoDaCapa[] = [];

  const porArea = new Map<string, typeof comPreenchimento>();
  for (const item of comPreenchimento) {
    const { area } = areaDe(item.processo);
    porArea.set(area, [...(porArea.get(area) ?? []), item]);
  }
  const linhaDeArea = (rotulo: string, itens: typeof comPreenchimento): ValorDaCelula[] => [
    rotulo,
    itens.length,
    itens.filter((item) => !encerrado(item.processo.valores)).length,
    itens.filter((item) => encerrado(item.processo.valores)).length,
    itens.length ? Math.round(itens.reduce((soma, item) => soma + item.preenchimento.percentual, 0) / itens.length) : 0,
    itens.filter((item) => item.preenchimento.percentual >= 100).length,
    somar(itens, (item) => numero(item.processo.valores.valor_acao)),
    somar(itens, (item) => riscoDe(item.processo)),
    somar(itens, (item) => numero(item.processo.valores.valor_provisionado)),
  ];
  blocos.push({
    titulo: "Carteira por área",
    cabecalho: ["Área", "Processos", "Ativos", "Encerrados", "Saneamento médio (%)", "Cadastros completos", "Valor da causa", "Risco estimado", "Valor provisionado"],
    moeda: [6, 7, 8],
    linhas: [
      ...[...porArea.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "pt-BR")).map(([area, itens]) => linhaDeArea(area, itens)),
      ...(porArea.size > 1 ? [linhaDeArea("Total", comPreenchimento)] : []),
    ],
  });

  const contagem = (titulo: string, rotulo: string, chave: (processo: ProcessoDaPlanilha) => string, limite = 30): BlocoDaCapa => ({
    titulo,
    cabecalho: [rotulo, "Processos"],
    linhas: contar(processos, chave).slice(0, limite),
  });
  const ativos = processos.filter((processo) => !encerrado(processo.valores));
  blocos.push(contagem("Situação", "Situação", (processo) => texto(processo.valores.situacao, "Não informada")));
  blocos.push({ titulo: "Fase (processos ativos)", cabecalho: ["Fase", "Processos"], linhas: contar(ativos, (processo) => texto(processo.valores.fase, "Não informada")).slice(0, 30) });

  const doContencioso = processos.filter((processo) => !["rec_credito", "trabalhista"].includes(perfilDaArea(processo.valores.area)) && !encerrado(processo.valores));
  if (doContencioso.length) {
    const porProbabilidade = new Map<string, ProcessoDaPlanilha[]>();
    for (const processo of doContencioso) {
      const rotulo = texto(processo.valores.probabilidade, "Não informada");
      porProbabilidade.set(rotulo, [...(porProbabilidade.get(rotulo) ?? []), processo]);
    }
    blocos.push({
      titulo: "Probabilidade de perda (contencioso ativo, CPC 25)",
      cabecalho: ["Probabilidade", "Processos", "Risco estimado", "Valor provisionado"],
      moeda: [2, 3],
      linhas: [...porProbabilidade.entries()]
        .sort((a, b) => b[1].length - a[1].length)
        .map(([rotulo, itens]) => [rotulo, itens.length, somar(itens, riscoDe), somar(itens, (item) => numero(item.valores.valor_provisionado))]),
    });
  }

  blocos.push({ titulo: "Responsável (processos ativos)", cabecalho: ["Advogado responsável", "Processos"], linhas: contar(ativos, (processo) => texto(processo.valores.advogado_responsavel, "Sem responsável")).slice(0, 40) });
  blocos.push({ titulo: "UF (processos ativos)", cabecalho: ["UF", "Processos"], linhas: contar(ativos, (processo) => texto(processo.valores.uf, "Não informada")) });

  const faltas = contar(
    comPreenchimento.filter((item) => !encerrado(item.processo.valores)).flatMap((item) => item.preenchimento.itens.filter((saneamento) => saneamento.estado === "falta").map((saneamento) => saneamento.rotulo)),
    (rotulo) => rotulo
  );
  blocos.push({ titulo: "O que mais falta no saneamento (processos ativos)", cabecalho: ["Item", "Processos sem o item"], linhas: faltas.slice(0, 20) });

  const pedidos = processos.flatMap((processo) => processo.itens?.pedidos ?? []);
  if (pedidos.length) {
    const porPedido = new Map<string, PedidoTrabalhista[]>();
    for (const pedido of pedidos) porPedido.set(pedido.pedido, [...(porPedido.get(pedido.pedido) ?? []), pedido]);
    const ultimo = (pedido: PedidoTrabalhista) => pedido.resultadoRr ?? pedido.resultadoAcordao ?? pedido.resultadoSentenca;
    blocos.push({
      titulo: "Pedidos trabalhistas mais frequentes",
      cabecalho: ["Pedido", "Processos", "Valor pedido", "Deferidos (última decisão)", "Deferidos em parte", "Indeferidos", "Sem decisão"],
      moeda: [2],
      linhas: [...porPedido.entries()]
        .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "pt-BR"))
        .slice(0, 25)
        .map(([pedido, itens]) => [
          pedido,
          itens.length,
          somar(itens, (item) => item.valorPedido ?? 0),
          itens.filter((item) => ultimo(item) === "deferido").length,
          itens.filter((item) => ultimo(item) === "em_parte").length,
          itens.filter((item) => ultimo(item) === "indeferido").length,
          itens.filter((item) => !ultimo(item) || ultimo(item) === "nao_julgado").length,
        ]),
    });
  }
  return blocos;
}
