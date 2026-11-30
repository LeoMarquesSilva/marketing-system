"use client";

import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  FileText,
  Loader2,
  MessageCircle,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import {
  POST_TYPES,
  checkCaption,
  checkTeamMessage,
  postTypeInfo,
  wordCount,
  type BankCopyState,
  type CopyCheck,
  type PostType,
} from "@/lib/content-bank/copy";
import { requestBankCopy, saveBankCopyText, type BankCopyMode } from "@/lib/content-bank/client";
import type { BankDetailContext } from "@/lib/content-bank/types";
import { cn } from "@/lib/utils";

/** Outra aba ou a fila já está gerando: tenta de novo algumas vezes até os textos aparecerem. */
const RETRY_MS = 8000;
const MAX_RETRIES = 8;

function Checks({ checks }: { checks: CopyCheck[] }) {
  const failing = checks.filter((check) => !check.ok);
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="Conferência pelo guia">
      {[...failing, ...checks.filter((check) => check.ok)].map((check) => (
        <span
          key={check.label}
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ring-1",
            check.ok ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200",
          )}
        >
          {check.ok ? <Check className="h-3.5 w-3.5" aria-hidden /> : <AlertTriangle className="h-3.5 w-3.5" aria-hidden />}
          {check.label}
        </span>
      ))}
    </div>
  );
}

function CopyButton({ text, label = "Copiar" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={!text.trim()}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        });
      }}
    >
      {copied ? <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
      {copied ? "Copiado" : label}
    </Button>
  );
}

function TextBlock({
  title,
  hint,
  value,
  onChange,
  onBlur,
  checks,
  actions,
  rows,
  busy,
}: {
  title: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  checks: CopyCheck[];
  actions: React.ReactNode;
  rows: number;
  busy: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-slate-900 dark:text-white">{title}</p>
        <span className="text-xs text-slate-500">{hint}</span>
        <div className="ml-auto flex flex-wrap gap-2">{actions}</div>
      </div>
      <Textarea
        value={value}
        rows={rows}
        disabled={busy}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        className="max-h-80 resize-y text-sm leading-relaxed"
        placeholder={busy ? "Escrevendo…" : "Ainda sem texto."}
      />
      {value.trim() ? <Checks checks={checks} /> : null}
    </div>
  );
}

/**
 * Legenda e mensagem do grupo da equipe, escritas pela IA lendo a arte e seguindo
 * os dois guias do Marketing. Dá para editar (salva ao sair do campo), copiar,
 * abrir no WhatsApp e refazer. No reel, a legenda vem da Aprovação de Reels.
 */
export function BankCopyPanel({ bank }: { bank: BankDetailContext }) {
  const isReel = bank.kind === "reel";
  const [caption, setCaption] = useState(bank.caption ?? "");
  const [message, setMessage] = useState(bank.teamMessage ?? "");
  const [state, setState] = useState<BankCopyState | null>(bank.copy);
  const [postType, setPostType] = useState<PostType | null>(bank.copy?.postType ?? null);
  const [busy, setBusy] = useState<BankCopyMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [typeOpen, setTypeOpen] = useState(false);
  const savedCaption = useRef(bank.caption ?? "");
  const savedMessage = useRef(bank.teamMessage ?? "");
  const retries = useRef(0);
  const started = useRef(false);

  const generate = async (mode: BankCopyMode, options: { postType?: PostType; silent409?: boolean } = {}) => {
    setBusy(mode);
    setError(null);
    try {
      const result = await requestBankCopy({
        kind: bank.kind,
        id: bank.id,
        mode,
        instruction: mode === "auto" ? undefined : instruction.trim() || undefined,
        postType: options.postType ?? (mode === "auto" ? undefined : (postType ?? undefined)),
      });
      setState(result.state);
      setPostType(result.state?.postType ?? null);
      if (result.caption != null) {
        setCaption(result.caption);
        savedCaption.current = result.caption;
      }
      if (result.message != null) {
        setMessage(result.message);
        savedMessage.current = result.message;
      }
      setBusy(null);
    } catch (err) {
      const text = err instanceof Error ? err.message : "Não foi possível gerar os textos.";
      // Outra aba (ou a fila) começou antes: espera e pergunta de novo.
      if (options.silent409 && /sendo gerados/i.test(text) && retries.current < MAX_RETRIES) {
        retries.current += 1;
        window.setTimeout(() => void generate("auto", { silent409: true }), RETRY_MS);
        return;
      }
      setBusy(null);
      setError(text);
    }
  };

  // Abriu sem textos: gera na hora (ou espera quem já está gerando).
  const hasArt = isReel ? Boolean(bank.caption?.trim()) : bank.files.length > 0;
  const missing = !message.trim() || (!isReel && !caption.trim());
  useEffect(() => {
    if (started.current || !hasArt || !missing || state?.status === "falhou") return;
    started.current = true;
    void Promise.resolve().then(() => generate("auto", { silent409: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Só na abertura do detalhe.
  }, []);

  const save = async (field: "caption" | "message") => {
    const value = field === "caption" ? caption : message;
    const last = field === "caption" ? savedCaption.current : savedMessage.current;
    if (value === last) return;
    setError(null);
    try {
      await saveBankCopyText({ kind: bank.kind, id: bank.id, ...(field === "caption" ? { caption: value } : { message: value }) });
      if (field === "caption") savedCaption.current = value;
      else savedMessage.current = value;
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar o texto.");
    }
  };

  const chooseType = async (value: PostType) => {
    setTypeOpen(false);
    setPostType(value);
    try {
      const result = await saveBankCopyText({ kind: bank.kind, id: bank.id, postType: value });
      setState(result.state);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar o tipo.");
    }
  };

  const generating = busy !== null;
  const typeLabel = postTypeInfo(postType)?.label ?? "Tipo ainda não definido";
  const typeOptions = POST_TYPES.filter((type) => type.reel === isReel);
  const lastGenerated = state?.messageGeneratedAt ?? state?.captionGeneratedAt;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;

  return (
    <section aria-label="Textos para publicar" className="space-y-4 rounded-lg border border-[#dce9eb] bg-white p-4 dark:border-white/10 dark:bg-white/5">
      <div className="flex flex-wrap items-center gap-2">
        <FileText className="h-4 w-4 text-[#347796]" aria-hidden />
        <p className="text-sm font-semibold text-slate-900 dark:text-white">Textos para publicar</p>
        <Popover open={typeOpen} onOpenChange={setTypeOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="inline-flex h-7 items-center gap-1 rounded-full border border-[#dce9eb] bg-[#f7fbfc] px-2.5 text-xs font-medium text-[#285f7a] hover:bg-[#47cdd0]/10"
              title="Tipo de publicação (muda o formato do texto)"
            >
              {typeLabel}
              <ChevronDown className="h-3.5 w-3.5" aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-80 p-3">
            <p className="mb-2 text-xs text-slate-500">Tipo de publicação. Depois de trocar, use Refazer para reescrever no formato.</p>
            <div className="flex flex-wrap gap-1.5">
              {typeOptions.map((type) => (
                <button
                  key={type.value}
                  type="button"
                  aria-pressed={postType === type.value}
                  onClick={() => void chooseType(type.value)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                    postType === type.value
                      ? "border-[#347796] bg-[#347796] text-white"
                      : "border-[#dce9eb] bg-white text-slate-700 hover:bg-[#47cdd0]/10",
                  )}
                >
                  {type.label}
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <span className="ml-auto inline-flex items-center gap-1 text-xs text-slate-500" aria-live="polite">
          {generating ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              {isReel ? "Lendo o reel e escrevendo…" : `Lendo ${bank.files.length > 1 ? `os ${bank.files.length} arquivos da arte` : "a arte"} e escrevendo pelos guias…`}
            </>
          ) : saved ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
              Salvo no card
            </>
          ) : lastGenerated ? (
            <>
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              Escrito pela IA em {format(new Date(lastGenerated), "dd/MM 'às' HH:mm")}
              {state?.updatedByName ? ` · último ajuste: ${state.updatedByName.split(" ")[0]}` : ""}
            </>
          ) : null}
        </span>
      </div>

      {!hasArt && !caption.trim() && !message.trim() ? (
        <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">
          {isReel ? "O reel ainda não tem legenda: escreva na Aprovação de Reels e a mensagem sai depois." : "Sem arte no sistema: suba a arte no card do Planner e os textos saem lendo os slides."}
        </p>
      ) : null}

      {state?.notes ? (
        <p className="flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            <span className="font-medium">Para conferir: </span>
            {state.notes}
          </span>
        </p>
      ) : null}

      {error || state?.status === "falhou" ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <span className="flex-1">{error ?? state?.error ?? "A IA não conseguiu gerar os textos."}</span>
          {hasArt ? (
            <Button type="button" size="sm" variant="outline" disabled={generating} onClick={() => void generate(isReel ? "mensagem" : "tudo")}>
              <RefreshCw className="h-4 w-4" aria-hidden />
              Tentar de novo
            </Button>
          ) : null}
        </div>
      ) : null}

      {!isReel ? (
        <TextBlock
          title="Legenda"
          hint={`${caption.trim().length.toLocaleString("pt-BR")} caracteres`}
          value={caption}
          onChange={setCaption}
          onBlur={() => void save("caption")}
          checks={checkCaption(caption, postType)}
          rows={10}
          busy={busy === "legenda" || busy === "tudo" || (busy === "auto" && !caption.trim())}
          actions={
            <>
              <CopyButton text={caption} />
              <Button type="button" size="sm" variant="outline" disabled={generating || !hasArt} onClick={() => void generate("legenda")}>
                <RefreshCw className="h-4 w-4" aria-hidden />
                {caption.trim() && !state?.captionGeneratedAt ? "Refazer pelo guia" : "Refazer"}
              </Button>
            </>
          }
        />
      ) : null}

      <TextBlock
        title="Mensagem para o grupo da equipe"
        hint={`${wordCount(message)} palavras`}
        value={message}
        onChange={setMessage}
        onBlur={() => void save("message")}
        checks={checkTeamMessage(message, postType)}
        rows={9}
        busy={busy === "mensagem" || busy === "tudo" || (busy === "auto" && !message.trim())}
        actions={
          <>
            <CopyButton text={message} />
            <Button type="button" size="sm" variant="outline" asChild disabled={!message.trim()}>
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" aria-disabled={!message.trim()}>
                <MessageCircle className="h-4 w-4" aria-hidden />
                Abrir no WhatsApp
              </a>
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={generating || !hasArt} onClick={() => void generate("mensagem")}>
              <RefreshCw className="h-4 w-4" aria-hidden />
              Refazer
            </Button>
          </>
        }
      />

      <div className="space-y-1">
        <label htmlFor={`pedido-${bank.id}`} className="text-xs font-medium text-slate-500">
          Pedido para a IA ao refazer (opcional)
        </label>
        <input
          id={`pedido-${bank.id}`}
          value={instruction}
          onChange={(event) => setInstruction(event.target.value)}
          maxLength={500}
          placeholder='Ex.: "mais curta", "fale do impacto para o RH", "o evento já aconteceu"'
          className="h-9 w-full rounded-md border border-input bg-white px-3 text-sm outline-none hover:border-[#3e84a8]/40 focus-visible:border-[#47cdd0] focus-visible:ring-[3px] focus-visible:ring-[#47cdd0]/18"
        />
        <p className="text-xs text-slate-500">Os links do Instagram e do LinkedIn ficam como [INSERIR LINK] para você colar.</p>
      </div>
    </section>
  );
}
