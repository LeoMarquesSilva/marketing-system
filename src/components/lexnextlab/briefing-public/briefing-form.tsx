"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CloudOff,
  Eye,
  FileText,
  History,
  LoaderCircle,
  Lock,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  briefingProgress,
  formatMoment,
  isAnswered,
  type AnswerValue,
  type BriefingAnswers,
  type BriefingStatus,
  type PublicBriefing,
} from "@/lib/lexnextlab/types";
import { SECTION_ICONS } from "../shared";
import { QuestionField } from "./fields";

type SaveState = "idle" | "pending" | "saving" | "saved" | "error";

const HERO_BG = "radial-gradient(120% 120% at 88% 0%, #1d5466 0%, #12293b 42%, #0a1420 100%)";

function SaveIndicator({ state, lastSaved, preview }: { state: SaveState; lastSaved: string | null; preview: boolean }) {
  if (preview) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-white/70">
        <Eye className="size-3.5" aria-hidden />
        Prévia: nada é salvo
      </span>
    );
  }
  if (state === "saving" || state === "pending") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-white/70">
        <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
        Salvando…
      </span>
    );
  }
  if (state === "error") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-amber-200">
        <CloudOff className="size-3.5" aria-hidden />
        Sem conexão, tentando de novo
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-white/70">
      <Check className="size-3.5 text-[#d5b170]" aria-hidden />
      {lastSaved ? `Salvo ${formatMoment(lastSaved)}` : "Tudo salvo"}
    </span>
  );
}

function TeamFaces({ team }: { team: PublicBriefing["team"] }) {
  if (!team.length) return null;
  return (
    <div className="flex items-center gap-3">
      <div className="flex -space-x-2.5">
        {team.map((person) =>
          person.photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={person.name}
              src={person.photo_url}
              alt={person.name}
              className="size-10 rounded-full border-2 border-[#12293b] object-cover"
            />
          ) : (
            <span key={person.name} className="flex size-10 items-center justify-center rounded-full border-2 border-[#12293b] bg-[#1d3a4d] text-sm font-semibold text-[#e1c48d]">
              {person.name.charAt(0)}
            </span>
          )
        )}
      </div>
      <p className="text-sm leading-5 text-white/75">
        Quem vai ler suas respostas:
        <br />
        <span className="text-white">{team.map((p) => p.name.split(" ")[0]).join(", ")}</span>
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
  /** -1 = capa; 0..n-1 = etapas; n = revisão e envio. */
  const [step, setStep] = useState(-1);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [justSent, setJustSent] = useState(false);

  const answersRef = useRef<BriefingAnswers>({});
  const dirty = useRef<Set<string>>(new Set());
  const timer = useRef<number | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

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

  const closed = status === "encerrado";
  const readOnly = closed;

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

  const schedule = useCallback(
    (delay = 1200) => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), delay);
    },
    [flush]
  );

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
    setJustSent(false);
    window.requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const submit = async () => {
    setSending(true);
    setSendError(null);
    const ok = await flush({ submit: true });
    setSending(false);
    if (ok) setJustSent(true);
    else setSendError("Não foi possível enviar agora. Confira a internet e tente de novo; suas respostas continuam salvas aqui.");
  };

  if (loadError) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6" style={{ background: HERO_BG }}>
        <div className="max-w-md space-y-4 text-center text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/lexnextlab/logo-fundo-escuro.png" alt="LexNext Lab" className="mx-auto h-16 w-auto" />
          <p className="text-lg font-semibold">{loadError}</p>
        </div>
      </main>
    );
  }

  if (!data || !progress) {
    return (
      <main className="flex min-h-dvh items-center justify-center" style={{ background: HERO_BG }}>
        <LoaderCircle className="size-6 animate-spin text-[#d5b170]" aria-label="Carregando" />
      </main>
    );
  }

  const sections = data.sections;
  const firstName = data.contact_name?.trim().split(/\s+/)[0] ?? null;
  const pct = progress.total ? Math.round((progress.answered / progress.total) * 100) : 0;
  const started = progress.answered > 0;
  const firstPending = sections.findIndex((s) => s.questions.some((q) => !isAnswered(q, answers[q.id])));

  /* ------------------------------------------------------------ capa */
  if (step === -1) {
    return (
      <main className="min-h-dvh bg-[#f7f2ea] text-[#16232e]">
        <section className="relative overflow-hidden text-white" style={{ background: HERO_BG }}>
          <div className="mx-auto max-w-5xl px-5 pt-8 pb-12 sm:px-8 sm:pt-10 sm:pb-16">
            <div className="flex items-center justify-between gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/lexnextlab/logo-fundo-escuro.png" alt="LexNext Lab" className="h-16 w-auto sm:h-20" />
              {data.client_logo_url && (
                <span className="flex size-14 items-center justify-center overflow-hidden rounded-full bg-white p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={data.client_logo_url} alt={data.client_name} className="max-h-full max-w-full object-contain" />
                </span>
              )}
            </div>
            {preview && (
              <p className="mt-6 inline-flex items-center gap-2 rounded-md bg-white/10 px-3 py-1.5 text-sm text-white/85">
                <Eye className="size-4" aria-hidden />
                Prévia da equipe: o que você escrever aqui não é salvo.
              </p>
            )}
            <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_20rem] lg:items-end">
              <div className="space-y-5">
                <p className="text-sm font-semibold tracking-normal text-[#d5b170] uppercase">Briefing · {data.client_name}</p>
                <h1 className="max-w-2xl text-3xl leading-tight font-semibold text-balance sm:text-[2.6rem]">{data.title}</h1>
                <div className="max-w-2xl space-y-3 text-[15px] leading-7 text-white/80">
                  {data.intro.split(/\n{2,}/).map((paragraph, i) => (
                    <p key={i}>{paragraph}</p>
                  ))}
                </div>
              </div>
              <div className="space-y-5 rounded-lg border border-white/10 bg-white/[0.05] p-5">
                {closed ? (
                  <p className="flex items-center gap-2 text-sm text-white/85">
                    <Lock className="size-4 text-[#d5b170]" aria-hidden />
                    Este briefing foi encerrado. Dá para ler as respostas, mas não mudar.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="text-white/75">{started ? "Seu progresso" : `${sections.length} etapas, sem pressa`}</span>
                      <span className="font-semibold text-[#e1c48d] tabular-nums">{pct}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-[#d5b170]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => goTo(started && firstPending >= 0 ? firstPending : 0)}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-[#d5b170] px-5 text-[15px] font-semibold text-[#101f2e] transition-colors hover:bg-[#e1c48d] focus-visible:ring-[3px] focus-visible:ring-white/50 focus-visible:outline-none"
                >
                  {closed ? "Ver respostas" : started ? "Continuar de onde parei" : "Começar"}
                  <ArrowRight className="size-4" aria-hidden />
                </button>
                <TeamFaces team={data.team} />
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { icon: History, title: "Salva sozinho", text: "Cada resposta fica guardada enquanto você escreve. Pode fechar e voltar pelo mesmo link." },
              { icon: Sparkles, title: "Do seu jeito", text: "Nenhuma pergunta é obrigatória. Texto corrido, tópicos ou áudio transcrito, tudo serve." },
              { icon: ShieldCheck, title: "Só a equipe lê", text: "As respostas ficam guardadas no sistema e só a equipe do LexNext Lab tem acesso." },
            ].map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#eadfcb] bg-white text-[#a9803c]">
                  <Icon className="size-5" aria-hidden />
                </span>
                <div>
                  <p className="text-[15px] font-semibold">{title}</p>
                  <p className="text-sm leading-6 text-[#5d6a73]">{text}</p>
                </div>
              </div>
            ))}
          </div>

          <h2 className="mt-12 text-lg font-semibold">As etapas</h2>
          <ol className="mt-4 grid gap-3 md:grid-cols-2">
            {sections.map((section, index) => {
              const Icon = SECTION_ICONS[section.icon] ?? FileText;
              const stats = progress.sections[index];
              const done = stats.total > 0 && stats.answered === stats.total;
              return (
                <li key={section.id}>
                  <button
                    type="button"
                    onClick={() => goTo(index)}
                    className="flex w-full items-center gap-4 rounded-lg border border-[#eadfcb] bg-white px-4 py-3.5 text-left transition-colors hover:border-[#c9b48a] focus-visible:ring-[3px] focus-visible:ring-[#d5b170]/40 focus-visible:outline-none"
                  >
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#f8f0e5] text-[#a9803c]">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs text-[#8a6a2f]">Etapa {index + 1}</span>
                      <span className="block text-[15px] font-semibold">{section.title}</span>
                      <span className="block truncate text-sm text-[#5d6a73]">{section.summary}</span>
                    </span>
                    <span className={cn("text-xs tabular-nums", done ? "font-semibold text-emerald-700" : "text-[#8a959c]")}>
                      {done ? <CheckCircle2 className="size-5" aria-label="Completa" /> : `${stats.answered}/${stats.total}`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="mt-10 text-center text-xs text-[#8a959c]">LexNext Lab · Bismarchi | Pires</p>
        </section>
      </main>
    );
  }

  /* ------------------------------------------------------------ etapas e envio */
  const isReview = step >= sections.length;
  const section = isReview ? null : sections[step];
  const SectionIcon = section ? (SECTION_ICONS[section.icon] ?? FileText) : Send;

  return (
    <main className="min-h-dvh bg-[#f7f2ea] text-[#16232e]">
      <div ref={topRef} />
      <header className="sticky top-0 z-30 text-white shadow-[0_8px_24px_-16px_rgba(0,0,0,0.6)]" style={{ background: HERO_BG }}>
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3 sm:px-6">
          <button type="button" onClick={() => goTo(-1)} className="flex shrink-0 items-center gap-2.5 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-white/40" aria-label="Voltar para a capa">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/lexnextlab/simbolo.png" alt="" className="size-8" />
            <span className="hidden text-left sm:block">
              <span className="block text-xs text-white/60">Briefing</span>
              <span className="block max-w-56 truncate text-sm font-semibold">{data.client_name}</span>
            </span>
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="text-white/75 tabular-nums">
                {progress.answered} de {progress.total} respondidas
              </span>
              <SaveIndicator state={saveState} lastSaved={lastSaved} preview={preview} />
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-[#d5b170] transition-[width] duration-500" style={{ width: `${pct}%` }} />
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[15rem_1fr] lg:py-10">
        <nav aria-label="Etapas" className="lg:sticky lg:top-24 lg:self-start">
          <ol className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0">
            {sections.map((s, index) => {
              const Icon = SECTION_ICONS[s.icon] ?? FileText;
              const stats = progress.sections[index];
              const done = stats.total > 0 && stats.answered === stats.total;
              const active = index === step;
              return (
                <li key={s.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => goTo(index)}
                    aria-current={active ? "step" : undefined}
                    className={cn(
                      "flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm transition-colors",
                      active ? "bg-[#101f2e] font-semibold text-white" : "text-[#3f4c55] hover:bg-white"
                    )}
                  >
                    <Icon className={cn("size-4 shrink-0", active ? "text-[#d5b170]" : "text-[#a9803c]")} aria-hidden />
                    <span className="flex-1 whitespace-nowrap lg:whitespace-normal">{s.title}</span>
                    {done ? (
                      <Check className={cn("size-4", active ? "text-[#d5b170]" : "text-emerald-700")} aria-label="Completa" />
                    ) : (
                      <span className={cn("text-xs tabular-nums", active ? "text-white/70" : "text-[#8a959c]")}>
                        {stats.answered}/{stats.total}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
            <li className="shrink-0 lg:mt-2 lg:border-t lg:border-[#eadfcb] lg:pt-2">
              <button
                type="button"
                onClick={() => goTo(sections.length)}
                aria-current={isReview ? "step" : undefined}
                className={cn(
                  "flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm transition-colors",
                  isReview ? "bg-[#101f2e] font-semibold text-white" : "text-[#3f4c55] hover:bg-white"
                )}
              >
                <Send className={cn("size-4 shrink-0", isReview ? "text-[#d5b170]" : "text-[#a9803c]")} aria-hidden />
                <span className="flex-1 whitespace-nowrap">{submittedAt ? "Enviado" : "Revisar e enviar"}</span>
              </button>
            </li>
          </ol>
        </nav>

        <div className="min-w-0 space-y-6">
          {preview && (
            <p className="flex items-center gap-2 rounded-md border border-[#eadfcb] bg-white px-4 py-3 text-sm text-[#5d6a73]">
              <Eye className="size-4 text-[#a9803c]" aria-hidden />
              Prévia da equipe: o que você escrever aqui não é salvo.
            </p>
          )}
          {closed && (
            <p className="flex items-center gap-2 rounded-md border border-[#eadfcb] bg-white px-4 py-3 text-sm text-[#5d6a73]">
              <Lock className="size-4 text-[#a9803c]" aria-hidden />
              Este briefing foi encerrado pela equipe. As respostas ficam só para leitura.
            </p>
          )}

          <div className="flex items-start gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full border border-[#eadfcb] bg-white text-[#a9803c] shadow-[0_6px_20px_-12px_rgba(138,106,47,0.6)]">
              <SectionIcon className="size-6" aria-hidden />
            </span>
            <div className="min-w-0 space-y-1.5">
              <p className="text-sm font-medium text-[#8a6a2f]">{isReview ? "Última etapa" : `Etapa ${step + 1} de ${sections.length}`}</p>
              <h1 className="text-2xl leading-tight font-semibold sm:text-3xl">{section ? section.title : submittedAt ? "Briefing enviado" : "Revisar e enviar"}</h1>
              {section && <p className="max-w-3xl text-[15px] leading-7 text-[#3f4c55]">{section.intro}</p>}
            </div>
          </div>

          {section ? (
            <div className="space-y-4">
              {section.questions.map((question, index) => {
                const wide = question.type === "processos" || question.type === "modulos";
                return (
                  <section
                    key={question.id}
                    aria-labelledby={`q-${question.id}`}
                    className={cn("space-y-3", wide ? "" : "rounded-lg border border-[#eadfcb] bg-white p-5 sm:p-6")}
                  >
                    {!(wide && section.questions.length === 1) && (
                      <div className="space-y-1">
                        <h2 id={`q-${question.id}`} className="flex gap-2 text-base font-semibold sm:text-[17px]">
                          <span className="text-[#a9803c] tabular-nums">{index + 1}.</span>
                          {question.title}
                        </h2>
                        {question.help && <p className="text-sm leading-6 text-[#5d6a73]">{question.help}</p>}
                      </div>
                    )}
                    <QuestionField
                      question={question}
                      value={answers[question.id]}
                      onChange={(value) => setAnswer(question.id, value)}
                      disabled={readOnly}
                      token={token}
                      preview={preview}
                    />
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="space-y-5">
              {justSent || (submittedAt && !justSent && status === "respondido") ? (
                <div className="rounded-lg p-6 text-white sm:p-8" style={{ background: HERO_BG }}>
                  <CheckCircle2 className="size-10 text-[#d5b170]" aria-hidden />
                  <h2 className="mt-4 text-2xl font-semibold">{firstName ? `Recebemos, ${firstName}!` : "Recebemos o briefing!"}</h2>
                  <p className="mt-2 max-w-2xl text-[15px] leading-7 text-white/80">
                    Obrigado pelo tempo e pelo cuidado. A equipe do LexNext Lab vai ler tudo e volta a falar com você para os próximos passos.
                    Se lembrar de mais alguma coisa, é só abrir este mesmo link e ajustar: as mudanças chegam para a gente sozinhas.
                  </p>
                  {submittedAt && <p className="mt-4 text-sm text-white/60">Enviado {formatMoment(submittedAt)}.</p>}
                </div>
              ) : (
                <p className="max-w-3xl text-[15px] leading-7 text-[#3f4c55]">
                  Confira o que ficou em branco. Nada é obrigatório: se alguma pergunta não se aplica, pode enviar assim mesmo.
                </p>
              )}

              <ul className="divide-y divide-[#f1e9da] rounded-lg border border-[#eadfcb] bg-white">
                {sections.map((s, index) => {
                  const stats = progress.sections[index];
                  const pending = s.questions.filter((q) => !isAnswered(q, answers[q.id]));
                  return (
                    <li key={s.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold">{s.title}</p>
                        <p className="text-sm text-[#5d6a73]">
                          {pending.length === 0
                            ? "Tudo respondido"
                            : `Em branco: ${pending.map((q) => q.title.replace(/\?$/, "")).slice(0, 3).join("; ")}${pending.length > 3 ? ` e mais ${pending.length - 3}` : ""}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className={cn("text-sm tabular-nums", pending.length ? "text-[#8a959c]" : "font-semibold text-emerald-700")}>
                          {stats.answered}/{stats.total}
                        </span>
                        {pending.length > 0 && !readOnly && (
                          <button type="button" onClick={() => goTo(index)} className="min-h-10 rounded-md px-3 text-sm font-medium text-[#8a6a2f] hover:bg-[#f8f0e5]">
                            Completar
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {!readOnly && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => void submit()}
                    disabled={sending || preview}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-[#101f2e] px-6 text-[15px] font-semibold text-white transition-colors hover:bg-[#1b3446] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    {sending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Send className="size-4 text-[#d5b170]" aria-hidden />}
                    {submittedAt ? "Enviar de novo com os ajustes" : "Enviar briefing"}
                  </button>
                  {preview && <p className="text-sm text-[#5d6a73]">Na prévia o envio fica desligado.</p>}
                  {sendError && <p className="text-sm text-[#9f2d2d]">{sendError}</p>}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-[#eadfcb] pt-6">
            <button
              type="button"
              onClick={() => goTo(step - 1)}
              className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-[15px] font-medium text-[#3f4c55] hover:bg-white"
            >
              <ArrowLeft className="size-4" aria-hidden />
              {step === 0 ? "Capa" : "Etapa anterior"}
            </button>
            {!isReview && (
              <button
                type="button"
                onClick={() => goTo(step + 1)}
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[#101f2e] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[#1b3446]"
              >
                {step === sections.length - 1 ? "Revisar e enviar" : "Próxima etapa"}
                <ArrowRight className="size-4 text-[#d5b170]" aria-hidden />
              </button>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
