"use client";

import { useEffect, useState } from "react";
import { Briefcase, Cake, CalendarDays, Layers, Share2, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { EmployeeAvatar } from "@/components/ferias/employee-avatar";
import { CelebrationShare } from "@/components/inicio/celebration-share";
import { CelebrationSocial, GOLD, NAVY } from "@/components/inicio/celebration-social";
import type { CelebrationDetail } from "@/lib/inicio/celebrations";
import {
  fetchCelebration,
  postComment,
  removeComment,
  toggleCommentLike,
  toggleLike,
  togglePraise,
} from "@/lib/inicio/celebrations-client";
import { shortDate } from "@/lib/inicio/dates";
import type { HomeCelebration } from "@/lib/inicio/types";

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/** "Aniversário" ou "3 anos de casa". */
export function celebrationCaption(item: HomeCelebration): string {
  if (item.kind === "aniversario") return "Aniversário";
  return `${item.years ?? 0} ${plural(item.years ?? 0, "ano", "anos")} de casa`;
}

const dateOf = (item: HomeCelebration) => `${item.year}-${String(item.month).padStart(2, "0")}-${String(item.day).padStart(2, "0")}`;

/** "Hoje", "Amanhã", "Ontem", "Há 3 dias" ou "15 nov". */
export function celebrationWhen(item: HomeCelebration, today: string): string {
  if (item.inDays === 0) return "Hoje";
  if (item.inDays === 1) return "Amanhã";
  if (item.inDays === -1) return "Ontem";
  if (item.inDays < 0) return `Há ${-item.inDays} dias`;
  return shortDate(dateOf(item), today);
}

/** Selo do topo: "Aniversariante do dia", "5 anos de casa hoje", "Aniversário em 15 nov"… */
function badgeLabel(item: HomeCelebration, today: string): string {
  const when = celebrationWhen(item, today).toLowerCase();
  if (item.kind === "aniversario") {
    if (item.inDays === 0) return "Aniversariante do dia";
    return item.inDays > 0 ? `Aniversário ${item.inDays === 1 ? "amanhã" : `em ${when}`}` : `Fez aniversário ${when}`;
  }
  const caption = celebrationCaption(item);
  if (item.inDays === 0) return `${caption} hoje`;
  return item.inDays > 0 ? `${caption} ${item.inDays === 1 ? "amanhã" : `em ${when}`}` : `${caption} · ${when}`;
}

/** Fios dourados do canto do cabeçalho (decoração da peça). */
function GoldArcs() {
  return (
    <svg aria-hidden viewBox="0 0 420 200" className="pointer-events-none absolute right-0 top-0 hidden h-full w-[420px] sm:block" fill="none">
      <path d="M150 -20 C 230 60, 330 100, 440 96" stroke={GOLD} strokeOpacity="0.55" strokeWidth="1" />
      <path d="M190 -20 C 260 50, 345 84, 440 78" stroke={GOLD} strokeOpacity="0.4" strokeWidth="1" />
      <path d="M240 -20 C 290 36, 360 64, 440 58" stroke={GOLD} strokeOpacity="0.28" strokeWidth="1" />
      <path d="M300 220 C 340 170, 390 150, 440 150" stroke={GOLD} strokeOpacity="0.3" strokeWidth="1" />
    </svg>
  );
}

/** Cartão da comemoração para quem ainda não tem arte: mesma linguagem das peças de aniversário. */
function FallbackArt({ item, today }: { item: HomeCelebration; today: string }) {
  const firstName = item.name.split(" ")[0];
  const dateLabel = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${dateOf(item)}T12:00:00Z`));
  return (
    <div className="relative flex h-full min-h-[320px] flex-col justify-between overflow-hidden rounded-lg p-6 text-white" style={{ backgroundColor: NAVY }}>
      <svg aria-hidden viewBox="0 0 400 520" className="pointer-events-none absolute inset-0 h-full w-full" fill="none" preserveAspectRatio="none">
        <path d="M-20 420 C 120 380, 260 440, 420 330" stroke={GOLD} strokeOpacity="0.45" strokeWidth="1" />
        <path d="M-20 460 C 140 420, 280 480, 420 380" stroke={GOLD} strokeOpacity="0.3" strokeWidth="1" />
        <path d="M-20 60 C 60 20, 140 30, 200 -20" stroke={GOLD} strokeOpacity="0.3" strokeWidth="1" />
      </svg>
      <p className="relative text-xs font-semibold uppercase" style={{ color: GOLD }}>
        {item.kind === "aniversario" ? (item.inDays === 0 ? "Aniversariante do dia" : "Aniversário") : "Aniversário de empresa"}
      </p>
      <div className="relative flex flex-col items-start gap-5 sm:flex-row sm:items-center">
        <EmployeeAvatar
          name={item.name}
          avatarUrl={item.avatarUrl}
          className="h-28 w-28 rounded-lg ring-2 ring-offset-4 ring-offset-[#0D1E2E]"
          fallbackClassName="rounded-lg bg-[#16324a] text-3xl text-white"
        />
        <div>
          <p className="text-3xl font-semibold leading-tight">
            Parabéns,
            <span className="block" style={{ color: GOLD }}>
              {firstName}!
            </span>
          </p>
          <span className="mt-3 block h-px w-10" style={{ backgroundColor: GOLD }} />
          <p className="mt-3 max-w-[26ch] text-sm leading-relaxed text-white/85">
            {item.kind === "aniversario"
              ? "Que este novo ciclo seja repleto de realizações."
              : `${celebrationCaption(item)} fazendo parte do nosso time.`}
          </p>
        </div>
      </div>
      <p className="relative flex items-center gap-3 text-xs font-semibold uppercase text-white/90">
        <span className="h-px flex-1" style={{ backgroundColor: GOLD, opacity: 0.6 }} />
        <span className="rounded-full border px-3 py-1" style={{ borderColor: GOLD }}>
          {dateLabel}
          {item.inDays > 0 && item.year !== Number(today.slice(0, 4)) ? ` de ${item.year}` : ""}
        </span>
        <span className="h-px flex-1" style={{ backgroundColor: GOLD, opacity: 0.6 }} />
      </p>
    </div>
  );
}

/** A comemoração de uma pessoa: arte, parabéns, elogios e mensagens do time, em modal centralizado. */
export function CelebrationDialog({
  item,
  today,
  onClose,
  onChanged,
}: {
  item: HomeCelebration | null;
  today: string;
  onClose: () => void;
  /** Parabéns ou mensagem mudou: a tela inicial atualiza os números. */
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<CelebrationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  /** O mesmo modal troca entre a comemoração e o montador de post (sem empilhar outro modal). */
  const [view, setView] = useState<"celebration" | "share">("celebration");

  const targetKey = item ? `${item.id}:${item.kind}:${item.year}` : null;

  useEffect(() => {
    if (!item) return;
    let cancelled = false;
    fetchCelebration({ employeeId: item.id, kind: item.kind, year: item.year })
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        setError(null);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(failure instanceof Error ? failure.message : "Não foi possível carregar as felicitações.");
      });
    return () => {
      cancelled = true;
    };
    // `item` muda de identidade a cada atualização da tela; a chave diz se é outra comemoração.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, reload]);

  const close = () => {
    setDetail(null);
    setError(null);
    setView("celebration");
    onClose();
  };

  if (!item) return null;
  const target = { employeeId: item.id, kind: item.kind, year: item.year };
  const firstName = item.name.split(" ")[0];
  const changed = () => {
    onChanged();
    setReload((value) => value + 1);
  };

  return (
    <Dialog open onOpenChange={(next) => !next && close()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        {/* Cabeçalho da peça: quem é, quando e o selo da comemoração. */}
        <header className="relative shrink-0 overflow-hidden border-b border-[#ece4d3] bg-[linear-gradient(100deg,#ffffff_0%,#ffffff_55%,#fbf4e6_100%)] px-6 py-5">
          <GoldArcs />
          <div className="relative flex flex-wrap items-center gap-x-5 gap-y-4 pr-10">
            <EmployeeAvatar
              name={item.name}
              avatarUrl={item.avatarUrl}
              className="h-20 w-20 ring-2 ring-[#E1B16D] ring-offset-2 ring-offset-white sm:h-24 sm:w-24"
              fallbackClassName="bg-[#16324a] text-2xl text-white"
            />
            <div className="min-w-0 flex-1 basis-56">
              <DialogTitle className="truncate text-2xl font-semibold leading-tight text-[#0D1E2E]">{item.name}</DialogTitle>
              <DialogDescription className="mt-1 flex items-center gap-1.5 text-[15px] text-[#3b5560]">
                <Briefcase className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{item.position ?? item.department ?? "Bismarchi | Pires"}</span>
              </DialogDescription>
              <p className="mt-3 flex flex-wrap gap-2 text-sm">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-[#fbefd6] px-2.5 py-1 font-semibold text-[#7a5a1e]">
                  <CalendarDays className="size-4" aria-hidden />
                  {celebrationWhen(item, today)}
                </span>
                {item.department && (
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-[#eaf2f5] px-2.5 py-1 font-medium text-[#285f7a]">
                    <Layers className="size-4" aria-hidden />
                    Área: {item.department}
                  </span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full bg-[#f6dfae] px-4 py-2 text-sm font-semibold text-[#5c4210] shadow-[0_2px_10px_rgba(225,177,109,0.35)]">
                {item.kind === "aniversario" ? <Cake className="size-5" aria-hidden /> : <Trophy className="size-5" aria-hidden />}
                {badgeLabel(item, today)}
              </span>
              {detail?.canShare && view === "celebration" && (
                <Button className="rounded-full bg-[#12385a] hover:bg-[#0D1E2E]" onClick={() => setView("share")}>
                  <Share2 className="size-4" aria-hidden />
                  {detail.isOwn ? "Compartilhar nas redes" : "Montar post"}
                </Button>
              )}
            </div>
          </div>
        </header>

        {view === "share" && detail ? (
          <CelebrationShare item={item} detail={detail} onBack={() => setView("celebration")} />
        ) : (
        <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto bg-[#f7fafb] p-5 md:grid-cols-[5fr_6fr] md:overflow-hidden">
          {/* Arte da comemoração */}
          <div className="flex items-stretch md:min-h-0 md:overflow-hidden">
            {item.artUrl ? (
              <div className="flex w-full items-start justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.artUrl}
                  alt={`Arte de ${celebrationCaption(item).toLowerCase()} de ${item.name}`}
                  className="max-h-[60dvh] w-auto max-w-full rounded-lg object-contain md:max-h-full"
                />
              </div>
            ) : (
              <div className="w-full">
                <FallbackArt item={item} today={today} />
              </div>
            )}
          </div>

          {/* Parabéns, elogios e mensagens */}
          <CelebrationSocial
            detail={detail}
            loadError={error}
            target={firstName}
            fallbackMessageCount={item.comments}
            onChanged={changed}
            actions={{
              like: () => toggleLike(target),
              praise: (praise) => togglePraise(target, praise),
              comment: (body, mentions) => postComment(target, body, mentions),
              likeComment: (id) => toggleCommentLike(id),
              removeComment: (id) => removeComment(id),
            }}
            closedText={
              item.inDays > 0
                ? `Você poderá parabenizar, elogiar e escrever a partir de ${shortDate(dateOf(item), today)}.`
                : "O período para parabenizar terminou."
            }
          />
        </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
