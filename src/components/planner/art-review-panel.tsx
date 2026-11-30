"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  EyeOff,
  Loader2,
  RefreshCw,
  RotateCcw,
  ScanText,
  Send,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ISSUE_KINDS, artReviewBadge, type ArtIssue, type ArtReview } from "@/lib/content-bank/art-review";
import { requestAdjustment, reviewArtNow, setIssueState } from "@/lib/content-bank/art-review-client";
import { fetchRequestFiles, signRequestFileUrls } from "@/lib/request-files/client";
import { cn } from "@/lib/utils";
import { useArtReview, useArtReviews } from "./art-review-context";

const REFERENCE_LABEL = {
  word: "comparado com o Word do post",
  estudio: "comparado com o texto das telas do card",
  nenhuma: "sem texto de referência: só ortografia e gramática",
} as const;

const BADGE_TONE = {
  erro: "bg-red-50 text-red-800 ring-red-200",
  ok: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  neutro: "bg-slate-100 text-slate-700 ring-slate-200",
} as const;

export function ArtReviewChip({ review, className }: { review: ArtReview | null; className?: string }) {
  const badge = artReviewBadge(review);
  if (!badge) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1", BADGE_TONE[badge.tone], className)}>
      {review?.status === "revisando" ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
      ) : badge.tone === "erro" ? (
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
      ) : badge.tone === "ok" ? (
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
      ) : (
        <ScanText className="h-3.5 w-3.5" aria-hidden />
      )}
      {badge.label}
    </span>
  );
}

/** Miniaturas dos slides (ordem do card) para mostrar onde está cada erro. */
function useSlideThumbs(requestId: string): string[] {
  const [thumbs, setThumbs] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    fetchRequestFiles(requestId)
      .then(async (files) => {
        const images = files.filter((file) => file.contentType?.startsWith("image/"));
        const urls = await signRequestFileUrls(images.map((file) => file.storagePath));
        if (active) setThumbs(images.map((file) => urls[file.storagePath]).filter(Boolean));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [requestId]);
  return thumbs;
}

function IssueRow({
  issue,
  thumb,
  selected,
  onToggle,
  onIgnore,
  onReopen,
  busy,
}: {
  issue: ArtIssue;
  thumb: string | undefined;
  selected: boolean;
  onToggle?: () => void;
  onIgnore?: () => void;
  onReopen?: () => void;
  busy: boolean;
}) {
  const open = issue.estado === "aberto";
  return (
    <li className={cn("flex gap-3 rounded-md border p-3", selected ? "border-[#347796]/40 bg-[#f7fbfc]" : "border-[#eef4f5] bg-white")}>
      <span className="relative block w-12 shrink-0 overflow-hidden rounded bg-slate-100" style={{ aspectRatio: "4 / 5" }}>
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
        ) : null}
        <span className="absolute bottom-0.5 left-0.5 rounded bg-[#04202f]/80 px-1 text-xs font-semibold text-white">{issue.slide ?? "·"}</span>
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-700">{issue.slide ? `Slide ${issue.slide}` : "Post todo"}</span>
          <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", issue.gravidade === "corrigir" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-800")}>
            {ISSUE_KINDS[issue.tipo] ?? "Ajuste"}
          </span>
          {issue.repetido ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-900">Pedido antes, ainda na arte</span> : null}
          {issue.estado === "pedido" ? (
            <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", issue.corrigido ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700")}>
              {issue.corrigido ? "Corrigido na arte nova" : "Pedido à designer"}
            </span>
          ) : null}
        </div>
        <p className="text-sm text-slate-800">{issue.explicacao}</p>
        <p className="text-xs text-slate-600">
          <span className="font-medium text-red-700">Está: </span>
          {issue.esta.replace(/^[\s—–-]*$/, "").trim() || <span className="italic">não aparece na arte</span>}
        </p>
        {issue.deveria ? (
          <p className="text-xs text-slate-600">
            <span className="font-medium text-emerald-700">Deve ficar: </span>
            {issue.deveria}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        {open && onToggle ? (
          <button
            type="button"
            aria-pressed={selected}
            disabled={busy}
            onClick={onToggle}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors",
              selected ? "border-[#347796] bg-[#347796] text-white" : "border-[#dce9eb] bg-white text-slate-700 hover:bg-[#47cdd0]/10",
            )}
          >
            {selected ? <Check className="h-3.5 w-3.5" aria-hidden /> : null}
            {selected ? "No pedido" : "Incluir"}
          </button>
        ) : null}
        {open && onIgnore ? (
          <button type="button" disabled={busy} onClick={onIgnore} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
            <EyeOff className="h-3.5 w-3.5" aria-hidden />
            Ignorar
          </button>
        ) : null}
        {issue.estado === "ignorado" && onReopen ? (
          <button type="button" disabled={busy} onClick={onReopen} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            Reabrir
          </button>
        ) : null}
      </div>
    </li>
  );
}

/**
 * Revisão da arte no detalhe do card e do banco: cada erro com o slide, como está e
 * como deve ficar; "Pedir ajuste" vira pedido de alteração para a designer.
 */
export function ArtReviewPanel({ requestId, hasArt = true }: { requestId: string; hasArt?: boolean }) {
  const fromContext = useArtReview(requestId);
  const { reload } = useArtReviews();
  const [local, setLocal] = useState<ArtReview | null>(null);
  const review = local && (!fromContext || local.updatedAt >= fromContext.updatedAt) ? local : fromContext;
  const thumbs = useSlideThumbs(requestId);
  const [busy, setBusy] = useState<"revisar" | "ajuste" | "estado" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [included, setIncluded] = useState<Set<string>>(new Set());

  const issues = useMemo(() => review?.issues ?? [], [review]);
  const open = issues.filter((issue) => issue.estado === "aberto");
  const errors = open.filter((issue) => issue.gravidade === "corrigir");
  const suggestions = open.filter((issue) => issue.gravidade === "sugestao");
  const requested = issues.filter((issue) => issue.estado === "pedido");
  const ignored = issues.filter((issue) => issue.estado === "ignorado");
  // No pedido: os erros (menos os que a pessoa tirou) e as sugestões que ela incluiu.
  const isSelected = (issue: ArtIssue) => (issue.gravidade === "corrigir" ? !excluded.has(issue.id) : included.has(issue.id));
  const selected = open.filter(isSelected);

  const toggle = (issue: ArtIssue) => {
    const update = (set: Set<string>) => {
      const next = new Set(set);
      if (next.has(issue.id)) next.delete(issue.id);
      else next.add(issue.id);
      return next;
    };
    if (issue.gravidade === "corrigir") setExcluded(update);
    else setIncluded(update);
  };

  const run = async (kind: "revisar" | "ajuste" | "estado", action: () => Promise<ArtReview | null>, message?: string) => {
    setBusy(kind);
    setError(null);
    setDone(null);
    try {
      const next = await action();
      if (next) setLocal(next);
      if (message) setDone(message);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível falar com o revisor.");
    } finally {
      setBusy(null);
    }
  };

  const reviewing = review?.status === "revisando" || busy === "revisar";

  return (
    <section aria-label="Revisão da arte" className="space-y-3 rounded-lg border border-[#dce9eb] bg-white p-4 dark:border-white/10 dark:bg-white/5">
      <div className="flex flex-wrap items-center gap-2">
        <ScanText className="h-4 w-4 text-[#347796]" aria-hidden />
        <p className="text-sm font-semibold text-slate-900 dark:text-white">Revisão da arte</p>
        <ArtReviewChip review={review} />
        {review?.reference ? <span className="text-xs text-slate-500">{REFERENCE_LABEL[review.reference]}</span> : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="ml-auto"
          disabled={Boolean(busy) || reviewing || !hasArt}
          onClick={() => void run("revisar", () => reviewArtNow(requestId, true))}
        >
          {reviewing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
          {review ? "Revisar de novo" : "Revisar agora"}
        </Button>
      </div>

      {!hasArt && !review ? <p className="text-sm text-slate-600">Suba a arte no card para o revisor conferir com o texto aprovado.</p> : null}
      {reviewing ? (
        <p className="flex items-center gap-2 rounded-md bg-[#f7fbfc] px-3 py-2 text-sm text-slate-700">
          <Loader2 className="h-4 w-4 animate-spin text-[#347796]" aria-hidden />
          Lendo cada slide e comparando com o texto aprovado…
        </p>
      ) : null}
      {review?.status === "falhou" && !reviewing ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {review.error ?? "A revisão falhou."}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      {done ? (
        <p className="flex items-center gap-2 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900 ring-1 ring-emerald-200">
          <CheckCircle2 className="h-4 w-4" aria-hidden />
          {done}
        </p>
      ) : null}

      {review && !reviewing && review.status !== "falhou" && open.length === 0 && requested.every((issue) => issue.corrigido) ? (
        <p className="flex items-center gap-2 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4" aria-hidden />
          {review.summary ?? "A arte confere com o texto aprovado."}
        </p>
      ) : null}

      {errors.length > 0 ? (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-red-800">Para corrigir ({errors.length})</p>
          <ul className="space-y-2">
            {errors.map((issue) => (
              <IssueRow
                key={issue.id}
                issue={issue}
                thumb={issue.slide ? thumbs[issue.slide - 1] : undefined}
                selected={isSelected(issue)}
                onToggle={() => toggle(issue)}
                onIgnore={() => void run("estado", () => setIssueState(requestId, issue.id, "ignorado"))}
                busy={Boolean(busy)}
              />
            ))}
          </ul>
        </div>
      ) : null}

      {suggestions.length > 0 ? (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Sugestões ({suggestions.length})</p>
          <ul className="space-y-2">
            {suggestions.map((issue) => (
              <IssueRow
                key={issue.id}
                issue={issue}
                thumb={issue.slide ? thumbs[issue.slide - 1] : undefined}
                selected={isSelected(issue)}
                onToggle={() => toggle(issue)}
                onIgnore={() => void run("estado", () => setIssueState(requestId, issue.id, "ignorado"))}
                busy={Boolean(busy)}
              />
            ))}
          </ul>
        </div>
      ) : null}

      {open.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-[#eef4f5] pt-3">
          <Button
            type="button"
            size="sm"
            disabled={Boolean(busy) || selected.length === 0}
            onClick={() =>
              void run(
                "ajuste",
                () => requestAdjustment(requestId, selected.map((issue) => issue.id)),
                "Pedido enviado: o card foi para Ajustes solicitados com o texto de cada ponto.",
              )
            }
            className="bg-[#347796] text-white hover:bg-[#285f7a]"
          >
            {busy === "ajuste" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
            Pedir ajuste à designer ({selected.length})
          </Button>
          <p className="text-xs text-slate-500">Vira pedido de alteração no card e ele vai para &quot;Ajustes solicitados&quot;.</p>
        </div>
      ) : null}

      {requested.length > 0 ? (
        <details className="group">
          <summary className="cursor-pointer text-xs font-medium text-slate-600">Pedidos à designer ({requested.length})</summary>
          <ul className="mt-2 space-y-2">
            {requested.map((issue) => (
              <IssueRow key={issue.id} issue={issue} thumb={issue.slide ? thumbs[issue.slide - 1] : undefined} selected={false} busy={Boolean(busy)} />
            ))}
          </ul>
        </details>
      ) : null}

      {ignored.length > 0 ? (
        <details>
          <summary className="cursor-pointer text-xs font-medium text-slate-600">Ignorados ({ignored.length})</summary>
          <ul className="mt-2 space-y-2">
            {ignored.map((issue) => (
              <IssueRow
                key={issue.id}
                issue={issue}
                thumb={issue.slide ? thumbs[issue.slide - 1] : undefined}
                selected={false}
                onReopen={() => void run("estado", () => setIssueState(requestId, issue.id, "aberto"))}
                busy={Boolean(busy)}
              />
            ))}
          </ul>
        </details>
      ) : null}

      {review?.reviewedAt ? (
        <p className="flex items-center gap-1 text-xs text-slate-500">
          <Sparkles className="h-3.5 w-3.5" aria-hidden />
          Revisado pela IA em {format(new Date(review.reviewedAt), "dd/MM 'às' HH:mm")}
          {review.slides ? ` · ${review.slides} slides lidos` : ""}
        </p>
      ) : null}
    </section>
  );
}
