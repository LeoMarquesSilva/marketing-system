import { z } from "zod";
import { CELEBRATION_PRAISE_KEYS, type CelebrationDetail, type CelebrationPraiseKey } from "@/lib/inicio/celebrations";

/** Mural de celebrações (Feedz → ORQESTRAI, decisões de 24/11/2026 em docs/feedz/proposta-celebracoes.md). */

export type DateKind = "aniversario" | "empresa" | "boas_vindas";
export type PostKind = DateKind | "post";
export type PostTopic = "conquista" | "aviso" | "outro";
export type PostAudience = "pessoas" | "area" | "todos";
/** O que aparece no mural: os posts e os reconhecimentos públicos do Feedback. */
export type MuralType = PostKind | "reconhecimento";

export const DATE_KINDS: DateKind[] = ["aniversario", "empresa", "boas_vindas"];

export const TOPIC_LABELS: Record<PostTopic, string> = {
  conquista: "Conquista",
  aviso: "Aviso",
  outro: "Celebração",
};

export const MURAL_FILTERS = [
  { value: "todas", label: "Todas" },
  { value: "datas", label: "Datas" },
  { value: "conquista", label: "Conquistas" },
  { value: "aviso", label: "Avisos" },
  { value: "reconhecimento", label: "Reconhecimentos" },
] as const;
export type MuralFilter = (typeof MURAL_FILTERS)[number]["value"];

export const CELEB_BUCKET = "celebracoes";
export const CELEB_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const CELEB_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const CELEB_BODY_MAX = 5000;
export const CELEB_PEOPLE_MAX = 30;
/** Tempo de casa com destaque no mural. */
export const TENURE_MILESTONES = [1, 5, 10, 15, 20];

export interface MuralPerson {
  id: string;
  name: string;
  department: string | null;
  position: string | null;
  avatarUrl: string | null;
}

export interface MuralItem {
  /** Id do post; reconhecimento do Feedback vem como `fb:<id>`. */
  id: string;
  type: MuralType;
  topic: PostTopic | null;
  publishAt: string;
  /** Quem publicou (post e reconhecimento). Datas são assinadas por Pessoas e Cultura. */
  author: MuralPerson | null;
  /** Quem está sendo celebrado: a pessoa da data, as pessoas do post ou quem recebeu o reconhecimento. */
  celebrated: MuralPerson[];
  audience: PostAudience;
  department: string | null;
  body: string;
  imageUrl: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  civilValues: CelebrationPraiseKey[];
  /** Datas: o dia real (no fim de semana o post sai na sexta ou na segunda). */
  celebratedOn: string | null;
  /** Ano da comemoração (datas) — chave das artes e das felicitações. */
  year: number | null;
  /** Tempo de casa em anos (só "empresa"). */
  years: number | null;
  likes: number;
  liked: boolean;
  comments: number;
  praises: number;
  source: "orqestrai" | "feedz";
  canEdit: boolean;
  canDelete: boolean;
}

export interface MuralData {
  items: MuralItem[];
  today: string;
  me: string | null;
  /** Pode publicar conquista ou aviso. */
  canPost: boolean;
  /** RH e admin: apaga qualquer post e abre a Gestão. */
  canManage: boolean;
  departments: string[];
  people: MuralPerson[];
  /** Datas dos próximos 7 dias (ainda não estão no mural). */
  upcoming: Array<{ kind: DateKind; person: MuralPerson; celebratedOn: string; publishDay: string; years: number | null }>;
}

export interface PostDetail extends CelebrationDetail {
  item: MuralItem;
}

export interface CelebSettings {
  birthday_enabled: boolean;
  tenure_enabled: boolean;
  welcome_enabled: boolean;
  digest_enabled: boolean;
  birthday_message: string;
  tenure_message: string;
  welcome_message: string;
}

export interface ManageData {
  settings: CelebSettings;
  locked: boolean;
  months: Array<{ month: string; datas: number; conquista: number; aviso: number; outro: number; reconhecimento: number }>;
  /** Ativos sem nenhuma celebração (data, post ou reconhecimento) nos últimos 90 dias. */
  uncelebrated: Array<MuralPerson & { lastCelebrated: string | null }>;
  totals: { posts90: number; people90: number; likes90: number; comments90: number };
}

const trimmed = (max: number, message: string) => z.string().transform((value) => value.trim()).pipe(z.string().max(max, message));

export const postSchema = z
  .object({
    topic: z.enum(["conquista", "aviso", "outro"], { message: "Escolha o que é: conquista, aviso ou celebração." }),
    audience: z.enum(["pessoas", "area", "todos"]),
    people: z.array(z.string().uuid()).max(CELEB_PEOPLE_MAX, `Escolha até ${CELEB_PEOPLE_MAX} pessoas.`).default([]),
    department: z.string().trim().max(120).nullable().default(null),
    body: trimmed(CELEB_BODY_MAX, `O texto passa de ${CELEB_BODY_MAX} caracteres.`),
    image_path: z.string().max(300).nullable().default(null),
    image_width: z.number().int().positive().nullable().default(null),
    image_height: z.number().int().positive().nullable().default(null),
    civil_values: z.array(z.enum(CELEBRATION_PRAISE_KEYS)).max(2, "Escolha até 2 valores.").default([]),
  })
  .superRefine((value, ctx) => {
    if (value.audience === "pessoas" && value.people.length === 0) ctx.addIssue({ code: "custom", message: "Escolha com quem você está celebrando." });
    if (value.audience === "area" && !value.department) ctx.addIssue({ code: "custom", message: "Escolha a área." });
    if (!value.body && !value.image_path) ctx.addIssue({ code: "custom", message: "Escreva o texto ou envie uma foto." });
  });
export type PostInput = z.infer<typeof postSchema>;

export const settingsSchema = z.object({
  birthday_enabled: z.boolean(),
  tenure_enabled: z.boolean(),
  welcome_enabled: z.boolean(),
  digest_enabled: z.boolean(),
  birthday_message: trimmed(500, "A mensagem passa de 500 caracteres."),
  tenure_message: trimmed(500, "A mensagem passa de 500 caracteres."),
  welcome_message: trimmed(500, "A mensagem passa de 500 caracteres."),
});
