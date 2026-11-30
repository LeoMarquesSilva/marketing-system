"use client";

import { useEffect, useState } from "react";
import { Briefcase, CalendarDays, Loader2, PencilLine, Trash2 } from "lucide-react";
import { BodyText } from "@/components/comunicados/comms-visuals";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { CelebrationSocial } from "@/components/inicio/celebration-social";
import { celebCall, commentPost, fetchPost, likeComment, likePost, praisePost, removeComment } from "@/lib/celebracoes/client";
import { audienceText } from "@/lib/celebracoes/rules";
import type { MuralItem, PostDetail } from "@/lib/celebracoes/types";
import { CivilChips, DateFallback, FacePile, INK, MUTED, MilestoneMark, PersonFace, TypeBadge, dateCaption } from "./celeb-visuals";

const DATE_TIME = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const firstName = (name: string) => name.split(" ")[0] ?? name;

/** Título da celebração: "Ana celebrou com Bruno e Carla", "Bruno chegou ao time"… */
export function postTitle(item: MuralItem): string {
  const person = item.celebrated[0];
  if (item.type === "boas_vindas") return person ? `${person.name} chegou ao time` : "Boas-vindas";
  if (item.type === "aniversario" || item.type === "empresa") return person ? `${person.name} · ${dateCaption(item)}` : dateCaption(item);
  if (item.type === "reconhecimento") return `${item.author?.name ?? "Alguém"} reconheceu ${person?.name ?? "um colega"}`;
  const who = item.author?.name ?? (item.source === "feedz" ? "Ex-colaborador(a)" : "Pessoas e Cultura");
  if (item.audience === "todos" && !item.celebrated.length) return item.topic === "aviso" ? `${who} publicou um aviso` : `${who} celebrou com todos`;
  return `${who} ${item.topic === "aviso" ? "publicou para" : "celebrou com"} ${audienceText(item)}`;
}

/** Post do mural (conquista, aviso, celebração e boas-vindas) em modal centralizado. */
export function PostDialog({
  item,
  onClose,
  onChanged,
  onEdit,
  onDeleted,
}: {
  item: MuralItem | null;
  onClose: () => void;
  /** Curtida, elogio ou mensagem mudou: o mural atualiza os números. */
  onChanged: () => void;
  onEdit: (item: MuralItem) => void;
  onDeleted: (message: string) => void;
}) {
  const [detail, setDetail] = useState<PostDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const id = item?.id ?? null;

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    fetchPost(id)
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        setError(null);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(failure instanceof Error ? failure.message : "Não foi possível abrir a celebração.");
      });
    return () => {
      cancelled = true;
    };
  }, [id, reload]);

  if (!item) return null;
  const view = detail?.item ?? item;
  const lead = view.type === "boas_vindas" ? view.celebrated[0] : view.author;
  const single = view.celebrated.length === 1 ? firstName(view.celebrated[0].name) : "";
  const close = () => {
    setDetail(null);
    setError(null);
    setConfirming(false);
    onClose();
  };
  const changed = () => {
    onChanged();
    setReload((value) => value + 1);
  };
  const remove = async () => {
    setDeleting(true);
    try {
      await celebCall(`/api/celebracoes/${view.id}`, { method: "DELETE" });
      setDetail(null);
      onDeleted("Celebração apagada do mural.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível apagar.");
      setConfirming(false);
    } finally {
      setDeleting(false);
    }
  };

  // shrink-0: na coluna rolável a imagem fica inteira (sem isso o flex a espremia e cortava a arte alta).
  const media = view.imageUrl ? (
    <div className="shrink-0 overflow-hidden rounded-xl">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={view.imageUrl} alt={view.type === "post" ? "Foto da celebração" : `Arte de ${dateCaption(view).toLowerCase()}`} className="block h-auto w-full" />
    </div>
  ) : view.type === "boas_vindas" ? (
    <DateFallback item={view} />
  ) : null;

  return (
    <Dialog open onOpenChange={(next) => !next && close()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <header className="shrink-0 border-b border-[#e6eef0] bg-white px-6 py-5 pr-14">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            {lead ? <PersonFace person={lead} size="lg" /> : null}
            <div className="min-w-0 flex-1 basis-64">
              <DialogTitle className={`text-xl font-semibold leading-snug ${INK}`}>{postTitle(view)}</DialogTitle>
              <DialogDescription className={`mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm ${MUTED}`}>
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="size-4" aria-hidden />
                  {DATE_TIME.format(new Date(view.publishAt)).replace(",", " às")}
                </span>
                {view.type === "boas_vindas" && lead?.position && (
                  <span className="inline-flex items-center gap-1.5">
                    <Briefcase className="size-4" aria-hidden />
                    {lead.position}
                    {lead.department ? ` · ${lead.department}` : ""}
                  </span>
                )}
                {view.source === "feedz" && <span>Veio do Feedz</span>}
              </DialogDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <TypeBadge item={view} />
              {view.type === "empresa" && <MilestoneMark years={view.years} />}
              {view.type === "post" && view.celebrated.length > 1 && <FacePile people={view.celebrated} />}
            </div>
          </div>
          {(view.canEdit || view.canDelete) && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {confirming ? (
                <>
                  <span className={`text-sm ${INK}`}>Apagar esta celebração do mural?</span>
                  <Button variant="ghost" className="h-10" onClick={() => setConfirming(false)} disabled={deleting}>
                    Voltar
                  </Button>
                  <Button variant="destructive" className="h-10 rounded-xl" onClick={remove} disabled={deleting}>
                    {deleting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
                    Apagar
                  </Button>
                </>
              ) : (
                <>
                  {view.canEdit && (
                    <Button variant="outline" className="h-10 rounded-xl" onClick={() => onEdit(view)}>
                      <PencilLine className="size-4" aria-hidden />
                      Editar
                    </Button>
                  )}
                  {view.canDelete && (
                    <Button variant="ghost" className="h-10 text-[#8a3b3b] hover:bg-red-50 hover:text-red-700" onClick={() => setConfirming(true)}>
                      <Trash2 className="size-4" aria-hidden />
                      Apagar
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
        </header>

        <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto bg-[#f7fafb] p-5 md:grid-cols-[6fr_5fr] md:overflow-hidden">
          <div className="flex min-w-0 flex-col gap-4 md:min-h-0 md:overflow-y-auto md:pr-1">
            {view.body && (
              <div className="rounded-xl border border-[#e3ecee] bg-white px-5 py-4">
                <BodyText text={view.body} />
              </div>
            )}
            {view.civilValues.length > 0 && <CivilChips values={view.civilValues} />}
            {media}
          </div>
          <CelebrationSocial
            detail={detail}
            loadError={error}
            target={single}
            showPraises={view.type !== "post" || view.topic !== "aviso"}
            likeLabels={
              view.type === "boas_vindas"
                ? { idle: "Dar boas-vindas", done: "Você deu boas-vindas" }
                : view.type === "post"
                  ? { idle: "Curtir", done: "Você curtiu" }
                  : { idle: "Parabenizar", done: "Você parabenizou" }
            }
            likedVerbs={
              view.type === "boas_vindas"
                ? { one: "deu boas-vindas", many: "deram boas-vindas", first: "Seja a primeira pessoa a dar boas-vindas" }
                : view.type === "post"
                  ? { one: "curtiu", many: "curtiram", first: "Seja a primeira pessoa a curtir" }
                  : undefined
            }
            praiseQuestion={view.type === "post" && view.topic === "conquista" ? "Que valor esta conquista mostra?" : "Que valor você reconhece aqui?"}
            fallbackMessageCount={view.comments}
            onChanged={changed}
            actions={{
              like: () => likePost(view.id),
              praise: (praise) => praisePost(view.id, praise),
              comment: (body, mentions) => commentPost(view.id, body, mentions),
              likeComment: (commentId) => likeComment(commentId),
              removeComment: (commentId) => removeComment(commentId),
            }}
            closedText={view.type === "post" ? "Esta celebração ainda não foi publicada." : "O período para felicitar terminou."}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
