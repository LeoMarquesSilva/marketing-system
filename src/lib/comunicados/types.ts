import { z } from "zod";
import type { PdiPerson } from "@/lib/rh/pdi/types";

/** Comunicados (substituem os do Feedz). Decisões em docs/feedz/proposta-comunicados.md. */

export type CommsKind = "informativo" | "obrigatorio";
export type CommsStatus = "rascunho" | "agendado" | "publicado" | "arquivado";
/** Situação vista na tela: "publicado" vira "no ar" ou "expirado" pela data de expiração. */
export type CommsState = "rascunho" | "agendado" | "no_ar" | "expirado" | "arquivado";
export type AudienceType = "todos" | "areas" | "gestores" | "socios" | "pessoas" | "equipe";

export const KIND_LABELS: Record<CommsKind, string> = {
  informativo: "Informativo",
  obrigatorio: "Leitura obrigatória",
};

export const STATE_LABELS: Record<CommsState, string> = {
  rascunho: "Rascunho",
  agendado: "Agendado",
  no_ar: "No ar",
  expirado: "Expirado",
  arquivado: "Arquivado",
};

export const AUDIENCE_LABELS: Record<AudienceType, string> = {
  todos: "Todos",
  areas: "Áreas",
  gestores: "Gestores",
  socios: "Sócios e Diretoria",
  pessoas: "Pessoas escolhidas",
  equipe: "Minha equipe",
};

/** Cores das etiquetas (nome guardado no banco → classes do chip). */
export const TAG_COLORS = {
  teal: "bg-[#e8f8f8] text-[#1d5670] ring-[#a9e2e3]",
  violet: "bg-violet-50 text-violet-800 ring-violet-200",
  indigo: "bg-indigo-50 text-indigo-800 ring-indigo-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  rose: "bg-rose-50 text-rose-800 ring-rose-200",
  emerald: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  sky: "bg-sky-50 text-sky-800 ring-sky-200",
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
  cyan: "bg-cyan-50 text-cyan-800 ring-cyan-200",
  navy: "bg-[#e9eef5] text-[#1f3550] ring-[#c9d5e4]",
  orange: "bg-orange-50 text-orange-800 ring-orange-200",
} as const;
export type TagColor = keyof typeof TAG_COLORS;
export const TAG_COLOR_KEYS = Object.keys(TAG_COLORS) as TagColor[];

export interface Audience {
  type: AudienceType;
  areas?: string[];
  people?: string[];
}

export interface CommsTag {
  id: string;
  name: string;
  color: TagColor;
  sort_order: number;
  is_active: boolean;
  /** Quantos comunicados usam a etiqueta (só na gestão). */
  count?: number;
}

/** Comunicado como aparece para quem lê (página, mural e janela). */
export interface FeedItem {
  id: string;
  subject: string;
  body: string;
  excerpt: string;
  kind: CommsKind;
  tag: CommsTag | null;
  image_url: string | null;
  image_width: number | null;
  image_height: number | null;
  author: PdiPerson | null;
  published_at: string;
  expires_at: string | null;
  expired: boolean;
  seen: boolean;
  acknowledged_at: string | null;
  likes: number;
  liked: boolean;
  comments: number;
  comments_enabled: boolean;
  /** Botão de ação: texto e destino (tela do ORQESTRAI como caminho, ou link externo). */
  cta_label: string | null;
  cta_url: string | null;
  /** Recebeu o comunicado. Quem publicou vê o próprio, mas não confirma leitura. */
  is_recipient: boolean;
  /** Assunto, texto ou arte mudaram depois de publicado. */
  content_updated_at: string | null;
  /** Leitura obrigatória que mudou e pediu nova confirmação a todos. */
  reconfirm_requested_at: string | null;
}

export interface CommsComment {
  id: string;
  author: PdiPerson | null;
  body: string;
  created_at: string;
  mine: boolean;
  can_delete: boolean;
}

export interface AnnouncementView extends FeedItem {
  comment_list: CommsComment[];
  /** Quem curtiu (as primeiras pessoas, para as fotos). */
  likers: PdiPerson[];
}

export interface FeedResponse {
  items: FeedItem[];
  tags: CommsTag[];
  /** Pode publicar (para todos ou para a própria equipe): mostra o botão de novo comunicado. */
  can_publish: boolean;
  has_employee: boolean;
}

export interface MuralResponse {
  items: FeedItem[];
  unread: number;
}

/** Linha da gestão. */
export interface ManageRow {
  id: string;
  subject: string;
  kind: CommsKind;
  state: CommsState;
  tag: CommsTag | null;
  image_url: string | null;
  audience: Audience;
  audience_label: string;
  author: PdiPerson | null;
  publish_at: string | null;
  published_at: string | null;
  expires_at: string | null;
  recipients: number;
  read: number;
  /** Destinatários que clicaram no botão (primeiro clique de cada um). */
  clicks: number;
  cta_label: string | null;
  likes: number;
  comments: number;
  comments_enabled: boolean;
  email_enabled: boolean;
  source: "orqestrai" | "feedz";
  feedz_read: number | null;
  feedz_unread: number | null;
  /** Quem está vendo pode editar, arquivar e apagar (dono ou quem publica para todos). */
  can_edit: boolean;
  updated_at: string;
}

export interface ManageOverview {
  rows: ManageRow[];
  tags: CommsTag[];
  /** RH, admin, Marketing ou chave: publica para qualquer público e gerencia tudo. */
  can_publish_all: boolean;
  /** Áreas do cadastro (para o público "Áreas"). */
  areas: string[];
  /** Pessoas que podem ser escolhidas no público (todas, ou só a equipe de quem é líder). */
  people: PdiPerson[];
  /** Ids da equipe de quem está publicando (líder). */
  team: string[];
  /** Quantos recebem em cada público (sem contar quem publica). */
  audience_counts: { todos: number; gestores: number; socios: number; areas: Record<string, number> };
  stats: { live: number; scheduled: number; drafts: number; read_rate_90d: number | null; pending_mandatory: number };
}

export interface ReadReportPerson {
  person: PdiPerson;
  at: string | null;
  reminded_at: string | null;
  /** Na leitura obrigatória: abriu mas ainda não confirmou. */
  opened_at?: string | null;
}

export interface ReadReport {
  id: string;
  subject: string;
  kind: CommsKind;
  state: CommsState;
  source: "orqestrai" | "feedz";
  recipients: number;
  read: ReadReportPerson[];
  unread: ReadReportPerson[];
  by_area: Array<{ area: string; total: number; read: number }>;
  last_reminder_at: string | null;
  can_remind: boolean;
  feedz: { read: number; unread: number } | null;
  /** Nova confirmação pedida: quando e quantas confirmações da versão anterior ficaram no histórico. */
  reconfirm: { at: string; previous: number } | null;
  cta: { label: string; url: string } | null;
  clicked: ReadReportPerson[];
  comments: CommsComment[];
  likers: PdiPerson[];
}

/** O que o editor manda para salvar. */
export interface AnnouncementForm {
  id?: string;
  subject: string;
  body: string;
  tag_id: string | null;
  kind: CommsKind;
  image_path: string | null;
  image_width: number | null;
  image_height: number | null;
  audience: Audience;
  comments_enabled: boolean;
  email_enabled: boolean;
  cta_label: string | null;
  cta_url: string | null;
  /** Leitura obrigatória publicada com conteúdo alterado: zera as confirmações e pede de novo. */
  reconfirm?: boolean;
  /** "rascunho" só salva; "agora" publica; "agendar" usa publish_at. */
  action: "rascunho" | "agora" | "agendar";
  publish_at: string | null;
  expires_at: string | null;
}

/** Para o editor abrir um comunicado já salvo. */
export interface AnnouncementDraft extends AnnouncementForm {
  id: string;
  status: CommsStatus;
  image_url: string | null;
}

export const COMMS_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const COMMS_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const COMMS_BUCKET = "comunicados";

const audienceSchema = z.object({
  type: z.enum(["todos", "areas", "gestores", "socios", "pessoas", "equipe"]),
  areas: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
  people: z.array(z.string().uuid()).max(300).optional(),
});

export const announcementSchema = z.object({
  subject: z.string().trim().min(3, "Escreva o assunto.").max(160, "Assunto com até 160 caracteres."),
  body: z.string().max(12000, "Texto com até 12 mil caracteres.").default(""),
  tag_id: z.string().uuid().nullable(),
  kind: z.enum(["informativo", "obrigatorio"]),
  image_path: z.string().max(300).nullable(),
  image_width: z.number().int().positive().max(20000).nullable(),
  image_height: z.number().int().positive().max(20000).nullable(),
  audience: audienceSchema,
  comments_enabled: z.boolean(),
  email_enabled: z.boolean(),
  cta_label: z.string().trim().max(40, "Texto do botão com até 40 caracteres.").nullable().default(null),
  cta_url: z.string().trim().max(500).nullable().default(null),
  reconfirm: z.boolean().default(false),
  action: z.enum(["rascunho", "agora", "agendar"]),
  publish_at: z.string().datetime({ offset: true }).nullable(),
  expires_at: z.string().datetime({ offset: true }).nullable(),
});

export const tagSchema = z.object({
  name: z.string().trim().min(2, "Nome com pelo menos 2 letras.").max(60),
  color: z.enum(TAG_COLOR_KEYS as [TagColor, ...TagColor[]]),
  is_active: z.boolean().default(true),
});

export const commentSchema = z.object({ body: z.string().trim().min(1, "Escreva o comentário.").max(2000) });
