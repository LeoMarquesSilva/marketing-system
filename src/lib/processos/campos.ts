import { AGENTES_LAUDO, BASES_ADICIONAL, DECISOES, GRAUS, SITUACOES_PRESCRICAO, TIPOS_TERMINO } from "./trabalhista-opcoes";

/**
 * Catálogo dos campos do cadastro de processos. É a fonte única de: rótulo, tipo, de onde o campo vem
 * (VIOS ou só do ORQESTRAI), se pode ser editado, de que coluna do VIOS/SIOE é lido e se está na lista
 * de campos pedida pela equipe de Recuperação de Crédito.
 */

export type TipoCampo = "texto" | "texto_longo" | "data" | "valor" | "percentual" | "lista" | "booleano" | "opcao";
export type TabelaCampo = "processo" | "credito" | "trabalhista" | "contencioso" | "entrada";
export type OrigemCampo = "vios" | "novo";
export type ValorCampo = string | number | boolean | string[] | null;
export type Valores = Record<string, ValorCampo>;

export const GRUPOS_CAMPO = [
  { id: "identificacao", rotulo: "Identificação" },
  { id: "classificacao", rotulo: "Classificação" },
  { id: "responsaveis", rotulo: "Responsáveis e cliente" },
  { id: "orgao", rotulo: "Órgão" },
  { id: "datas", rotulo: "Datas" },
  { id: "valores", rotulo: "Valores e risco" },
  { id: "credito", rotulo: "Crédito" },
  { id: "contrato", rotulo: "Contrato de trabalho" },
  { id: "decisoes", rotulo: "Laudo e decisões" },
  { id: "prescricao", rotulo: "Prescrição" },
  { id: "risco", rotulo: "Risco trabalhista" },
  { id: "decisoes_contencioso", rotulo: "Decisões e garantia do juízo" },
  { id: "tributario", rotulo: "Tributário" },
  { id: "insolvencia", rotulo: "Insolvência" },
  { id: "contratos", rotulo: "Contrato discutido" },
  { id: "andamento", rotulo: "Síntese e andamento" },
  { id: "entrada", rotulo: "Entrada do cliente" },
] as const;

export type GrupoCampo = (typeof GRUPOS_CAMPO)[number]["id"];

export interface CampoProcesso {
  /** Nome da coluna no banco. */
  chave: string;
  rotulo: string;
  grupo: GrupoCampo;
  tipo: TipoCampo;
  tabela: TabelaCampo;
  /** "vios": o campo existe no VIOS e a edição entra na fila de gravação; "novo": só existe no ORQESTRAI. */
  origem: OrigemCampo;
  editavel: boolean;
  /** Cabeçalhos do "Processos Lista" (CSV do VIOS) que trazem o campo. */
  colunasVios?: string[];
  /** Coluna de processos_completo, no SIOE. */
  colunaSioe?: string;
  /** Está na lista de campos da equipe de Rec. Crédito (entra no saneamento e na planilha). */
  naLista?: boolean;
  opcoes?: { valor: string; rotulo: string }[];
  /** Campo de escolha: as opções vêm do cadastro desta lista (proc_opcoes), como nos Cadastros do VIOS. */
  lista?: string;
}

type Extra = Partial<Pick<CampoProcesso, "tabela" | "editavel" | "colunasVios" | "colunaSioe" | "naLista" | "opcoes" | "lista">>;

function campo(chave: string, rotulo: string, grupo: GrupoCampo, tipo: TipoCampo, origem: OrigemCampo, extra: Extra = {}): CampoProcesso {
  return { chave, rotulo, grupo, tipo, origem, tabela: "processo", editavel: true, ...extra };
}

export const NATUREZAS_CREDITO = [
  { valor: "concursal", rotulo: "Concursal" },
  { valor: "extraconcursal", rotulo: "Extraconcursal" },
  { valor: "nao_se_aplica", rotulo: "Não se aplica" },
];

export const RESULTADOS_SENTENCA = [
  { valor: "procedente", rotulo: "Procedente" },
  { valor: "parcialmente_procedente", rotulo: "Parcialmente procedente" },
  { valor: "improcedente", rotulo: "Improcedente" },
  { valor: "extinto_sem_merito", rotulo: "Extinto sem resolução do mérito" },
  { valor: "acordo_homologado", rotulo: "Acordo homologado" },
];
export const ESFERAS = [
  { valor: "federal", rotulo: "Federal" },
  { valor: "estadual", rotulo: "Estadual" },
  { valor: "municipal", rotulo: "Municipal" },
];
export const TIPOS_GARANTIA = [
  { valor: "deposito_judicial", rotulo: "Depósito judicial" },
  { valor: "seguro_garantia", rotulo: "Seguro-garantia" },
  { valor: "fianca_bancaria", rotulo: "Fiança bancária" },
  { valor: "penhora", rotulo: "Penhora de bens" },
  { valor: "nenhuma", rotulo: "Sem garantia" },
];
export const SIM_NAO = [
  { valor: "sim", rotulo: "Sim" },
  { valor: "nao", rotulo: "Não" },
];
export const TIPOS_INSOLVENCIA = [
  { valor: "recuperacao_judicial", rotulo: "Recuperação judicial" },
  { valor: "recuperacao_extrajudicial", rotulo: "Recuperação extrajudicial" },
  { valor: "falencia", rotulo: "Falência" },
];
export const CLASSES_CREDITO = [
  { valor: "trabalhista", rotulo: "Classe I: trabalhista" },
  { valor: "garantia_real", rotulo: "Classe II: garantia real" },
  { valor: "quirografario", rotulo: "Classe III: quirografário" },
  { valor: "me_epp", rotulo: "Classe IV: ME/EPP" },
  { valor: "extraconcursal", rotulo: "Extraconcursal" },
  { valor: "fiscal", rotulo: "Fiscal" },
];
export const SITUACOES_CREDITO = [
  { valor: "listado", rotulo: "Listado pelo devedor" },
  { valor: "habilitado", rotulo: "Habilitado" },
  { valor: "divergencia", rotulo: "Divergência apresentada" },
  { valor: "impugnado", rotulo: "Impugnado" },
  { valor: "retificado", rotulo: "Retificado" },
  { valor: "nao_listado", rotulo: "Não listado" },
];
export const SITUACOES_PLANO = [
  { valor: "nao_apresentado", rotulo: "Não apresentado" },
  { valor: "apresentado", rotulo: "Apresentado" },
  { valor: "aprovado", rotulo: "Aprovado em assembleia" },
  { valor: "homologado", rotulo: "Homologado" },
  { valor: "rejeitado", rotulo: "Rejeitado" },
  { valor: "em_cumprimento", rotulo: "Em cumprimento" },
  { valor: "convolado_falencia", rotulo: "Convolado em falência" },
];

const contencioso = { tabela: "contencioso" as const };
const entrada = { tabela: "entrada" as const };

export const CAMPOS: CampoProcesso[] = [
  // Identificação
  campo("ci", "CI", "identificacao", "texto", "vios", { editavel: false, colunasVios: ["CI"], colunaSioe: "ci", naLista: true }),
  campo("cnj", "N.º CNJ", "identificacao", "texto", "vios", { colunaSioe: "nro_cnj", naLista: true }),
  campo("outros_numeros", "Outros números do processo", "identificacao", "lista", "vios", { naLista: true }),
  campo("pasta_interna", "Pasta interna", "identificacao", "texto", "vios", { colunasVios: ["Pasta Interna"] }),
  campo("vinculo", "Vínculo", "identificacao", "texto", "vios", { lista: "vinculo", colunasVios: ["Vínculo"] }),

  // Classificação
  campo("departamento", "Departamento", "classificacao", "texto", "vios", { lista: "departamento", colunasVios: ["Departamento"], colunaSioe: "departamento" }),
  campo("area", "Área", "classificacao", "texto", "vios", { lista: "area", colunasVios: ["Área"], colunaSioe: "area", naLista: true }),
  campo("materia", "Matéria", "classificacao", "texto", "vios", { lista: "materia", colunasVios: ["Matéria", "Matérias"], colunaSioe: "materia" }),
  campo("acao", "Ação", "classificacao", "texto", "vios", { lista: "acao", colunasVios: ["Ação"], colunaSioe: "acao", naLista: true }),
  campo("fase", "Fase", "classificacao", "texto", "vios", { lista: "fase", colunasVios: ["Fase", "Fase processual"], colunaSioe: "fase_processual", naLista: true }),
  campo("situacao", "Situação do processo", "classificacao", "texto", "vios", {
    lista: "situacao",
    colunasVios: ["Situação do Processo", "Situação"],
    colunaSioe: "situacao_processo",
    naLista: true,
  }),
  campo("etiquetas", "Etiquetas", "classificacao", "lista", "vios", { lista: "etiquetas", colunaSioe: "etiquetas", naLista: true }),
  campo("jurisdicao_atual", "Jurisdição atual", "classificacao", "texto", "vios", { lista: "jurisdicao", colunasVios: ["Jurisdição", "Jurisdição Atual"], naLista: true }),

  // Responsáveis e cliente
  campo("advogado_responsavel", "Advogado responsável", "responsaveis", "texto", "vios", {
    lista: "colaboradores",
    colunasVios: ["Advogado responsável"],
    colunaSioe: "advogado_responsavel",
    naLista: true,
  }),
  campo("auxiliares", "Auxiliares", "responsaveis", "lista", "vios", { lista: "colaboradores", colunasVios: ["Aux.", "Auxiliares"], naLista: true }),
  campo("grupo_cliente", "Grupo do cliente", "responsaveis", "texto", "vios", {
    editavel: false,
    colunasVios: ["Grupo Cliente"],
    colunaSioe: "grupo_cliente",
    naLista: true,
  }),
  campo("cliente", "Cliente", "responsaveis", "texto", "vios", { editavel: false, colunasVios: ["Cliente"], colunaSioe: "cliente" }),
  campo("polo_cliente", "Polo do cliente", "responsaveis", "texto", "vios", { lista: "polo_cliente", colunasVios: ["Polo do cliente"], naLista: true }),
  campo("contrato_cliente", "Contrato do cliente", "responsaveis", "texto", "vios", { colunasVios: ["Contrato do cliente"] }),

  // Órgão
  campo("justica", "Justiça", "orgao", "texto", "vios", { lista: "justica", colunasVios: ["Justiça", "Tipo de Justiça"], naLista: true }),
  campo("sistema_tribunal", "Sistema do tribunal", "orgao", "texto", "vios", { lista: "sistema_tribunal", colunasVios: ["Sistema do Tribunal"], colunaSioe: "sistema_tribunal" }),
  campo("uf", "UF", "orgao", "texto", "vios", { lista: "uf", colunasVios: ["UF"], naLista: true }),
  campo("cidade", "Cidade", "orgao", "texto", "vios", { lista: "cidade", colunasVios: ["Cidade"], naLista: true }),
  campo("comarca_tribunal", "Comarca / Tribunal / Órgão adm.", "orgao", "texto", "vios", {
    lista: "comarca",
    colunasVios: ["Comarcas / Tribunais / Órgãos Adm."],
    naLista: true,
  }),
  campo("orgao_julgador", "Órgão julgador (vara/câmara)", "orgao", "texto", "vios", { lista: "orgao_julgador", colunasVios: ["Órgão Julgador (Vara/Camara)"] }),
  campo("tipo_orgao_julgador", "Tipo de órgão julgador", "orgao", "texto", "vios", { lista: "tipo_orgao_julgador", colunasVios: ["Tipo de órgão julgador (vara/camara)"] }),
  campo("magistrado", "Magistrado", "orgao", "texto", "vios", { colunasVios: ["Magistrado"] }),

  // Datas
  campo("data_recebimento", "Data do recebimento da demanda", "datas", "data", "novo", { naLista: true }),
  campo("data_cadastro", "Data do cadastro", "datas", "data", "vios", {
    editavel: false,
    colunasVios: ["Data do Cadastro"],
    colunaSioe: "data_cadastro",
    naLista: true,
  }),
  campo("data_distribuicao", "Data da ação / distribuição", "datas", "data", "vios", { colunasVios: ["Data da Ação / Distribuição"], naLista: true }),
  campo("data_citacao", "Data da citação", "datas", "data", "vios", { colunasVios: ["Data da citação", "Data da Citação"], naLista: true }),
  campo("data_arquivamento", "Data do arquivamento", "datas", "data", "vios", { colunasVios: ["Data do arquivamento"], naLista: true }),
  campo("data_encerramento", "Data do encerramento", "datas", "data", "vios", {
    colunasVios: ["Data do encerramento"],
    colunaSioe: "data_encerramento",
    naLista: true,
  }),
  campo("motivo_encerramento", "Motivo de encerramento", "datas", "texto", "vios", {
    colunasVios: ["Motivo de Encerramento"],
    colunaSioe: "motivo_encerramento",
  }),

  // Valores e risco
  // O atualizado vem antes do valor da causa (pedido da equipe): é o número que se olha primeiro.
  campo("valor_acao_atualizado", "Valor da ação atualizado", "valores", "valor", "vios", {
    editavel: false,
    colunasVios: ["Valor da ação atualizado"],
    colunaSioe: "valor_acao_atualizado",
  }),
  campo("valor_acao", "Valor da ação", "valores", "valor", "vios", { colunasVios: ["Valor da ação"], colunaSioe: "valor_acao", naLista: true }),
  campo("valor_envolvido", "Valor envolvido", "valores", "valor", "vios"),
  campo("valor_provisionado", "Valor provisionado", "valores", "valor", "vios"),
  campo("valor_risco", "Valor de risco", "valores", "valor", "vios"),
  campo("percentual_risco", "% de risco", "valores", "percentual", "vios"),
  campo("probabilidade", "Probabilidade", "valores", "texto", "vios"),
  campo("grau_risco", "Grau de risco", "valores", "texto", "vios"),
  campo("parecer_risco", "Parecer do risco", "valores", "texto_longo", "vios"),
  campo("beneficio_economico", "Benefício econômico", "valores", "valor", "vios"),
  campo("complexidade", "Complexidade", "valores", "texto", "vios"),
  campo("impacto", "Impacto", "valores", "texto", "vios"),
  campo("honorarios_sucumbencia", "Honorários de sucumbência", "valores", "valor", "vios"),
  campo("processo_eletronico", "Processo eletrônico", "valores", "booleano", "vios"),
  campo("segredo_justica", "Segredo de justiça", "valores", "booleano", "vios"),
  campo("exibir_cliente", "Exibir para o cliente", "valores", "booleano", "vios"),

  // Crédito (Recuperação de Crédito)
  campo("contrato_credito", "Pedidos: contrato relacionado ao crédito", "credito", "texto", "novo", { tabela: "credito", naLista: true }),
  campo("valor_original", "Valor original do crédito", "credito", "valor", "novo", { tabela: "credito", naLista: true }),
  campo("data_origem_debito", "Data de origem do débito", "credito", "data", "novo", { tabela: "credito", naLista: true }),
  campo("natureza_credito", "Natureza concursal/extraconcursal", "credito", "opcao", "novo", { tabela: "credito", naLista: true, opcoes: NATUREZAS_CREDITO }),
  campo("data_acordo", "Data do acordo", "credito", "data", "novo", { tabela: "credito", naLista: true }),
  campo("valor_acordo", "Valor do acordo", "credito", "valor", "novo", { tabela: "credito", naLista: true }),
  // Fora da lista do saneamento: é acompanhamento, não cadastro. Aparece na carteira de Rec. Crédito.
  campo("proximos_passos", "Próximos passos", "credito", "texto_longo", "novo", { tabela: "credito" }),
  // Cálculo do valor atualizado; vazios, valem os padrões pela ação (CPC arts. 523, §1º e 827).
  campo("honorarios_percentual", "Honorários da execução (%)", "credito", "percentual", "novo", { tabela: "credito" }),
  campo("multa_percentual", "Multa do art. 523 (%)", "credito", "percentual", "novo", { tabela: "credito" }),

  // Trabalhista: contrato de trabalho
  campo("data_admissao", "Data de admissão", "contrato", "data", "novo", { tabela: "trabalhista" }),
  campo("data_termino", "Data do término", "contrato", "data", "novo", { tabela: "trabalhista" }),
  campo("tipo_termino", "Tipo de término", "contrato", "opcao", "novo", { tabela: "trabalhista", opcoes: TIPOS_TERMINO }),
  campo("ultimo_dia_trabalhado", "Último dia trabalhado", "contrato", "data", "novo", { tabela: "trabalhista" }),
  campo("cargo", "Cargo", "contrato", "texto", "novo", { tabela: "trabalhista" }),
  campo("salario", "Salário", "contrato", "valor", "novo", { tabela: "trabalhista" }),
  // Trabalhista: laudo e decisões
  campo("laudo_agente", "Laudo: agente", "decisoes", "opcao", "novo", { tabela: "trabalhista", opcoes: AGENTES_LAUDO }),
  campo("laudo_grau", "Laudo: grau", "decisoes", "opcao", "novo", { tabela: "trabalhista", opcoes: GRAUS }),
  campo("laudo_conclusao", "Laudo: conclusão", "decisoes", "texto_longo", "novo", { tabela: "trabalhista" }),
  campo("decisao_prevalece", "Decisão que prevalece", "decisoes", "opcao", "novo", { tabela: "trabalhista", opcoes: DECISOES }),
  campo("adicional_grau", "Grau deferido", "decisoes", "opcao", "novo", { tabela: "trabalhista", opcoes: GRAUS }),
  campo("adicional_base", "Base do adicional", "decisoes", "opcao", "novo", { tabela: "trabalhista", opcoes: BASES_ADICIONAL }),
  campo("data_transito", "Trânsito em julgado", "decisoes", "data", "novo", { tabela: "trabalhista" }),
  campo("periodo_calculo_inicio", "Período de cálculo: início", "decisoes", "data", "novo", { tabela: "trabalhista" }),
  campo("periodo_calculo_fim", "Período de cálculo: fim", "decisoes", "data", "novo", { tabela: "trabalhista" }),
  // Trabalhista: prescrição (quinquenal com o marco, bienal, intercorrente)
  campo("prescricao_quinquenal", "Prescrição quinquenal", "prescricao", "opcao", "novo", { tabela: "trabalhista", opcoes: SITUACOES_PRESCRICAO }),
  campo("prescricao_quinquenal_marco", "Marco da prescrição quinquenal", "prescricao", "data", "novo", { tabela: "trabalhista" }),
  campo("prescricao_bienal", "Prescrição bienal", "prescricao", "opcao", "novo", { tabela: "trabalhista", opcoes: SITUACOES_PRESCRICAO }),
  campo("prescricao_intercorrente", "Prescrição intercorrente", "prescricao", "opcao", "novo", { tabela: "trabalhista", opcoes: SITUACOES_PRESCRICAO }),
  campo("prescricao_detalhe", "Prescrição: observações", "prescricao", "texto_longo", "novo", { tabela: "trabalhista" }),
  // Trabalhista: risco
  campo("risco_valor", "Risco: valor", "risco", "valor", "novo", { tabela: "trabalhista" }),
  campo("risco_reflexos_percentual", "Risco: reflexos (%)", "risco", "percentual", "novo", { tabela: "trabalhista" }),
  campo("risco_reflexos", "Risco: reflexos", "risco", "valor", "novo", { tabela: "trabalhista" }),
  campo("risco_total", "Risco: total", "risco", "valor", "novo", { tabela: "trabalhista" }),
  campo("observacoes_trabalhista", "Observações (trabalhista)", "risco", "texto_longo", "novo", { tabela: "trabalhista" }),

  // Contencioso (Cível, Tributário, Contratos, Insolvência e as demais áreas sem roteiro próprio)
  campo("decisoes_relevantes", "Decisões relevantes (tutela, sentença, acórdão)", "decisoes_contencioso", "texto_longo", "novo", contencioso),
  campo("resultado_sentenca", "Resultado da sentença", "decisoes_contencioso", "opcao", "novo", { ...contencioso, opcoes: RESULTADOS_SENTENCA }),
  campo("transito_julgado", "Trânsito em julgado", "decisoes_contencioso", "data", "novo", contencioso),
  campo("deposito_judicial", "Depósito judicial / garantia do juízo", "decisoes_contencioso", "valor", "novo", contencioso),
  // Tributário
  campo("tributo", "Tributo", "tributario", "texto", "novo", contencioso),
  campo("esfera", "Esfera", "tributario", "opcao", "novo", { ...contencioso, opcoes: ESFERAS }),
  campo("numero_cda", "CDA / auto de infração / processo administrativo", "tributario", "texto", "novo", contencioso),
  campo("periodo_apuracao", "Período de apuração", "tributario", "texto", "novo", contencioso),
  campo("valor_debito", "Valor do débito discutido", "tributario", "valor", "novo", contencioso),
  campo("garantia_tipo", "Garantia", "tributario", "opcao", "novo", { ...contencioso, opcoes: TIPOS_GARANTIA }),
  campo("garantia_valor", "Valor da garantia", "tributario", "valor", "novo", contencioso),
  campo("exigibilidade_suspensa", "Exigibilidade suspensa", "tributario", "opcao", "novo", { ...contencioso, opcoes: SIM_NAO }),
  campo("tese", "Tese / tema repetitivo", "tributario", "texto_longo", "novo", contencioso),
  // Insolvência
  campo("tipo_insolvencia", "Tipo do processo de insolvência", "insolvencia", "opcao", "novo", { ...contencioso, opcoes: TIPOS_INSOLVENCIA }),
  campo("administrador_judicial", "Administrador judicial", "insolvencia", "texto", "novo", contencioso),
  campo("classe_credito", "Classe do crédito", "insolvencia", "opcao", "novo", { ...contencioso, opcoes: CLASSES_CREDITO }),
  campo("valor_credito", "Crédito do cliente (listado/habilitado)", "insolvencia", "valor", "novo", contencioso),
  campo("situacao_credito", "Situação do crédito", "insolvencia", "opcao", "novo", { ...contencioso, opcoes: SITUACOES_CREDITO }),
  campo("data_deferimento", "Deferimento do processamento / decretação", "insolvencia", "data", "novo", contencioso),
  campo("situacao_plano", "Plano de recuperação", "insolvencia", "opcao", "novo", { ...contencioso, opcoes: SITUACOES_PLANO }),
  campo("data_agc", "Assembleia geral de credores", "insolvencia", "data", "novo", contencioso),
  // Contratos
  campo("contrato_discutido", "Contrato discutido", "contratos", "texto", "novo", contencioso),
  campo("data_contrato", "Data do contrato", "contratos", "data", "novo", contencioso),
  campo("valor_contrato", "Valor do contrato", "contratos", "valor", "novo", contencioso),
  campo("obrigacao_discutida", "Obrigação / cláusula discutida", "contratos", "texto_longo", "novo", contencioso),
  campo("multa_contratual", "Multa contratual", "contratos", "valor", "novo", contencioso),

  // Síntese e andamento
  campo("objeto", "Objeto", "andamento", "texto_longo", "vios", { colunasVios: ["Objeto"] }),
  campo("sintese", "Observações (síntese do processo)", "andamento", "texto_longo", "vios", {
    colunasVios: ["Observações (síntese do processo)"],
    colunaSioe: "observacoes",
    naLista: true,
  }),
  campo("ultimo_andamento_texto", "Texto do último andamento manual", "andamento", "texto_longo", "vios", { naLista: true }),
  campo("ultimo_andamento_data", "Data do último andamento manual", "andamento", "data", "vios"),

  // Entrada do cliente (carteira nova ou transferida): o que o escritório anterior deixou (proc_entrada_dados)
  campo("contrario_principal", "Contrário principal", "entrada", "texto", "novo", entrada),
  campo("pedido_bloqueio", "Pedido de bloqueio / penhora", "entrada", "opcao", "novo", { ...entrada, opcoes: SIM_NAO }),
  campo("pedido_bloqueio_detalhe", "Bloqueio / penhora: o que foi pedido", "entrada", "texto_longo", "novo", entrada),
  campo("bens_penhorados", "Bens penhorados", "entrada", "texto_longo", "novo", entrada),
  campo("defesas_adotadas", "Defesas adotadas", "entrada", "texto_longo", "novo", entrada),
  campo("ultima_movimentacao_data", "Última movimentação: data", "entrada", "data", "novo", entrada),
  campo("ultima_movimentacao", "Última movimentação", "entrada", "texto_longo", "novo", entrada),
  campo("renuncia_comunicada", "Renúncia do advogado anterior comunicada?", "entrada", "opcao", "novo", { ...entrada, opcoes: SIM_NAO }),
  campo("renuncia_data", "Data da comunicação da renúncia", "entrada", "data", "novo", entrada),
];

const POR_CHAVE = new Map(CAMPOS.map((item) => [item.chave, item]));

export function campoPorChave(chave: string): CampoProcesso | undefined {
  return POR_CHAVE.get(chave);
}

export function rotuloDoCampo(chave: string): string {
  return POR_CHAVE.get(chave)?.rotulo ?? chave;
}

export function camposDoGrupo(grupo: GrupoCampo): CampoProcesso[] {
  return CAMPOS.filter((item) => item.grupo === grupo);
}

/**
 * O que preencher em cada campo de valor: aparece embaixo do campo na edição e no "?" da ficha. Todo campo de
 * tipo valor ou percentual tem o seu texto (o teste confere).
 */
export const AJUDA_DOS_VALORES: Record<string, string> = {
  valor_acao_atualizado:
    "Não se preenche: vem do VIOS. Na ficha, o ORQESTRAI mostra o valor da ação atualizado pela Tabela Prática do TJSP desde a distribuição (com guias pagas, valores levantados, multa e honorários; no trabalhista, pela regra da Justiça do Trabalho). Clique no valor para ver a memória do cálculo.",
  valor_acao:
    "O valor dado à causa na petição inicial, sem atualização (o que está na capa do processo no tribunal). É a base do valor atualizado: não troque pelo valor de hoje.",
  valor_envolvido:
    "Quanto do processo é do cliente, quando não é o valor da causa inteiro (ex.: causa de R$ 100 mil em que só R$ 30 mil são do cliente). Igual à causa, deixe em branco.",
  valor_provisionado:
    "Quanto o cliente deve reservar no balanço para a perda: o valor de risco quando a perda é provável; zero quando é possível ou remota. Só nos processos em que o cliente pode pagar.",
  valor_risco: "Quanto o cliente pode perder se o processo terminar mal, atualizado até hoje. Só nos processos em que o cliente pode pagar.",
  percentual_risco: "Chance de perda, em %, pela avaliação do advogado responsável (o grau e a probabilidade ao lado dizem o mesmo em palavras).",
  beneficio_economico:
    "Quanto o cliente ganhou ou deixou de pagar por causa do processo (recuperado, reduzido ou afastado). Preencha quando houver decisão favorável ou no encerramento.",
  honorarios_sucumbencia: "Honorários de sucumbência fixados na sentença ou no acórdão, em reais (a favor do escritório ou contra o cliente).",
  valor_original:
    "Soma dos títulos cobrados pelo valor de face, sem correção. Com títulos lançados no bloco Recuperação de Crédito, a soma deles vale no lugar deste campo.",
  valor_acordo: "Valor total do acordo fechado, somando todas as parcelas. Parcelas e pagamentos ficam no bloco Acordos.",
  honorarios_percentual:
    "Honorários da execução fixados pelo juiz, em %. Em branco: 10% no cumprimento de sentença e na execução de título extrajudicial (CPC arts. 523 e 827). Entra no valor atualizado.",
  multa_percentual:
    "Multa por não pagar no prazo do cumprimento de sentença, em %. Em branco: 10% no cumprimento de sentença (CPC art. 523, §1º). Ponha 0 se o devedor pagou no prazo.",
  salario: "Último salário mensal do reclamante (contracheque ou TRCT). É a base do cálculo do risco quando o adicional incide sobre o salário.",
  risco_valor: "Preenchido pelo cálculo do adicional no bloco Trabalhista: o principal, sem reflexos, atualizado.",
  risco_reflexos_percentual: "Percentual dos reflexos sobre o principal (13º, férias, FGTS…). O cálculo do bloco Trabalhista usa este número.",
  risco_reflexos: "Preenchido pelo cálculo do bloco Trabalhista: o principal × o percentual dos reflexos.",
  risco_total: "Preenchido pelo cálculo do bloco Trabalhista: principal + reflexos. É o risco que vai para a carteira e a planilha.",
  deposito_judicial: "Quanto está depositado ou garantido no juízo (depósito, seguro-garantia, fiança), em reais, pelo último comprovante.",
  valor_debito: "Valor do débito tributário discutido, pela CDA ou pelo auto de infração (o principal com multa e juros que o fisco cobra).",
  garantia_valor: "Valor da garantia oferecida no processo tributário (depósito, seguro-garantia, fiança ou penhora).",
  valor_credito:
    "Só o crédito do NOSSO cliente na recuperação judicial ou na falência do devedor, como está na lista do administrador judicial ou na habilitação (o mais recente). Não é o total da lista. Não se atualiza: vale o valor até o pedido de recuperação (Lei 11.101, art. 9º, II).",
  valor_contrato: "Valor total do contrato discutido, como está no contrato.",
  multa_contratual: "Valor da multa prevista no contrato e cobrada (ou discutida) no processo, em reais.",
};

export function ajudaDoCampo(chave: string): string | null {
  return AJUDA_DOS_VALORES[chave] ?? null;
}

/** Colunas de cada tabela, para montar o select e separar o que vai para proc_credito. */
export const COLUNAS_PROCESSO = CAMPOS.filter((item) => item.tabela === "processo").map((item) => item.chave);
export const COLUNAS_CREDITO = CAMPOS.filter((item) => item.tabela === "credito").map((item) => item.chave);
export const COLUNAS_TRABALHISTA = CAMPOS.filter((item) => item.tabela === "trabalhista").map((item) => item.chave);
export const COLUNAS_CONTENCIOSO = CAMPOS.filter((item) => item.tabela === "contencioso").map((item) => item.chave);
export const COLUNAS_ENTRADA = CAMPOS.filter((item) => item.tabela === "entrada").map((item) => item.chave);

/* ------------------------------------------------------------ valores */

function vazio(valor: ValorCampo | undefined): boolean {
  return valor === null || valor === undefined || valor === "" || (Array.isArray(valor) && valor.length === 0);
}

export function estaPreenchido(valor: ValorCampo | undefined): boolean {
  return !vazio(valor);
}

/**
 * Texto canônico de um valor, para comparar (o que veio do VIOS × o que está aqui) e para gravar no
 * histórico e na fila do VIOS. Vazio é "", listas saem ordenadas como foram gravadas, valores com 2 casas.
 */
export function textoDoValor(item: CampoProcesso | undefined, valor: ValorCampo | undefined): string {
  if (vazio(valor)) return "";
  if (Array.isArray(valor)) return valor.join("; ");
  if (typeof valor === "boolean") return valor ? "Sim" : "Não";
  if (typeof valor === "number") return item?.tipo === "valor" || item?.tipo === "percentual" ? valor.toFixed(2) : String(valor);
  if (item?.tipo === "valor" || item?.tipo === "percentual") {
    const numero = Number(valor);
    return Number.isFinite(numero) ? numero.toFixed(2) : String(valor);
  }
  return String(valor).trim();
}

export function valoresIguais(item: CampoProcesso | undefined, a: ValorCampo | undefined, b: ValorCampo | undefined): boolean {
  return textoDoValor(item, a) === textoDoValor(item, b);
}

const DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})/;

/** Como o valor aparece na tela e na planilha. */
export function formatarValor(item: CampoProcesso | undefined, valor: ValorCampo | undefined): string {
  if (vazio(valor)) return "";
  if (Array.isArray(valor)) return valor.join(", ");
  if (typeof valor === "boolean") return valor ? "Sim" : "Não";
  if (item?.tipo === "data") {
    const partes = DATA_ISO.exec(String(valor));
    return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : String(valor);
  }
  if (item?.tipo === "valor") {
    const numero = Number(valor);
    return Number.isFinite(numero) ? numero.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : String(valor);
  }
  if (item?.tipo === "percentual") {
    const numero = Number(valor);
    return Number.isFinite(numero) ? `${numero.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%` : String(valor);
  }
  if (item?.tipo === "opcao") return item.opcoes?.find((opcao) => opcao.valor === valor)?.rotulo ?? String(valor);
  return String(valor);
}

/**
 * Converte o que veio da tela (ou de uma sugestão) para o tipo do campo. Devolve `undefined` quando o
 * valor não serve para o campo (data ou número inválidos, opção que não existe).
 */
export function coagirValor(item: CampoProcesso, bruto: unknown): ValorCampo | undefined {
  if (bruto === null || bruto === undefined) return null;
  switch (item.tipo) {
    case "lista": {
      const itens = Array.isArray(bruto) ? bruto : String(bruto).split(/[;\n]/);
      return [...new Set(itens.map((parte) => String(parte).trim()).filter(Boolean))];
    }
    case "booleano":
      if (typeof bruto === "boolean") return bruto;
      if (bruto === "") return null;
      return undefined;
    case "data": {
      const texto = String(bruto).trim();
      if (!texto) return null;
      const partes = DATA_ISO.exec(texto);
      if (!partes) return undefined;
      const data = new Date(Date.UTC(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3])));
      const valida = data.getUTCFullYear() === Number(partes[1]) && data.getUTCMonth() === Number(partes[2]) - 1 && data.getUTCDate() === Number(partes[3]);
      return valida ? `${partes[1]}-${partes[2]}-${partes[3]}` : undefined;
    }
    case "valor":
    case "percentual": {
      if (typeof bruto === "number") return Number.isFinite(bruto) ? Math.round(bruto * 100) / 100 : undefined;
      const texto = String(bruto).trim();
      if (!texto) return null;
      const numero = lerNumeroBr(texto);
      return numero === null ? undefined : numero;
    }
    case "opcao": {
      const texto = String(bruto).trim();
      if (!texto) return null;
      return item.opcoes?.some((opcao) => opcao.valor === texto) ? texto : undefined;
    }
    default: {
      const texto = String(bruto).trim();
      return texto || null;
    }
  }
}

/** "1.234,56", "R$ 1.234,56" ou "1234.56" → 1234.56. Devolve null quando não é número. */
export function lerNumeroBr(texto: string): number | null {
  const limpo = texto.replace(/[R$\s%]/g, "");
  if (!limpo) return null;
  const normalizado = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  if (!/^-?\d+(\.\d+)?$/.test(normalizado)) return null;
  const numero = Number(normalizado);
  return Number.isFinite(numero) ? Math.round(numero * 100) / 100 : null;
}
