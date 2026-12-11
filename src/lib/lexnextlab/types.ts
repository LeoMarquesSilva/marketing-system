/**
 * LexNext Lab: clientes do Lab, briefings (respondidos por link, sem login) e propostas.
 * Tipos, rótulos e validação compartilhados entre telas, rotas e servidor.
 */

import { z } from "zod";

export const LAB_PATH = "/lexnextlab";
export const LAB_BRIEFINGS_PATH = "/lexnextlab/briefings";
export const LAB_PROPOSALS_PATH = "/lexnextlab/propostas";
/** Página pública em que o cliente responde: /briefing/<token>. */
export const PUBLIC_BRIEFING_PATH = "/briefing";
export const LAB_BUCKET = "LEXNEXTLAB";

/* ------------------------------------------------------------------ clientes */

export const CLIENT_STAGES = ["prospeccao", "briefing", "proposta", "fechado", "pausado", "perdido"] as const;
export type ClientStage = (typeof CLIENT_STAGES)[number];

export const CLIENT_STAGE_LABELS: Record<ClientStage, string> = {
  prospeccao: "Primeiro contato",
  briefing: "Em briefing",
  proposta: "Proposta",
  fechado: "Cliente",
  pausado: "Pausado",
  perdido: "Não seguiu",
};

export const CLIENT_STAGE_HINTS: Record<ClientStage, string> = {
  prospeccao: "Conversa inicial, ainda sem briefing",
  briefing: "Mapeando processos e necessidades",
  proposta: "Proposta enviada ou em negociação",
  fechado: "Contrato fechado",
  pausado: "Conversa parada por ora",
  perdido: "Decidiu não seguir",
};

export interface LabClient {
  id: string;
  name: string;
  segment: string | null;
  stage: ClientStage;
  contact_name: string | null;
  contact_role: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  city: string | null;
  website: string | null;
  instagram: string | null;
  notes: string | null;
  logo_path: string | null;
  /** URL assinada do logo (1 h), quando houver. */
  logo_url: string | null;
  created_at: string;
  updated_at: string;
  created_by_name: string | null;
}

export interface LabClientListItem extends LabClient {
  briefings: LabBriefingSummary[];
  proposals: LabProposal[];
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

export const clientInputSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome do cliente.").max(160),
  segment: optionalText(120),
  stage: z.enum(CLIENT_STAGES).default("prospeccao"),
  contact_name: optionalText(160),
  contact_role: optionalText(120),
  contact_email: optionalText(200),
  contact_phone: optionalText(40),
  city: optionalText(120),
  website: optionalText(300),
  instagram: optionalText(120),
  notes: optionalText(8000),
  logo_path: optionalText(400),
});
export type ClientInput = z.infer<typeof clientInputSchema>;

/* ------------------------------------------------------------------ briefings */

export const BRIEFING_STATUSES = ["aberto", "respondido", "encerrado"] as const;
export type BriefingStatus = (typeof BRIEFING_STATUSES)[number];

export const BRIEFING_STATUS_LABELS: Record<BriefingStatus, string> = {
  aberto: "Aguardando respostas",
  respondido: "Respondido",
  encerrado: "Encerrado",
};

export type ChoiceOption = { id: string; label: string; hint?: string };

/** Sugestão de processo que já aparece no mapa (o cliente preenche ou marca que não faz). */
export type ProcessSuggestion = { id: string; name: string; hint: string };

/** Módulo que já existe no ORQESTRAI, para o cliente dizer se precisa. */
export type ModuleCard = {
  id: string;
  /** Bloco em que o módulo aparece (ex.: "Produção"). */
  group: string;
  name: string;
  /** Nome do ícone (ver MODULE_ICONS nas telas). */
  icon: string;
  summary: string;
  bullets: string[];
};

type QuestionBase = {
  id: string;
  title: string;
  help?: string;
  /** Aceita anexos junto da resposta (guardados em `<id>:anexos`). */
  attach?: boolean;
};

/** Tipo de um campo dentro de uma pergunta de vários campos. */
export const FIELD_KINDS = ["texto", "email", "telefone", "numero", "moeda", "ano"] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

/** Um campo com rótulo próprio (ex.: Nome, Cargo, E-mail). */
export type FieldSpec = {
  id: string;
  label: string;
  kind: FieldKind;
  placeholder?: string;
  /** Texto depois do número (ex.: "horas", "clientes"). */
  suffix?: string;
  /** Ocupa a linha inteira em vez de meia. */
  wide?: boolean;
};

/** Um item com número (ex.: "Design" na equipe, "Stories" no volume do mês). */
export type CountItem = { id: string; label: string; hint?: string };

export type BriefingQuestion =
  | (QuestionBase & { type: "texto" | "paragrafo"; placeholder?: string })
  | (QuestionBase & { type: "campos"; fields: FieldSpec[] })
  | (QuestionBase & {
      type: "quantidades";
      unit: string;
      items: CountItem[];
      /** Permite acrescentar linhas próprias (nome + número). */
      other?: boolean;
      /** Texto do botão de acrescentar (ex.: "Adicionar função"). */
      addLabel?: string;
      /** Rótulo do campo de nome das linhas acrescentadas (ex.: "Função"). */
      extraLabel?: string;
    })
  | (QuestionBase & { type: "pessoas"; rolesFrom?: string })
  | (QuestionBase & { type: "escolha" | "multipla"; options: ChoiceOption[]; other?: boolean })
  | (QuestionBase & {
      type: "processos";
      suggestions: ProcessSuggestion[];
      /** Pergunta de quantidades de onde vêm os cargos do "Quem faz". */
      rolesFrom?: string;
    })
  | (QuestionBase & { type: "modulos"; modules: ModuleCard[] })
  | (QuestionBase & { type: "anexos" });

export type BriefingQuestionType = BriefingQuestion["type"];

export type BriefingSection = {
  id: string;
  /** Nome do ícone da seção. */
  icon: string;
  title: string;
  /** Uma linha que aparece no índice. */
  summary: string;
  intro: string;
  questions: BriefingQuestion[];
};

/* respostas */

export const MODULE_RATINGS = ["essencial", "seria_bom", "nao_preciso"] as const;
export type ModuleRating = (typeof MODULE_RATINGS)[number];
export const MODULE_RATING_LABELS: Record<ModuleRating, string> = {
  essencial: "Essencial",
  seria_bom: "Seria bom",
  nao_preciso: "Não preciso",
};

export const MAX_TEXT = 20000;
export const MAX_PROCESSES = 40;
export const MAX_STEPS = 60;
export const MAX_FILES = 30;
export const MAX_FILE_BYTES = 30 * 1024 * 1024;

const text = (max = MAX_TEXT) => z.string().max(max);

export const personSchema = z.object({ name: text(160).default(""), role: text(160).default("") });
export type Person = z.infer<typeof personSchema>;

export const fileRefSchema = z.object({
  path: z.string().min(1).max(400),
  name: z.string().min(1).max(240),
  size: z.number().int().nonnegative(),
  uploaded_at: z.string().max(40),
});
export type FileRef = z.infer<typeof fileRefSchema>;

export const processItemSchema = z.object({
  id: z.string().min(1).max(60),
  name: text(160),
  /** Veio da lista sugerida (não dá para apagar, só marcar que não faz). */
  suggested: z.boolean().default(false),
  /** "Não fazemos isso." */
  skipped: z.boolean().default(false),
  /** Texto livre antigo de "Quem faz"; as respostas novas usam `people`. */
  who: text(500).default(""),
  people: z.array(personSchema).max(30).default([]),
  trigger: text(1000).default(""),
  steps: z.array(text(2000)).max(MAX_STEPS).default([]),
  tools: text(1000).default(""),
  time: text(300).default(""),
  pain: text(4000).default(""),
  ideal: text(4000).default(""),
  files: z.array(fileRefSchema).max(MAX_FILES).default([]),
});
export type ProcessItem = z.infer<typeof processItemSchema>;

export type ChoiceAnswer = { choice: string | null; other: string };
export type MultiAnswer = { choices: string[]; other: string };
export type ProcessesAnswer = { items: ProcessItem[] };
export type ModulesAnswer = Record<string, { rating: ModuleRating | null; note: string }>;
export type FilesAnswer = { files: FileRef[] };
/** Valor de cada campo por id (números e dinheiro também em texto: "12", "1890.50"). */
export type FieldsAnswer = Record<string, string>;
/** Linha acrescentada pelo cliente numa pergunta de quantidades (ex.: função "Fotografia", 1). */
export type CountExtra = { label: string; value: number | null };
/** Número por item (null = não informado) e linhas acrescentadas; `other` é o texto livre antigo. */
export type CountsAnswer = { values: Record<string, number | null>; extras?: CountExtra[]; other: string };
export type PeopleAnswer = { people: Person[] };
export type AnswerValue =
  | string
  | ChoiceAnswer
  | MultiAnswer
  | ProcessesAnswer
  | ModulesAnswer
  | FilesAnswer
  | FieldsAnswer
  | CountsAnswer
  | PeopleAnswer;
export type BriefingAnswers = Record<string, AnswerValue>;

/** Schema da resposta conforme o tipo da pergunta (o servidor descarta o que não bate). */
export function answerSchemaFor(question: BriefingQuestion): z.ZodType<AnswerValue> {
  switch (question.type) {
    case "texto":
      return text(2000);
    case "paragrafo":
      return text();
    case "campos": {
      const ids = new Set(question.fields.map((f) => f.id));
      return z
        .record(z.string(), text(500))
        .transform((record) => Object.fromEntries(Object.entries(record).filter(([id]) => ids.has(id))));
    }
    case "quantidades": {
      const ids = new Set(question.items.map((i) => i.id));
      return z.object({
        values: z
          .record(z.string(), z.number().int().min(0).max(1_000_000).nullable())
          .transform((record) => Object.fromEntries(Object.entries(record).filter(([id]) => ids.has(id)))),
        extras: z
          .array(z.object({ label: text(160), value: z.number().int().min(0).max(1_000_000).nullable() }))
          .max(30)
          .default([]),
        other: text(2000).default(""),
      });
    }
    case "pessoas":
      return z.object({ people: z.array(personSchema).max(30) });
    case "escolha":
      return z.object({
        choice: z
          .string()
          .nullable()
          .transform((value) => (value && question.options.some((o) => o.id === value) ? value : null)),
        other: text(2000).default(""),
      });
    case "multipla":
      return z.object({
        choices: z
          .array(z.string())
          .max(60)
          .transform((values) => [...new Set(values)].filter((v) => question.options.some((o) => o.id === v))),
        other: text(2000).default(""),
      });
    case "processos":
      return z.object({ items: z.array(processItemSchema).max(MAX_PROCESSES) });
    case "modulos": {
      const ids = new Set(question.modules.map((m) => m.id));
      return z
        .record(
          z.string(),
          z.object({ rating: z.enum(MODULE_RATINGS).nullable().default(null), note: text(2000).default("") })
        )
        .transform((record) => Object.fromEntries(Object.entries(record).filter(([id]) => ids.has(id))));
    }
    case "anexos":
      return z.object({ files: z.array(fileRefSchema).max(MAX_FILES) });
  }
}

/** Onde ficam os anexos de uma pergunta com `attach`. */
export function attachmentKey(questionId: string): string {
  return `${questionId}:anexos`;
}

const filesAnswerSchema = z.object({ files: z.array(fileRefSchema).max(MAX_FILES) });

/** Respostas que passam na validação; o resto é descartado sem erro. */
export function sanitizeAnswers(sections: BriefingSection[], raw: unknown): BriefingAnswers {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const out: BriefingAnswers = {};
  for (const section of sections) {
    for (const question of section.questions) {
      if (question.id in input) {
        const parsed = answerSchemaFor(question).safeParse(input[question.id]);
        if (parsed.success) out[question.id] = parsed.data;
      }
      const key = attachmentKey(question.id);
      if (question.attach && key in input) {
        const parsed = filesAnswerSchema.safeParse(input[key]);
        if (parsed.success) out[key] = parsed.data;
      }
    }
  }
  return out;
}

/** Todos os anexos de um conjunto de respostas (perguntas de anexo, anexos de pergunta e de processo). */
export function collectFiles(answers: BriefingAnswers): FileRef[] {
  return Object.values(answers).flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    if ("files" in value && Array.isArray((value as FilesAnswer).files)) return (value as FilesAnswer).files;
    if ("items" in value && Array.isArray((value as ProcessesAnswer).items)) {
      return (value as ProcessesAnswer).items.flatMap((item) => item.files ?? []);
    }
    return [];
  });
}

/** Tira anexos que não estão na pasta do briefing (o cliente não aponta arquivo de outro lugar). */
export function keepOwnFiles(answers: BriefingAnswers, prefix: string): BriefingAnswers {
  const own = (files: FileRef[] | undefined) => (files ?? []).filter((file) => file.path.startsWith(prefix));
  return Object.fromEntries(
    Object.entries(answers).map(([key, value]) => {
      if (value && typeof value === "object" && "files" in value) return [key, { ...(value as FilesAnswer), files: own((value as FilesAnswer).files) }];
      if (value && typeof value === "object" && "items" in value && Array.isArray((value as ProcessesAnswer).items)) {
        return [key, { items: (value as ProcessesAnswer).items.map((item) => ({ ...item, files: own(item.files) })) }];
      }
      return [key, value];
    })
  );
}

/**
 * Cargos para escolher em "Quem faz": as funções que o cliente informou na pergunta de quantidades
 * (com número) e as que ele acrescentou. Sem nada informado ainda, todas as funções da lista.
 */
export function roleOptions(sections: BriefingSection[], answers: BriefingAnswers, rolesFrom: string | undefined): string[] {
  if (!rolesFrom) return [];
  const question = sections.flatMap((s) => s.questions).find((q) => q.id === rolesFrom);
  if (!question || question.type !== "quantidades") return [];
  const answer = answers[rolesFrom] as CountsAnswer | undefined;
  const extras = (answer?.extras ?? []).map((e) => e.label.trim()).filter(Boolean);
  const answered = question.items.filter((item) => (answer?.values?.[item.id] ?? 0) > 0).map((item) => item.label);
  const base = answered.length || extras.length ? answered : question.items.map((item) => item.label);
  return [...new Set([...base, ...extras])];
}

/** A pergunta tem resposta? (processos: algum preenchido; módulos: todos avaliados). */
export function isAnswered(question: BriefingQuestion, value: AnswerValue | undefined): boolean {
  if (value === undefined || value === null) return false;
  switch (question.type) {
    case "texto":
    case "paragrafo":
      return typeof value === "string" && value.trim().length > 0;
    case "campos":
      return question.fields.some((f) => ((value as FieldsAnswer)[f.id] ?? "").trim().length > 0);
    case "quantidades": {
      const answer = value as CountsAnswer;
      return (
        question.items.some((i) => typeof answer.values?.[i.id] === "number") ||
        (answer.extras ?? []).some((e) => e.label.trim()) ||
        (answer.other ?? "").trim().length > 0
      );
    }
    case "pessoas":
      return ((value as PeopleAnswer).people ?? []).some((p) => p.name.trim() || p.role.trim());
    case "escolha": {
      const answer = value as ChoiceAnswer;
      return Boolean(answer.choice) || answer.other?.trim().length > 0;
    }
    case "multipla": {
      const answer = value as MultiAnswer;
      return (answer.choices?.length ?? 0) > 0 || answer.other?.trim().length > 0;
    }
    case "processos":
      return ((value as ProcessesAnswer).items ?? []).some((item) => processFilled(item));
    case "modulos": {
      const answer = value as ModulesAnswer;
      return question.modules.every((mod) => Boolean(answer[mod.id]?.rating));
    }
    case "anexos":
      return ((value as FilesAnswer).files?.length ?? 0) > 0;
  }
}

/** O processo tem algo escrito (ou foi marcado como "não fazemos"). */
export function processFilled(item: ProcessItem): boolean {
  if (item.skipped) return true;
  return (
    item.steps.some((step) => step.trim()) ||
    (item.people ?? []).some((p) => p.name.trim() || p.role.trim()) ||
    (item.files ?? []).length > 0 ||
    [item.who, item.trigger, item.tools, item.time, item.pain, item.ideal].some((field) => field.trim())
  );
}

export type BriefingProgress = {
  answered: number;
  total: number;
  sections: Array<{ id: string; answered: number; total: number }>;
};

/** Respondida pelo texto/campos ou pelos anexos que vieram junto. */
export function questionDone(question: BriefingQuestion, answers: BriefingAnswers): boolean {
  if (isAnswered(question, answers[question.id])) return true;
  if (!question.attach) return false;
  return ((answers[attachmentKey(question.id)] as FilesAnswer | undefined)?.files?.length ?? 0) > 0;
}

export function briefingProgress(sections: BriefingSection[], answers: BriefingAnswers): BriefingProgress {
  let answered = 0;
  let total = 0;
  const perSection = sections.map((section) => {
    const sectionTotal = section.questions.length;
    const sectionAnswered = section.questions.filter((q) => questionDone(q, answers)).length;
    answered += sectionAnswered;
    total += sectionTotal;
    return { id: section.id, answered: sectionAnswered, total: sectionTotal };
  });
  return { answered, total, sections: perSection };
}

export interface LabBriefingSummary {
  id: string;
  client_id: string;
  client_name: string;
  token: string;
  title: string;
  template: string;
  status: BriefingStatus;
  question_count: number;
  answered_count: number;
  first_opened_at: string | null;
  last_opened_at: string | null;
  last_saved_at: string | null;
  submitted_at: string | null;
  created_at: string;
  created_by_name: string | null;
}

export interface LabBriefingDetail extends LabBriefingSummary {
  intro: string;
  sections: BriefingSection[];
  answers: BriefingAnswers;
  client: LabClient;
}

/** O que a página pública recebe (sem dados internos). */
export interface PublicBriefing {
  title: string;
  intro: string;
  status: BriefingStatus;
  client_name: string;
  contact_name: string | null;
  client_logo_url: string | null;
  sections: BriefingSection[];
  answers: BriefingAnswers;
  last_saved_at: string | null;
  submitted_at: string | null;
  team: Array<{ name: string; photo_url: string | null }>;
}

export const briefingCreateSchema = z.object({
  client_id: z.string().uuid("Escolha o cliente."),
  template: z.string().min(1).max(80),
  title: z.string().trim().min(1, "Dê um título ao briefing.").max(160),
  intro: z.string().trim().max(4000).default(""),
});

export const briefingUpdateSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  intro: z.string().trim().max(4000).optional(),
  status: z.enum(BRIEFING_STATUSES).optional(),
});

/* ------------------------------------------------------------------ propostas */

export const PROPOSAL_STATUSES = ["rascunho", "enviada", "em_analise", "aceita", "recusada"] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export const PROPOSAL_STATUS_LABELS: Record<ProposalStatus, string> = {
  rascunho: "Em elaboração",
  enviada: "Enviada",
  em_analise: "Em análise pelo cliente",
  aceita: "Aceita",
  recusada: "Recusada",
};

export interface LabProposal {
  id: string;
  client_id: string;
  client_name: string;
  title: string;
  status: ProposalStatus;
  summary: string | null;
  setup_value: number | null;
  monthly_value: number | null;
  conditions: string | null;
  sent_on: string | null;
  valid_until: string | null;
  decided_on: string | null;
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  created_by_name: string | null;
}

const optionalDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullish()
  .or(z.literal(""))
  .transform((value) => (value ? value : null));

const optionalMoney = z
  .number()
  .nonnegative()
  .max(9_999_999_999)
  .nullish()
  .transform((value) => (value === undefined ? null : value));

export const proposalInputSchema = z.object({
  client_id: z.string().uuid("Escolha o cliente."),
  title: z.string().trim().min(1, "Dê um título à proposta.").max(160),
  status: z.enum(PROPOSAL_STATUSES).default("rascunho"),
  summary: optionalText(4000),
  setup_value: optionalMoney,
  monthly_value: optionalMoney,
  conditions: optionalText(4000),
  sent_on: optionalDate,
  valid_until: optionalDate,
  decided_on: optionalDate,
  file_path: optionalText(400),
  file_name: optionalText(240),
  file_size: z.number().int().nonnegative().nullish().transform((value) => value ?? null),
  notes: optionalText(8000),
});
export type ProposalInput = z.infer<typeof proposalInputSchema>;

/* ------------------------------------------------------------------ formatação */

export function formatMoney(value: number | null | undefined): string {
  if (value === null || value === undefined) return "Não informado";
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** "10/12/2026" (data pura, sem fuso). */
export function formatDay(value: string | null | undefined): string {
  if (!value) return "Não informado";
  const [y, m, d] = value.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** "10/12 às 14:32" no horário de Brasília. */
export function formatMoment(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  const day = date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  return `${day} às ${time}`;
}

/** Valor de um campo para leitura (dinheiro em R$, número com sufixo). */
export function formatFieldValue(field: FieldSpec, raw: string | undefined): string {
  const value = (raw ?? "").trim();
  if (!value) return "";
  if (field.kind === "moeda") {
    const n = Number(value);
    return Number.isFinite(n) ? n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : value;
  }
  if (field.kind === "numero" && field.suffix) return `${value} ${field.suffix}`;
  return value;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

/** Nome de arquivo seguro para o Storage (sem acento, espaço ou barra). */
export function safeFileName(name: string): string {
  const dot = name.lastIndexOf(".");
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .toLowerCase();
  const ext = dot > 0 ? name.slice(dot + 1).replace(/[^A-Za-z0-9]/g, "").slice(0, 10).toLowerCase() : "";
  return `${base || "arquivo"}${ext ? `.${ext}` : ""}`;
}
