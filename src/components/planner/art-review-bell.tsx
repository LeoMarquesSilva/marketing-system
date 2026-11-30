"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, ScanText } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { openErrors } from "@/lib/content-bank/art-review";
import type { MarketingRequest } from "@/lib/marketing-requests";
import { WORKFLOW_STAGES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { useArtReviews } from "./art-review-context";

function stageLabel(stage: string | null | undefined): string {
  return WORKFLOW_STAGES.find((item) => item.value === stage)?.label ?? "";
}

/** Aviso do Planner: artes em que o revisor achou erro ainda não resolvido. */
export function ArtReviewBell({ requests, onOpen }: { requests: MarketingRequest[]; onOpen: (request: MarketingRequest) => void }) {
  const { reviews } = useArtReviews();
  const [open, setOpen] = useState(false);
  const withErrors = useMemo(
    () =>
      requests
        .map((request) => ({ request, errors: openErrors(reviews[request.id]) }))
        .filter((entry) => entry.errors.length > 0)
        .sort((a, b) => b.errors.length - a.errors.length),
    [requests, reviews],
  );
  if (withErrors.length === 0) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 ring-1 ring-red-200 transition-colors hover:bg-red-100"
          aria-label={`${withErrors.length} ${withErrors.length === 1 ? "arte com erro" : "artes com erro"} apontadas pelo revisor`}
        >
          <ScanText className="h-3.5 w-3.5" aria-hidden />
          Revisão de artes
          <span className="rounded-full bg-red-600 px-1.5 text-white">{withErrors.length}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-[calc(100vw-2rem)] p-0">
        <div className="border-b border-slate-200 px-4 py-3">
          <p className="text-sm font-semibold text-slate-900">Revisão de artes</p>
          <p className="mt-0.5 text-xs text-slate-600">O revisor comparou a arte com o texto aprovado e achou o que corrigir.</p>
        </div>
        <ul className="max-h-[min(28rem,70vh)] divide-y divide-slate-100 overflow-y-auto">
          {withErrors.map(({ request, errors }) => (
            <li key={request.id}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpen(request);
                }}
                className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-sm font-medium text-slate-900">{request.title.replace(/^\s*not[íi]cia\s*:\s*/i, "")}</span>
                  <span className={cn("mt-0.5 block text-xs text-slate-500")}>
                    {errors.length} {errors.length === 1 ? "erro" : "erros"} · {request.requesting_area} · {stageLabel(request.workflow_stage)}
                  </span>
                  <span className="mt-1 line-clamp-2 block text-xs text-slate-600">
                    {errors[0].slide ? `Slide ${errors[0].slide}: ` : ""}
                    {errors[0].explicacao}
                  </span>
                </span>
                <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
