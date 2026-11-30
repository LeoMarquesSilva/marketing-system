"use client";

import { Fragment } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  CircleDot,
  ExternalLink,
  FileText,
  Megaphone,
  PencilLine,
  ShieldCheck,
  Tag,
  TimerOff,
  type LucideIcon,
} from "lucide-react";
import { isInternalHref, parseBody, type Inline } from "@/lib/comunicados/rules";
import { KIND_LABELS, STATE_LABELS, TAG_COLORS, type CommsKind, type CommsState, type CommsTag } from "@/lib/comunicados/types";
import { cn } from "@/lib/utils";

/** Visual comum dos Comunicados (página, mural, janela e gestão). */

export const CARD = "rounded-2xl border border-[#e1ebee] bg-white shadow-[0_1px_3px_rgba(4,32,47,0.05)]";
export const INK = "text-[#0d2a38]";
export const BODY = "text-[#3b5560]";
export const MUTED = "text-[#5a717b]";
export const PRIMARY = "bg-[#0f5f70] text-white hover:bg-[#0c5262]";
export const HERO_GLOW =
  "pointer-events-none absolute -right-32 -top-40 h-80 w-[44rem] rounded-full bg-[radial-gradient(closest-side,#dcf1f1,rgba(220,241,241,0))]";
export const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-[#47cdd0]";

export function TagChip({ tag, icon, className }: { tag: Pick<CommsTag, "name" | "color"> | null; icon?: boolean; className?: string }) {
  if (!tag) return null;
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset",
        TAG_COLORS[tag.color] ?? TAG_COLORS.teal,
        className,
      )}
    >
      {icon && <Tag className="size-3.5 shrink-0" aria-hidden />}
      <span className="truncate">{tag.name}</span>
    </span>
  );
}

export function KindBadge({ kind, done, className }: { kind: CommsKind; done?: boolean; className?: string }) {
  if (kind !== "obrigatorio") return null;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
        done ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200",
        className,
      )}
    >
      {done ? <CheckCircle2 className="size-3.5" aria-hidden /> : <ShieldCheck className="size-3.5" aria-hidden />}
      {done ? "Leitura confirmada" : KIND_LABELS.obrigatorio}
    </span>
  );
}

const STATE_STYLE: Record<CommsState, { icon: LucideIcon; className: string }> = {
  rascunho: { icon: PencilLine, className: "bg-[#f1f5f6] text-[#3b5560] ring-[#dfe8eb]" },
  // Índigo do sistema (--orquestrai-indigo), não o violeta do Tailwind.
  agendado: { icon: CalendarClock, className: "bg-[#eef1f8] text-[#48466e] ring-[#d9dcea]" },
  no_ar: { icon: CircleDot, className: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  expirado: { icon: TimerOff, className: "bg-[#f4f1ea] text-[#7a6337] ring-[#e7dcc4]" },
  arquivado: { icon: Archive, className: "bg-[#f1f5f6] text-[#5a717b] ring-[#dfe8eb]" },
};

export function StateBadge({ state, className }: { state: CommsState; className?: string }) {
  const style = STATE_STYLE[state];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", style.className, className)}>
      <style.icon className="size-3.5" aria-hidden />
      {STATE_LABELS[state]}
    </span>
  );
}

/**
 * Segue o destino do botão de ação: tela do ORQESTRAI abre na mesma aba, link de fora em outra.
 * O clique é registrado sem esperar a resposta (só conta o de quem recebeu).
 */
export function useCtaNavigate() {
  const router = useRouter();
  return (announcementId: string | null, url: string) => {
    if (announcementId) {
      void fetch(`/api/comunicados/${announcementId}/clique`, { method: "POST", keepalive: true }).catch(() => undefined);
    }
    if (isInternalHref(url)) router.push(url);
    else window.open(url, "_blank", "noopener,noreferrer");
  };
}

export function CtaButton({
  announcementId,
  label,
  url,
  onNavigate,
  secondary = false,
  className,
}: {
  /** null na prévia do editor: não registra clique nem navega. */
  announcementId: string | null;
  label: string;
  url: string;
  onNavigate?: () => void;
  /** Na leitura obrigatória pendente, o botão não pode competir com "Li e estou ciente". */
  secondary?: boolean;
  className?: string;
}) {
  const navigate = useCtaNavigate();
  const external = !isInternalHref(url);
  return (
    <button
      type="button"
      onClick={() => {
        if (!announcementId) return;
        onNavigate?.();
        navigate(announcementId, url);
      }}
      className={cn(
        "inline-flex h-11 max-w-full items-center gap-2 rounded-xl px-5 text-sm font-semibold",
        secondary ? "border border-[#cfe3e7] bg-[#eef8f9] text-[#1d5670] hover:bg-[#e2f3f4]" : PRIMARY,
        FOCUS,
        className,
      )}
    >
      <span className="truncate">{label}</span>
      {external ? <ExternalLink className="size-4 shrink-0" aria-hidden /> : <ArrowRight className="size-4 shrink-0" aria-hidden />}
    </button>
  );
}

export function UnreadDot({ className }: { className?: string }) {
  return <span role="img" className={cn("inline-block size-2.5 shrink-0 rounded-full bg-[#1f9ea1] ring-2 ring-white", className)} aria-label="Não lido" />;
}

function InlineText({ items }: { items: Inline[] }) {
  return (
    <>
      {items.map((item, index) => {
        if (item.type === "br") return <br key={index} />;
        const content = item.bold ? <strong className={cn("font-semibold", INK)}>{item.text}</strong> : item.text;
        if (item.type === "link") {
          // Link completo do ORQESTRAI no texto abre na mesma aba, como as telas do sistema.
          const own = /^https?:\/\/(?:www\.)?orqestrai\.com\.br/i.test(item.href);
          const external = /^https?:/i.test(item.href) && !own;
          return (
            <a
              key={index}
              href={item.href}
              target={external ? "_blank" : undefined}
              rel={external ? "noopener noreferrer" : undefined}
              className="break-words font-medium text-[#1d7086] underline decoration-[#9fd3d9] underline-offset-2 hover:decoration-[#1d7086]"
            >
              {content}
            </a>
          );
        }
        return <Fragment key={index}>{content}</Fragment>;
      })}
    </>
  );
}

/** Texto do comunicado (formatação simples, sem HTML). */
export function BodyText({ text, className }: { text: string; className?: string }) {
  const blocks = parseBody(text);
  if (!blocks.length) return null;
  return (
    <div className={cn("space-y-3 text-[0.95rem] leading-7", BODY, className)}>
      {blocks.map((block, index) => {
        if (block.type === "p") {
          return (
            <p key={index} className="break-words">
              <InlineText items={block.inline} />
            </p>
          );
        }
        const List = block.type === "ul" ? "ul" : "ol";
        return (
          <List key={index} className={cn("space-y-1 pl-5", block.type === "ul" ? "list-disc" : "list-decimal", "marker:text-[#7b929c]")}>
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex} className="break-words pl-1">
                <InlineText items={item} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}

/**
 * Arte do comunicado. No cartão a proporção fica entre 16:9 e 4:5: arte mais alta que 4:5
 * (as do Marketing costumam ser) mostra o topo, onde fica a manchete; o resto aparece inteiro.
 * Na leitura, a arte vem inteira, depois do título e do texto.
 */
export function ArtImage({
  url,
  width,
  height,
  alt,
  mode = "card",
  className,
}: {
  url: string;
  width: number | null;
  height: number | null;
  alt: string;
  mode?: "card" | "full";
  className?: string;
}) {
  const ratio = width && height ? width / height : 4 / 5;
  const shown = mode === "card" ? Math.min(16 / 9, Math.max(4 / 5, ratio)) : ratio;
  const tall = mode === "card" && ratio < 4 / 5;
  return (
    <span className={cn("relative block w-full overflow-hidden bg-[#eef3f5]", className)} style={{ aspectRatio: String(shown) }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={alt} loading="lazy" className={cn("absolute inset-0 size-full", tall ? "object-cover object-top" : "object-contain")} />
    </span>
  );
}

/** Quando não há arte: um bloco com o ícone e o começo do texto. */
export function TextCover({ excerpt, kind, className }: { excerpt: string; kind: CommsKind; className?: string }) {
  const Icon = kind === "obrigatorio" ? ShieldCheck : excerpt ? FileText : Megaphone;
  return (
    <span className={cn("relative flex w-full flex-col justify-between gap-4 overflow-hidden bg-[linear-gradient(135deg,#f2f9fa,#e3f1f3)] p-5", className)}>
      <span className="grid size-10 place-items-center rounded-xl bg-white/80 text-[#1d7086] ring-1 ring-[#d5e8ec]">
        <Icon className="size-5" aria-hidden />
      </span>
      {excerpt && <span className={cn("line-clamp-4 text-sm leading-6", BODY)}>{excerpt}</span>}
    </span>
  );
}

const DATE = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
const DATE_TIME = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function formatDay(iso: string | null | undefined): string {
  return iso ? DATE.format(new Date(iso)) : "—";
}

export function formatDayTime(iso: string | null | undefined): string {
  return iso ? DATE_TIME.format(new Date(iso)).replace(",", " às") : "—";
}

/** "hoje", "ontem", "há 3 dias" ou a data. */
export function whenLabel(iso: string): string {
  const today = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }));
  const day = new Date(new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }));
  const days = Math.round((today.getTime() - day.getTime()) / 86_400_000);
  if (days <= 0) return "hoje";
  if (days === 1) return "ontem";
  if (days < 7) return `há ${days} dias`;
  return DATE.format(new Date(iso));
}
