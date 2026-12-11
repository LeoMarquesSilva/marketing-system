"use client";

import {
  BadgeCheck,
  Building,
  Building2,
  CalendarRange,
  Camera,
  Clapperboard,
  Flag,
  Kanban,
  Layers,
  LayoutDashboard,
  Link2,
  ListOrdered,
  Mail,
  Megaphone,
  MessageSquareText,
  MessagesSquare,
  Monitor,
  Newspaper,
  Package,
  Paperclip,
  Route,
  Scale,
  ScanText,
  Share2,
  Sparkles,
  TrendingUp,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/utils/supabase/client";
import { cn } from "@/lib/utils";
import {
  BRIEFING_STATUS_LABELS,
  CLIENT_STAGE_LABELS,
  LAB_BUCKET,
  PROPOSAL_STATUS_LABELS,
  type BriefingStatus,
  type ClientStage,
  type ProposalStatus,
} from "@/lib/lexnextlab/types";

/** Chamada às rotas do Lab: devolve o JSON ou lança a mensagem de erro da API. */
export async function requestJson<T>(url: string, init?: Omit<RequestInit, "body"> & { body?: unknown }): Promise<T> {
  const response = await fetch(url, {
    ...init,
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    headers: init?.body === undefined ? init?.headers : { "Content-Type": "application/json", ...init?.headers },
  });
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok) throw new Error(data?.error ?? "Não foi possível concluir. Tente de novo.");
  return data as T;
}

/** Sobe logo ou PDF de proposta direto para o Storage e devolve o caminho. */
export async function uploadTeamFile(kind: "logo" | "proposta", file: File): Promise<string> {
  const upload = await requestJson<{ path: string; token: string }>("/api/lexnextlab/arquivos", {
    method: "POST",
    body: { kind, name: file.name, type: file.type, size: file.size },
  });
  const { error } = await supabase.storage
    .from(LAB_BUCKET)
    .uploadToSignedUrl(upload.path, upload.token, file, { contentType: file.type || undefined });
  if (error) throw new Error(`Não foi possível enviar o arquivo: ${error.message}`);
  return upload.path;
}

export function teamFileHref(path: string, downloadName?: string | null): string {
  const params = new URLSearchParams({ path });
  if (downloadName) params.set("baixar", downloadName);
  return `/api/lexnextlab/arquivos?${params.toString()}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const SECTION_ICONS: Record<string, LucideIcon> = {
  building: Building2,
  route: Route,
  layers: Layers,
  "badge-check": BadgeCheck,
  monitor: Monitor,
  share: Share2,
  flag: Flag,
  paperclip: Paperclip,
};

export const MODULE_ICONS: Record<string, LucideIcon> = {
  kanban: Kanban,
  dashboard: LayoutDashboard,
  calendar: CalendarRange,
  sparkles: Sparkles,
  wand: Wand2,
  scan: ScanText,
  message: MessageSquareText,
  list: ListOrdered,
  package: Package,
  clapperboard: Clapperboard,
  trending: TrendingUp,
  mail: Mail,
  newspaper: Newspaper,
  chat: MessagesSquare,
  camera: Camera,
  link: Link2,
};

const BADGE = "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset";

const STAGE_STYLE: Record<ClientStage, string> = {
  prospeccao: "bg-slate-50 text-slate-700 ring-slate-200",
  briefing: "bg-[#e8f8f8] text-[#285f7a] ring-[#47cdd0]/40",
  proposta: "bg-amber-50 text-amber-800 ring-amber-200",
  fechado: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  pausado: "bg-slate-50 text-slate-600 ring-slate-200",
  perdido: "bg-rose-50 text-rose-700 ring-rose-200",
};

export function ClientStageBadge({ stage, className }: { stage: ClientStage; className?: string }) {
  return <span className={cn(BADGE, STAGE_STYLE[stage], className)}>{CLIENT_STAGE_LABELS[stage]}</span>;
}

const BRIEFING_STYLE: Record<BriefingStatus, string> = {
  aberto: "bg-amber-50 text-amber-800 ring-amber-200",
  respondido: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  encerrado: "bg-[#48466e]/8 text-[#48466e] ring-[#48466e]/20",
};

export function BriefingStatusBadge({ status, className }: { status: BriefingStatus; className?: string }) {
  return (
    <span className={cn(BADGE, BRIEFING_STYLE[status], className)}>
      {status === "respondido" && <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />}
      {BRIEFING_STATUS_LABELS[status]}
    </span>
  );
}

const PROPOSAL_STYLE: Record<ProposalStatus, string> = {
  rascunho: "bg-slate-50 text-slate-700 ring-slate-200",
  enviada: "bg-[#e8f8f8] text-[#285f7a] ring-[#47cdd0]/40",
  em_analise: "bg-amber-50 text-amber-800 ring-amber-200",
  aceita: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  recusada: "bg-rose-50 text-rose-700 ring-rose-200",
};

export function ProposalStatusBadge({ status, className }: { status: ProposalStatus; className?: string }) {
  return <span className={cn(BADGE, PROPOSAL_STYLE[status], className)}>{PROPOSAL_STATUS_LABELS[status]}</span>;
}

function SegmentIcon({ segment, className }: { segment: string | null; className: string }) {
  const value = (segment ?? "").toLowerCase();
  if (/advoca|jur[ií]dic|escrit[óo]rio/.test(value)) return <Scale className={className} />;
  if (/ag[êe]ncia|marketing|publicidade|comunica/.test(value)) return <Megaphone className={className} />;
  if (/empresa|ind[úu]stria|com[ée]rcio/.test(value)) return <Building className={className} />;
  return <Building2 className={className} />;
}

/** Logo do cliente num círculo branco; sem logo, o ícone do segmento num quadrado da marca do Lab. */
export function ClientMark({
  name,
  segment,
  logoUrl,
  size = "md",
}: {
  name: string;
  segment: string | null;
  logoUrl: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const box = { sm: "size-9", md: "size-12", lg: "size-16" }[size];
  const icon = { sm: "size-4", md: "size-5", lg: "size-7" }[size];
  if (logoUrl) {
    return (
      <span className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#e6dcc8] bg-white p-1.5", box)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoUrl} alt={`Logo de ${name}`} className="max-h-full max-w-full object-contain" />
      </span>
    );
  }
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-md border border-[#eddec3] bg-[#f8f0e5]", box)} aria-hidden>
      <SegmentIcon segment={segment} className={cn("text-[#a9803c]", icon)} />
    </span>
  );
}

export function ProgressBar({ value, total, className }: { value: number; total: number; className?: string }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-[#e8eef0]", className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={value}
    >
      <div className="h-full rounded-full bg-[#347796] transition-[width] duration-500" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Escolha por chips (no lugar do select nativo). */
export function ChipChoice<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T | null;
  options: Array<{ value: T; label: string; hint?: string }>;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={option.hint}
            onClick={() => onChange(option.value)}
            className={cn(
              "min-h-9 rounded-md border px-3 py-1.5 text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-[#47cdd0]/30",
              active
                ? "border-[#347796] bg-[#347796] font-semibold text-white"
                : "border-[#dce9eb] bg-white text-[#3b5560] hover:border-[#47cdd0]/60 hover:bg-[#f2fafa]"
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function FieldLabel({ htmlFor, children, hint }: { htmlFor?: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-0.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-[#0d2a38]">
        {children}
      </label>
      {hint && <p className="text-xs leading-5 text-[#5a717b]">{hint}</p>}
    </div>
  );
}

/** Bloco com título dentro de modal/tela (sem card dentro de card). */
export function InfoBlock({
  icon: Icon,
  title,
  action,
  children,
  className,
}: {
  icon: LucideIcon;
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("space-y-3", className)}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0d2a38]">
          <span className="flex size-7 items-center justify-center rounded-md bg-[#f8f0e5] text-[#a9803c]">
            <Icon className="size-4" aria-hidden />
          </span>
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString("pt-BR")} ${count === 1 ? one : many}`;
}

/** Link público do briefing neste ambiente. */
export function briefingPublicUrl(token: string): string {
  if (typeof window === "undefined") return `/briefing/${token}`;
  return `${window.location.origin}/briefing/${token}`;
}

/** Recado pronto para mandar o link pelo WhatsApp ou e-mail. */
export function briefingShareMessage(contactName: string | null, link: string): string {
  const first = contactName?.trim().split(/\s+/)[0];
  return [
    `${first ? `Oi, ${first}! ` : ""}Como combinamos, segue o briefing do sistema:`,
    link,
    "Pode responder com calma: tudo é salvo sozinho e dá para voltar pelo mesmo link quantas vezes precisar. A parte mais importante é o Mapa dos processos, com cada passo escrito do jeito que acontece hoje.",
  ].join("\n\n");
}
