"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Heart, Megaphone, MessageCircle, MousePointerClick, Plus, Search, ShieldCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { FilterMenu } from "@/components/ui/filter-menu";
import { ChoiceChips } from "@/components/rh/form-controls";
import { PersonPhoto } from "@/components/rh/pdi/pdi-visuals";
import { bodyToPlain, isPendingAck } from "@/lib/comunicados/rules";
import type { FeedItem, FeedResponse } from "@/lib/comunicados/types";
import { searchKey } from "@/lib/rh/registration/combo-search";
import { cn } from "@/lib/utils";
import { AnnouncementDialog, type FeedPatch } from "./announcement-dialog";
import { Pager, usePagination } from "./comms-pager";
import { ArtImage, CARD, FOCUS, INK, KindBadge, MUTED, PRIMARY, TagChip, TextCover, UnreadDot, whenLabel } from "./comms-visuals";

type View = "todos" | "nao_lidos" | "obrigatorios";

/** Cartões por página: o histórico do Feedz sozinho são 81 cartazes (4 linhas de 3 no computador). */
const PAGE = 12;

export function AnnouncementCard({ item, onOpen }: { item: FeedItem; onOpen: () => void }) {
  const pending = isPendingAck(item);
  // Nome curto para o leitor de tela; o resto do cartão é visual.
  const name = [item.subject, pending ? "leitura obrigatória, falta confirmar" : null, !item.seen ? "não lido" : null, whenLabel(item.published_at)]
    .filter(Boolean)
    .join(", ");
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={name}
      className={cn(
        CARD,
        "group flex w-full flex-col overflow-hidden text-left transition-shadow hover:shadow-[0_12px_28px_-16px_rgba(4,32,47,0.35)]",
        FOCUS,
        pending && "border-amber-200 shadow-[0_0_0_1px_#fde68a]",
      )}
    >
      {item.image_url ? (
        <ArtImage url={item.image_url} width={item.image_width} height={item.image_height} alt="" />
      ) : (
        <TextCover excerpt={item.excerpt} kind={item.kind} className="aspect-[16/9]" />
      )}
      <span className="flex flex-1 flex-col gap-2 p-4">
        <span className="flex flex-wrap items-center gap-1.5">
          <TagChip tag={item.tag} />
          <KindBadge kind={item.kind} done={item.kind === "obrigatorio" && Boolean(item.acknowledged_at)} />
        </span>
        <span className="flex items-start gap-2">
          <span className={cn("line-clamp-2 flex-1 font-semibold leading-snug", INK)}>{item.subject}</span>
          {!item.seen && <UnreadDot className="mt-1.5" />}
        </span>
        {item.image_url && item.excerpt && <span className={cn("line-clamp-2 text-sm leading-6", MUTED)}>{item.excerpt}</span>}
        {item.cta_label && (
          // Só indica que há um botão lá dentro; com cara de link, parecia que o cartão levava direto ao destino.
          <span className="inline-flex max-w-full items-center gap-1.5 self-start rounded-md bg-[#f1f7f8] px-2 py-1 text-xs font-medium text-[#3b5560]">
            <MousePointerClick className="size-3.5 shrink-0 text-[#3e84a8]" aria-hidden />
            <span className="truncate">{item.cta_label}</span>
          </span>
        )}
        <span className={cn("mt-auto flex items-center gap-2 pt-1 text-xs", MUTED)}>
          {item.author && <PersonPhoto person={item.author} size="xs" />}
          <span className="min-w-0 flex-1 truncate">
            {item.author ? `${item.author.name} · ` : ""}
            {whenLabel(item.published_at)}
          </span>
          {item.likes > 0 && (
            <span className={cn("inline-flex items-center gap-1 tabular-nums", item.liked && "text-rose-600")}>
              <Heart className={cn("size-3.5", item.liked && "fill-current")} aria-hidden />
              {item.likes}
            </span>
          )}
          {item.comments > 0 && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <MessageCircle className="size-3.5" aria-hidden />
              {item.comments}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

export function ComunicadosClient({ initial }: { initial: FeedResponse }) {
  const router = useRouter();
  const params = useSearchParams();
  const [items, setItems] = useState(initial.items);
  const [view, setView] = useState<View>("todos");
  const [tags, setTags] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(params.get("c"));

  // Link do sino e do e-mail: /comunicados?c=<id> abre direto (também quando já está na página).
  const linkId = params.get("c");
  const [lastLink, setLastLink] = useState(linkId);
  if (linkId !== lastLink) {
    setLastLink(linkId);
    if (linkId) setOpen(linkId);
  }

  const close = () => {
    setOpen(null);
    if (params.get("c")) router.replace("/comunicados", { scroll: false });
  };

  const patch = useCallback((id: string, change: FeedPatch) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...change } : item)));
  }, []);

  const pending = items.filter(isPendingAck);
  const unread = items.filter((item) => !item.seen);
  const term = searchKey(query);
  const base = items.filter((item) => {
    if (view === "nao_lidos" && item.seen) return false;
    if (view === "obrigatorios" && item.kind !== "obrigatorio") return false;
    if (term && !searchKey(`${item.subject} ${bodyToPlain(item.body)} ${item.tag?.name ?? ""}`).includes(term)) return false;
    return true;
  });
  const visible = tags.length ? base.filter((item) => item.tag && tags.includes(item.tag.id)) : base;
  // Sem useMemo: o React Compiler já memoiza (e reclamava da lista base, recalculada a cada render).
  const tagOptions = initial.tags
    .map((tag) => ({ value: tag.id, label: tag.name, count: base.filter((item) => item.tag?.id === tag.id).length }))
    .filter((option) => option.count > 0 || tags.includes(option.value));

  // Filtro novo volta para a página 1.
  const paging = usePagination(visible, PAGE, `${view}|${tags.join(",")}|${term}`);
  const listTop = useRef<HTMLDivElement>(null);

  return (
    <div className="space-y-5">
      {/* O título já está no cabeçalho do sistema: aqui só busca e ação, para o primeiro comunicado aparecer logo. */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 basis-60">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7b929c]" aria-hidden />
          <Input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
            placeholder="Buscar nos comunicados"
            className="h-11 rounded-xl pl-9"
            aria-label="Buscar nos comunicados"
          />
        </div>
        {initial.can_publish && (
          <Link href="/rh/comunicados?novo=1" className={cn("inline-flex h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold", PRIMARY, FOCUS)}>
            <Plus className="size-4" aria-hidden />
            Novo comunicado
          </Link>
        )}
      </div>

      {pending.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen(pending[0].id)}
          className={cn("flex w-full items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-left", FOCUS)}
        >
          <ShieldCheck className="size-5 shrink-0 text-amber-700" aria-hidden />
          <span className="min-w-0 flex-1 text-sm text-amber-900">
            <span className="font-semibold">
              {pending.length === 1 ? "1 comunicado espera sua confirmação de leitura" : `${pending.length} comunicados esperam sua confirmação de leitura`}
            </span>
            <span className="block truncate text-amber-800">{pending[0].subject}</span>
          </span>
          <span className="shrink-0 text-sm font-semibold text-amber-900">Ler agora</span>
        </button>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <ChoiceChips
          label="Mostrar"
          value={view}
          onChange={(next) => {
            setView(next);
          }}
          options={[
            { value: "todos", label: "Todos", count: items.length },
            { value: "nao_lidos", label: "Não lidos", count: unread.length },
            { value: "obrigatorios", label: "Leitura obrigatória", count: items.filter((item) => item.kind === "obrigatorio").length },
          ]}
        />
        {tagOptions.length > 0 && (
          <FilterMenu
            label="Etiqueta"
            options={tagOptions}
            selected={tags}
            onToggle={(value) => setTags((current) => (current.includes(value) ? current.filter((item) => item !== value) : [...current, value]))}
            onClear={() => setTags([])}
          />
        )}
      </div>

      {visible.length ? (
        <>
          <div ref={listTop} className="grid scroll-mt-36 items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {paging.items.map((item) => (
              <AnnouncementCard key={item.id} item={item} onOpen={() => setOpen(item.id)} />
            ))}
          </div>
          <Pager
            page={paging.page}
            pageCount={paging.pageCount}
            total={paging.total}
            size={paging.size}
            noun={paging.total === 1 ? "comunicado" : "comunicados"}
            onChange={paging.setPage}
            scrollTo={listTop}
          />
        </>
      ) : (
        <div className={cn(CARD, "grid place-items-center gap-3 px-6 py-14 text-center")}>
          <span className="grid size-12 place-items-center rounded-2xl bg-[#e8f8f8] text-[#1d7086]">
            <Megaphone className="size-6" aria-hidden />
          </span>
          <p className={cn("font-semibold", INK)}>
            {!initial.has_employee
              ? "Seu acesso não está ligado ao cadastro de colaboradores"
              : items.length
                ? "Nada com esses filtros"
                : "Nenhum comunicado ainda"}
          </p>
          <p className={cn("max-w-md text-sm", MUTED)}>
            {!initial.has_employee
              ? "Os comunicados chegam pelo cadastro do RH. Fale com Pessoas e Cultura."
              : items.length
                ? "Troque os filtros ou limpe a busca."
                : "Quando o escritório mandar um comunicado para você, ele aparece aqui, na tela inicial e no sino."}
          </p>
        </div>
      )}

      {open && <AnnouncementDialog key={open} id={open} onClose={close} onLeave={() => setOpen(null)} onChange={patch} />}
    </div>
  );
}
