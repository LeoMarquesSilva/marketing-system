"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  CloudOff,
  Eye,
  History,
  LoaderCircle,
  Lock,
  Send,
  ShieldCheck,
  SquarePen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  attachmentKey,
  briefingProgress,
  formatMoment,
  questionDone,
  roleOptions,
  type AnswerValue,
  type BriefingAnswers,
  type BriefingProgress,
  type BriefingSection,
  type BriefingStatus,
  type FilesAnswer,
  type PublicBriefing,
} from "@/lib/lexnextlab/types";
import { InlineAttachments, QuestionField } from "./fields";

type SaveState = "idle" | "pending" | "saving" | "saved" | "error";

/** Fundo do painel: o azul-marinho das propostas com o brilho azul-petróleo do deck de lançamento. */
const PANEL_BG = "radial-gradient(130% 70% at 100% 0%, #17485a 0%, #112a3c 38%, #0c1825 100%)";

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

function SaveIndicator({ state, lastSaved, preview, tone = "dark" }: { state: SaveState; lastSaved: string | null; preview: boolean; tone?: "dark" | "light" }) {
  const base = tone === "dark" ? "text-white/60" : "text-[#5d6a73]";
  if (preview) {
    return (
      <span className={cn("inline-flex items-center gap-1.5 text-xs", base)}>
        <Eye className="size-3.5" aria-hidden />
        Prévia: nada é salvo
      </span>
    );
  }
  if (state === "saving" || state === "pending") {
    return (
      <span className={cn("inline-flex items-center gap-1.5 text-xs", base)}>
        <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
        Salvando…
      </span>
    );
  }
  if (state === "error") {
    return (
      <span className={cn("inline-flex items-center gap-1.5 text-xs", tone === "dark" ? "text-amber-200" : "text-amber-800")}>
        <CloudOff className="size-3.5" aria-hidden />
        Sem conexão, tentando de novo
      </span>
    );
  }
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs", base)}>
      <Check className="size-3.5 text-[#d5b170]" aria-hidden />
      {lastSaved ? `Salvo ${formatMoment(lastSaved)}` : "Tudo salvo"}
    </span>
  );
}

/** Lista de etapas com o estado de cada uma (painel no computador, menu no celular). */
function StepList({
  sections,
  progress,
  step,
  submitted,
  onGo,
}: {
  sections: BriefingSection[];
  progress: BriefingProgress;
  step: number;
  submitted: boolean;
  onGo: (index: number) => void;
}) {
  const reviewIndex = sections.length;
  return (
    <ol className="relative space-y-0.5">
      <span className="absolute top-5 bottom-5 left-[19px] w-px bg-white/12" aria-hidden />
      {sections.map((section, index) => {
        const stats = progress.sections[index];
        const done = stats.total > 0 && stats.answered === stats.total;
        const started = stats.answered > 0;
        const active = index === step;
        return (
          <li key={section.id} className="relative">
            <button
              type="button"
              onClick={() => onGo(index)}
              aria-current={active ? "step" : undefined}
              className={cn(
                "group flex w-full items-center gap-3.5 rounded-lg py-2 pr-3 pl-1.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#d5b170]/60",
                active ? "bg-white/[0.07]" : "hover:bg-white/[0.04]"
              )}
            >
              <span
                className={cn(
                  "relative z-10 flex size-[26px] shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums transition-colors",
                  done
                    ? "bg-[#d5b170] text-[#101f2e]"
                    : active
                      ? "bg-[#0f2234] text-[#e1c48d] ring-2 ring-[#d5b170]"
                      : started
                        ? "bg-[#0f2234] text-white/80 ring-1 ring-[#d5b170]/50"
                        : "bg-[#0f2234] text-white/50 ring-1 ring-white/20"
                )}
              >
                {done ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : index + 1}
              </span>
              <span className={cn("min-w-0 flex-1 text-[15px] leading-5", active ? "font-semibold text-white" : "text-white/75 group-hover:text-white")}>
                {section.title}
              </span>
              <span className={cn("text-xs tabular-nums", active ? "text-white/70" : "text-white/40")}>
                {stats.answered}/{stats.total}
              </span>
            </button>
          </li>
        );
      })}
      <li className="relative">
        <button
          type="button"
          onClick={() => onGo(reviewIndex)}
          aria-current={step === reviewIndex ? "step" : undefined}
          className={cn(
            "group flex w-full items-center gap-3.5 rounded-lg py-2 pr-3 pl-1.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#d5b170]/60",
            step === reviewIndex ? "bg-white/[0.07]" : "hover:bg-white/[0.04]"
          )}
        >
          <span
            className={cn(
              "relative z-10 flex size-[26px] shrink-0 items-center justify-center rounded-full",
              submitted ? "bg-[#d5b170] text-[#101f2e]" : step === reviewIndex ? "bg-[#0f2234] text-[#e1c48d] ring-2 ring-[#d5b170]" : "bg-[#0f2234] text-white/50 ring-1 ring-white/20"
            )}
          >
            {submitted ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : <Send className="size-3" aria-hidden />}
          </span>
          <span className={cn("flex-1 text-[15px] leading-5", step === reviewIndex ? "font-semibold text-white" : "text-white/75 group-hover:text-white")}>
            {submitted ? "Enviado" : "Revisar e enviar"}
          </span>
        </button>
      </li>
    </ol>
  );
}

function TeamSignature({ team, tone }: { team: PublicBriefing["team"]; tone: "dark" | "light" }) {
  if (!team.length) return null;
  const ring = tone === "dark" ? "border-[#0f2234]" : "border-white";
  return (
    <div className="flex items-center gap-3">
      <div className="flex -space-x-2">
        {team.map((person) =>
          person.photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={person.name} src={person.photo_url} alt="" className={cn("size-9 rounded-full border-2 object-cover", ring)} />
          ) : (
            <span key={person.name} className={cn("flex size-9 items-center justify-center rounded-full border-2 bg-[#1d3a4d] text-xs font-semibold text-[#e1c48d]", ring)} aria-hidden>
              {person.name.charAt(0)}
            </span>
          )
        )}
      </div>
      <p className={cn("text-sm leading-5", tone === "dark" ? "text-white/65" : "text-[#5d6a73]")}>
        <span className={tone === "dark" ? "text-white" : "font-medium text-[#101f2e]"}>{joinNames(team.map((p) => p.name.split(" ")[0]))}</span>
        <br />
        LexNext Lab · Bismarchi | Pires
      </p>
    </div>
  );
}

/** Briefing do LexNext Lab que o cliente responde por link (sem login). */
export function BriefingForm({ token, preview }: { token: string; preview: boolean }) {
  const [data, setData] = useState<PublicBriefing | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<BriefingAnswers>({});
  const [status, setStatus] = useState<BriefingStatus>("aberto");
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  /** -1 = abertura; 0..n-1 = etapas; n = revisão e envio. */
  const [step, setStep] = useState(-1);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [justSent, setJustSent] = useState(false);

  const answersRef = useRef<BriefingAnswers>({});
  const dirty = useRef<Set<string>>(new Set());
  const timer = useRef<number | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    fetch(`/api/briefing/${token}${preview ? "?previa=1" : ""}`, { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as { briefing?: PublicBriefing; error?: string } | null;
        if (!res.ok || !body?.briefing) throw new Error(body?.error ?? "Não foi possível abrir o briefing.");
        setData(body.briefing);
        setAnswers(body.briefing.answers);
        answersRef.current = body.briefing.answers;
        setStatus(body.briefing.status);
        setSubmittedAt(body.briefing.submitted_at);
        setLastSaved(body.briefing.last_saved_at);
      })
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : "Não foi possível abrir o briefing."));
  }, [token, preview]);

  const readOnly = status === "encerrado";

  /** Manda o que mudou desde o último envio. */
  const flush = useCallback(
    async (opts: { submit?: boolean; keepalive?: boolean } = {}): Promise<boolean> => {
      if (preview) return true;
      if (inFlight.current) await inFlight.current.catch(() => undefined);
      const ids = [...dirty.current];
      if (!ids.length && !opts.submit) return true;
      dirty.current.clear();
      const patch = Object.fromEntries(ids.map((id) => [id, answersRef.current[id]]));
      setSaveState("saving");
      let ok = false;
      const request = fetch(`/api/briefing/${token}`, {
        method: opts.submit ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: patch }),
        keepalive: opts.keepalive,
      })
        .then(async (res) => {
          const body = (await res.json().catch(() => null)) as
            | { last_saved_at?: string; submitted_at?: string | null; status?: BriefingStatus; error?: string; code?: string }
            | null;
          if (!res.ok) {
            if (body?.code === "CLOSED") setStatus("encerrado");
            throw new Error(body?.error ?? "Falha ao salvar.");
          }
          setLastSaved(body?.last_saved_at ?? null);
          if (body?.status) setStatus(body.status);
          if (body?.submitted_at !== undefined) setSubmittedAt(body.submitted_at);
          setSaveState(dirty.current.size ? "pending" : "saved");
          ok = true;
        })
        .catch(() => {
          ids.forEach((id) => dirty.current.add(id));
          setSaveState("error");
        });
      inFlight.current = request;
      await request;
      inFlight.current = null;
      return ok;
    },
    [preview, token]
  );

  const schedule = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 1200);
  }, [flush]);

  // Sem conexão: tenta de novo a cada 8 s.
  useEffect(() => {
    if (saveState !== "error") return;
    const retry = window.setTimeout(() => void flush(), 8000);
    return () => window.clearTimeout(retry);
  }, [saveState, flush]);

  // Ao sair da página ou trocar de aba, manda o que faltou.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && dirty.current.size) void flush({ keepalive: true });
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current.size || inFlight.current) {
        void flush({ keepalive: true });
        event.preventDefault();
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [flush]);

  const setAnswer = (id: string, value: AnswerValue) => {
    if (readOnly) return;
    const next = { ...answersRef.current, [id]: value };
    answersRef.current = next;
    setAnswers(next);
    if (preview) return;
    dirty.current.add(id);
    setSaveState("pending");
    schedule();
  };

  const progress = useMemo(() => (data ? briefingProgress(data.sections, answers) : null), [data, answers]);

  const goTo = (next: number) => {
    void flush();
    setStep(next);
    setMenuOpen(false);
    setJustSent(false);
    window.scrollTo({ top: 0 });
    mainRef.current?.focus({ preventScroll: true });
  };

  const submit = async () => {
    setSending(true);
    setSendError(null);
    const ok = await flush({ submit: true });
    setSending(false);
    if (ok) setJustSent(true);
    else setSendError("Não foi possível enviar agora. Confira a internet e tente de novo; as respostas continuam salvas aqui.");
  };

  if (loadError) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6 text-center text-white" style={{ background: PANEL_BG }}>
        <div className="max-w-md space-y-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/lexnextlab/lockup-fundo-escuro.png" alt="LexNext Lab" className="mx-auto h-9 w-auto" />
          <p className="text-lg leading-7">{loadError}</p>
        </div>
      </main>
    );
  }

  if (!data || !progress) {
    return (
      <main className="flex min-h-dvh items-center justify-center" style={{ background: PANEL_BG }}>
        <LoaderCircle className="size-6 animate-spin text-[#d5b170]" aria-label="Carregando o briefing" />
      </main>
    );
  }

  const sections = data.sections;
  const firstName = data.contact_name?.trim().split(/\s+/)[0] ?? null;
  const pct = progress.total ? Math.round((progress.answered / progress.total) * 100) : 0;
  const started = progress.answered > 0;
  const firstPending = sections.findIndex((s) => s.questions.some((q) => !questionDone(q, answers)));
  const resumeAt = started && firstPending >= 0 ? firstPending : 0;
  const isCover = step === -1;
  const isReview = step >= sections.length;
  const section = !isCover && !isReview ? sections[step] : null;
  const sectionStats = section ? progress.sections[step] : null;
  const submitted = Boolean(submittedAt);

  const stepList = <StepList sections={sections} progress={progress} step={step} submitted={submitted} onGo={goTo} />;

  return (
    <div className="min-h-dvh bg-white text-[#101f2e] selection:bg-[#d5b170]/35 selection:text-[#101f2e] lg:grid lg:grid-cols-[minmax(19rem,22rem)_1fr]">
      {/* ------------------------------------------------ painel (computador) */}
      <aside className="sticky top-0 hidden h-dvh flex-col text-white lg:flex" style={{ background: PANEL_BG }}>
        <div className="px-7 pt-8">
          <button type="button" onClick={() => goTo(-1)} className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[#d5b170]/60" aria-label="Abertura do briefing">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/lexnextlab/lockup-fundo-escuro.png" alt="LexNext Lab" className="h-8 w-auto" />
          </button>
          <div className="mt-9 flex items-center gap-3.5">
            {data.client_logo_url && (
              <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={data.client_logo_url} alt="" className="max-h-full max-w-full object-contain" />
              </span>
            )}
            <div className="min-w-0">
              <p className="text-xl leading-6 font-semibold tracking-[-0.01em]">{data.client_name}</p>
              <p className="mt-1 text-sm leading-5 text-white/60">{data.title}</p>
            </div>
          </div>
        </div>
        <nav aria-label="Etapas do briefing" className="mt-7 min-h-0 flex-1 overflow-y-auto px-5 pb-4 [scrollbar-color:rgba(255,255,255,0.18)_transparent] [scrollbar-width:thin]">
          {stepList}
        </nav>
        <div className="space-y-5 border-t border-white/10 px-7 py-6">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-white/70 tabular-nums">
                {progress.answered} de {progress.total} respondidas
              </span>
              <span className="font-semibold text-[#e1c48d] tabular-nums">{pct}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-[#d5b170] transition-[width] duration-700 ease-out" style={{ width: `${pct}%` }} />
            </div>
            <SaveIndicator state={saveState} lastSaved={lastSaved} preview={preview} />
          </div>
        </div>
      </aside>

      {/* ------------------------------------------------ barra (celular) */}
      <header className="sticky top-0 z-30 text-white shadow-[0_10px_24px_-18px_rgba(0,0,0,0.7)] lg:hidden" style={{ background: PANEL_BG }}>
        <div className="flex items-center gap-3 px-4 py-3">
          <button type="button" onClick={() => goTo(-1)} className="shrink-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[#d5b170]/60" aria-label="Abertura do briefing">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/lexnextlab/simbolo.png" alt="" className="size-8" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{data.client_name}</p>
            <SaveIndicator state={saveState} lastSaved={lastSaved} preview={preview} />
          </div>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-white/10 px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#d5b170]/60"
          >
            {isCover ? "Etapas" : isReview ? "Envio" : `Etapa ${step + 1} de ${sections.length}`}
            <ChevronDown className={cn("size-4 transition-transform", menuOpen && "rotate-180")} aria-hidden />
          </button>
        </div>
        <div className="h-1 bg-white/10">
          <div className="h-full bg-[#d5b170] transition-[width] duration-700 ease-out" style={{ width: `${pct}%` }} />
        </div>
        {menuOpen && (
          <nav aria-label="Etapas do briefing" className="max-h-[70dvh] overflow-y-auto px-3 py-3">
            {stepList}
          </nav>
        )}
      </header>

      {/* ------------------------------------------------ área de escrita */}
      <main ref={mainRef} tabIndex={-1} className="min-w-0 outline-none">
        <div key={step} className="mx-auto w-full max-w-[47rem] px-5 pt-10 pb-16 animate-in fade-in-0 slide-in-from-bottom-2 duration-300 sm:px-8 lg:px-12 lg:pt-16">
          {preview && (
            <p className="mb-8 flex items-center gap-2 rounded-lg bg-[#f6f1e7] px-4 py-3 text-sm text-[#5b4a2a]">
              <Eye className="size-4 shrink-0" aria-hidden />
              Prévia da equipe: o que for escrito aqui não é salvo.
            </p>
          )}
          {readOnly && (
            <p className="mb-8 flex items-center gap-2 rounded-lg bg-[#f6f1e7] px-4 py-3 text-sm text-[#5b4a2a]">
              <Lock className="size-4 shrink-0" aria-hidden />
              Este briefing foi encerrado pela equipe. As respostas ficam só para leitura.
            </p>
          )}

          {isCover && (
            <article>
              <h1 className="text-4xl leading-[1.1] font-semibold tracking-[-0.025em] text-balance sm:text-5xl">
                {firstName ? `Olá, ${firstName}.` : "Olá!"}
              </h1>
              <div className="mt-7 max-w-[62ch] space-y-4 text-[17px] leading-[1.7] text-[#2b3a45]">
                {data.intro.split(/\n{2,}/).map((paragraph, i) => (
                  <p key={i}>{paragraph}</p>
                ))}
              </div>
              <div className="mt-8">
                <TeamSignature team={data.team} tone="light" />
              </div>

              <dl className="mt-12 divide-y divide-[#efe9de] border-y border-[#efe9de]">
                {[
                  { icon: History, term: "Salva sozinho", text: "Cada resposta fica guardada enquanto você escreve. Dá para fechar e voltar pelo mesmo link." },
                  { icon: SquarePen, term: "Do seu jeito", text: "Nenhuma pergunta é obrigatória. Texto corrido, tópicos ou áudio transcrito, tudo serve." },
                  { icon: ShieldCheck, term: "Só a equipe lê", text: "As respostas ficam guardadas no sistema e só a equipe do LexNext Lab tem acesso." },
                ].map(({ icon: Icon, term, text }) => (
                  <div key={term} className="grid gap-1 py-4 sm:grid-cols-[13rem_1fr] sm:gap-6">
                    <dt className="flex items-center gap-2.5 text-[15px] font-semibold">
                      <Icon className="size-4 text-[#a9803c]" aria-hidden />
                      {term}
                    </dt>
                    <dd className="text-[15px] leading-6 text-[#5d6a73]">{text}</dd>
                  </div>
                ))}
              </dl>

              <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
                <button
                  type="button"
                  onClick={() => goTo(readOnly ? 0 : resumeAt)}
                  className="inline-flex min-h-12 items-center gap-2.5 rounded-lg bg-[#101f2e] px-6 text-[15px] font-semibold text-white shadow-[0_8px_20px_-10px_rgba(16,31,46,0.7)] transition-colors hover:bg-[#1b3446] focus-visible:ring-[3px] focus-visible:ring-[#d5b170]/50 focus-visible:outline-none"
                >
                  {readOnly ? "Ver as respostas" : started ? `Continuar em ${sections[resumeAt].title}` : "Começar"}
                  <ArrowRight className="size-4 text-[#d5b170]" aria-hidden />
                </button>
                <span className="text-sm text-[#5d6a73] tabular-nums">
                  {sections.length} etapas · {progress.total} perguntas{started ? ` · ${pct}% respondido` : ""}
                </span>
              </div>
            </article>
          )}

          {section && sectionStats && (
            <article>
              <h1 className="text-3xl leading-tight font-semibold tracking-[-0.02em] text-balance sm:text-[2.5rem]">{section.title}</h1>
              <p className="mt-3 text-sm text-[#5d6a73] tabular-nums">
                Etapa {step + 1} de {sections.length} · {sectionStats.answered} de {sectionStats.total} respondidas
              </p>
              <p className="mt-5 max-w-[62ch] text-[17px] leading-[1.7] text-[#2b3a45]">{section.intro}</p>

              <div className="mt-10">
                {section.questions.map((question, index) => {
                  const alone = section.questions.length === 1 && (question.type === "processos" || question.type === "modulos");
                  return (
                    <section key={question.id} aria-labelledby={`q-${question.id}`} className="border-t border-[#efe9de] py-8 first:border-t-0 first:pt-0">
                      <div className={cn("mb-4 space-y-1.5", alone && "sr-only")}>
                        <h2 id={`q-${question.id}`} className="flex gap-3 text-lg leading-snug font-semibold">
                          <span className="w-5 shrink-0 text-right text-[15px] text-[#a9803c] tabular-nums" aria-hidden>
                            {index + 1}
                          </span>
                          <span>{question.title}</span>
                        </h2>
                        {question.help && <p className="pl-8 text-[15px] leading-6 text-[#5d6a73]">{question.help}</p>}
                      </div>
                      <div className={alone ? undefined : "sm:pl-8"}>
                        <QuestionField
                          question={question}
                          value={answers[question.id]}
                          onChange={(value) => setAnswer(question.id, value)}
                          disabled={readOnly}
                          token={token}
                          preview={preview}
                          roles={"rolesFrom" in question ? roleOptions(sections, answers, question.rolesFrom) : []}
                        />
                        {question.attach && (
                          <div className="mt-3">
                            <InlineAttachments
                              files={(answers[attachmentKey(question.id)] as FilesAnswer | undefined)?.files ?? []}
                              disabled={readOnly}
                              token={token}
                              preview={preview}
                              onChange={(files) => setAnswer(attachmentKey(question.id), { files })}
                            />
                          </div>
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>
            </article>
          )}

          {isReview && (
            <article>
              {justSent || (submitted && status === "respondido") ? (
                <>
                  <h1 className="text-3xl leading-tight font-semibold tracking-[-0.02em] sm:text-[2.5rem]">
                    {firstName ? `Recebemos, ${firstName}.` : "Recebemos o briefing."}
                  </h1>
                  <p className="mt-5 max-w-[62ch] text-[17px] leading-[1.7] text-[#2b3a45]">
                    Obrigado pelo tempo e pelo cuidado. A equipe do LexNext Lab vai ler tudo e volta a falar com você para os próximos passos.
                    Se lembrar de mais alguma coisa, é só abrir este mesmo link e ajustar: as mudanças chegam para a gente sozinhas.
                  </p>
                  {submittedAt && <p className="mt-3 text-sm text-[#5d6a73]">Enviado {formatMoment(submittedAt)}.</p>}
                </>
              ) : (
                <>
                  <h1 className="text-3xl leading-tight font-semibold tracking-[-0.02em] sm:text-[2.5rem]">Revisar e enviar</h1>
                  <p className="mt-5 max-w-[62ch] text-[17px] leading-[1.7] text-[#2b3a45]">
                    Confira o que ficou em branco. Nada é obrigatório: se alguma pergunta não se aplica, pode enviar assim mesmo.
                  </p>
                </>
              )}

              <ul className="mt-10 divide-y divide-[#efe9de] border-y border-[#efe9de]">
                {sections.map((s, index) => {
                  const stats = progress.sections[index];
                  const pending = s.questions.filter((q) => !questionDone(q, answers));
                  return (
                    <li key={s.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:gap-6">
                      <span
                        className={cn(
                          "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                          pending.length ? "bg-[#f3ede2] text-[#8a6a2f]" : "bg-[#101f2e] text-[#e1c48d]"
                        )}
                        aria-hidden
                      >
                        {pending.length ? index + 1 : <Check className="size-3.5" strokeWidth={3} />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold">{s.title}</p>
                        <p className="text-sm leading-6 text-[#5d6a73]">
                          {pending.length === 0
                            ? "Tudo respondido"
                            : `Em branco: ${pending.map((q) => q.title.replace(/\?$/, "")).slice(0, 3).join("; ")}${pending.length > 3 ? ` e mais ${pending.length - 3}` : ""}`}
                        </p>
                      </div>
                      <span className="text-sm text-[#5d6a73] tabular-nums">
                        {stats.answered}/{stats.total}
                      </span>
                      {pending.length > 0 && !readOnly && (
                        <button
                          type="button"
                          onClick={() => goTo(index)}
                          className="min-h-10 rounded-lg px-3 text-sm font-medium text-[#8a6a2f] transition-colors hover:bg-[#f6f1e7] focus-visible:ring-[3px] focus-visible:ring-[#d5b170]/40 focus-visible:outline-none"
                        >
                          Completar
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>

              {!readOnly && (
                <div className="mt-10 space-y-3">
                  <button
                    type="button"
                    onClick={() => void submit()}
                    disabled={sending || preview}
                    className="inline-flex min-h-12 items-center gap-2.5 rounded-lg bg-[#101f2e] px-6 text-[15px] font-semibold text-white shadow-[0_8px_20px_-10px_rgba(16,31,46,0.7)] transition-colors hover:bg-[#1b3446] focus-visible:ring-[3px] focus-visible:ring-[#d5b170]/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {sending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Send className="size-4 text-[#d5b170]" aria-hidden />}
                    {submitted ? "Enviar de novo com os ajustes" : "Enviar briefing"}
                  </button>
                  {preview && <p className="text-sm text-[#5d6a73]">Na prévia o envio fica desligado.</p>}
                  {sendError && <p className="text-sm text-[#9f2d2d]">{sendError}</p>}
                </div>
              )}
            </article>
          )}

          {!isCover && (
            <nav aria-label="Navegação entre etapas" className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-[#efe9de] pt-6">
              <button
                type="button"
                onClick={() => goTo(step - 1)}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-[15px] font-medium text-[#2b3a45] transition-colors hover:bg-[#f6f1e7] focus-visible:ring-[3px] focus-visible:ring-[#d5b170]/40 focus-visible:outline-none"
              >
                <ArrowLeft className="size-4" aria-hidden />
                {step === 0 ? "Abertura" : sections[step - 1]?.title ?? "Voltar"}
              </button>
              {!isReview && (
                <button
                  type="button"
                  onClick={() => goTo(step + 1)}
                  className="inline-flex min-h-11 items-center gap-2.5 rounded-lg bg-[#101f2e] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[#1b3446] focus-visible:ring-[3px] focus-visible:ring-[#d5b170]/50 focus-visible:outline-none"
                >
                  {step === sections.length - 1 ? "Revisar e enviar" : sections[step + 1].title}
                  <ArrowRight className="size-4 text-[#d5b170]" aria-hidden />
                </button>
              )}
            </nav>
          )}
        </div>
      </main>
    </div>
  );
}
