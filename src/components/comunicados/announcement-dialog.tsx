"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Heart, Loader2, MessageCircle, RefreshCw, Send, ShieldCheck } from "lucide-react";
import { InlineDelete } from "@/components/rh/form-controls";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import { commsCall } from "@/lib/comunicados/client";
import { isPendingAck } from "@/lib/comunicados/rules";
import type { AnnouncementView, CommsComment, FeedItem } from "@/lib/comunicados/types";
import { cn } from "@/lib/utils";
import {
  ArtImage,
  BodyText,
  CtaButton,
  FOCUS,
  INK,
  KindBadge,
  MUTED,
  PRIMARY,
  TagChip,
  formatDay,
  formatDayTime,
  useCtaNavigate,
  whenLabel,
} from "./comms-visuals";

/** O que muda na lista quando a pessoa lê, confirma, curte ou comenta. */
export type FeedPatch = Partial<Pick<FeedItem, "seen" | "acknowledged_at" | "likes" | "liked" | "comments">>;

/**
 * Leitura de um comunicado, em modal centralizado: arte inteira, texto, curtidas, comentários
 * (quando o comunicado abre) e "Li e estou ciente" na leitura obrigatória.
 */
export function AnnouncementDialog({
  id,
  onClose,
  onLeave,
  onChange,
}: {
  id: string;
  onClose: () => void;
  /** Saída pelo botão de ação: só fecha, sem mexer no endereço (senão atropela a navegação). */
  onLeave?: () => void;
  onChange?: (id: string, patch: FeedPatch) => void;
}) {
  const leave = onLeave ?? onClose;
  const [view, setView] = useState<AnnouncementView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"ack" | "like" | "comment" | null>(null);
  const [draft, setDraft] = useState("");
  const navigate = useCtaNavigate();

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    commsCall<AnnouncementView>(`/api/comunicados/${id}`)
      .then((data) => {
        if (cancelled) return;
        setView(data);
        onChange?.(id, { seen: true });
      })
      .catch((caught: Error) => !cancelled && setError(caught.message));
    return () => {
      cancelled = true;
    };
    // Só ao abrir (ou ao tentar de novo): o pai recria o callback a cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt]);

  async function acknowledge() {
    setBusy("ack");
    setError(null);
    try {
      const { acknowledged_at } = await commsCall<{ acknowledged_at: string }>(`/api/comunicados/${id}/ciente`, { method: "POST" });
      setView((current) => (current ? { ...current, acknowledged_at } : current));
      onChange?.(id, { acknowledged_at, seen: true });
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function like() {
    if (!view) return;
    setBusy("like");
    try {
      const result = await commsCall<{ liked: boolean; likes: number }>(`/api/comunicados/${id}/curtir`, { method: "POST" });
      setView({ ...view, ...result });
      onChange?.(id, result);
      // As fotos de quem curtiu vêm do servidor (a sua entra ou sai da lista).
      const fresh = await commsCall<AnnouncementView>(`/api/comunicados/${id}`).catch(() => null);
      if (fresh) setView((current) => (current ? { ...current, likers: fresh.likers, likes: fresh.likes, liked: fresh.liked } : current));
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function applyComments(list: CommsComment[]) {
    setView((current) => (current ? { ...current, comment_list: list, comments: list.length } : current));
    onChange?.(id, { comments: list.length });
  }

  async function comment() {
    if (!draft.trim()) return;
    setBusy("comment");
    setError(null);
    try {
      const { comments } = await commsCall<{ comments: CommsComment[] }>(`/api/comunicados/${id}/comentarios`, { method: "POST", body: { body: draft } });
      applyComments(comments);
      setDraft("");
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function removeComment(commentId: string) {
    try {
      const { comments } = await commsCall<{ comments: CommsComment[] }>(`/api/comunicados/${id}/comentarios?comentario=${commentId}`, { method: "DELETE" });
      applyComments(comments);
    } catch (caught) {
      setError((caught as Error).message);
    }
  }

  const pending = view ? isPendingAck(view) : false;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        {!view ? (
          // Altura parecida com a do comunicado aberto, para a janela não crescer de repente.
          <div className="grid min-h-[min(60dvh,520px)] place-items-center p-8" aria-live="polite">
            <DialogTitle className="sr-only">Comunicado</DialogTitle>
            <DialogDescription className="sr-only">{error ? "Não foi possível abrir o comunicado" : "Carregando o comunicado"}</DialogDescription>
            {error ? (
              <div className="flex flex-col items-center gap-3 text-center" role="alert">
                <p className="text-sm text-red-700">{error}</p>
                <Button
                  variant="outline"
                  onClick={() => {
                    setError(null);
                    setAttempt((value) => value + 1);
                  }}
                  className="h-10 rounded-xl"
                >
                  Tentar de novo
                </Button>
              </div>
            ) : (
              <Loader2 className="size-6 animate-spin text-[#1d7086]" aria-label="Carregando" />
            )}
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="space-y-4 px-6 pb-6 pt-5">
                <div className="flex flex-wrap items-center gap-2 pr-8">
                  <TagChip tag={view.tag} />
                  <KindBadge kind={view.kind} done={Boolean(view.acknowledged_at)} />
                </div>
                <div className="space-y-2">
                  <DialogTitle className={cn("text-xl font-semibold leading-snug", INK)}>{view.subject}</DialogTitle>
                  <DialogDescription asChild>
                    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-sm", MUTED)}>
                      {view.author && (
                        <span className="inline-flex items-center gap-2">
                          <PersonPhoto person={view.author} size="xs" />
                          {view.author.name}
                        </span>
                      )}
                      <span>{formatDayTime(view.published_at)}</span>
                      {view.content_updated_at && <span>Atualizado em {formatDayTime(view.content_updated_at)}</span>}
                      {view.expires_at && <span>{view.expired ? `Expirou em ${formatDay(view.expires_at)}` : `No mural até ${formatDay(view.expires_at)}`}</span>}
                    </div>
                  </DialogDescription>
                </div>
                {view.reconfirm_requested_at && isPendingAck(view) && (
                  <p className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    <RefreshCw className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden />
                    <span>
                      Este comunicado mudou em {formatDayTime(view.reconfirm_requested_at)}. Leia a nova versão e confirme de novo.
                    </span>
                  </p>
                )}
                <BodyText text={view.body} />
                {view.cta_label && view.cta_url && <CtaButton announcementId={view.id} label={view.cta_label} url={view.cta_url} onNavigate={leave} secondary={pending} />}
                {/* A arte vem inteira depois do título e do texto: as do Marketing são altas e escondiam o assunto. */}
                {view.image_url &&
                  (view.cta_label && view.cta_url ? (
                    <button
                      type="button"
                      onClick={() => {
                        leave();
                        navigate(view.id, view.cta_url as string);
                      }}
                      // Atalho de mouse e toque: o botão acima já é o caminho do teclado e do leitor de tela.
                      tabIndex={-1}
                      aria-hidden
                      className="block w-full rounded-xl transition-opacity hover:opacity-95"
                    >
                      <ArtImage url={view.image_url} width={view.image_width} height={view.image_height} alt={view.subject} mode="full" className="rounded-xl ring-1 ring-[#e1ebee]" />
                    </button>
                  ) : (
                    <ArtImage url={view.image_url} width={view.image_width} height={view.image_height} alt={view.subject} mode="full" className="rounded-xl ring-1 ring-[#e1ebee]" />
                  ))}

                <div className="flex flex-wrap items-center gap-3 border-t border-[#eef3f5] pt-4">
                  <button
                    type="button"
                    onClick={like}
                    disabled={busy === "like"}
                    aria-pressed={view.liked}
                    className={cn(
                      "inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-sm font-semibold ring-1 transition-colors disabled:opacity-60",
                      FOCUS,
                      view.liked ? "bg-rose-50 text-rose-700 ring-rose-200" : "bg-white text-[#3b5560] ring-[#d5e3e7] hover:bg-[#f7fbfc]",
                    )}
                  >
                    <Heart className={cn("size-4", view.liked && "fill-current")} aria-hidden />
                    {view.liked ? "Curtiu" : "Curtir"}
                    {view.likes > 0 && <span className="tabular-nums opacity-80">{view.likes}</span>}
                  </button>
                  {view.likers.length > 0 && (
                    <span className="flex items-center gap-2">
                      <span className="flex -space-x-2">
                        {view.likers.slice(0, 6).map((person) => (
                          <PersonPhoto key={person.id} person={person} size="xs" className="ring-2 ring-white" />
                        ))}
                      </span>
                      <span className={cn("text-xs", MUTED)}>
                        {view.likers[0].name}
                        {view.likes > 1 ? ` e mais ${view.likes - 1}` : ""}
                      </span>
                    </span>
                  )}
                  {view.comments_enabled && (
                    <span className={cn("ml-auto inline-flex items-center gap-1.5 text-sm", MUTED)}>
                      <MessageCircle className="size-4" aria-hidden />
                      {view.comments === 1 ? "1 comentário" : `${view.comments} comentários`}
                    </span>
                  )}
                </div>

                {view.comments_enabled && (
                  <section className="space-y-3" aria-label="Comentários">
                    {view.comment_list.map((item) => (
                      <div key={item.id} className="flex gap-3">
                        <PersonPhoto person={item.author} size="sm" className="mt-0.5" />
                        <div className="min-w-0 flex-1 rounded-xl bg-[#f6f9fa] px-3.5 py-2.5">
                          <p className="flex flex-wrap items-center gap-x-2 text-xs">
                            <span className={cn("font-semibold", INK)}>{item.author?.name ?? "Colaborador"}</span>
                            <span className={MUTED}>{whenLabel(item.created_at)}</span>
                            {item.can_delete && (
                              <span className="ml-auto">
                                <InlineDelete label="Apagar comentário" question="Apagar?" onConfirm={() => removeComment(item.id)} />
                              </span>
                            )}
                          </p>
                          <p className={cn("mt-1 whitespace-pre-line break-words text-sm leading-6", INK)}>{item.body}</p>
                        </div>
                      </div>
                    ))}
                    <div className="flex items-end gap-2">
                      <Textarea
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        placeholder="Escreva um comentário"
                        maxLength={2000}
                        className="min-h-11 flex-1 resize-none rounded-xl border-[#dce6e9] text-sm"
                        aria-label="Escrever comentário"
                      />
                      <Button onClick={comment} disabled={!draft.trim() || busy === "comment"} className={cn("h-11 rounded-xl", PRIMARY)} aria-label="Enviar comentário">
                        {busy === "comment" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
                      </Button>
                    </div>
                  </section>
                )}
                {error && <p className="text-sm text-red-700">{error}</p>}
              </div>
            </div>

            {view.kind === "obrigatorio" && view.is_recipient && (
              <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e6eef0] bg-[#fbfdfd] px-6 py-4">
                {pending ? (
                  <>
                    <p className={cn("flex min-w-0 flex-1 basis-56 items-center gap-2 text-sm", MUTED)}>
                      <ShieldCheck className="size-4 shrink-0 text-amber-700" aria-hidden />
                      Leitura obrigatória: confirme depois de ler.
                    </p>
                    <Button onClick={acknowledge} disabled={busy === "ack"} className={cn("ml-auto h-10 rounded-xl", PRIMARY)}>
                      {busy === "ack" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
                      Li e estou ciente
                    </Button>
                  </>
                ) : (
                  <p className="flex items-center gap-2 text-sm text-emerald-700">
                    <CheckCircle2 className="size-4" aria-hidden />
                    {view.acknowledged_at ? `Você confirmou a leitura em ${formatDayTime(view.acknowledged_at)}.` : "Este comunicado já saiu do ar."}
                  </p>
                )}
              </footer>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
