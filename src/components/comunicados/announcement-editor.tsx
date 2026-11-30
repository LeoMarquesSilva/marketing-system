"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Bold,
  Building2,
  CalendarClock,
  CalendarHeart,
  Check,
  ChevronDown,
  ClipboardCheck,
  Coffee,
  Crown,
  ExternalLink,
  Eye,
  IdCard,
  ImagePlus,
  Images,
  LayoutGrid,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Megaphone,
  MessageCircleHeart,
  PartyPopper,
  PencilLine,
  Scale,
  Search,
  Send,
  ShieldCheck,
  Sprout,
  Trash2,
  Trophy,
  UserRoundCheck,
  Users,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { ChoiceCards, ChoiceChips, DateField, SwitchRow } from "@/components/rh/form-controls";
import { PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import { commsCall, uploadCommsImage } from "@/lib/comunicados/client";
import { audienceError, audienceLabel, contentChanged, ctaError, excerpt, isInternalHref, leaderAudienceError, normalizeCtaUrl, scheduleError } from "@/lib/comunicados/rules";
import {
  AUDIENCE_LABELS,
  KIND_LABELS,
  type AnnouncementDraft,
  type AnnouncementForm,
  type AudienceType,
  type CommsKind,
  type CommsStatus,
  type FeedItem,
  type ManageOverview,
} from "@/lib/comunicados/types";
import { searchKey } from "@/lib/rh/registration/combo-search";
import { cn } from "@/lib/utils";
import { AnnouncementCard } from "./comunicados-client";
import { ArtImage, BodyText, CtaButton, FOCUS, INK, MUTED, PRIMARY, TagChip, formatDay, formatDayTime } from "./comms-visuals";

const STEPS = ["Conteúdo", "Público", "Envio", "Prévia"] as const;
const TZ = "America/Sao_Paulo";
const TIMES = Array.from({ length: 31 }, (_, index) => {
  const minutes = 6 * 60 + index * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

/** Data e hora de Brasília (sem horário de verão desde 2019) → ISO. */
function toIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00-03:00`).toISOString();
}

function splitIso(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: "", time: "09:00" };
  const value = new Date(iso);
  return {
    date: value.toLocaleDateString("en-CA", { timeZone: TZ }),
    time: value.toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }),
  };
}

function todayIso(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: TZ });
}

type CtaMode = "nenhum" | "interno" | "externo";

/** Telas do ORQESTRAI mais usadas nos comunicados, com o texto sugerido para o botão. */
const DESTINATIONS: Array<{ path: string; title: string; suggestion: string; icon: typeof Users }> = [
  { path: "/bp-awards", title: "BP Awards", suggestion: "Fazer minha indicação", icon: Trophy },
  { path: "/festa-10-anos", title: "Festa de 10 anos", suggestion: "Confirmar minha presença", icon: PartyPopper },
  { path: "/avaliacao", title: "Avaliação", suggestion: "Fazer minha autoavaliação", icon: ClipboardCheck },
  { path: "/pdi", title: "Meu PDI", suggestion: "Abrir meu PDI", icon: Sprout },
  { path: "/1-1", title: "Reuniões 1:1", suggestion: "Abrir minhas 1:1", icon: CalendarHeart },
  { path: "/feedback", title: "Feedback", suggestion: "Dar um feedback", icon: MessageCircleHeart },
  { path: "/cafe-com-cultura", title: "Café com Cultura", suggestion: "Ver o Café com Cultura", icon: Coffee },
  { path: "/fotos-eventos", title: "Fotos de eventos", suggestion: "Ver as fotos", icon: Images },
  { path: "/minha-ficha", title: "Minha ficha", suggestion: "Atualizar minha ficha", icon: IdCard },
  { path: "/meus-links", title: "Meus links", suggestion: "Abrir meus links", icon: Link2 },
];

const EMPTY: AnnouncementForm = {
  subject: "",
  body: "",
  tag_id: null,
  kind: "informativo",
  image_path: null,
  image_width: null,
  image_height: null,
  audience: { type: "todos" },
  comments_enabled: false,
  email_enabled: false,
  cta_label: null,
  cta_url: null,
  action: "agora",
  publish_at: null,
  expires_at: null,
};

function TimePicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn("inline-flex h-10 items-center gap-2 rounded-xl border border-[#d5e3e7] bg-white px-3 text-sm font-medium", INK, FOCUS)}
          aria-label={`Horário: ${value}`}
        >
          <CalendarClock className="size-4 text-[#3e84a8]" aria-hidden />
          {value}
          <ChevronDown className="size-4 text-[#7b929c]" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-2">
        <div role="listbox" aria-label="Horário" className="grid max-h-64 grid-cols-4 gap-1 overflow-y-auto">
          {TIMES.map((time) => (
            <button
              key={time}
              type="button"
              role="option"
              aria-selected={time === value}
              onClick={() => {
                onChange(time);
                setOpen(false);
              }}
              className={cn(
                "rounded-lg px-1 py-1.5 text-sm tabular-nums",
                FOCUS,
                time === value ? "bg-[#0f5f70] font-semibold text-white" : "text-[#0d2a38] hover:bg-[#eef5f7]",
              )}
            >
              {time}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ToggleChip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
        FOCUS,
        selected ? "border-[#47cdd0] bg-[#e8f8f8] text-[#1d5670] shadow-[inset_0_0_0_1px_#47cdd0]" : "border-[#dbe6e9] bg-white text-[#3b5560] hover:border-[#9fd9da]",
      )}
    >
      {selected && <Check className="size-3.5" aria-hidden />}
      {children}
    </button>
  );
}

function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: React.ReactNode; htmlFor?: string }) {
  const id = useId();
  if (htmlFor) {
    return (
      <div className="space-y-1.5">
        <label htmlFor={htmlFor} className={cn("block text-sm font-semibold", INK)}>
          {label}
        </label>
        {hint && <p className={cn("text-xs", MUTED)}>{hint}</p>}
        {children}
      </div>
    );
  }
  // Sem um campo único (chips, arte, texto com barra), o grupo inteiro leva o nome do rótulo.
  return (
    <div role="group" aria-labelledby={`${id}-rotulo`} aria-describedby={hint ? `${id}-dica` : undefined} className="space-y-1.5">
      <p id={`${id}-rotulo`} className={cn("text-sm font-semibold", INK)}>
        {label}
      </p>
      {hint && (
        <p id={`${id}-dica`} className={cn("text-xs", MUTED)}>
          {hint}
        </p>
      )}
      {children}
    </div>
  );
}

/**
 * Editor do comunicado em quatro passos. Depois de publicado, o público e o tipo ficam
 * travados (quem recebe já foi gravado); o resto continua editável.
 */
export function AnnouncementEditor({
  overview,
  editingId,
  onClose,
  onSaved,
}: {
  overview: ManageOverview;
  editingId: string | null;
  onClose: () => void;
  onSaved: (message: string, saved?: { id: string; status: CommsStatus }) => void;
}) {
  const [form, setForm] = useState<AnnouncementForm>(() => ({
    ...EMPTY,
    audience: overview.can_publish_all ? { type: "todos" } : { type: "equipe" },
  }));
  const [status, setStatus] = useState<CommsStatus | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(editingId));
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"rascunho" | "final" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  /** Pediu para fechar com coisa escrita: o rodapé pergunta antes de descartar. */
  const [discarding, setDiscarding] = useState(false);
  /** Assunto, texto e arte como estavam publicados (para saber se mudaram). */
  const [original, setOriginal] = useState<{ subject: string; body: string; image_path: string | null } | null>(null);
  /** Leitura obrigatória publicada com conteúdo alterado: o rodapé pergunta se pede nova confirmação. */
  const [askingReconfirm, setAskingReconfirm] = useState(false);
  /** Como o formulário estava ao abrir; diferente disso, fechar pergunta antes. */
  const [baseline, setBaseline] = useState<string | null>(() =>
    editingId ? null : JSON.stringify({ form: { ...EMPTY, audience: overview.can_publish_all ? { type: "todos" } : { type: "equipe" } }, schedule: { date: "", time: "09:00" }, expires: "", ctaMode: "nenhum" }),
  );
  const [preview, setPreview] = useState(false);
  const [peopleQuery, setPeopleQuery] = useState("");
  const [schedule, setSchedule] = useState(() => ({ date: "", time: "09:00" }));
  const [expires, setExpires] = useState<string>("");
  const [ctaMode, setCtaMode] = useState<CtaMode>("nenhum");
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editingId) return;
    let cancelled = false;
    commsCall<AnnouncementDraft>(`/api/rh/comunicados/${editingId}`)
      .then((draft) => {
        if (cancelled) return;
        const { id: _id, status: draftStatus, image_url, ...rest } = draft;
        void _id;
        setForm(rest);
        setOriginal({ subject: rest.subject, body: rest.body, image_path: rest.image_path });
        setStatus(draftStatus);
        setImageUrl(image_url);
        setSchedule(draft.publish_at && draftStatus === "agendado" ? splitIso(draft.publish_at) : { date: "", time: "09:00" });
        setExpires(draft.expires_at ? splitIso(draft.expires_at).date : "");
        const mode: CtaMode = draft.cta_url ? (isInternalHref(draft.cta_url) ? "interno" : "externo") : "nenhum";
        setCtaMode(mode);
        setBaseline(
          JSON.stringify({
            form: rest,
            schedule: draft.publish_at && draftStatus === "agendado" ? splitIso(draft.publish_at) : { date: "", time: "09:00" },
            expires: draft.expires_at ? splitIso(draft.expires_at).date : "",
            ctaMode: mode,
          }),
        );
      })
      .catch((caught: Error) => !cancelled && setError(caught.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [editingId]);

  const live = status === "publicado" || status === "arquivado";
  const set = <K extends keyof AnnouncementForm>(key: K, value: AnnouncementForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const team = useMemo(() => new Set(overview.team), [overview.team]);
  const activeTags = overview.tags.filter((tag) => tag.is_active || tag.id === form.tag_id);
  const tag = overview.tags.find((item) => item.id === form.tag_id) ?? null;

  const recipientsCount = (() => {
    const audience = form.audience;
    switch (audience.type) {
      case "todos":
        return overview.audience_counts.todos;
      case "gestores":
        return overview.audience_counts.gestores;
      case "socios":
        return overview.audience_counts.socios;
      case "areas":
        return (audience.areas ?? []).reduce((sum, area) => sum + (overview.audience_counts.areas[area] ?? 0), 0);
      case "pessoas":
        return audience.people?.length ?? 0;
      case "equipe":
        return overview.team.length;
    }
  })();

  /* ------------------------------------------------------------- texto */
  function wrapSelection(kind: "bold" | "ul" | "ol" | "link") {
    const area = textRef.current;
    const text = form.body;
    const start = area?.selectionStart ?? text.length;
    const end = area?.selectionEnd ?? text.length;
    const selected = text.slice(start, end);
    let insert = "";
    let selectFrom = 0;
    let selectTo = 0;
    if (kind === "bold") {
      insert = `**${selected || "texto em negrito"}**`;
      selectFrom = start + 2;
      selectTo = start + insert.length - 2;
    } else if (kind === "link") {
      const label = selected || "texto do link";
      insert = `[${label}](https://)`;
      selectFrom = start + label.length + 3;
      selectTo = selectFrom + "https://".length;
    } else {
      const lines = (selected || "item").split("\n");
      insert = lines.map((line, index) => `${kind === "ul" ? "-" : `${index + 1}.`} ${line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "")}`).join("\n");
      const before = text.slice(0, start);
      if (before && !before.endsWith("\n")) insert = `\n${insert}`;
      selectFrom = start + insert.length;
      selectTo = selectFrom;
    }
    const next = text.slice(0, start) + insert + text.slice(end);
    set("body", next);
    requestAnimationFrame(() => {
      area?.focus();
      area?.setSelectionRange(selectFrom, selectTo);
    });
  }

  async function pickFile(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded = await uploadCommsImage(file);
      setForm((current) => ({ ...current, image_path: uploaded.path, image_width: uploaded.width, image_height: uploaded.height }));
      setImageUrl(uploaded.url);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  /* ------------------------------------------------------------- validação */
  function payload(action: AnnouncementForm["action"]): AnnouncementForm {
    const withCta = ctaMode !== "nenhum";
    return {
      ...form,
      cta_label: withCta ? form.cta_label?.trim() || null : null,
      cta_url: withCta ? normalizeCtaUrl(form.cta_url) ?? form.cta_url : null,
      action,
      publish_at: action === "agendar" && schedule.date ? toIso(schedule.date, schedule.time) : null,
      expires_at: expires ? toIso(expires, "23:59") : null,
    };
  }

  function stepError(index: number, action: AnnouncementForm["action"] = form.action): string | null {
    if (index === 0) {
      if (form.subject.trim().length < 3) return "Escreva o assunto.";
      if (!form.body.trim() && !form.image_path) return "Escreva o texto ou envie a arte.";
      if (ctaMode !== "nenhum") {
        if (!form.cta_url?.trim()) return ctaMode === "interno" ? "Escolha a tela do botão." : "Cole o link do botão.";
        const problem = ctaError(form.cta_label ?? "", form.cta_url);
        if (problem) return problem;
      }
    }
    if (index === 1 && !live) {
      return audienceError(form.audience) ?? (overview.can_publish_all ? null : leaderAudienceError(form.audience, team));
    }
    if (index === 2) {
      const data = payload(action);
      if (live) return data.expires_at && new Date(data.expires_at).getTime() <= Date.now() ? "A expiração precisa ser no futuro." : null;
      return scheduleError(data);
    }
    return null;
  }

  function next() {
    const problem = stepError(step);
    setError(problem);
    if (!problem) setStep((value) => Math.min(STEPS.length - 1, value + 1));
  }

  async function save(action: AnnouncementForm["action"], reconfirm = false) {
    const checks = action === "rascunho" ? [0] : [0, 1, 2];
    for (const index of checks) {
      const problem = stepError(index, action);
      if (problem) {
        setError(problem);
        setStep(index);
        setConfirming(false);
        return;
      }
    }
    setSaving(action === "rascunho" ? "rascunho" : "final");
    setError(null);
    try {
      const body = { ...payload(action), reconfirm };
      const result = editingId
        ? await commsCall<{ id: string; status: CommsStatus; reconfirmed?: number }>(`/api/rh/comunicados/${editingId}`, { method: "PUT", body })
        : await commsCall<{ id: string; status: CommsStatus; reconfirmed?: number }>("/api/rh/comunicados", { method: "POST", body });
      onSaved(
        live
          ? result.reconfirmed !== undefined
            ? `Alterações salvas. Todos vão confirmar a nova versão${result.reconfirmed ? `; ${result.reconfirmed} ${result.reconfirmed === 1 ? "confirmação anterior ficou" : "confirmações anteriores ficaram"} no histórico` : ""}.`
            : "Alterações salvas."
          : result.status === "publicado"
            ? `Comunicado publicado para ${recipientsCount} ${recipientsCount === 1 ? "pessoa" : "pessoas"}.`
            : result.status === "agendado"
              ? `Comunicado agendado para ${formatDayTime(body.publish_at)}.`
              : "Rascunho salvo.",
        result,
      );
    } catch (caught) {
      setError((caught as Error).message);
      setConfirming(false);
      setAskingReconfirm(false);
    } finally {
      setSaving(null);
    }
  }

  /** Quantos destinatários já confirmaram esta leitura obrigatória (vem da lista da Gestão). */
  const confirmedCount = editingId ? (overview.rows.find((row) => row.id === editingId)?.read ?? 0) : 0;
  const needsReconfirmChoice =
    live && status === "publicado" && form.kind === "obrigatorio" && original !== null && contentChanged(original, form);

  /** Salvar algo já publicado: se a leitura obrigatória mudou de conteúdo, pergunta antes. */
  function saveLive() {
    if (needsReconfirmChoice) {
      setError(null);
      setAskingReconfirm(true);
      return;
    }
    void save("agora");
  }

  /* ------------------------------------------------------------- prévia */
  const previewItem: FeedItem = {
    id: "previa",
    subject: form.subject || "Assunto do comunicado",
    body: form.body,
    excerpt: excerpt(form.body),
    kind: form.kind,
    tag: tag,
    image_url: imageUrl,
    image_width: form.image_width,
    image_height: form.image_height,
    author: null,
    published_at: form.action === "agendar" && schedule.date ? toIso(schedule.date, schedule.time) : new Date().toISOString(),
    expires_at: expires ? toIso(expires, "23:59") : null,
    expired: false,
    seen: false,
    acknowledged_at: null,
    likes: 0,
    liked: false,
    comments: 0,
    comments_enabled: form.comments_enabled,
    cta_label: ctaMode !== "nenhum" && form.cta_url ? form.cta_label : null,
    cta_url: ctaMode !== "nenhum" && form.cta_label ? form.cta_url : null,
    is_recipient: true,
    content_updated_at: null,
    reconfirm_requested_at: null,
  };

  const audienceOptions: Array<{ value: AudienceType; title: string; description: string; icon: typeof Users }> = overview.can_publish_all
    ? [
        { value: "todos", title: "Todos", description: `Todo o escritório · ${overview.audience_counts.todos} pessoas`, icon: Users },
        { value: "areas", title: "Áreas", description: "Uma ou mais áreas do cadastro", icon: Building2 },
        { value: "gestores", title: "Gestores", description: `Quem lidera equipe ou área · ${overview.audience_counts.gestores} pessoas`, icon: Crown },
        { value: "socios", title: "Sócios e Diretoria", description: `${overview.audience_counts.socios} pessoas`, icon: Scale },
        { value: "pessoas", title: "Pessoas escolhidas", description: "Uma lista de nomes", icon: UserRoundCheck },
      ]
    : [
        { value: "equipe", title: "Minha equipe", description: `Quem você lidera · ${overview.team.length} pessoas`, icon: UsersRound },
        { value: "pessoas", title: "Pessoas da equipe", description: "Só alguns nomes da sua equipe", icon: UserRoundCheck },
      ];

  const peopleTerm = searchKey(peopleQuery);
  const peopleList = overview.people.filter((person) => !peopleTerm || searchKey(`${person.full_name} ${person.department ?? ""}`).includes(peopleTerm));
  const chosen = new Set(form.audience.people ?? []);
  const finalLabel = live ? "Salvar alterações" : form.action === "agendar" ? "Agendar" : "Publicar agora";
  const dirty = baseline !== null && JSON.stringify({ form, schedule, expires, ctaMode }) !== baseline;
  const requestClose = () => {
    if (saving) return;
    if (dirty) setDiscarding(true);
    else onClose();
  };
  /** A frase da confirmação diz o que vai acontecer: tipo, público e por onde o aviso sai. */
  const peopleWord = recipientsCount === 1 ? "pessoa" : "pessoas";
  const channels = form.email_enabled ? "no sino e por e-mail" : "no sino";
  const confirmText =
    form.action === "agendar"
      ? `Agendar ${form.kind === "obrigatorio" ? "leitura obrigatória" : "comunicado"} para ${recipientsCount} ${peopleWord}? O aviso sai ${channels} na data marcada.`
      : form.kind === "obrigatorio"
        ? `Publicar como leitura obrigatória para ${recipientsCount} ${peopleWord}? Abre na entrada de cada um e o aviso sai ${channels} agora.`
        : `Publicar para ${recipientsCount} ${peopleWord}? O aviso sai ${channels} agora.`;

  return (
    <Dialog open onOpenChange={(open) => !open && requestClose()}>
      {/* Altura fixa no computador: a janela não pula nem muda de lugar a cada passo. */}
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:h-[min(780px,90dvh)] sm:max-w-3xl" showCloseButton={!saving}>
        <DialogHeader className="gap-1 border-b border-[#e6eef0] px-6 py-5 pr-14 text-left">
          <DialogTitle className="text-lg">{editingId ? (live ? "Editar comunicado publicado" : "Editar comunicado") : "Novo comunicado"}</DialogTitle>
          <DialogDescription>
            {live
              ? form.kind === "obrigatorio"
                ? "Público e tipo já foram enviados. Se mudar o assunto, o texto ou a arte, você escolhe se pede nova confirmação."
                : "Texto, arte, etiqueta, expiração e comentários mudam na hora. Público e tipo já foram enviados."
              : "Preencha os passos; dá para salvar rascunho a qualquer momento."}
          </DialogDescription>
          <ol className="mt-3 flex flex-wrap gap-2" aria-label="Passos">
            {STEPS.map((label, index) => (
              <li key={label}>
                <button
                  type="button"
                  onClick={() => {
                    const problem = index <= step ? null : stepError(step);
                    // Avançar pelo topo com o passo atual incompleto mostra o motivo, em vez de não fazer nada.
                    setError(problem);
                    if (!problem) setStep(index);
                  }}
                  aria-current={index === step ? "step" : undefined}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ring-1",
                    FOCUS,
                    index === step
                      ? "bg-[#0f5f70] text-white ring-[#0f5f70]"
                      : index < step
                        ? "bg-[#e8f8f8] text-[#1d5670] ring-[#a9e2e3]"
                        : "bg-white text-[#5a717b] ring-[#dbe6e9]",
                  )}
                >
                  <span className="tabular-nums">{index < step ? <Check className="size-3.5" aria-hidden /> : index + 1}</span>
                  {label}
                </button>
              </li>
            ))}
          </ol>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="grid min-h-48 place-items-center">
              <Loader2 className="size-6 animate-spin text-[#1d7086]" aria-label="Carregando" />
            </div>
          ) : step === 0 ? (
            <>
              <Field label="Assunto" htmlFor="comunicado-assunto">
                <Input
                  id="comunicado-assunto"
                  value={form.subject}
                  onChange={(event) => set("subject", event.target.value)}
                  maxLength={160}
                  placeholder="Ex.: Expediente no feriado de 20/11"
                  className="h-10 rounded-xl"
                />
              </Field>
              <Field label="Etiqueta">
                <ChoiceChips
                  label="Etiqueta"
                  size="sm"
                  value={form.tag_id ?? "nenhuma"}
                  onChange={(value) => set("tag_id", value === "nenhuma" ? null : value)}
                  options={[{ value: "nenhuma", label: "Sem etiqueta" }, ...activeTags.map((item) => ({ value: item.id, label: item.name }))]}
                />
              </Field>
              <Field label="Arte" hint="A arte do Marketing aparece grande no mural. PNG, JPG, WebP ou GIF, até 10 MB.">
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" onChange={(event) => pickFile(event.target.files?.[0])} tabIndex={-1} aria-hidden />
                {imageUrl ? (
                  <div className="flex flex-wrap items-end gap-4">
                    <div className="w-48 overflow-hidden rounded-xl ring-1 ring-[#e1ebee]">
                      <ArtImage url={imageUrl} width={form.image_width} height={form.image_height} alt="Arte do comunicado" />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={uploading} className="h-9 rounded-xl">
                        {uploading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
                        Trocar arte
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setForm((current) => ({ ...current, image_path: null, image_width: null, image_height: null }));
                          setImageUrl(null);
                        }}
                        className="h-9 rounded-xl text-[#7b929c] hover:text-red-700"
                      >
                        <Trash2 className="size-4" aria-hidden />
                        Tirar arte
                      </Button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      void pickFile(event.dataTransfer.files?.[0]);
                    }}
                    disabled={uploading}
                    className={cn(
                      "flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-[#cfdfe3] bg-[#f9fcfc] px-6 py-8 text-center transition-colors hover:border-[#47cdd0] hover:bg-[#f2fafa]",
                      FOCUS,
                    )}
                  >
                    {uploading ? <Loader2 className="size-6 animate-spin text-[#1d7086]" aria-hidden /> : <ImagePlus className="size-6 text-[#3e84a8]" aria-hidden />}
                    <span className={cn("text-sm font-semibold", INK)}>{uploading ? "Enviando a arte…" : "Enviar arte"}</span>
                    <span className={cn("text-xs", MUTED)}>Clique ou arraste a imagem para cá</span>
                  </button>
                )}
              </Field>
              <Field label="Texto" hint="Negrito, listas e links. Se o comunicado for só a arte, o texto pode ficar vazio.">
                <div className="overflow-hidden rounded-xl border border-[#dce6e9] focus-within:border-[#47cdd0] focus-within:ring-2 focus-within:ring-[#47cdd0]/30">
                  <div className="flex flex-wrap items-center gap-1 border-b border-[#eef3f5] bg-[#fbfdfd] px-2 py-1.5" role="toolbar" aria-label="Formatação">
                    {[
                      { kind: "bold" as const, icon: Bold, label: "Negrito" },
                      { kind: "ul" as const, icon: List, label: "Lista" },
                      { kind: "ol" as const, icon: ListOrdered, label: "Lista numerada" },
                      { kind: "link" as const, icon: Link2, label: "Link" },
                    ].map((tool) => (
                      <button
                        key={tool.kind}
                        type="button"
                        onClick={() => wrapSelection(tool.kind)}
                        disabled={preview}
                        aria-label={tool.label}
                        title={tool.label}
                        className={cn("grid size-8 place-items-center rounded-lg text-[#3b5560] hover:bg-[#eef5f7] disabled:opacity-40", FOCUS)}
                      >
                        <tool.icon className="size-4" aria-hidden />
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setPreview((value) => !value)}
                      aria-pressed={preview}
                      className={cn(
                        "ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold",
                        FOCUS,
                        preview ? "bg-[#e8f8f8] text-[#1d5670]" : "text-[#3b5560] hover:bg-[#eef5f7]",
                      )}
                    >
                      {preview ? <PencilLine className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
                      {preview ? "Escrever" : "Ver como fica"}
                    </button>
                  </div>
                  {preview ? (
                    <div className="min-h-48 px-4 py-3">
                      {form.body.trim() ? <BodyText text={form.body} /> : <p className={cn("text-sm", MUTED)}>Nada escrito ainda.</p>}
                    </div>
                  ) : (
                    <Textarea
                      ref={textRef}
                      value={form.body}
                      onChange={(event) => set("body", event.target.value)}
                      maxLength={12000}
                      placeholder={"Escreva o comunicado.\n\n- Use um hífen para lista\n**negrito** e [texto do link](https://...)"}
                      className="min-h-48 resize-y rounded-none border-0 text-sm leading-6 shadow-none focus-visible:ring-0"
                      aria-label="Texto do comunicado"
                    />
                  )}
                </div>
              </Field>
              <Field label="Botão" hint="Leva para uma tela do ORQESTRAI ou para um link. Clicar na arte também leva; o relatório mostra quem clicou.">
                <ChoiceChips
                  label="Botão"
                  size="sm"
                  value={ctaMode}
                  onChange={(mode) => {
                    setCtaMode(mode);
                    if (mode === "nenhum") setForm((current) => ({ ...current, cta_label: null, cta_url: null }));
                    else if (mode === "interno" && form.cta_url && !isInternalHref(form.cta_url)) set("cta_url", null);
                    else if (mode === "externo" && form.cta_url && isInternalHref(form.cta_url)) set("cta_url", null);
                  }}
                  options={[
                    { value: "nenhum", label: "Sem botão" },
                    { value: "interno", label: "Tela do ORQESTRAI", icon: LayoutGrid },
                    { value: "externo", label: "Link externo", icon: ExternalLink },
                  ]}
                />
                {ctaMode === "interno" && (
                  <div className="space-y-2 pt-1">
                    <div className="grid gap-2 sm:grid-cols-2">
                      {DESTINATIONS.map((destination) => {
                        const selected = form.cta_url === destination.path;
                        return (
                          <button
                            key={destination.path}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => {
                              const previous = DESTINATIONS.find((item) => item.path === form.cta_url);
                              const keepLabel = form.cta_label && form.cta_label !== previous?.suggestion;
                              setForm((current) => ({ ...current, cta_url: destination.path, cta_label: keepLabel ? current.cta_label : destination.suggestion }));
                            }}
                            className={cn(
                              "flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-sm transition-colors",
                              FOCUS,
                              selected ? "border-[#47cdd0] bg-[#e8f8f8] shadow-[inset_0_0_0_1px_#47cdd0]" : "border-[#e1ebee] bg-white hover:border-[#9fd9da]",
                            )}
                          >
                            <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", selected ? "bg-white text-[#1d7086]" : "bg-[#eef5f7] text-[#3e84a8]")}>
                              <destination.icon className="size-4" aria-hidden />
                            </span>
                            <span className="min-w-0">
                              <span className={cn("block truncate font-semibold", INK)}>{destination.title}</span>
                              <span className={cn("block truncate text-xs", MUTED)}>“{destination.suggestion}”</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <Input
                      value={form.cta_url && !DESTINATIONS.some((item) => item.path === form.cta_url) ? form.cta_url : ""}
                      onChange={(event) => set("cta_url", event.target.value)}
                      placeholder="Outra tela: cole o link do ORQESTRAI (ex.: o link de uma pesquisa)"
                      className="h-10 rounded-xl"
                      aria-label="Outra tela do ORQESTRAI"
                    />
                    <p className={cn("text-xs", MUTED)}>PDI, 1:1, Feedback e Avaliação ainda estão só com RH e admin: confira se o público já tem acesso à tela.</p>
                  </div>
                )}
                {ctaMode === "externo" && (
                  <Input
                    value={form.cta_url ?? ""}
                    onChange={(event) => set("cta_url", event.target.value)}
                    placeholder="https://..."
                    className="mt-1 h-10 rounded-xl"
                    aria-label="Link externo do botão"
                  />
                )}
                {ctaMode !== "nenhum" && (
                  <Input
                    value={form.cta_label ?? ""}
                    onChange={(event) => set("cta_label", event.target.value)}
                    maxLength={40}
                    placeholder="Texto do botão (ex.: Fazer minha indicação)"
                    className="mt-1 h-10 rounded-xl"
                    aria-label="Texto do botão"
                  />
                )}
              </Field>
            </>
          ) : step === 1 ? (
            live ? (
              <div className="rounded-xl bg-[#f6f9fa] px-4 py-3 text-sm">
                <p className={cn("font-semibold", INK)}>{audienceLabel(form.audience)}</p>
                <p className={MUTED}>O público não muda depois de publicado: quem recebe já foi gravado e avisado.</p>
              </div>
            ) : (
              <>
                <ChoiceCards
                  label="Público"
                  value={form.audience.type}
                  onChange={(type) => set("audience", { type, areas: form.audience.areas, people: form.audience.people })}
                  options={audienceOptions}
                  className="sm:grid-cols-2"
                />
                {form.audience.type === "areas" && (
                  <Field label="Áreas">
                    <div className="flex flex-wrap gap-2">
                      {overview.areas.map((area) => {
                        const selected = (form.audience.areas ?? []).includes(area);
                        return (
                          <ToggleChip
                            key={area}
                            selected={selected}
                            onClick={() => {
                              const current = form.audience.areas ?? [];
                              set("audience", { ...form.audience, areas: selected ? current.filter((item) => item !== area) : [...current, area] });
                            }}
                          >
                            {area}
                            <span className="tabular-nums opacity-70">{overview.audience_counts.areas[area] ?? 0}</span>
                          </ToggleChip>
                        );
                      })}
                    </div>
                  </Field>
                )}
                {form.audience.type === "pessoas" && (
                  <Field label={chosen.size === 1 ? "Pessoas (1 escolhida)" : `Pessoas (${chosen.size} escolhidas)`}>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7b929c]" aria-hidden />
                      <Input value={peopleQuery} onChange={(event) => setPeopleQuery(event.target.value)} placeholder="Buscar pessoa ou área" className="h-10 rounded-xl pl-9" aria-label="Buscar pessoa" />
                    </div>
                    <ul className="max-h-72 divide-y divide-[#f0f4f5] overflow-y-auto rounded-xl border border-[#e6eef0]">
                      {peopleList.map((person) => {
                        const on = chosen.has(person.id);
                        return (
                          <li key={person.id}>
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={on}
                              onClick={() => {
                                const nextPeople = on ? [...chosen].filter((id) => id !== person.id) : [...chosen, person.id];
                                set("audience", { ...form.audience, people: nextPeople });
                              }}
                              className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-left", FOCUS, on ? "bg-[#f1fafa]" : "hover:bg-[#f7fbfc]")}
                            >
                              <span className={cn("grid size-5 shrink-0 place-items-center rounded-md border", on ? "border-[#1f9ea1] bg-[#1f9ea1] text-white" : "border-[#c9d6da] bg-white")}>
                                {on && <Check className="size-3.5" aria-hidden />}
                              </span>
                              <PersonPhoto person={person} size="sm" />
                              <span className="min-w-0 flex-1">
                                <span className={cn("block truncate text-sm font-medium", INK)}>{person.full_name}</span>
                                <span className={cn("block truncate text-xs", MUTED)}>{[person.position, person.department].filter(Boolean).join(" · ")}</span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                      {!peopleList.length && <li className={cn("px-3 py-6 text-center text-sm", MUTED)}>Ninguém com essa busca.</li>}
                    </ul>
                  </Field>
                )}
                <p className={cn("flex items-center gap-2 rounded-xl bg-[#f6f9fa] px-4 py-3 text-sm", INK)}>
                  <Users className="size-4 text-[#3e84a8]" aria-hidden />
                  Vai para <strong className="tabular-nums">{recipientsCount}</strong> {recipientsCount === 1 ? "pessoa" : "pessoas"}.
                </p>
              </>
            )
          ) : step === 2 ? (
            <>
              {live ? (
                <div className="rounded-xl bg-[#f6f9fa] px-4 py-3 text-sm">
                  <p className={cn("font-semibold", INK)}>{KIND_LABELS[form.kind]}</p>
                  <p className={MUTED}>O tipo não muda depois de publicado.</p>
                </div>
              ) : (
                <>
                  <Field label="Tipo">
                    <ChoiceCards
                      label="Tipo"
                      value={form.kind}
                      onChange={(kind: CommsKind) => {
                        setForm((current) => ({ ...current, kind, email_enabled: emailTouched ? current.email_enabled : kind === "obrigatorio" }));
                      }}
                      options={[
                        { value: "informativo", title: "Informativo", description: "Aparece no mural e no sino. Abrir já conta como lido.", icon: Megaphone },
                        {
                          value: "obrigatorio",
                          title: "Leitura obrigatória",
                          description: "Abre na entrada do sistema e pede “Li e estou ciente”. Tem relatório e lembrete.",
                          icon: ShieldCheck,
                        },
                      ]}
                      className="sm:grid-cols-2"
                    />
                  </Field>
                  <Field label="Quando publicar">
                    <ChoiceChips
                      label="Quando publicar"
                      value={form.action === "agendar" ? "agendar" : "agora"}
                      onChange={(value) => set("action", value)}
                      options={[
                        { value: "agora", label: "Agora", icon: Send },
                        { value: "agendar", label: "Agendar", icon: CalendarClock },
                      ]}
                    />
                    {form.action === "agendar" && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <DateField
                          label="Dia da publicação"
                          value={schedule.date}
                          min={todayIso()}
                          onChange={(date) => setSchedule((current) => ({ ...current, date }))}
                          placeholder="Escolher dia"
                          className="w-full sm:w-64"
                        />
                        <TimePicker value={schedule.time} onChange={(time) => setSchedule((current) => ({ ...current, time }))} />
                      </div>
                    )}
                  </Field>
                </>
              )}
              <SwitchRow
                checked={Boolean(expires)}
                onChange={(on) => setExpires(on ? (schedule.date || todayIso()) : "")}
                label="Sair do mural numa data"
                hint="Depois dela, o comunicado continua na página de Comunicados, mas some da tela inicial."
                icon={CalendarClock}
              />
              {expires && (
                <div className="pl-1">
                  <DateField label="Sai do mural em" value={expires} min={schedule.date || todayIso()} onChange={setExpires} className="w-full sm:w-64" />
                </div>
              )}
              <SwitchRow
                checked={form.comments_enabled}
                onChange={(on) => set("comments_enabled", on)}
                label="Abrir comentários"
                hint="Curtidas ficam sempre abertas. Comentário é para quando a conversa ajuda."
              />
              <SwitchRow
                checked={form.email_enabled}
                onChange={(on) => {
                  setEmailTouched(true);
                  set("email_enabled", on);
                }}
                label="Avisar também por e-mail"
                hint={live ? "Vale para os próximos lembretes." : "Vai só o aviso com o botão; o texto fica no sistema. Já vem ligado na leitura obrigatória."}
              />
            </>
          ) : (
            <div className="space-y-6">
              <div className="grid gap-5 md:grid-cols-[260px_minmax(0,1fr)]">
                <div>
                  <p className={cn("mb-2 text-sm font-semibold", INK)}>Na lista de comunicados</p>
                  <div className="pointer-events-none">
                    <AnnouncementCard item={previewItem} onOpen={() => undefined} />
                  </div>
                </div>
                <dl className="space-y-3 text-sm">
                  {[
                    [
                      "Público",
                      `${form.audience.type === "pessoas" ? AUDIENCE_LABELS.pessoas : audienceLabel(form.audience)} · ${recipientsCount} ${recipientsCount === 1 ? "pessoa" : "pessoas"}`,
                    ],
                    ["Tipo", KIND_LABELS[form.kind]],
                    ["Publicação", live ? "Já publicado" : form.action === "agendar" && schedule.date ? formatDayTime(toIso(schedule.date, schedule.time)) : "Agora, ao confirmar"],
                    ["Mural", expires ? `Até ${formatDay(toIso(expires, "23:59"))}` : "Sem data para sair"],
                    ["Botão", previewItem.cta_label && previewItem.cta_url ? `${previewItem.cta_label} → ${previewItem.cta_url}` : "Sem botão"],
                    ["Comentários", form.comments_enabled ? "Abertos" : "Fechados (curtidas abertas)"],
                    ["E-mail", form.email_enabled ? "Sim, com o aviso e o botão" : "Não, só o sino"],
                  ].map(([label, value]) => (
                    <div key={label} className="flex gap-3 border-b border-[#f0f4f5] pb-2.5">
                      <dt className={cn("w-28 shrink-0", MUTED)}>{label}</dt>
                      <dd className={cn("font-medium", INK)}>{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div>
                <p className={cn("mb-2 text-sm font-semibold", INK)}>Ao abrir</p>
                <div className="overflow-hidden rounded-2xl border border-[#e1ebee]">
                  <div className="space-y-3 p-5">
                    <TagChip tag={tag} />
                    <p className={cn("text-lg font-semibold", INK)}>{previewItem.subject}</p>
                    <BodyText text={form.body} />
                    {previewItem.cta_label && previewItem.cta_url && <CtaButton announcementId={null} label={previewItem.cta_label} url={previewItem.cta_url} />}
                    {imageUrl && (
                      <ArtImage url={imageUrl} width={form.image_width} height={form.image_height} alt={form.subject} mode="full" className="rounded-xl ring-1 ring-[#e1ebee]" />
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[#e6eef0] px-6 py-4">
          {error && (
            <p className="min-w-0 basis-full text-sm text-red-700 sm:flex-1 sm:basis-auto" role="alert">
              {error}
            </p>
          )}
          {askingReconfirm ? (
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2" role="alertdialog" aria-label="Pedir nova confirmação">
              <span className={cn("basis-full text-right text-sm sm:basis-auto", INK)}>
                <span className="font-semibold">
                  {confirmedCount === 0
                    ? "O conteúdo mudou."
                    : confirmedCount === 1
                      ? "1 pessoa confirmou a versão anterior."
                      : `${confirmedCount} pessoas confirmaram a versão anterior.`}
                </span>{" "}
                Pedir que todos confirmem de novo?
              </span>
              <Button variant="ghost" onClick={() => setAskingReconfirm(false)} disabled={Boolean(saving)} className="h-11">
                Voltar
              </Button>
              <Button
                variant="outline"
                onClick={() => save("agora", false)}
                disabled={Boolean(saving)}
                className="h-11 rounded-xl"
                title="Para correção de digitação: as confirmações continuam valendo."
              >
                Só corrigir
              </Button>
              <Button onClick={() => save("agora", true)} disabled={Boolean(saving)} className={cn("h-11 rounded-xl", PRIMARY)}>
                {saving === "final" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ShieldCheck className="size-4" aria-hidden />}
                Salvar e pedir nova confirmação
              </Button>
            </div>
          ) : discarding ? (
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2" role="alertdialog" aria-label="Descartar alterações">
              <span className={cn("basis-full text-right text-sm font-medium sm:basis-auto", INK)}>Descartar o que foi escrito?</span>
              <Button variant="ghost" onClick={() => setDiscarding(false)} className="h-11">
                Continuar editando
              </Button>
              <Button onClick={onClose} className="h-11 rounded-xl bg-red-700 text-white hover:bg-red-800">
                Descartar
              </Button>
            </div>
          ) : confirming ? (
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              <span className={cn("basis-full text-right text-sm font-medium sm:basis-auto", INK)}>
                {confirmText}
              </span>
              <Button variant="ghost" onClick={() => setConfirming(false)} disabled={Boolean(saving)}>
                Voltar
              </Button>
              <Button onClick={() => save(form.action === "agendar" ? "agendar" : "agora")} disabled={Boolean(saving)} className={cn("h-10 rounded-xl", PRIMARY)}>
                {saving === "final" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : form.action === "agendar" ? <CalendarClock className="size-4" aria-hidden /> : <Send className="size-4" aria-hidden />}
                {finalLabel}
              </Button>
            </div>
          ) : (
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {!live && (
                <Button variant="ghost" onClick={() => save("rascunho")} disabled={Boolean(saving) || loading} className="text-[#1d5670]">
                  {saving === "rascunho" && <Loader2 className="size-4 animate-spin" aria-hidden />}
                  Salvar rascunho
                </Button>
              )}
              {step > 0 && (
                <Button variant="outline" onClick={() => { setError(null); setStep(step - 1); }} disabled={Boolean(saving)} className="h-10 rounded-xl">
                  Voltar
                </Button>
              )}
              {step < STEPS.length - 1 && live ? (
                <>
                  <Button variant="outline" onClick={next} disabled={loading || uploading} className="h-10 rounded-xl">
                    Próximo
                  </Button>
                  <Button onClick={saveLive} disabled={Boolean(saving) || loading || uploading} className={cn("h-10 rounded-xl", PRIMARY)}>
                    {saving === "final" && <Loader2 className="size-4 animate-spin" aria-hidden />}
                    {finalLabel}
                  </Button>
                </>
              ) : step < STEPS.length - 1 ? (
                <Button onClick={next} disabled={loading || uploading} className={cn("h-10 rounded-xl", PRIMARY)}>
                  Próximo
                </Button>
              ) : live ? (
                <Button onClick={saveLive} disabled={Boolean(saving)} className={cn("h-10 rounded-xl", PRIMARY)}>
                  {saving === "final" && <Loader2 className="size-4 animate-spin" aria-hidden />}
                  {finalLabel}
                </Button>
              ) : (
                <Button
                  onClick={() => {
                    const problem = [0, 1, 2].map((index) => stepError(index)).find(Boolean) ?? null;
                    setError(problem);
                    if (!problem) setConfirming(true);
                  }}
                  disabled={Boolean(saving)}
                  className={cn("h-10 rounded-xl", PRIMARY)}
                >
                  {form.action === "agendar" ? <CalendarClock className="size-4" aria-hidden /> : <Send className="size-4" aria-hidden />}
                  {finalLabel}
                </Button>
              )}
            </div>
          )}
        </footer>
      </DialogContent>
    </Dialog>
  );
}
