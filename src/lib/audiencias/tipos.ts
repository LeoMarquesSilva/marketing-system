/** Pauta de Audiências: tipos e rótulos sem servidor (telas e regras usam direto). */

export type TipoAudiencia = "una" | "inicial" | "instrucao" | "conciliacao" | "julgamento" | "sessao" | "pericia" | "encerramento" | "previa" | "outro";
export type Modalidade = "presencial" | "video" | "hibrida";
export type ModalidadeEquipe = "presencial" | "video";
export type Situacao = "designada" | "cancelada" | "realizada";
export type FonteLink = "pje" | "djen" | "manual";
export type Mudanca = "tipo" | "horario" | "vara" | "link" | "cancelada";
export type Papel = "titular" | "backup";

export const ROTULO_TIPO: Record<TipoAudiencia, string> = {
  una: "UNA",
  inicial: "Inicial",
  instrucao: "Instrução",
  conciliacao: "Conciliação",
  julgamento: "Julgamento",
  sessao: "Sessão",
  pericia: "Perícia",
  encerramento: "Encerramento",
  previa: "Prévia",
  outro: "Audiência",
};

export const ROTULO_MODALIDADE: Record<Modalidade, string> = { presencial: "Presencial", video: "Online", hibrida: "Híbrida" };

export const ROTULO_MUDANCA: Record<Mudanca, string> = {
  tipo: "Tipo mudou",
  horario: "Horário mudou",
  vara: "Vara mudou",
  link: "Link mudou",
  cancelada: "Cancelada no PJe",
};

/** Duração padrão por tipo, em minutos: o PJe muitas vezes grava 1 minuto de duração. Configurável. */
export const DURACAO_PADRAO: Record<TipoAudiencia, number> = {
  una: 60,
  inicial: 60,
  conciliacao: 60,
  instrucao: 120,
  julgamento: 60,
  sessao: 180,
  pericia: 120,
  encerramento: 60,
  previa: 30,
  outro: 60,
};

export interface PessoaPauta {
  id: string;
  nomeVios: string;
  nomeCurto: string;
  sigla: string | null;
  userId: string | null;
  email: string | null;
  whatsapp: string | null;
  cargo: string | null;
  fazAudiencia: boolean;
  coordenacao: boolean;
  ativo: boolean;
  /** Foto da pessoa (RH, organograma ou cadastro de usuários, pelo nome); sem foto, a tela mostra as iniciais. */
  foto?: string | null;
}

/** Uma audiência como as telas recebem. Datas em ISO (UTC); a tela mostra no horário de Brasília. */
export interface Audiencia {
  id: string;
  chave: string;
  /** pje: Minha Pauta do PJe; jusbr: processo fora da Minha Pauta, lido no Jus.br (audiência "só no VIOS"). */
  /** outlook: prévia lida na agenda do Outlook da equipe (30/11/2026). */
  origem: "pje" | "vios" | "manual" | "jusbr" | "outlook";
  tribunal: string | null;
  cnj: string;
  inicio: string;
  fim: string | null;
  tipo: TipoAudiencia;
  tipoDescricao: string | null;
  ritoSumarissimo: boolean;
  modalidadeTribunal: Modalidade | null;
  modalidadeEquipe: ModalidadeEquipe | null;
  orgao: string | null;
  sala: string | null;
  juizoDigital: boolean | null;
  situacao: Situacao;
  linkSala: string | null;
  linkFonte: FonteLink | null;
  linkFonteData: string | null;
  linkAnterior: string | null;
  cliente: string | null;
  grupoCliente: string | null;
  ciProcesso: string | null;
  reclamanteIniciais: string | null;
  /** Nome da parte contrária, pelas partes do processo no VIOS (30/11/2026). */
  parteContraria: string | null;
  titularId: string | null;
  backupId: string | null;
  substituiId: string | null;
  mudancas: Mudanca[];
  mudancaConferidaEm: string | null;
  /** Quem marcou "Conferido no VIOS": o nome da pessoa ou "sistema: <motivo>" quando a rotina resolveu sozinha. */
  mudancaConferidaPor?: string | null;
  viosInicio: string | null;
  viosSituacao: string | null;
  /** CI da tarefa de audiência do VIOS que corresponde a esta audiência (null = nenhuma). */
  viosTarefaCi: string | null;
  /** Quando a conferência com o VIOS passou por esta audiência (null = ainda não conferida). */
  viosConferidoEm: string | null;
  djenConferidoEm: string | null;
  djenData: string | null;
  djenInicio: string | null;
  djenModalidade: Modalidade | null;
  correspondente: string | null;
  observacao: string | null;
  /**
   * Perícia com data/hora mudada pela equipe no modal (08/12/2026): a data que a fonte (VIOS ou Vistagem) dizia. Enquanto
   * a fonte disser a mesma, vale a da equipe; null (ou ausente) = a data é a da fonte.
   */
  inicioOriginal?: string | null;
  /** A pasta do processo está encerrada como Ex-Cliente no VIOS: fica na pauta com selo, fora da distribuição e dos avisos. */
  exCliente: boolean;
  /** "Não compareceremos (BP)": fica na pauta com selo, fora da distribuição, do WhatsApp e do Outlook. */
  naoComparecer: boolean;
  /** Na perícia: médica ou técnica (pelo texto da tarefa no VIOS ou escolhido na tela); null = não se sabe. */
  periciaTipo: PericiaTipo | null;
  lidaEm: string;
}

export type PericiaTipo = "medica" | "tecnica";

/**
 * O compromisso na coluna da pauta e a cor (pedido da equipe, 01/12/2026): audiência (UNA, inicial, instrução,
 * conciliação), sessão (sessão e julgamento), perícia médica, perícia técnica, perícia sem o tipo e a prévia.
 */
export type GrupoDoCompromisso = "audiencia" | "sessao" | "pericia_medica" | "pericia_tecnica" | "pericia" | "previa";

export function grupoDoCompromisso(aud: Pick<Audiencia, "tipo" | "periciaTipo">): GrupoDoCompromisso {
  if (aud.tipo === "pericia") return aud.periciaTipo === "medica" ? "pericia_medica" : aud.periciaTipo === "tecnica" ? "pericia_tecnica" : "pericia";
  if (aud.tipo === "sessao" || aud.tipo === "julgamento") return "sessao";
  if (aud.tipo === "previa") return "previa";
  return "audiencia";
}

/** "UNA", "Instrução", "Perícia médica"… */
export function rotuloDoCompromisso(aud: Pick<Audiencia, "tipo" | "periciaTipo">): string {
  if (aud.tipo === "pericia" && aud.periciaTipo) return aud.periciaTipo === "medica" ? "Perícia médica" : "Perícia técnica";
  return ROTULO_TIPO[aud.tipo];
}

/** Um alerta de uma audiência na pauta ou na distribuição. */
export interface AlertaAudiencia {
  tipo:
    | "sem_titular"
    | "choque"
    | "deslocamento"
    | "backup_ocupado"
    | "cedo"
    | "mudou"
    | "cancelada"
    | "sem_link"
    | "a_completar"
    | "vios_diverge"
    | "vios_falta"
    | "vios_concluida"
    | "vios_aberta"
    | "recusou"
    | "backup_recusou";
  grave: boolean;
  texto: string;
}

/** Resposta ao convite do Outlook, lida no Graph. */
export type RespostaConvite = "aceito" | "recusado" | "provisorio" | "sem_resposta";

/** Um convite do Outlook como as telas recebem (aud_convites). */
export interface ConvitePauta {
  audienciaId: string;
  papel: Papel;
  pessoaId: string | null;
  /** pendente, enviado (saiu de verdade), simulado (modo teste), cancelado ou erro. */
  status: string;
  resposta: string | null;
}

/** O maior período que a tela, o Excel e a API da pauta aceitam (a pauta vai a 400 dias à frente: DIAS_DA_RESERVA). */
export const MAXIMO_DIAS_DO_PERIODO = 400;
